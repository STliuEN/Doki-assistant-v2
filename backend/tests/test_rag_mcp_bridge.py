import asyncio

import pytest

from app.agent.tool_context import set_current_user_id
from app.agent.tools.rag_summary import tool as summary_module
from app.core.workbench import workbench_scope
from app.rag import mcp_bridge
from app.schemas.workbench import WorkbenchConfig

OWNER = "d9428888-122b-11e1-b85c-61cd3cbb3210"
OTHER = "d9428888-122b-11e1-b85c-61cd3cbb3211"


@pytest.fixture(autouse=True)
def enabled(monkeypatch):
    monkeypatch.setenv("DOKI_RAG_MCP_ENABLED", "true")
    monkeypatch.setenv("DOKI_RAG_MCP_PROJECT_DIR", "C:/workspace/doki-rag-mcp")
    set_current_user_id(OWNER)
    with workbench_scope(OWNER, WorkbenchConfig(doki_rag_mcp=True)):
        yield
    set_current_user_id(None)


def test_summary_uses_authenticated_owner_and_formats_hits(monkeypatch):
    calls = []

    async def search(owner_id, query, *, include_notes):
        assert include_notes
        calls.append((owner_id, query))
        return {"status": "ready", "documents": ["matched text"]}

    monkeypatch.setattr(summary_module, "search_via_doki_rag_mcp", search)
    result = asyncio.run(summary_module.rag_summary_tool.ainvoke({"query": "hello"}))
    assert calls == [(OWNER, "hello")]
    assert "matched text" in result


def test_summary_rejects_missing_or_mismatched_authenticated_owner(monkeypatch):
    async def search(*args, **kwargs):
        pytest.fail("search must not be called")

    monkeypatch.setattr(summary_module, "search_via_doki_rag_mcp", search)
    set_current_user_id(None)
    missing = asyncio.run(summary_module.rag_summary_tool.ainvoke({"query": "hello", "user_id": OWNER}))
    assert "认证上下文" in missing
    set_current_user_id(OWNER)
    mismatch = asyncio.run(summary_module.rag_summary_tool.ainvoke({"query": "hello", "user_id": OTHER}))
    assert "不匹配" in mismatch


def test_local_retrieval_is_opt_in_and_excludes_disabled_notes(monkeypatch):
    calls = []

    async def search(owner_id, query, *, include_notes):
        calls.append((owner_id, include_notes))
        return {"status": "ready", "documents": ["reference"]}

    monkeypatch.setattr(summary_module, "search_via_doki_rag_mcp", search)
    disabled = ["knowledge", "notes"]
    with workbench_scope(OWNER, WorkbenchConfig(disabled=disabled)):
        assert "停用" in asyncio.run(summary_module.rag_summary_tool.ainvoke({"query": "hello"}))
    with workbench_scope(OWNER, WorkbenchConfig(disabled=disabled, doki_rag_mcp=True)):
        assert "reference" in asyncio.run(summary_module.rag_summary_tool.ainvoke({"query": "hello"}))
        monkeypatch.delenv("DOKI_RAG_MCP_PROJECT_DIR")
        assert "停用" in asyncio.run(summary_module.rag_summary_tool.ainvoke({"query": "hello"}))
    assert calls == [(OWNER, False)]


def test_summary_returns_clear_degraded_message(monkeypatch):
    async def search(*args, **kwargs):
        return {"status": "degraded", "degraded_reason": "projection_unavailable"}

    monkeypatch.setattr(summary_module, "search_via_doki_rag_mcp", search)
    result = asyncio.run(summary_module.rag_summary_tool.ainvoke({"query": "hello"}))
    assert "projection_unavailable" in result


def test_bridge_injects_trusted_owner_in_environment_only(monkeypatch):
    monkeypatch.setenv("MYSQL_HOST", "mysql.internal")
    monkeypatch.setenv("EMBED_MODEL_TYPE", "OPENAI_COMPATIBLE")
    monkeypatch.setenv("OPENAI_COMPATIBLE_EMBED_MODEL_NAME", "other-model")
    calls = {}

    async def invoker(**kwargs):
        calls.update(kwargs)
        return {"status": "ready", "documents": []}

    asyncio.run(mcp_bridge.search_via_doki_rag_mcp(OWNER, "query", invoker=invoker))
    assert calls["environment"]["DOKI_RAG_OWNER_ID"] == OWNER
    assert calls["environment"]["MYSQL_HOST"] == "mysql.internal"
    assert not [key for key in calls["environment"] if "EMBED" in key]
    assert "user_id" not in calls["arguments"]
    assert "owner_id" not in calls["arguments"]
    assert calls["tool_name"] == "rag_search"


def test_bridge_rejects_noncanonical_owner():
    with pytest.raises(ValueError):
        asyncio.run(mcp_bridge.search_via_doki_rag_mcp("not-a-uuid", "query", invoker=lambda **kwargs: {}))
