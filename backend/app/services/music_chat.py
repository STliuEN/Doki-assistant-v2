"""One-use, exact-payload consent. This path never invokes the agent or writes a chat turn."""

import asyncio
import hmac
import json
import os
import secrets
from dataclasses import dataclass, field
from threading import Lock
from time import monotonic

import httpx
from fastapi import HTTPException, Request
from sqlalchemy import select

from app.auth.repository import AuthRepository
from app.db.business_owner import business_owner_filter
from app.models.chat_history import ChatSession
from app.schemas.music import MusicChatAnswer, MusicChatConfirmation, MusicChatPreview, MusicChatSelection, MusicProject
from app.schemas.workbench import WorkbenchConfig
from app.services import music, music_hub
from app.services.model_config_service import get_model_config_service
from app.utils.crypto_utils import decrypt_text
from app.utils.model_provider import normalize_openai_base_url

_TTL = 120


@dataclass(frozen=True)
class _Target:
    provider: str
    name: str
    url: httpx.URL
    key: str = field(repr=False)

    @property
    def origin(self):
        return f"{self.url.scheme}://{self.url.netloc.decode('ascii')}"


@dataclass(frozen=True)
class _Access:
    approval: str
    binding: music_hub.Binding
    target: _Target


@dataclass(frozen=True)
class _Permit:
    expires: float
    login: bytes
    identity: bytes
    payload: bytes


# Single-process connector. Keep only digests, never provider credentials, prompts or answers.
_pending: dict[str, _Permit] = {}
_lock = Lock()


def _digest(*parts):
    return hmac.digest(music._BOOT_KEY, json.dumps(parts).encode(), "sha256")


def _target(config) -> _Target:
    # Match create_chat_model_from_config defaults, rejecting ambiguous destinations.
    if config is None or config.model_type == "default":
        provider = os.getenv("LLM_TYPE", "ALIYUN").strip().lower()
        if provider == "ollama":
            name = os.getenv("OLLAMA_MODEL_NAME", os.getenv("OLLAMA_CHAT_MODEL_NAME", "qwen3:7b"))
            base, key = os.getenv("OLLAMA_BASE_URL"), ""
        elif provider == "openai_compatible":
            name = os.getenv("OPENAI_COMPATIBLE_MODEL_NAME", os.getenv("CHAT_MODEL_NAME", "local-model"))
            base = os.getenv("OPENAI_COMPATIBLE_BASE_URL", "http://127.0.0.1:8088/v1")
            key = os.getenv("OPENAI_COMPATIBLE_API_KEY", "")
        elif provider == "aliyun":
            name = os.getenv("ALIYUN_MODEL_NAME", os.getenv("CHAT_MODEL_NAME", "qwen3-max"))
            base = "https://dashscope.aliyuncs.com/api/v1"
            key = os.getenv("ALIYUN_ACCESS_KEY_SECRET", "")
            for variable in ("ALIYUN_BASE_URL", "DASHSCOPE_HTTP_BASE_URL"):
                if (os.getenv(variable) or base).rstrip("/") != base:
                    raise ValueError
            if not key or os.getenv("DASHSCOPE_API_VERSION", "v1") != "v1":
                raise ValueError
        else:
            raise ValueError
    else:
        provider, name, base = config.model_type, config.model_name, config.base_url
        if provider not in ("ollama", "openai_compatible"):
            raise ValueError
        key = decrypt_text(config.api_key_encrypted, strict=True) if provider == "openai_compatible" else ""
    if not name.strip() or not name.isprintable() or len(name) > 200:
        raise ValueError
    if provider == "ollama":
        endpoint = (base or "http://localhost:11434").rstrip("/") + "/api/chat"
    elif provider == "openai_compatible":
        endpoint = normalize_openai_base_url(base) + "/chat/completions"
    else:
        endpoint = base + "/services/aigc/text-generation/generation"
    url = httpx.URL(endpoint)
    if url.scheme not in ("http", "https") or not url.host or url.userinfo or url.query or url.fragment:
        raise ValueError
    return _Target(provider, name, url, key)


async def _access(owner, claims, selection, *, action=None):
    async with music.AsyncSessionLocal.begin() as db:
        row = await music._lock(db, owner)
        user = await AuthRepository(db).validate_access_claims(claims)
        permission, binding = music._permission(row, owner, "project")
        if user.id != owner or not permission.granted:
            raise HTTPException(403, "Project permission required")
        policy = WorkbenchConfig.model_validate(row.settings)
        if not policy.enabled("chat") or policy.confirmation != "confirm":
            raise HTTPException(403, "Music sharing disabled")
        if selection.purpose == "arrangement":
            from app.services.music_arrangement import available

            if not available(binding):
                raise HTTPException(403, "Arrangement disabled")
        if selection.session_id is not None:
            session = await db.scalar(select(ChatSession.id).where(
                ChatSession.id == selection.session_id, business_owner_filter(ChatSession, owner)
            ))
            if session is None:
                raise HTTPException(403, "Chat unavailable")
        config = None
        if selection.model_config_id != "system-default":
            config = await get_model_config_service().get_config(db, owner, selection.model_config_id)
            if config is None or not config.is_active:
                raise HTTPException(403, "Model unavailable")
        try:
            target = _target(config)
        except (ValueError, httpx.InvalidURL, RuntimeError):
            raise HTTPException(409, "Model destination unavailable") from None
        if action:
            music._audit(db, owner, "project", action, "ok")
        return _Access(row.music_access["project"]["approval"], binding, target)


def _prompt(project: MusicProject, selection: MusicChatSelection):
    if project.revision != selection.revision:
        raise HTTPException(409, "Project changed")
    zh = selection.language == "zh"
    parts = project.part_adoptions
    confirmed = sum(part.status == "confirmed" for part in parts)
    pending = sum(part.pending_count for part in parts)
    summary = (
        f"工程版本 {project.revision}，登记轨道 {project.track_count}，已确认声部 {confirmed}/{len(parts)}，待办 {pending}。"
        if zh else
        f"Project revision {project.revision}, tracks {project.track_count}, confirmed parts {confirmed}/{len(parts)}, pending {pending}."
    )
    take = project.latest_iteration
    if take:
        summary += (
            f"\n最近制作版本 {take.revision}，小节 {take.start_bar}–{take.end_bar}，轨道 {take.tracks}，音符总数 {take.notes}。"
            if zh else
            f"\nLatest production revision {take.revision}, bars {take.start_bar}–{take.end_bar}, tracks {take.tracks}, total notes {take.notes}."
        )
    if selection.purpose == "analysis":
        return summary + (
            "\n仅根据上述统计用中文简述进度，列出两条复核建议。请用纯文本，不推测曲名或实际听感。"
            if zh else "\nBased only on these counts, summarize progress and suggest two checks in plain English. Do not infer a title or sound."
        )
    if not take or not project.isolated_export_available:
        raise HTTPException(409, "Isolated production required")
    preset = selection.preset
    if preset:
        if preset.track > take.tracks or preset.start_bar < take.start_bar or preset.end_bar > take.end_bar:
            raise HTTPException(422, "Preset outside the authorized take")
        values = json.dumps(preset.model_dump(), separators=(",", ":"))
        summary += ("\n严格使用以下四项，仅选择 amount。" if zh else "\nUse these exact values. Choose only amount. ") + values
    return summary + (
        "\n仅建议一个隔离编曲草案，只返回 JSON 对象，严格包含以下五个字段。"
        "track 为最近制作的轨道序号（从 1 开始），start_bar 和 end_bar 位于最近制作范围内，含首尾最多 16 小节。"
        "operation 与 amount 可选 velocity（力度 ±1–24）、transpose（非鼓半音 ±1–12）、"
        "echo（延迟 240/480/720/960 ticks）或 pulse（间隔 240/480/960 ticks）。除 operation 外均为整数。"
        if zh else
        "\nSuggest one isolated arrangement. Return only JSON with exactly five fields. "
        "Use a 1-based track in the latest production, start_bar and end_bar within its range (at most 16 bars inclusive). "
        "Choose operation and amount from velocity (±1–24), transpose (±1–12 semitones, no drums), "
        "echo (240/480/720/960 ticks) or pulse (240/480/960 ticks). All except operation must be integers."
    )


def _payload(access, prompt):
    target = access.target
    return _digest(access.approval, target.provider, target.name, str(target.url), target.key, prompt)


async def _prepare(owner, claims, selection, *, previewing):
    access = await _access(owner, claims, selection)
    try:
        project = await music_hub.read(access.binding, "project", verify_export=False)
    except music_hub.HubUnavailable:
        raise HTTPException(502, "Music snapshot unavailable") from None
    prompt = _prompt(project, selection)
    # No database transaction spans Hub or provider I/O.
    if access != await _access(owner, claims, selection, action="preview" if previewing else None):
        raise HTTPException(409, "Music selection changed")
    return access, project, prompt


async def preview(owner: str, claims: dict, selection: MusicChatSelection):
    access, _, prompt = await _prepare(owner, claims, selection, previewing=True)
    now = monotonic()
    token = secrets.token_hex(32)
    login = _digest(owner, claims["sid"])
    identity = _digest(owner, claims["sid"], selection.model_dump())
    with _lock:
        for old, permit in list(_pending.items()):
            if permit.expires <= now or permit.login == login:
                del _pending[old]
        if len(_pending) >= 256:
            raise HTTPException(429, "Too many pending previews")
        _pending[token] = _Permit(now + _TTL, login, identity, _payload(access, prompt))
    target = access.target
    return MusicChatPreview(token=token, expires_in=_TTL, model_name=target.name, provider=target.provider,
                            origin=target.origin, prompt=prompt)


async def _send(target: _Target, prompt: str):
    # Bypass LangChain callbacks, traces, tools, provider fallbacks and retries.
    messages = [{"role": "user", "content": prompt}]
    body = {"model": target.name, "messages": messages, "stream": False}
    if target.provider == "aliyun":
        body = {"model": target.name, "input": {"messages": messages}, "parameters": {"result_format": "message"}}
    headers = {"Authorization": "Bearer " + target.key} if target.key else {}
    async with httpx.AsyncClient(timeout=45, trust_env=False, follow_redirects=False) as client:
        async with client.stream("POST", target.url, headers=headers, json=body) as response:
            response.raise_for_status()
            buffer = bytearray()
            async for chunk in response.aiter_bytes():
                if len(buffer) + len(chunk) > 512 * 1024:
                    raise ValueError
                buffer.extend(chunk)
            data = json.loads(buffer)
    if target.provider == "aliyun":
        data = data["output"]
    message = data["message"] if target.provider == "ollama" else data["choices"][0]["message"]
    text = message["content"]
    if message.get("tool_calls") or not isinstance(text, str) or not text.strip() or len(text) > 8192:
        raise ValueError
    return text


def _draft(pairs):
    # Reject duplicate keys before strict schema validation in issue_arrangement.
    if len(pairs) != len(dict(pairs)):
        raise ValueError
    return dict(pairs)


async def confirm(owner: str, claims: dict, consent: MusicChatConfirmation, request: Request):
    # Consume before the first await. Even failures and concurrent submissions need a new preview.
    selection = MusicChatSelection.model_validate(consent.model_dump(exclude={"token", "confirm"}))
    identity = _digest(owner, claims["sid"], selection.model_dump())
    with _lock:
        permit = _pending.pop(consent.token, None)
    if not permit or permit.expires <= monotonic() or permit.identity != identity:
        raise HTTPException(409, "Preview expired")
    access, project, prompt = await _prepare(owner, claims, selection, previewing=False)
    if permit.payload != _payload(access, prompt) or await request.is_disconnected() or permit.expires <= monotonic():
        raise HTTPException(409, "Preview changed")
    try:
        text = await asyncio.wait_for(_send(access.target, prompt), timeout=50)
    except (TimeoutError, httpx.HTTPError, ValueError, IndexError, KeyError, TypeError, AttributeError, RecursionError):
        raise HTTPException(502, "Model response unavailable") from None
    if await request.is_disconnected() or access != await _access(owner, claims, consent, action=consent.purpose):
        raise HTTPException(409, "Music selection changed")
    if consent.purpose == "analysis":
        return MusicChatAnswer(text=text)

    from app.services.music_arrangement import issue_arrangement

    try:
        draft = json.loads(text, object_pairs_hook=_draft)
        if not isinstance(draft, dict):
            raise ValueError
        result = await issue_arrangement(owner, claims, project, draft, access.approval, selection=selection, payload=permit.payload)
    except (ValueError, RecursionError):
        raise HTTPException(502, "Invalid arrangement draft") from None
    return MusicChatAnswer(arrangement=result)
