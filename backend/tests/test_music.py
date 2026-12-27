import asyncio
import json
import secrets
import sys
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from pathlib import Path
from unittest.mock import AsyncMock
from uuid import uuid4

import httpx
import pytest
from pydantic import ValidationError
from sqlalchemy import select

from app.auth.tokens import issue_access_token
from app.models.identity_domain import AuthSession, UserProfile, UserWorkbench
from app.models.job_domain import AuditEvent
from app.schemas.workbench import WorkbenchConfig
from app.services import music
from app.services import music_hub as hub
from app.services.workbench import save_workbench
from app.utils import auth_utils
from tests.test_e4_business_authority import OTHER, OWNER, database

BASE = "/api/music"
ACCESS = BASE + "/access"
TAKE = dict(
    revision=5, start_bar=1, end_bar=8, notes=10, tracks=2, trimmed_notes=1, vocal_render="skipped",
    vocal_mixed=False, lufs_integrated=None, true_peak_db=-1.25, clipped_samples=0,
    cubase_validated=True, cubase_applied=False, private="secret",
)
PROJECT = dict(
    revision=11, project_id="bound", workflow="original", latest_iteration=TAKE, title="secret", song_dir_win="secret",
    tracks=[{"name": "secret"}], assets=[{"path": "secret"}],
    part_adoptions=[dict(part_name="Bass", version="v3", status="confirmed", pending_items=["secret"], confirmed_by="secret")],
    grid_summary=dict(total_bars=10, tempo_events=[dict(bar=1, beat=1.5, bpm=120)], time_signatures=[],
                      sections=[dict(name="C:/secret", bar=2, beat=1.25, cue_text="secret")]),
)
RESOURCES = dict(cpu_percent=15.2, logical_processors=12, available_mib=400, total_mib=1024, gpu=None,
                 cubase=[dict(protected=None, affinity="secret", pid=1234)], policy="secret",
                 effective=dict(jobs=0, threads_per_job=4, realtime=True))


def test_projection_only_emits_allowlisted_values(tmp_path):
    binding = hub.Binding(tmp_path, "song", "bound", "Demo")
    data = hub._project(PROJECT, binding)
    assert data.revision == 11 and data.latest_iteration.revision == 5
    assert data.latest_iteration.cubase_validated and not data.latest_iteration.cubase_applied
    assert data.part_adoptions[0].pending_count == 1
    assert data.grid_summary.sections[0].beat == 1.25
    assert "secret" not in data.model_dump_json()
    old = {k: v for k, v in PROJECT.items() if k not in ("latest_iteration", "workflow")}
    assert hub._project(old, binding).latest_iteration is None
    with pytest.raises(hub.HubUnavailable):
        hub._project(PROJECT, replace(binding, project_id="different"))


@pytest.mark.parametrize("change", [
    {"cubase_applied": True}, {"cubase_applied": 0}, {"cubase_applied": None}, {"revision": 12}, {"notes": "10"},
    {"trimmed_notes": 11}, {"true_peak_db": float("inf")}, {"start_bar": 10}, {"vocal_render": "secret"}, {},
])
def test_reject_inconsistent_iteration(tmp_path, change):
    take = {**TAKE, **change}
    if not change:
        take.pop("cubase_applied")
    with pytest.raises(ValidationError):
        hub._project({**PROJECT, "latest_iteration": take}, hub.Binding(tmp_path, "song", "bound", "Demo"))


def test_fixed_stdio_protocol_and_limits(tmp_path, monkeypatch):
    monkeypatch.setattr(hub.Binding, "python", property(lambda self: Path(sys.executable)))
    monkeypatch.setenv("MYSQL_PASSWORD", "secret")
    monkeypatch.setenv("AUTH_JWT_SECRET", "secret")
    binding = hub.Binding(tmp_path, "song", "bound", "Demo")
    directory = tmp_path / "songs/song"
    directory.mkdir(parents=True)
    for file in hub.FILES:
        (directory / file).write_text("{}", encoding="utf8")
    code = tmp_path / "song_studio_hub"
    code.mkdir()
    (code / "__init__.py").touch()
    server = code / "mcp_server.py"
    script = """
import json, os, sys, time
assert not os.getenv('MYSQL_PASSWORD') and not os.getenv('AUTH_JWT_SECRET') and sys.dont_write_bytecode
assert json.loads(input())['method'] == 'initialize'
def send(result, i):
    print(json.dumps(dict(jsonrpc='2.0', id=i, result=result)), flush=True)
send(dict(serverInfo=dict(name='song-studio-hub'), protocolVersion='2024-11-05'), 1)
assert json.loads(input())['method'] == 'notifications/initialized'
call = json.loads(input())
assert call['method'] == 'tools/call'
if call['params'] == dict(name='hub_inspect_project', arguments=dict(song_slug='song')):
    payload = %r
else:
    assert call['params'] == dict(name='hub_resource_status', arguments={})
    payload = %r
send(dict(isError=False, content=[dict(type='text', text=json.dumps(payload))]), 2)
assert sys.stdin.read() == ''
""" % (PROJECT, RESOURCES)
    server.write_text(script, encoding="utf8")
    before = hub._fingerprints(binding, "project")
    assert hub._read(binding, "project").alias == "Demo"
    assert before == hub._fingerprints(binding, "project")
    resources = hub._read(binding, "resources")
    assert not resources.effective.jobs and resources.gpu is None
    assert resources.cubase[0].model_dump() == {"protected": None}
    assert "secret" not in resources.model_dump_json()
    for broken in (
        script.replace("isError=False", "isError=True"),
        script.replace("result=result", "error='secret'"),
        "print('x'*8192)",
        "print('invalid json')",
        "import time; time.sleep(10)",
    ):
        server.write_text(broken, encoding="utf8")
        monkeypatch.setattr(hub, "MAX_RESPONSE", 4096)
        monkeypatch.setattr(hub, "TIMEOUT", 1)
        with pytest.raises(hub.HubUnavailable):
            hub._read(binding, "project")


def test_missing_files_and_external_links_never_start_hub(tmp_path, monkeypatch):
    song = tmp_path / "songs/song"
    song.mkdir(parents=True)
    binding = hub.Binding(tmp_path, "song", "bound", "Demo")
    call = AsyncMock()
    monkeypatch.setattr(hub, "_stdio", call)
    with pytest.raises(hub.HubUnavailable):
        hub._read(binding, "project")
    for file in hub.FILES[1:]:
        (song / file).touch()
    outside = tmp_path / "private.json"
    outside.touch()
    (song / hub.FILES[0]).hardlink_to(outside)
    with pytest.raises(hub.HubUnavailable):
        hub._read(binding, "project")
    call.assert_not_called()


async def _sessions(factory):
    auth = {}
    async with factory.begin() as db:
        connection = await db.connection()
        for model in (AuthSession, UserProfile):
            await connection.run_sync(model.__table__.create)
        for owner in (OWNER, OTHER):
            sid = str(uuid4())
            db.add(AuthSession(id=sid, user_id=owner, issued_token_version=1, expires_at=datetime.now(UTC) + timedelta(hours=1)))
            token, *_ = issue_access_token(user_id=owner, session_id=sid, token_version=1)
            auth[owner] = (sid, {"Authorization": "Bearer " + token})
    return auth


def test_authenticated_access_lifecycle_and_inflight_revocation(tmp_path, monkeypatch):
    from main import app

    async def scenario():
        async with database(tmp_path / "security.db") as factory:
            monkeypatch.setenv("AUTH_JWT_SECRET", secrets.token_hex(32))
            monkeypatch.setattr(music, "AsyncSessionLocal", factory)
            monkeypatch.setattr(auth_utils, "AsyncSessionLocal", factory)
            auth = await _sessions(factory)
            binding = hub.Binding(tmp_path, "song", "bound", "Demo")
            monkeypatch.setattr(hub, "binding_for", lambda owner, scope: binding if owner == OWNER else None)
            call = AsyncMock(return_value=hub._project(PROJECT, binding))
            monkeypatch.setattr(hub, "read", call)

            async def enable(active):
                async with factory.begin() as db:
                    await save_workbench(db, OWNER, WorkbenchConfig(disabled=[] if active else ["music"]))

            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as http:
                async def consent(scope="project"):
                    result = await http.get(ACCESS)
                    assert result.status_code == 200 and "no-store" in result.headers["cache-control"]
                    return {"confirmation_token": result.json()["data"][scope]["confirmation_token"]}

                assert (await http.get(ACCESS)).status_code == 401
                http.headers.update(auth[OWNER][1])
                assert not (await consent())["confirmation_token"]
                assert (await http.get(BASE + "/project")).status_code == 403
                await enable(True)
                original = await consent()
                assert original["confirmation_token"]
                assert (await http.put(ACCESS + "/resources", json=original)).status_code == 403
                assert (await http.put(ACCESS + "/project", json={**original, "owner": OTHER})).status_code == 400
                assert (await http.put(ACCESS + "/project", json=original)).status_code == 200
                assert (await http.put(ACCESS + "/project", json=original)).status_code == 403
                assert (await http.get(BASE + "/resources")).status_code == 403
                assert (await http.get(BASE + "/project", headers=auth[OTHER][1])).status_code == 403
                call.assert_not_called()
                result = await http.get(BASE + "/project")
                assert result.status_code == 200 and "secret" not in result.text and "bound" not in result.text
                assert (await http.put(ACCESS + "/resources", json=await consent("resources"))).status_code == 200

                async def revoke_and_regrant(*_):
                    await http.delete(ACCESS + "/project")
                    assert (await http.put(ACCESS + "/project", json=await consent())).status_code == 200
                    return hub._project(PROJECT, binding)

                call.side_effect = revoke_and_regrant
                assert (await http.get(BASE + "/project")).status_code == 403
                assert (await http.get(ACCESS)).json()["data"]["resources"]["granted"]
                call.side_effect = hub.HubUnavailable("secret")
                error = await http.get(BASE + "/project")
                assert error.status_code == 502 and "secret" not in error.text
                binding = replace(binding, project_id="rebound")
                assert (await http.get(BASE + "/project")).status_code == 403
                await enable(False)
                assert (await http.delete(ACCESS + "/resources")).status_code == 200
                await enable(True)
                assert (await http.put(ACCESS + "/project", json=original)).status_code == 403
                assert (await http.put(ACCESS + "/project", json=await consent())).status_code == 200
                monkeypatch.setattr(music, "_BOOT_KEY", secrets.token_bytes(32))
                assert (await http.get(BASE + "/project")).status_code == 403
                assert (await http.put(ACCESS + "/project", json=await consent())).status_code == 200

                async def logout(*_):
                    async with factory.begin() as db:
                        (await db.get(AuthSession, auth[OWNER][0])).status = "revoked"
                    return call.return_value

                call.side_effect = logout
                assert (await http.get(BASE + "/project")).status_code == 401
            async with factory() as db:
                events = (await db.scalars(select(AuditEvent))).all()
                assert {"ok", "denied", "revoked", "unavailable"} <= {event.result for event in events}
                assert all(event.reason == "workbench" and not event.after_json for event in events)
                saved = (await db.get(UserWorkbench, OWNER)).music_access
                assert "Demo" not in json.dumps(saved) and "bound" not in json.dumps(saved)

    asyncio.run(scenario())
