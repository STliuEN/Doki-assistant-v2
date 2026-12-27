"""Bound local Song Studio Hub calls. No user-selected commands or general MCP registry."""

import asyncio
import json
import os
import re
import subprocess
from collections.abc import Awaitable, Callable
from contextlib import asynccontextmanager, suppress
from dataclasses import dataclass
from hashlib import file_digest
from pathlib import Path
from threading import BoundedSemaphore

from pydantic import TypeAdapter, ValidationError

from app.schemas.music import IsolatedExport, Label, MusicProject, MusicResources, MusicScope, Part
from app.schemas.music_arrangement import ArrangementDraft, HubArrangement

FILES = ("project.json", "song_grid.json", "score_ir.json", "ampero_patch_map.json", "live.json")
MAX_RESPONSE = 4 * 1024 * 1024
TIMEOUT = 12
_slots = BoundedSemaphore(2)
_label = TypeAdapter(Label)


class HubUnavailable(Exception):
    """Do not transport stdio errors, validation input or host paths across this boundary."""


@dataclass(frozen=True)
class Binding:
    root: Path
    slug: str = ""
    project_id: str = ""
    alias: str | None = None
    lab_id: str | None = None

    @property
    def python(self):
        return self.root / ".venv/Scripts/python.exe"


def binding_for(owner: str, scope: MusicScope) -> Binding | None:
    if os.name != "nt" or not owner or os.getenv("DOKI_MUSIC_OWNER_ID") != owner:
        return None
    root = Path(os.getenv("DOKI_MUSIC_HUB_ROOT", ""))
    if not root.is_absolute() or not re.fullmatch("[a-zA-Z]:", root.drive):
        return None
    try:
        if root.resolve(strict=True) != root or not Binding(root).python.is_file() or not (root / "song_studio_hub/mcp_server.py").is_file():
            return None
        if scope == "resources":
            return Binding(root) if os.getenv("DOKI_MUSIC_RESOURCES") == "1" else None
        slug = os.getenv("DOKI_MUSIC_SONG_SLUG", "")
        project_id = os.getenv("DOKI_MUSIC_PROJECT_ID", "")
        if not re.fullmatch(r"[\w-]{1,100}", slug) or Path(slug).is_reserved() or not project_id.strip():
            return None
        alias = _label.validate_python(os.getenv("DOKI_MUSIC_ALIAS", slug))
        lab = os.getenv("DOKI_MUSIC_LAB_ID", "")
        return Binding(root, slug, project_id, alias, lab if slug == project_id and re.fullmatch("[a-f0-9]{8}", lab) else None)
    except (ValueError, OSError, RuntimeError):
        return None


def _verify_path(path: Path, *, directory=False):
    if path.resolve(strict=True) != path or path.is_symlink() or path.is_junction():
        raise HubUnavailable
    if directory:
        if not path.is_dir():
            raise HubUnavailable
    elif not path.is_file() or path.stat().st_nlink != 1:
        raise HubUnavailable


def _fingerprints(binding: Binding, scope: MusicScope):
    root = binding.root
    _verify_path(root, directory=True)
    if scope == "resources":
        path = root
        for name in (".agent-runs", "resources", "limits.json"):
            path /= name
            if not os.path.lexists(path):
                return None
            _verify_path(path, directory=name != "limits.json")
        return path.stat().st_mtime_ns

    songs = root / "songs"
    song = songs / binding.slug
    if song.parent != songs or song.name != binding.slug:
        raise HubUnavailable
    _verify_path(songs, directory=True)
    _verify_path(song, directory=True)
    hashes = {}
    for name in FILES:
        path = song / name
        _verify_path(path)
        with path.open("rb") as stream:
            hashes[name] = (file_digest(stream, "sha256").digest(), path.stat().st_mtime_ns)
    return hashes


def _display(value):
    if not isinstance(value, str):
        raise HubUnavailable
    try:
        return _label.validate_python(value)
    except ValidationError:
        return "-"


def _items(data, name):
    items = data[name]
    if not isinstance(items, list):
        raise HubUnavailable
    return items


def _project(data, binding: Binding):
    if not binding.project_id or data["project_id"] != binding.project_id:
        raise HubUnavailable
    parts = [
        Part(part_name=_display(item["part_name"]), version=_display(item["version"]), status=item["status"],
             pending_count=len(_items(item, "pending_items")))
        for item in _items(data, "part_adoptions")
    ]
    grid = data.get("grid_summary")
    if grid:
        grid = {**grid, "sections": [{**s, "name": _display(s["name"])} for s in grid.get("sections", [])]}
    latest = data.get("latest_iteration")
    eligible = bool(binding.lab_id and binding.project_id == binding.slug and data.get("workflow") == "original"
                    and latest and latest.get("cubase_validated") is True)
    return MusicProject(
        isolated_export_available=eligible,
        alias=binding.alias, revision=data["revision"], workflow=data.get("workflow"),
        latest_iteration=latest, audio_spec=data.get("audio_spec"),
        grid_summary=grid, part_adoptions=parts,
        track_count=len(_items(data, "tracks")), asset_count=len(_items(data, "assets")),
    )


async def _rpc(proc, method, params, request_id=None):
    request = {"jsonrpc": "2.0", "method": method, "params": params}
    if request_id is not None:
        request["id"] = request_id
    proc.stdin.write(json.dumps(request).encode() + b"\n")
    await proc.stdin.drain()
    if request_id is None:
        return
    reply = json.loads(await proc.stdout.readline())
    if reply["jsonrpc"] != "2.0" or type(reply["id"]) is not int or reply["id"] != request_id or "error" in reply:
        raise HubUnavailable
    return reply["result"]


async def _call(proc, call, request_id):
    result = await _rpc(proc, "tools/call", call, request_id)
    if result["isError"] is not False:
        raise HubUnavailable
    content, = result["content"]
    if content["type"] != "text":
        raise HubUnavailable
    return json.loads(content["text"])


def _checked_export(data, project: MusicProject):
    export = IsolatedExport.model_validate(data)
    latest = project.latest_iteration
    if (not project.isolated_export_available or not latest or export.project_revision != project.revision
            or export.iteration_revision != latest.revision or export.tracks != latest.tracks or export.nominal_notes != latest.notes):
        raise HubUnavailable
    return export


@asynccontextmanager
async def _session(binding: Binding, scope: MusicScope, timeout: float):
    env = {k: os.environ[k] for k in ("SystemRoot", "WINDIR", "TEMP", "TMP", "USERPROFILE", "HOME") if k in os.environ}
    # On Windows nvidia-smi uses ProgramFiles to locate its driver library.
    if scope == "resources" and "ProgramFiles" in os.environ:
        env["ProgramFiles"] = os.environ["ProgramFiles"]
    env.update(PYTHONUTF8="1", PYTHONNOUSERSITE="1", SONG_STUDIO_HUB_ROOT=str(binding.root))
    async with asyncio.timeout(timeout):
        proc = await asyncio.create_subprocess_exec(
            str(binding.python), "-B", "-m", "song_studio_hub.mcp_server",
            cwd=binding.root, env=env, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL, limit=MAX_RESPONSE,
        )
        try:
            hello = await _rpc(proc, "initialize", {
                "protocolVersion": "2024-11-05", "capabilities": {}, "clientInfo": {"name": "Doki", "version": "1"},
            }, 1)
            if hello["serverInfo"]["name"] != "song-studio-hub" or hello["protocolVersion"] != "2024-11-05":
                raise HubUnavailable
            await _rpc(proc, "notifications/initialized", {})
            yield proc
            proc.stdin.close()
            if await proc.stdout.read(1) or await proc.wait() != 0:
                raise HubUnavailable
        finally:
            if proc.returncode is None:
                proc.stdin.close()
                # A Windows venv launcher may have a child holding the stdout pipe.
                if os.name == "nt":
                    with suppress(OSError, subprocess.SubprocessError):
                        subprocess.run(
                            [str(Path(os.environ["SystemRoot"]) / "System32/taskkill.exe"), "/PID", str(proc.pid), "/T", "/F"],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=2, creationflags=subprocess.CREATE_NO_WINDOW,
                        )
                with suppress(ProcessLookupError):
                    proc.kill()
                with suppress(TimeoutError):
                    async with asyncio.timeout(2):
                        while await proc.stdout.read(65536):
                            pass
                        await proc.wait()


async def _stdio(binding: Binding, scope: MusicScope, verify_export: bool):
    if verify_export and (scope != "project" or not re.fullmatch("[a-f0-9]{8}", binding.lab_id or "")):
        raise HubUnavailable
    if scope == "project":
        call = {"name": "hub_inspect_project", "arguments": {"song_slug": binding.slug}}
    elif scope == "resources":
        call = {"name": "hub_resource_status", "arguments": {}}
    else:
        raise HubUnavailable
    async with _session(binding, scope, TIMEOUT) as proc:
        data = await _call(proc, call, 2)
        if not verify_export:
            return data
        project = _project(data, binding)
        if not project.isolated_export_available:
            raise HubUnavailable
        export = await _call(proc, {
            "name": "hub_verify_cubase_export",
            "arguments": {"song_slug": binding.slug, "lab_id": binding.lab_id},
        }, 3)
        return _checked_export(export, project)


def _bounded_call(binding: Binding, scope: MusicScope, operation):
    if not _slots.acquire(blocking=False):
        raise HubUnavailable
    try:
        before = _fingerprints(binding, scope)
        loop_factory = asyncio.ProactorEventLoop if os.name == "nt" else None
        data = asyncio.run(operation(), loop_factory=loop_factory)
        if before != _fingerprints(binding, scope):
            raise HubUnavailable
        return data
    except Exception:
        raise HubUnavailable from None
    finally:
        _slots.release()


def _read(binding: Binding, scope: MusicScope, verify_export: bool = False):
    data = _bounded_call(binding, scope, lambda: _stdio(binding, scope, verify_export))
    try:
        if verify_export:
            return data
        if scope == "project":
            return _project(data, binding)
        return MusicResources(**{k: data[k] for k in MusicResources.model_fields if k != "captured_at"})
    except Exception:
        raise HubUnavailable from None


async def read(binding: Binding, scope: MusicScope, *, verify_export: bool = False):
    # Keep file hashing and the Windows subprocess event loop off the API loop.
    return await asyncio.to_thread(_read, binding, scope, verify_export)


async def arrange(
    binding: Binding, project: MusicProject, draft: ArrangementDraft, *,
    before_dispatch: Callable[[], Awaitable[None]], confirmation: str | None = None,
) -> HubArrangement:
    """Pin a fixed operation to the current original project and its isolated copy."""
    execute = confirmation is not None
    if (not re.fullmatch("[a-f0-9]{8}", binding.lab_id or "") or binding.project_id != binding.slug
            or not project.isolated_export_available or not project.latest_iteration
            or (execute and not re.fullmatch("[a-f0-9]{64}", confirmation))):
        raise HubUnavailable

    api_loop = asyncio.get_running_loop()

    async def operation():
        async with _session(binding, "project", 120 if execute else 20) as proc:
            data = await _call(proc, {"name": "hub_inspect_project", "arguments": {"song_slug": binding.slug}}, 2)
            current = _project(data, binding)
            if (not current.isolated_export_available or current.revision != project.revision
                    or current.latest_iteration != project.latest_iteration):
                raise HubUnavailable
            args = {
                "song_slug": binding.slug, "project_id": binding.project_id, "lab_id": binding.lab_id,
                "expected_revision": project.revision, "iteration_revision": project.latest_iteration.revision,
                "draft": draft.model_dump(),
            }
            if execute:
                args["confirmation"] = confirmation
            name = "hub_arrangement_execute" if execute else "hub_arrangement_preview"
            # Recheck after subprocess startup and inspection, on the API's DB event loop.
            await asyncio.wrap_future(asyncio.run_coroutine_threadsafe(before_dispatch(), api_loop))
            return HubArrangement.model_validate(await _call(proc, {"name": name, "arguments": args}, 3))

    return await asyncio.to_thread(_bounded_call, binding, "project", operation)
