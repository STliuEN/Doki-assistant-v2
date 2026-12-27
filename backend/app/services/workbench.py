"""Built-in capabilities only. A preference never grants an administrative permission."""

from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import select

from app.core.workbench import read_workbench
from app.models.identity_domain import User, UserWorkbench
from app.rag.mcp_bridge import doki_rag_mcp_enabled
from app.schemas.workbench import MEMORY_TOOLS, NOTE_JOBS, NOTE_TOOLS, PROJECTION_JOBS, ModuleDefinition, WorkbenchConfig, WorkbenchResponse
from app.services.model_config_service import get_model_config_service
from app.services.translation_workflow import TRANSLATION

MODULES = (
    ModuleDefinition(id="chat", route="/chat", dependencies=("model",), execution="stream"),
    TRANSLATION,
    ModuleDefinition(id="sessions", route="/sessions", dependencies=("chat",)),
    ModuleDefinition(id="skills", route="/skills", scope="admin-managed"),
    ModuleDefinition(id="tools", route="/tools", scope="admin-managed", tools=("current_time", "user_info")),
    ModuleDefinition(id="memory", route="/memory", tools=MEMORY_TOOLS),
    ModuleDefinition(id="notes", route="/notes", tools=NOTE_TOOLS, jobs=NOTE_JOBS),
    ModuleDefinition(id="knowledge", route="/knowledge", dependencies=("embedding", "chroma"),
                     execution="worker", tools=("rag_summary",),
                     jobs=PROJECTION_JOBS),
    ModuleDefinition(id="music", route="/music"),
)


def describe(config: WorkbenchConfig) -> WorkbenchResponse:
    return WorkbenchResponse(config=config, modules=list(MODULES), local_connector_available=doki_rag_mcp_enabled())


async def save_workbench(db, owner: str, config: WorkbenchConfig) -> WorkbenchResponse:
    # Serialize concurrent first saves, including when there is no settings row yet.
    if await db.scalar(select(User.id).where(User.id == owner).with_for_update()) is None:
        raise HTTPException(404, "User not found")
    if config.default_model_id:
        model = await get_model_config_service().get_config(db, owner, config.default_model_id)
        if model is None or not model.is_active:
            raise HTTPException(404, "Active model config not found")
    row = await db.get(UserWorkbench, owner, with_for_update=True)
    if row is None:
        row = UserWorkbench(user_id=owner)
        db.add(row)
    if not config.enabled("music"):
        row.music_access = None
    elif not row.music_access:
        row.music_access = {"epoch": uuid4().hex}
    row.settings = config.model_dump(mode="json")
    await db.flush()
    return describe(await read_workbench(db, owner))
