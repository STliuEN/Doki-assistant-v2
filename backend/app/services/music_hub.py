"""Local-only Song Studio Hub reader. No user-selected commands or general MCP registry."""

import asyncio
import json
import os
import re
import subprocess
from contextlib import suppress
from dataclasses import dataclass
from hashlib import file_digest
from pathlib import Path
from threading import BoundedSemaphore

from pydantic import TypeAdapter, ValidationError

from app.schemas.music import Label, MusicProject, MusicResources, MusicScope, Part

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
        return Binding(root, slug, project_id, alias)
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
    return MusicProject(
        alias=binding.alias, revision=data["revision"], workflow=data.get("workflow"),
        latest_iteration=data.get("latest_iteration"), audio_spec=data.get("audio_spec"),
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


async def _stdio(binding: Binding, scope: MusicScope):
    if scope == "project":
        call = {"name": "hub_inspect_project", "arguments": {"song_slug": binding.slug}}
    elif scope == "resources":
        call = {"name": "hub_resource_status", "arguments": {}}
    else:
        raise HubUnavailable
    env = {k: os.environ[k] for k in ("SystemRoot", "WINDIR", "TEMP", "TMP", "USERPROFILE", "HOME") if k in os.environ}
    # On Windows nvidia-smi uses ProgramFiles to locate its driver library.
    if scope == "resources" and "ProgramFiles" in os.environ:
        env["ProgramFiles"] = os.environ["ProgramFiles"]
    env.update(PYTHONUTF8="1", PYTHONNOUSERSITE="1", SONG_STUDIO_HUB_ROOT=str(binding.root))
    async with asyncio.timeout(TIMEOUT):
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
            result = await _rpc(proc, "tools/call", call, 2)
            if result["isError"] is not False:
                raise HubUnavailable
            content, = result["content"]
            if content["type"] != "text":
                raise HubUnavailable
            proc.stdin.close()
            if await proc.stdout.read(1) or await proc.wait() != 0:
                raise HubUnavailable
            return json.loads(content["text"])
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


def _read(binding: Binding, scope: MusicScope):
    if not _slots.acquire(blocking=False):
        raise HubUnavailable
    try:
        before = _fingerprints(binding, scope)
        loop_factory = asyncio.ProactorEventLoop if os.name == "nt" else None
        data = asyncio.run(_stdio(binding, scope), loop_factory=loop_factory)
        if before != _fingerprints(binding, scope):
            raise HubUnavailable
        if scope == "project":
            return _project(data, binding)
        return MusicResources(**{k: data[k] for k in MusicResources.model_fields if k != "captured_at"})
    except Exception:
        raise HubUnavailable from None
    finally:
        _slots.release()


async def read(binding: Binding, scope: MusicScope):
    # Keep file hashing and the Windows subprocess event loop off the API loop.
    return await asyncio.to_thread(_read, binding, scope)
