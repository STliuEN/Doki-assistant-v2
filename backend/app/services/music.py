"""Account-scoped, revocable consent for two independent local reads."""

import hmac
import json
import secrets
from dataclasses import astuple
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import select

from app.auth.repository import AuthRepository
from app.db.db_config import AsyncSessionLocal
from app.jobs.repository import JobRepository
from app.models.identity_domain import User, UserWorkbench
from app.schemas.music import MusicAccess, MusicScope, Permission
from app.schemas.workbench import WorkbenchConfig
from app.services import music_hub

# A restored DB alone never authorizes local access. This connector runs on one Windows API process.
_BOOT_KEY = secrets.token_bytes(32)


def _token(owner, scope, binding, state):
    payload = [owner, scope, *astuple(binding), state["epoch"], state.get(scope, {}).get("version")]
    return hmac.digest(_BOOT_KEY, json.dumps(payload, default=str).encode(), "sha256").hex()


def _permission(row, owner, scope):
    unavailable = Permission(available=False, granted=False)
    if not row or not row.music_access or not WorkbenchConfig.model_validate(row.settings).enabled("music"):
        return unavailable, None
    binding = music_hub.binding_for(owner, scope)
    if not binding:
        return unavailable, None
    token = _token(owner, scope, binding, row.music_access)
    granted = row.music_access.get(scope, {}).get("approval") == token
    return Permission(
        available=True, granted=granted, alias=binding.alias, includes_isolated_export=bool(binding.lab_id),
        confirmation_token=None if granted else token,
    ), binding


def _describe(row, owner):
    return MusicAccess(project=_permission(row, owner, "project")[0], resources=_permission(row, owner, "resources")[0])


async def _lock(db, owner):
    if await db.scalar(select(User.id).where(User.id == owner, User.status == "active").with_for_update()) is None:
        raise HTTPException(403, "Music access denied")
    return await db.get(UserWorkbench, owner, with_for_update=True)


def _audit(db, owner, scope, action, result):
    JobRepository(db).append_audit(
        action=f"music.{scope}.{action}", target_type="music", reason="workbench", result=result,
        actor_type="user", actor_id=owner, scope_type="user", scope_id=owner, correlation_id=str(uuid4()),
    )


async def access(owner: str):
    async with AsyncSessionLocal() as db:
        return _describe(await db.get(UserWorkbench, owner), owner)


async def set_access(owner: str, scope: MusicScope, confirmation_token: str | None):
    async with AsyncSessionLocal.begin() as db:
        row = await _lock(db, owner)
        permission, binding = _permission(row, owner, scope)
        grant = confirmation_token is not None
        if grant and (not permission.confirmation_token or not hmac.compare_digest(permission.confirmation_token, confirmation_token)):
            _audit(db, owner, scope, "grant", "denied")
        else:
            if row and row.music_access:
                state = {**row.music_access, scope: {"version": uuid4().hex}}
                if grant:
                    state[scope]["approval"] = _token(owner, scope, binding, state)
                row.music_access = state
            _audit(db, owner, scope, "grant" if grant else "revoke", "ok")
            return _describe(row, owner)
    raise HTTPException(403, "Music confirmation expired")


async def snapshot(owner: str, scope: MusicScope, claims: dict, *, verify_export: bool = False):
    action = "verify_export" if verify_export else "read"
    async with AsyncSessionLocal.begin() as db:
        row = await _lock(db, owner)
        permission, binding = _permission(row, owner, scope)
        permitted = permission.granted and (not verify_export or (scope == "project" and binding.lab_id is not None))
        if permitted:
            approval = row.music_access[scope]["approval"]
        else:
            _audit(db, owner, scope, action, "denied")
    if not permitted:
        raise HTTPException(403, "Music permission required")

    # No SQL transaction while Hub runs. Re-open after I/O to see a concurrent revoke, even after re-grant.
    try:
        data = await music_hub.read(binding, scope, verify_export=verify_export)
    except music_hub.HubUnavailable:
        data = None
    async with AsyncSessionLocal.begin() as db:
        row = await _lock(db, owner)
        user = await AuthRepository(db).validate_access_claims(claims)
        if user.id != owner:
            raise HTTPException(403, "Music access denied")
        current, _ = _permission(row, owner, scope)
        if not current.granted or row.music_access[scope]["approval"] != approval:
            _audit(db, owner, scope, action, "revoked")
            failure = HTTPException(403, "Music permission changed")
        elif data is None:
            _audit(db, owner, scope, action, "unavailable")
            failure = HTTPException(502, "Music snapshot unavailable")
        else:
            _audit(db, owner, scope, action, "ok")
            if scope == "project" and not verify_export and data.isolated_export_available:
                from app.services.music_arrangement import available

                config = WorkbenchConfig.model_validate(row.settings)
                data = data.model_copy(update={
                    "arrangement_available": config.enabled("chat") and config.confirmation == "confirm" and available(binding),
                })
            return data
    raise failure
