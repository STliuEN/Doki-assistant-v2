"""Generic thin MCP server for controlling a local OpenAI-compatible model gateway.

Connects via ``LOCAL_MODEL_GATEWAY_URL`` (default ``http://127.0.0.1:8088``) and
exposes standardized lifecycle & inference tools without hardcoding any specific
model runtime into Doki-Assistant.
"""

from __future__ import annotations

import base64
import json
import mimetypes
import os
from pathlib import Path
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.request import ProxyHandler, Request, build_opener

from mcp.server.fastmcp import FastMCP
from mcp.types import ToolAnnotations

mcp = FastMCP("Doki Local Model Gateway")

DEFAULT_GATEWAY_URL = "http://127.0.0.1:8088"
USER_AGENT = "Doki-Assistant-MCP/1.0"
MAX_IMAGE_BYTES = 15 * 1024 * 1024


def _gateway_base_url() -> str:
    return (os.getenv("LOCAL_MODEL_GATEWAY_URL") or DEFAULT_GATEWAY_URL).strip().rstrip("/")


def _request_json(
    method: str,
    path: str,
    payload: dict[str, Any] | None = None,
    timeout: float = 90.0,
) -> dict[str, Any]:
    url = f"{_gateway_base_url()}{path}"
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {
        "Accept": "application/json",
        "User-Agent": USER_AGENT,
    }
    if data is not None:
        headers["Content-Type"] = "application/json"

    # Always bypass system proxy for local gateway requests.
    opener = build_opener(ProxyHandler({}))
    request = Request(url, data=data, headers=headers, method=method)
    try:
        with opener.open(request, timeout=timeout) as response:
            raw = response.read().decode("utf-8", errors="replace")
            return json.loads(raw) if raw.strip() else {}
    except HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")[:500]
        raise RuntimeError(f"Local model gateway returned HTTP {exc.code}: {detail}") from exc
    except URLError as exc:
        raise RuntimeError(f"Local model gateway unreachable ({url}): {exc.reason}") from exc
    except TimeoutError as exc:
        raise RuntimeError(f"Local model gateway timed out after {timeout}s") from exc


def _encode_image_data_url(image_path: str) -> str:
    target = Path(image_path).expanduser().resolve()
    if not target.is_file():
        raise ValueError(f"Image file not found: {image_path}")
    size = target.stat().st_size
    if size > MAX_IMAGE_BYTES:
        raise ValueError(f"Image exceeds max size ({MAX_IMAGE_BYTES} bytes): {size}")
    mime_type, _ = mimetypes.guess_type(str(target))
    mime = mime_type or "image/png"
    b64 = base64.b64encode(target.read_bytes()).decode("ascii")
    return f"data:{mime};base64,{b64}"


@mcp.tool(
    name="local_model_status",
    description="Query status of the local model gateway (running state, mode, idle remaining seconds, VRAM).",
    annotations=ToolAnnotations(readOnlyHint=True, destructiveHint=False, idempotentHint=True),
)
def local_model_status() -> dict[str, Any]:
    return _request_json("GET", "/admin/status", timeout=10.0)


@mcp.tool(
    name="wake_local_model",
    description="Wake up the local model server on demand and wait until its health endpoint is ready.",
    annotations=ToolAnnotations(readOnlyHint=False, destructiveHint=False, idempotentHint=True),
)
def wake_local_model(vision: bool = False, idle_timeout_sec: int = 300) -> dict[str, Any]:
    return _request_json(
        "POST",
        "/admin/wake",
        payload={"vision": bool(vision), "idle_timeout_sec": max(30, int(idle_timeout_sec))},
        timeout=90.0,
    )


@mcp.tool(
    name="sleep_local_model",
    description="Immediately stop the local model server to release GPU VRAM.",
    annotations=ToolAnnotations(readOnlyHint=False, destructiveHint=False, idempotentHint=True),
)
def sleep_local_model() -> dict[str, Any]:
    return _request_json("POST", "/admin/sleep", payload={}, timeout=30.0)


@mcp.tool(
    name="ask_local_model",
    description="Send a text or image-understanding prompt to the local model gateway (supports optional auto-wake).",
    annotations=ToolAnnotations(readOnlyHint=False, destructiveHint=False, idempotentHint=False),
)
def ask_local_model(
    prompt: str,
    image_path: str | None = None,
    auto_wake: bool = True,
    model: str | None = None,
) -> dict[str, Any]:
    clean_prompt = (prompt or "").strip()
    if not clean_prompt:
        raise ValueError("prompt must not be empty")

    if not auto_wake:
        status_info = _request_json("GET", "/admin/status", timeout=10.0)
        if not status_info.get("running"):
            raise RuntimeError("Local model is currently asleep and auto_wake=False.")

    if image_path:
        data_url = _encode_image_data_url(image_path)
        user_content: Any = [
            {"type": "text", "text": clean_prompt},
            {"type": "image_url", "image_url": {"url": data_url}},
        ]
    else:
        user_content = clean_prompt

    payload: dict[str, Any] = {
        "model": model or os.getenv("OPENAI_COMPATIBLE_MODEL_NAME", "local-model"),
        "messages": [{"role": "user", "content": user_content}],
        "stream": False,
    }
    response = _request_json("POST", "/v1/chat/completions", payload=payload, timeout=120.0)
    choice = (response.get("choices") or [{}])[0]
    message = choice.get("message") or {}
    return {
        "model": response.get("model") or payload["model"],
        "content": message.get("content") or "",
        "usage": response.get("usage") or {},
    }


if __name__ == "__main__":
    mcp.run()
