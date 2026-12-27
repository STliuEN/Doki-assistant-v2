"""Synthetic account, model and stdio only. No real Hub, song or DAW."""

import asyncio
import json
import secrets
from contextlib import asynccontextmanager
from unittest.mock import AsyncMock

import httpx
import pytest
from pydantic import ValidationError

from app.schemas.music_arrangement import ArrangementDraft, HubArrangement
from app.schemas.workbench import WorkbenchConfig
from app.services import music, music_chat
from app.services import music_arrangement as arrangement
from app.services import music_hub as hub
from app.services.workbench import save_workbench
from app.utils import auth_utils
from tests.test_music import BASE, OTHER, OWNER, PROJECT, _sessions, database

EXECUTE = BASE + "/arrangement/execute"
DRAFT = dict(track=2, start_bar=1, end_bar=4, operation="echo", amount=480)
PREVIEW = dict(ok=True, project_revision=11, iteration_revision=5, tracks=2, draft=DRAFT, changed_notes=0, added_notes=2,
               total_notes=12, scope="isolated_arrangement", cubase_applied=False, plan_id="a"*64, confirmation="b"*64,
               run_id=None, audited=False)
RECEIPT = {**PREVIEW, "confirmation": None, "run_id": "d"*16, "audited": True}


@pytest.mark.parametrize("change", [
    {"confirmation": "a"*64}, {"tool": "execute"}, {"path": "secret"}, {"track": True}, {"start_bar": "1"},
    {"amount": 480.0}, {"end_bar": 17}, {"start_bar": 5}, {"track": 0}, {"operation": "velocity", "amount": 25},
    {"operation": "velocity", "amount": 0}, {"operation": "transpose", "amount": -13},
    {"operation": "pulse", "amount": 720}, {"amount": 120}, {"operation": "custom"},
])
def test_draft_rejects_untrusted_input(change):
    with pytest.raises(ValidationError):
        ArrangementDraft.model_validate({**DRAFT, **change})


@pytest.mark.parametrize("change", [
    {"ok": False}, {"ok": 1}, {"cubase_applied": 0}, {"cubase_applied": True}, {"scope": "production"},
    {"project_revision": 10}, {"iteration_revision": 4}, {"draft": {**DRAFT, "track": 1}}, {"tracks": 3},
    {"added_notes": 0, "total_notes": 10}, {"changed_notes": 1}, {"total_notes": 11}, {"path": "secret"},
    {"confirmation": None}, {"confirmation": "B"*64}, {"audited": True}, {"run_id": "a"*16}, RECEIPT,
])
def test_invalid_or_stale_hub_report(tmp_path, change):
    project = hub._project(PROJECT, hub.Binding(tmp_path, "bound", "bound", "Demo", "abcdef12"))
    with pytest.raises((ValidationError, hub.HubUnavailable)):
        report = HubArrangement.model_validate({**PREVIEW, **change})
        arrangement._check_report(report, project, ArrangementDraft(**DRAFT), None)


@pytest.mark.parametrize(("operation", "amount", "changed", "added"), [
    ("transpose", -12, 2, 0), ("velocity", 24, 3, 0), ("pulse", 240, 2, 4), ("echo", 720, 0, 1),
])
def test_exact_plan_required_on_receipt(tmp_path, operation, amount, changed, added):
    project = hub._project(PROJECT, hub.Binding(tmp_path, "bound", "bound", "Demo", "abcdef12"))
    draft = ArrangementDraft.model_validate({**DRAFT, "operation": operation, "amount": amount})
    updates = dict(draft=draft, changed_notes=changed, added_notes=added, total_notes=10 + added)
    report = HubArrangement.model_validate({**PREVIEW, **updates})
    arrangement._check_report(report, project, draft, None)
    receipt = HubArrangement.model_validate({**RECEIPT, **updates})
    arrangement._check_report(receipt, project, draft, report)
    with pytest.raises(hub.HubUnavailable):
        arrangement._check_report(receipt.model_copy(update={"plan_id": "f"*64}), project, draft, report)


def test_model_to_local_preview_then_separate_one_shot_execution(tmp_path, monkeypatch):
    from main import app

    binding = hub.Binding(tmp_path, "bound", "bound", "Demo", "abcdef12")
    directory = tmp_path / "songs" / binding.slug
    directory.mkdir(parents=True)
    for file in hub.FILES:
        (directory / file).write_text("{}", encoding="utf8")
    calls = []
    timeouts = []
    fail = False
    current = PROJECT.copy()

    @asynccontextmanager
    async def stub_session(bound, scope, timeout):
        assert (bound, scope) == (binding, "project")
        timeouts.append(timeout)
        yield object()

    async def stub_call(proc, call, request_id):
        if request_id == 2:
            assert call == dict(name="hub_inspect_project", arguments=dict(song_slug="bound"))
            return current
        calls.append(call)
        if call["name"] == "hub_arrangement_preview":
            return PREVIEW
        if fail:
            raise TimeoutError("secret")
        return RECEIPT

    model = AsyncMock(return_value=json.dumps(DRAFT))
    monkeypatch.setenv("AUTH_JWT_SECRET", secrets.token_hex(32))
    monkeypatch.setenv("LLM_TYPE", "ollama")
    monkeypatch.setenv("OLLAMA_BASE_URL", "http://stub.invalid")
    monkeypatch.setenv("OLLAMA_MODEL_NAME", "fake")
    monkeypatch.delenv("DOKI_MUSIC_ARRANGEMENT", raising=False)
    monkeypatch.setattr(music_chat, "_send", model)
    monkeypatch.setattr(hub, "binding_for", lambda user, scope: binding if (user, scope) == (OWNER, "project") else None)
    monkeypatch.setattr(hub, "_session", stub_session)
    monkeypatch.setattr(hub, "_call", stub_call)
    monkeypatch.setattr(arrangement, "_plans", {})

    async def scenario():
        nonlocal fail
        async with database(tmp_path / "test.db") as factory:
            monkeypatch.setattr(music, "AsyncSessionLocal", factory)
            monkeypatch.setattr(auth_utils, "AsyncSessionLocal", factory)
            auth = await _sessions(factory)
            async with factory.begin() as db:
                await save_workbench(db, OWNER, WorkbenchConfig(disabled=[]))

            async def grant():
                await music.set_access(OWNER, "project", (await music.access(OWNER)).project.confirmation_token)

            await grant()
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test", headers=auth[OWNER][1]) as http:
                selection = dict(model_config_id="system-default", session_id=None, revision=11, purpose="arrangement", language="zh")
                preview = BASE + "/chat/preview"
                assert (await http.post(preview, json=selection)).status_code == 403
                assert not timeouts and not model.called
                monkeypatch.setenv("DOKI_MUSIC_ARRANGEMENT", "1")

                async def request_draft():
                    prompt = (await http.post(preview, json=selection)).json()["data"]
                    assert "secret" not in prompt["prompt"]
                    consent = dict(**selection, token=prompt["token"], confirm="send_once")
                    return await http.post(BASE + "/chat/confirm", json=consent)

                async def prepare():
                    response = await request_draft()
                    assert response.status_code == 200 and "no-store" in response.headers["cache-control"]
                    assert all(s not in response.text for s in ("confirmation", "plan_id", "secret", "b"*64, "abcdef12"))
                    data = response.json()["data"]["arrangement"]
                    assert data["draft"] == DRAFT and data["added_notes"] == 2
                    return dict(preview_id=data["preview_id"], confirm="create_isolated_arrangement")

                for invalid in ({"track": 3}, {"end_bar": 9}, {"confirmation": "b"*64}):
                    model.return_value = json.dumps({**DRAFT, **invalid})
                    assert (await request_draft()).status_code in (400, 422)
                assert not calls
                model.return_value = json.dumps(DRAFT)
                preset = {key: value for key, value in DRAFT.items() if key != "amount"}
                for invalid in (dict(track=True), dict(operation="write"), dict(path="x"), dict(amount=480), dict(end_bar=18)):
                    denied = await http.post(preview, json={**selection, "preset": {**preset, **invalid}})
                    assert denied.status_code == 400 and denied.json()["data"] is None
                    assert "no-store" in denied.headers["cache-control"]
                invalid_take = {**selection, "preset": {**preset, "track": 3}}
                assert (await http.post(preview, json=invalid_take)).status_code == 422
                analysis = {**selection, "purpose": "analysis", "preset": preset}
                assert (await http.post(preview, json=analysis)).status_code == 400
                selection["preset"] = preset
                prepared = (await http.post(preview, json=selection)).json()["data"]
                assert json.dumps(preset, separators=(",", ":")) in prepared["prompt"]
                tampered = dict(**selection, token=prepared["token"], confirm="send_once")
                tampered["preset"] = {**preset, "track": 1}
                assert (await http.post(BASE + "/chat/confirm", json=tampered)).status_code == 409
                model.return_value = json.dumps({**DRAFT, "track": 1})
                assert (await request_draft()).status_code == 422
                assert not calls
                model.return_value = json.dumps(DRAFT)
                body = await prepare()
                selection.pop("preset")
                args = dict(song_slug="bound", project_id="bound", lab_id="abcdef12",
                            expected_revision=11, iteration_revision=5, draft=DRAFT)
                assert calls == [dict(name="hub_arrangement_preview", arguments=args)] and timeouts[-1] == 20
                assert (await http.post(EXECUTE + "?lab_id=12345678", json=body)).status_code == 400
                for extra in ({"draft": DRAFT}, {"confirmation": "b"*64}, {"confirm": "send_once"}):
                    assert (await http.post(EXECUTE, json={**body, **extra})).status_code == 400
                assert (await http.post(EXECUTE, headers=auth[OTHER][1], json=body)).status_code == 409
                assert len(calls) == 1
                result = await http.post(EXECUTE, json=body)
                assert result.status_code == 200 and "no-store" in result.headers["cache-control"]
                assert result.json()["data"]["run_id"] == RECEIPT["run_id"]
                assert all(s not in result.text for s in ("plan_id", "confirmation", "abcdef12", "secret"))
                assert (await http.post(EXECUTE, json=body)).status_code == 409
                assert len(calls) == 2 and calls[-1] == dict(name="hub_arrangement_execute", arguments=dict(**args, confirmation="b"*64))
                assert timeouts[-1] == 120

                old = await prepare()
                body = await prepare()
                assert (await http.post(EXECUTE, json=old)).status_code == 409
                await music.set_access(OWNER, "project", None)
                await grant()
                assert (await http.post(EXECUTE, json=body)).status_code == 403
                body = await prepare()
                current["revision"] += 1
                assert (await http.post(EXECUTE, json=body)).status_code == 502
                current["revision"] -= 1
                body = await prepare()
                monkeypatch.setenv("OLLAMA_MODEL_NAME", "different-model")
                assert (await http.post(EXECUTE, json=body)).status_code == 502
                monkeypatch.setenv("OLLAMA_MODEL_NAME", "fake")
                body = await prepare()
                monkeypatch.setenv("DOKI_MUSIC_ARRANGEMENT", "0")
                assert (await http.post(EXECUTE, json=body)).status_code == 403
                monkeypatch.setenv("DOKI_MUSIC_ARRANGEMENT", "1")
                assert sum(c["name"] == "hub_arrangement_execute" for c in calls) == 1
                body = await prepare()
                fail = True
                error = await http.post(EXECUTE, json=body)
                assert error.status_code == 502 and "secret" not in error.text
                assert (await http.post(EXECUTE, json=body)).status_code == 409
                monkeypatch.setattr(arrangement, "TTL", -1)
                assert (await http.post(EXECUTE, json=await prepare())).status_code == 409
                assert sum(c["name"] == "hub_arrangement_execute" for c in calls) == 2

    asyncio.run(scenario())
