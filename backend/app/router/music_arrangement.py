from fastapi import APIRouter, Depends, HTTPException, Request

from app.core.success_response import success_response
from app.router.music import no_store
from app.schemas.api import ApiResponse
from app.schemas.music_arrangement import ArrangementExecution, ArrangementResult
from app.services import music_arrangement
from app.utils.auth_utils import get_current_auth

arrangement_router = APIRouter(prefix="/api/music/arrangement", tags=["music"], dependencies=[Depends(no_store)])


@arrangement_router.post("/execute", response_model=ApiResponse[ArrangementResult])
async def execute_arrangement(request: Request, consent: ArrangementExecution, principal: dict = Depends(get_current_auth)):
    if request.query_params:
        raise HTTPException(400, "No parameters accepted")
    return success_response(data=await music_arrangement.execute(str(principal["user"].id), principal["claims"], consent))
