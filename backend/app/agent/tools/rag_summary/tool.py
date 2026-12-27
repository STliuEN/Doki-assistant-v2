import os

from langchain_core.tools import tool

from app.agent.tool_context import (
    get_current_user_id_from_context,
    get_rag_retrieval_settings_from_context,
    get_thinking_callback_from_context,
)
from app.core.workbench import current_workbench
from app.rag.mcp_bridge import search_via_doki_rag_mcp
from app.rag.rag_service import RagService

E5_RAG_ENABLED = os.getenv("E5_RAG_ENABLED", "false").strip().lower() in {"1", "true", "yes", "on"}
E8_ENABLED = os.getenv("E8_ENABLED", "false").strip().lower() in {"1", "true", "yes", "on"}


@tool("rag_summary_tools")
async def rag_summary_tool(query: str, user_id: str = None) -> str:
    """RAG 摘要工具"""
    authenticated_user_id = get_current_user_id_from_context()
    config = current_workbench()
    if not config.permits("rag_summary"):
        return "工作台已停用检索工具。"
    if config.local_retrieval:
        if not authenticated_user_id:
            return "错误: 缺少有效的认证上下文，请重新登录"
        if user_id and user_id != authenticated_user_id:
            return "错误: user_id 与当前认证用户不匹配"
        try:
            result = await search_via_doki_rag_mcp(authenticated_user_id, query, include_notes=config.enabled("notes"))
        except Exception:
            return "检索服务暂不可用，请稍后重试。"
        if result.get("status") == "degraded":
            return f"检索服务暂不可用（{result.get('degraded_reason') or '检索服务暂不可用'}）。"
        documents = result.get("documents") or result.get("hits") or []
        formatted = []
        for index, item in enumerate(documents, 1):
            if isinstance(item, str):
                text = item
            elif isinstance(item, dict):
                text = item.get("text") or item.get("content") or item.get("document") or ""
            else:
                text = ""
            if text:
                formatted.append(f"{index}. {text}")
        return "\n\n".join(formatted) if formatted else "抱歉，我没有找到相关的信息。"
    if user_id and authenticated_user_id and user_id != authenticated_user_id:
        return "错误: user_id 与当前认证用户不匹配"
    effective_user_id = authenticated_user_id if E5_RAG_ENABLED else authenticated_user_id or user_id
    if not effective_user_id:
        return "错误: 缺少有效的认证上下文，请重新登录"

    if E5_RAG_ENABLED or E8_ENABLED:
        from app.db.db_config import AsyncSessionLocal
        from app.rag.projection.query import query_user

        async with AsyncSessionLocal() as db:
            result = await query_user(db, effective_user_id, query)
        return "\n\n".join(result.documents) if result.documents else "抱歉，我没有找到相关的信息。"

    thinking_callback = get_thinking_callback_from_context()
    retrieval_settings = get_rag_retrieval_settings_from_context()
    result = await RagService(
        effective_user_id,
        thinking_callback=thinking_callback,
        retrieval_settings=retrieval_settings,
    ).get_documents_and_summary(query)
    documents = result.get("documents", [])
    summary = result.get("summary", "")

    formatted_result = f"摘要: {summary}\n\n"
    formatted_result += "检索到的文档列表（已重排序）:\n"
    for i, doc in enumerate(documents, 1):
        formatted_result += f"{i}. {doc}\n"

    return formatted_result


def get_tool():
    return rag_summary_tool
