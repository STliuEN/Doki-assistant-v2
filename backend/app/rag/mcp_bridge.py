import inspect
import json
import os
import re
from collections.abc import Awaitable, Callable
from typing import Any
from uuid import UUID

_UUID_PATTERN = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$")


def doki_rag_mcp_enabled() -> bool:
    enabled = os.getenv("DOKI_RAG_MCP_ENABLED", "false").strip().lower() in {"1", "true", "yes", "on"}
    return enabled and bool(os.getenv("DOKI_RAG_MCP_PROJECT_DIR", "").strip())


def _child_environment(owner_id: str) -> dict[str, str]:
    # doki-rag-mcp reads the query embedding identity from the generation records in MySQL,
    # so only database, Chroma, and owner settings are passed to it.
    environment = {key: value for key, value in os.environ.items() if key.startswith("MYSQL_")}
    chroma_path = os.getenv("DOKI_CHROMA_PERSIST_DIRECTORY") or os.getenv("E5_CHROMA_PERSIST_DIRECTORY")
    if chroma_path:
        environment["DOKI_CHROMA_PERSIST_DIRECTORY"] = chroma_path
    environment["DOKI_RAG_OWNER_ID"] = owner_id
    return environment


async def _stdio_search(owner_id: str, query: str, arguments: dict[str, Any]) -> dict[str, Any]:
    from mcp import ClientSession, StdioServerParameters
    from mcp.client.stdio import stdio_client

    project_dir = os.getenv("DOKI_RAG_MCP_PROJECT_DIR", "").strip()
    if not project_dir:
        raise RuntimeError("DOKI_RAG_MCP_PROJECT_DIR is required")
    params = StdioServerParameters(
        command="uv",
        args=["run", "--project", project_dir, "--frozen", "doki-rag-mcp"],
        env=_child_environment(owner_id),
    )
    async with stdio_client(params) as (read_stream, write_stream):
        async with ClientSession(read_stream, write_stream) as session:
            await session.initialize()
            result = await session.call_tool("rag_search", arguments)
    structured = getattr(result, "structuredContent", None)
    if isinstance(structured, dict):
        return structured
    for item in getattr(result, "content", None) or []:
        text = getattr(item, "text", None)
        if text:
            parsed = json.loads(text)
            if isinstance(parsed, dict):
                return parsed
    raise ValueError("rag_search returned no JSON object")


async def search_via_doki_rag_mcp(
    owner_id: str,
    query: str,
    *,
    top_k: int = 6,
    include_notes: bool = True,
    use_bm25: bool = True,
    invoker: Callable[..., Awaitable[dict[str, Any]]] | None = None,
) -> dict[str, Any]:
    if not isinstance(owner_id, str) or not _UUID_PATTERN.fullmatch(owner_id) or str(UUID(owner_id)) != owner_id:
        raise ValueError("owner_id must be a canonical authenticated UUID")
    if not isinstance(query, str) or not query.strip():
        raise ValueError("query must not be empty")
    if not 1 <= top_k <= 50:
        raise ValueError("top_k must be between 1 and 50")
    arguments = {"query": query, "top_k": top_k, "include_notes": include_notes, "use_bm25": use_bm25}
    environment = _child_environment(owner_id)
    if invoker is not None:
        result = invoker(environment=environment, tool_name="rag_search", arguments=arguments)
        return await result if inspect.isawaitable(result) else result
    return await _stdio_search(owner_id, query, arguments)
