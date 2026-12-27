from fastapi import APIRouter, Depends, Response

from app.core.success_response import success_response
from app.schemas.api import ApiResponse
from app.schemas.music import MusicAccess, MusicConsent, MusicProject, MusicResources, MusicScope
from app.services import music
from app.utils.auth_utils import get_current_auth, get_current_user_id


def no_store(response: Response):
    response.headers["Cache-Control"] = "private, no-store"


music_router = APIRouter(prefix="/api/music", tags=["music"], dependencies=[Depends(no_store)])


@music_router.get("/access", response_model=ApiResponse[MusicAccess])
async def get_music_access(owner: str = Depends(get_current_user_id)):
    return success_response(data=await music.access(owner))


@music_router.put("/access/{scope}", response_model=ApiResponse[MusicAccess])
async def grant_music_access(scope: MusicScope, consent: MusicConsent, owner: str = Depends(get_current_user_id)):
    return success_response(data=await music.set_access(owner, scope, consent.confirmation_token))


@music_router.delete("/access/{scope}", response_model=ApiResponse[MusicAccess])
async def revoke_music_access(scope: MusicScope, owner: str = Depends(get_current_user_id)):
    return success_response(data=await music.set_access(owner, scope, None))


@music_router.get("/project", response_model=ApiResponse[MusicProject])
async def get_music_project(principal: dict = Depends(get_current_auth)):
    return success_response(data=await music.snapshot(str(principal["user"].id), "project", principal["claims"]))


@music_router.get("/resources", response_model=ApiResponse[MusicResources])
async def get_music_resources(principal: dict = Depends(get_current_auth)):
    return success_response(data=await music.snapshot(str(principal["user"].id), "resources", principal["claims"]))
