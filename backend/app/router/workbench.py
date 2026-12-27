from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.success_response import success_response
from app.core.workbench import read_workbench, require_enabled, workbench_scope
from app.db.db_config import AsyncSessionLocal, get_db
from app.schemas.api import ApiResponse
from app.schemas.workbench import ModuleId, WorkbenchConfig, WorkbenchResponse
from app.services.workbench import describe, save_workbench
from app.utils.auth_utils import get_current_user_id

workbench_router = APIRouter(prefix="/api/workbench", tags=["workbench"])


async def request_workbench(owner: str = Depends(get_current_user_id)):
    # Release the read transaction before any streaming or tool execution.
    async with AsyncSessionLocal() as db:
        config = await read_workbench(db, owner)
    with workbench_scope(owner, config):
        yield config


def module_guard(module: ModuleId):
    async def check(_config: WorkbenchConfig = Depends(request_workbench)):
        require_enabled(module)
    return Depends(check)


@workbench_router.get("", response_model=ApiResponse[WorkbenchResponse])
async def get_workbench(config: WorkbenchConfig = Depends(request_workbench)):
    return success_response(data=describe(config))


@workbench_router.put("", response_model=ApiResponse[WorkbenchResponse])
async def put_workbench(
    config: WorkbenchConfig, owner: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    return success_response(data=await save_workbench(db, owner, config))
