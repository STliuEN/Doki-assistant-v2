"""One preview, one explicit execution. No model or generic tool can call the writer."""

import asyncio
import os
import re
import secrets
import time
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from threading import Lock

from fastapi import HTTPException
from pydantic import ValidationError

from app.auth.repository import AuthRepository
from app.schemas.music import MusicChatSelection, MusicProject
from app.schemas.music_arrangement import ArrangementDraft, ArrangementExecution, ArrangementPreview, ArrangementResult, HubArrangement
from app.schemas.workbench import WorkbenchConfig
from app.services import music, music_chat, music_hub

# Hub's ticket lasts five minutes. Allow time for stdio startup and final checks.
TTL = 240


@dataclass(frozen=True, repr=False)
class _Context:
    owner: str
    session: str
    approval: str
    project: MusicProject
    selection: MusicChatSelection
    payload: bytes


@dataclass(frozen=True, repr=False)
class _Plan:
    context: _Context
    report: HubArrangement
    deadline: float = field(default_factory=lambda: time.monotonic() + TTL)


_plans: dict[str, _Plan] = {}
_lock = Lock()


def available(binding: music_hub.Binding | None) -> bool:
    return bool(os.getenv("DOKI_MUSIC_ARRANGEMENT") == "1" and binding and binding.slug
                and binding.project_id == binding.slug and re.fullmatch("[a-f0-9]{8}", binding.lab_id or ""))


async def _authorized(owner, claims, approval, action, result=None) -> music_hub.Binding:
    async with music.AsyncSessionLocal.begin() as db:
        row = await music._lock(db, owner)
        user = await AuthRepository(db).validate_access_claims(claims)
        permission, binding = music._permission(row, owner, "project")
        allowed = (user.id == owner and permission.granted and available(binding)
                   and row.music_access["project"]["approval"] == approval)
        if allowed:
            policy = WorkbenchConfig.model_validate(row.settings)
            allowed = policy.enabled("chat") and policy.confirmation == "confirm"
        if not allowed:
            music._audit(db, owner, "project", action, "denied")
        elif result:
            music._audit(db, owner, "project", action, result)
    if not allowed:
        raise HTTPException(403, "Arrangement permission required")
    return binding


def _check_report(report: HubArrangement, project: MusicProject, draft: ArrangementDraft, previous: HubArrangement | None):
    take = project.latest_iteration
    if (not take or report.audited != (previous is not None) or report.draft != draft
            or report.project_revision != project.revision or report.iteration_revision != take.revision
            or report.tracks != take.tracks or report.total_notes != take.notes + report.added_notes
            or report.tracks > 128 or report.added_notes > 8192 or report.total_notes > 32768
            or report.changed_notes > take.notes or not (report.changed_notes or report.added_notes)
            or (draft.operation == "echo" and report.changed_notes)
            or (draft.operation in ("velocity", "transpose") and report.added_notes)
            or (draft.operation == "pulse" and not 0 < report.changed_notes <= report.added_notes)
            or (previous and (report.plan_id != previous.plan_id or report.summary() != previous.summary()))):
        raise music_hub.HubUnavailable


async def _run(context: _Context, claims: dict, draft: ArrangementDraft, plan: _Plan | None = None):
    owner, approval, project = context.owner, context.approval, context.project
    previous = plan.report if plan else None
    action = "arrangement_execute" if previous else "arrangement_preview"
    binding = await _authorized(owner, claims, approval, action, "started")
    caller = asyncio.current_task()

    async def before_dispatch():
        access = await music_chat._access(owner, claims, context.selection)
        prompt = music_chat._prompt(project, context.selection)
        if (access.binding != binding or music_chat._payload(access, prompt) != context.payload
                or (plan and time.monotonic() >= plan.deadline) or (caller and (caller.done() or caller.cancelling()))):
            raise music_hub.HubUnavailable

    try:
        report = await music_hub.arrange(binding, project, draft, before_dispatch=before_dispatch,
                                         confirmation=previous.confirmation if previous else None)
        _check_report(report, project, draft, previous)
    except music_hub.HubUnavailable:
        await _authorized(owner, claims, approval, action, "unavailable")
        raise HTTPException(502, "Arrangement unavailable. Request another preview.") from None
    await _authorized(owner, claims, approval, action, "ok")
    return report


def _forget(preview_id: str):
    with _lock:
        _plans.pop(preview_id, None)


async def issue_arrangement(
    owner: str, claims: dict, project: MusicProject, draft: dict, approval: str, *,
    selection: MusicChatSelection, payload: bytes,
) -> ArrangementPreview:
    """Called only after a confirmed model request. There is no public draft submission API."""
    try:
        edit = ArrangementDraft.model_validate(draft)
    except ValidationError:
        raise HTTPException(422, "Invalid arrangement draft") from None
    take = project.latest_iteration
    if (selection.purpose != "arrangement" or not project.isolated_export_available
            or project.workflow != "original" or not take or not take.cubase_validated
            or edit.track > take.tracks or edit.start_bar < take.start_bar or edit.end_bar > take.end_bar):
        raise HTTPException(422, "Arrangement outside the authorized take")
    if selection.preset and selection.preset.model_dump() != edit.model_dump(exclude={"amount"}):
        raise HTTPException(422, "Arrangement does not match preset")
    context = _Context(owner, claims["sid"], approval, project, selection, payload)
    report = await _run(context, claims, edit)
    plan = _Plan(context, report)
    preview_id = secrets.token_hex(32)
    with _lock:
        for key, old in list(_plans.items()):
            if old.deadline <= time.monotonic() or (old.context.owner, old.context.session) == (owner, context.session):
                del _plans[key]
        if len(_plans) >= 128:
            raise HTTPException(429, "Too many pending arrangements")
        _plans[preview_id] = plan
    asyncio.get_running_loop().call_later(TTL, _forget, preview_id)
    return ArrangementPreview(**report.summary(), preview_id=preview_id, expires_at=datetime.now(UTC) + timedelta(seconds=TTL))


async def execute(owner: str, claims: dict, request: ArrangementExecution) -> ArrangementResult:
    # Spend before the first await, including timeouts and errors with an unknown write outcome.
    with _lock:
        plan = _plans.get(request.preview_id)
        if plan is None or (plan.context.owner, plan.context.session) != (owner, claims.get("sid")):
            raise HTTPException(409, "Arrangement preview no longer valid")
        del _plans[request.preview_id]
    if plan.deadline <= time.monotonic():
        raise HTTPException(409, "Arrangement preview expired")
    report = await _run(plan.context, claims, plan.report.draft, plan)
    return ArrangementResult(**report.summary(), run_id=report.run_id, audited=report.audited)
