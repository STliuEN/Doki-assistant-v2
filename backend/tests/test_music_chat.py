"""Synthetic project, test accounts, ASGI transport and stub model only."""

import asyncio
import json
import secrets
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import uuid4

import httpx
from sqlalchemy import func, select

from app.auth.tokens import issue_access_token
from app.models.chat_history import ChatMessage, ChatSession
from app.models.identity_domain import AuthSession
from app.models.job_domain import AuditEvent
from app.models.model_config import UserModelConfig
from app.schemas.music_arrangement import ArrangementPreview
from app.schemas.workbench import WorkbenchConfig
from app.services import music, music_arrangement, music_chat, music_hub
from app.services.workbench import save_workbench
from app.utils import auth_utils
from tests.test_e4_business_authority import OTHER, OWNER, database
from tests.test_music import ACCESS, BASE, PROJECT, _sessions

PREVIEW = BASE + "/chat/preview"
CONFIRM = BASE + "/chat/confirm"
SELECTION = dict(model_config_id="system-default", session_id=None, revision=11, purpose="analysis", language="zh")


@asynccontextmanager
async def _setup(tmp_path, monkeypatch):
    from main import app

    async with database(tmp_path / "music_chat.db") as factory:
        monkeypatch.setenv("AUTH_JWT_SECRET", secrets.token_hex(32))
        monkeypatch.setenv("LLM_TYPE", "OPENAI_COMPATIBLE")
        monkeypatch.setenv("OPENAI_COMPATIBLE_MODEL_NAME", "stub")
        monkeypatch.setenv("OPENAI_COMPATIBLE_BASE_URL", "https://model.invalid/private")
        monkeypatch.setenv("OPENAI_COMPATIBLE_API_KEY", "private-key")
        monkeypatch.delenv("DOKI_MUSIC_ARRANGEMENT", raising=False)
        monkeypatch.setattr(music, "AsyncSessionLocal", factory)
        monkeypatch.setattr(auth_utils, "AsyncSessionLocal", factory)
        monkeypatch.setattr(music_chat, "_pending", {})
        auth = await _sessions(factory)
        new_sid = str(uuid4())
        async with factory.begin() as db:
            connection = await db.connection()
            await connection.run_sync(UserModelConfig.__table__.create)
            db.add(AuthSession(id=new_sid, user_id=OWNER, issued_token_version=1, expires_at=datetime.now(UTC) + timedelta(hours=1)))
            await save_workbench(db, OWNER, WorkbenchConfig(disabled=[]))
        token, *_ = issue_access_token(user_id=OWNER, session_id=new_sid, token_version=1)
        binding = music_hub.Binding(tmp_path, "bound", "bound", "Demo", "abcdef12")
        monkeypatch.setattr(music_hub, "binding_for", lambda owner, scope: binding if owner == OWNER and scope == "project" else None)
        project = music_hub._project(PROJECT, binding)
        read, send = AsyncMock(return_value=project), AsyncMock(return_value="test-reply")
        monkeypatch.setattr(music_hub, "read", read)
        monkeypatch.setattr(music_chat, "_send", send)
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test", headers=auth[OWNER][1]) as client:
            async def grant():
                challenge = (await client.get(ACCESS)).json()["data"]["project"]["confirmation_token"]
                assert (await client.put(ACCESS + "/project", json={"confirmation_token": challenge})).status_code == 200

            async def permit(**overrides):
                selection = {**SELECTION, **overrides}
                response = await client.post(PREVIEW, json=selection)
                assert response.status_code == 200 and "no-store" in response.headers["cache-control"]
                return {**selection, "token": response.json()["data"]["token"], "confirm": "send_once"}

            await grant()
            yield SimpleNamespace(client=client, factory=factory, auth=auth, new_login={"Authorization": "Bearer " + token},
                                  grant=grant, permit=permit, read=read, send=send, project=project)


def test_exactly_one_aggregate_request_without_history_or_tools(tmp_path, monkeypatch):
    async def scenario():
        async with _setup(tmp_path, monkeypatch) as fx:
            response = await fx.client.post(PREVIEW, json=SELECTION)
            preview = response.json()["data"]
            assert preview["origin"] == "https://model.invalid" and preview["model_name"] == "stub"
            assert preview["expires_in"] == 120 and "音符总数 10" in preview["prompt"]
            for hidden in ("secret", "private", "bound", "Demo", "Bass", "abcdef12", "v3", "120.0"):
                assert hidden not in response.text
            fx.send.assert_not_called()
            permit = {**SELECTION, "token": preview["token"], "confirm": "send_once"}
            a, b = await asyncio.gather(*(fx.client.post(CONFIRM, json=permit) for _ in range(2)))
            assert sorted([a.status_code, b.status_code]) == [200, 409]
            answer = a if a.status_code == 200 else b
            assert answer.json()["data"]["text"] == "test-reply" and "no-store" in answer.headers["cache-control"]
            assert fx.send.await_count == 1 and fx.read.await_count == 2
            target, prompt = fx.send.await_args.args
            assert str(target.url) == "https://model.invalid/private/v1/chat/completions"
            assert prompt == preview["prompt"]
            async with fx.factory() as db:
                for model in (ChatMessage, ChatSession):
                    assert await db.scalar(select(func.count()).select_from(model)) == 0
                audits = (await db.scalars(select(AuditEvent))).all()
                assert any(a.action == "music.project.analysis" for a in audits)
                for hidden in (preview["token"], preview["prompt"], "test-reply", "private-key"):
                    assert hidden not in str([vars(a) for a in audits])

    asyncio.run(scenario())


def test_reject_changed_context_identity_summary_target_and_expiration(tmp_path, monkeypatch):
    async def scenario():
        async with _setup(tmp_path, monkeypatch) as fx:
            post = fx.client.post
            assert (await post(PREVIEW + "?model=other", json=SELECTION)).status_code == 400
            for extra in ({"prompt": "secret"}, {"base_url": "https://alt.invalid"}, {"revision": True}, {"purpose": "execute"}):
                assert (await post(PREVIEW, json={**SELECTION, **extra})).status_code == 400
            for overrides in ({"session_id": "missing"}, {"model_config_id": "missing"}, {"purpose": "arrangement"}):
                assert (await post(PREVIEW, json={**SELECTION, **overrides})).status_code == 403
            fx.read.assert_not_called()
            for headers in (fx.auth[OTHER][1], fx.new_login):
                assert (await post(CONFIRM, json=await fx.permit(), headers=headers)).status_code == 409
            for changed in ({"session_id": "other"}, {"model_config_id": "other"}, {"purpose": "arrangement"}, {"language": "en"}):
                assert (await post(CONFIRM, json={**await fx.permit(), **changed})).status_code == 409
            superseded = await fx.permit()
            permit = await fx.permit()
            assert (await post(CONFIRM + "?purpose=arrangement", json=permit)).status_code == 400
            assert (await post(CONFIRM, json=superseded)).status_code == 409
            monkeypatch.setenv("OPENAI_COMPATIBLE_BASE_URL", "https://model.invalid/changed")
            assert (await post(CONFIRM, json=permit)).status_code == 409
            permit = await fx.permit()
            monkeypatch.setenv("OPENAI_COMPATIBLE_API_KEY", "rotated")
            assert (await post(CONFIRM, json=permit)).status_code == 409
            permit = await fx.permit()
            fx.read.return_value = fx.project.model_copy(update={"track_count": 9})
            assert (await post(CONFIRM, json=permit)).status_code == 409
            permit = await fx.permit()
            await fx.client.delete(ACCESS + "/project")
            await fx.grant()
            assert (await post(CONFIRM, json=permit)).status_code == 409
            permit = await fx.permit()
            monkeypatch.setattr(music_chat, "monotonic", lambda: float("inf"))
            assert (await post(CONFIRM, json=permit)).status_code == 409
            fx.send.assert_not_called()

    asyncio.run(scenario())


def test_failed_confirmation_requires_a_new_preview_and_project_permission(tmp_path, monkeypatch):
    async def scenario():
        async with _setup(tmp_path, monkeypatch) as fx:
            permit = await fx.permit()
            fx.send.side_effect = httpx.ConnectError("private provider details")
            answer = await fx.client.post(CONFIRM, json=permit)
            assert answer.status_code == 502 and "private" not in answer.text
            assert (await fx.client.post(CONFIRM, json=permit)).status_code == 409
            permit = await fx.permit()

            async def revoke_while_rechecking(*_, **kwargs):
                await fx.client.delete(ACCESS + "/project")
                return fx.project

            fx.read.side_effect = revoke_while_rechecking
            assert (await fx.client.post(CONFIRM, json=permit)).status_code == 403
            fx.send.assert_awaited_once()
            await fx.grant()
            async with fx.factory.begin() as db:
                await save_workbench(db, OWNER, WorkbenchConfig(disabled=[], confirmation="block"))
            assert (await fx.client.post(PREVIEW, json=SELECTION)).status_code == 403
            monkeypatch.setenv("OPENAI_COMPATIBLE_BASE_URL", "https://secret@model.invalid")
            async with fx.factory.begin() as db:
                await save_workbench(db, OWNER, WorkbenchConfig(disabled=[]))
            result = await fx.client.post(PREVIEW, json=SELECTION)
            assert result.status_code == 409 and "secret" not in result.text

    asyncio.run(scenario())


def test_owner_scoped_model_and_session_recheck_on_return(tmp_path, monkeypatch):
    async def scenario():
        async with _setup(tmp_path, monkeypatch) as fx:
            own, other = str(uuid4()), str(uuid4())
            async with fx.factory.begin() as db:
                for identifier, owner in ((own, OWNER), (other, OTHER)):
                    db.add(ChatSession(id=identifier, user_id=owner, title="secret"))
                    db.add(UserModelConfig(id=identifier, user_id=owner, model_type="ollama", model_name="fixture",
                                           base_url="http://localhost:11434"))
            for field in ("model_config_id", "session_id"):
                assert (await fx.client.post(PREVIEW, json={**SELECTION, field: other})).status_code == 403
            permit = await fx.permit(model_config_id=own, session_id=own, language="en")

            async def revoke(target, prompt):
                assert target.provider == "ollama" and str(target.url) == "http://localhost:11434/api/chat"
                assert "secret" not in prompt and "Project revision" in prompt
                await fx.client.delete(ACCESS + "/project")
                return "discarded"

            fx.send.side_effect = revoke
            result = await fx.client.post(CONFIRM, json=permit)
            assert result.status_code == 403 and "discarded" not in result.text
            await fx.grant()
            permit = await fx.permit(model_config_id=own)
            async with fx.factory.begin() as db:
                (await db.get(UserModelConfig, own)).is_active = False
            assert (await fx.client.post(CONFIRM, json=permit)).status_code == 403
            assert fx.send.await_count == 1

    asyncio.run(scenario())


def test_arrangement_has_separate_consent_and_rejects_untrusted_json(tmp_path, monkeypatch):
    async def scenario():
        async with _setup(tmp_path, monkeypatch) as fx:
            monkeypatch.setenv("DOKI_MUSIC_ARRANGEMENT", "1")
            assert (await fx.client.get(BASE + "/project")).json()["data"]["arrangement_available"]
            draft = dict(track=1, start_bar=1, end_bar=3, operation="echo", amount=480)
            plan = ArrangementPreview(project_revision=11, iteration_revision=5, draft=draft, tracks=2, total_notes=12,
                                      changed_notes=0, added_notes=2, scope="isolated_arrangement", cubase_applied=False,
                                      preview_id="a" * 64, expires_at=datetime.now(UTC) + timedelta(minutes=1))
            issue = AsyncMock(return_value=plan)
            monkeypatch.setattr(music_arrangement, "issue_arrangement", issue)
            for invalid in ('{"track":2,"track":3}', "[]", "private-path"):
                fx.send.return_value = invalid
                result = await fx.client.post(CONFIRM, json=await fx.permit(purpose="arrangement"))
                assert result.status_code == 502 and "private-path" not in result.text
            issue.assert_not_called()
            fx.send.return_value = json.dumps(draft)
            result = await fx.client.post(CONFIRM, json=await fx.permit(purpose="arrangement"))
            assert result.json()["data"]["arrangement"]["draft"] == draft
            assert "velocity" in fx.send.await_args.args[1]
            assert issue.await_args.args[3] == draft and issue.await_args.args[4]
            assert issue.await_args.kwargs["selection"].purpose == "arrangement" and issue.await_args.kwargs["payload"]
            permit = await fx.permit(purpose="arrangement")
            monkeypatch.delenv("DOKI_MUSIC_ARRANGEMENT")
            assert (await fx.client.post(CONFIRM, json=permit)).status_code == 403
            issue.assert_awaited_once()

    asyncio.run(scenario())


def test_model_http_has_only_previewed_message_no_redirects_or_tools(monkeypatch):
    calls = []

    def respond(request):
        calls.append(request)
        assert json.loads(request.content) == {"model": "stub", "messages": [{"role": "user", "content": "stats"}], "stream": False}
        return httpx.Response(307, headers={"location": "https://other.invalid"})

    client = httpx.AsyncClient
    monkeypatch.setattr(httpx, "AsyncClient", lambda **kwargs: client(transport=httpx.MockTransport(respond), **kwargs))
    target = music_chat._Target("ollama", "stub", httpx.URL("https://provider.invalid/api/chat"), "")
    try:
        asyncio.run(music_chat._send(target, "stats"))
    except httpx.HTTPStatusError:
        pass
    assert len(calls) == 1
