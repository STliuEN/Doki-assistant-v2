"""A request-local policy shared by SSE, Agent tools and SQL write hooks."""

import os
from contextlib import asynccontextmanager, contextmanager
from contextvars import ContextVar

from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.identity_domain import UserWorkbench
from app.schemas.workbench import ModuleId, WorkbenchConfig

_scope: ContextVar[tuple[str, WorkbenchConfig] | None] = ContextVar("workbench", default=None)


def current_workbench() -> WorkbenchConfig:
    scope = _scope.get()
    return scope[1] if scope else WorkbenchConfig()


def current_owner() -> str | None:
    scope = _scope.get()
    return scope[0] if scope else None


@contextmanager
def workbench_scope(owner: str, config: WorkbenchConfig):
    token = _scope.set((owner, config))
    try:
        yield
    finally:
        _scope.reset(token)


async def read_workbench(db, owner: str, *, lock: bool = False) -> WorkbenchConfig:
    if lock:
        row = await db.get(UserWorkbench, owner, with_for_update=True, populate_existing=True)
    else:
        row = await db.get(UserWorkbench, owner)
    if row:
        return WorkbenchConfig.model_validate(row.settings)
    # Only new profiles inherit the image default. Keep saved preferences intact.
    return WorkbenchConfig(disabled=["knowledge", "music"]) if os.getenv("DOKI_PROFILE") == "core" else WorkbenchConfig()


@asynccontextmanager
async def command_workbench(db, owner: str):
    """Use the request policy, or load one for a direct command with a SQL session."""
    bound = current_owner()
    if bound is not None and bound != owner:
        raise HTTPException(403, "Workbench owner mismatch")
    if bound is None and isinstance(db, AsyncSession):
        with workbench_scope(owner, await read_workbench(db, owner)):
            yield current_workbench()
    else:
        yield current_workbench()


def require_enabled(module: ModuleId) -> None:
    if not current_workbench().enabled(module):
        raise HTTPException(403, f"Module disabled: {module}")


def needs_confirmation(tool) -> bool:
    # Keep the declared flag intact for pending-action digest comparisons.
    return tool.requires_confirmation or tool.risk_level == "high"


def allows_tool(tool) -> bool:
    return current_workbench().permits(
        tool.id, source=tool.source, confirmation=needs_confirmation(tool),
    )
