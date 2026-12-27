from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rate_limit import rate_limit
from app.db.db_config import get_db
from app.schemas.sse import SSE_OPENAPI_RESPONSE
from app.schemas.translate import DialogueTranslateRequest
from app.services.translation_workflow import dispatch_translation
from app.utils.auth_utils import get_current_user_id

translate_router = APIRouter(prefix="/api/translate", tags=["translate"])


@translate_router.post(
    "/dialogue/stream",
    response_class=StreamingResponse,
    responses=SSE_OPENAPI_RESPONSE,
)
async def dialogue_translate_stream(
    request: DialogueTranslateRequest,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
    _: None = Depends(rate_limit(limit=20, window=60)),
):
    return StreamingResponse(
        await dispatch_translation(db, user_id, request),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "Connection": "keep-alive"},
    )
