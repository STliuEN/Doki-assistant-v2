from __future__ import annotations

from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Cookie, Depends, Query, Request, Response
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import BaseModel, ConfigDict, Field

from app.auth.repository import AuthRepository
from app.auth.tokens import REFRESH_COOKIE_NAME
from app.core.success_response import success_response
from app.schemas.api import ApiResponse
from app.services import user_service
from app.utils.auth_utils import get_current_auth, require_security_admin, security

user_router = APIRouter(tags=["user"], prefix="/api/user")


class RegisterPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    username: str = Field(min_length=1, max_length=150)
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=8, max_length=1024)
    confirm_password: str = Field(min_length=8, max_length=1024)
    telephone: str | None = Field(default=None, max_length=32)
    gender: str | None = Field(default=None, max_length=32)
    bio: str | None = Field(default=None, max_length=4096)


class LoginPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    username: str | None = Field(default=None, min_length=1, max_length=254)
    email: str | None = Field(default=None, min_length=3, max_length=254)
    identifier: str | None = Field(default=None, min_length=1, max_length=254)
    password: str = Field(min_length=1, max_length=1024)


class PasswordPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    old_password: str = Field(min_length=1, max_length=1024)
    new_password: str = Field(min_length=8, max_length=1024)
    confirm_password: str = Field(min_length=8, max_length=1024)


class ProfilePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    username: str | None = Field(default=None, min_length=1, max_length=150)
    telephone: str | None = Field(default=None, max_length=32)
    gender: str | None = Field(default=None, max_length=32)
    bio: str | None = Field(default=None, max_length=4096)
    avatar: str | None = Field(default=None, max_length=1024)


class GrantPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    target_type: str = Field(min_length=1, max_length=64)
    target_id: str = Field(min_length=1, max_length=255)
    grant: dict[str, object]
    reason: str = Field(min_length=1, max_length=4096)
    policy_revision: int = Field(default=1, ge=1)
    subject_revision: int = Field(default=1, ge=1)
    effective_at: datetime | None = None
    expires_at: datetime | None = None


class GrantDecisionPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: str = Field(default="", max_length=4096)
    expected_policy_revision: int = Field(ge=1)
    expected_subject_revision: int = Field(ge=1)
    expected_content_digest: str = Field(pattern=r"^[0-9a-f]{64}$")


def _correlation_id(request: Request) -> str:
    return user_service._correlation_id(request)


@user_router.post("/register", response_model=ApiResponse[object])
async def register(payload: RegisterPayload, request: Request, response: Response):
    return await user_service.register(payload, request, response)


@user_router.post("/login", response_model=ApiResponse[object])
async def login(payload: LoginPayload, request: Request, response: Response):
    return await user_service.login(payload, request, response)


@user_router.post("/refresh-token", response_model=ApiResponse[object])
async def refresh_token(request: Request, response: Response, doki_refresh: str | None = Cookie(default=None, alias=REFRESH_COOKIE_NAME)):
    return await user_service.refresh_token(request, response, doki_refresh)


@user_router.post("/logout", response_model=ApiResponse[object])
async def logout(
    request: Request,
    response: Response,
    credentials: HTTPAuthorizationCredentials | None = Depends(security),
    doki_refresh: str | None = Cookie(default=None, alias=REFRESH_COOKIE_NAME),
):
    return await user_service.logout(request, response, credentials, doki_refresh)


@user_router.get("/detail", response_model=ApiResponse[object])
async def get_user_info(request: Request, principal: dict[str, object] = Depends(get_current_auth)):
    return success_response(data=AuthRepository.user_to_dict(principal["user"], principal.get("profile")), correlation_id=_correlation_id(request))


@user_router.put("/update", response_model=ApiResponse[object])
async def update_user(payload: ProfilePayload, request: Request, principal: dict[str, object] = Depends(get_current_auth)):
    return await user_service.update_user(payload, request, principal)


@user_router.post("/reset-password", response_model=ApiResponse[object])
async def reset_password(payload: PasswordPayload, request: Request, response: Response, principal: dict[str, object] = Depends(get_current_auth)):
    return await user_service.reset_password(payload, request, response, principal)


@user_router.get("/sessions", response_model=ApiResponse[object])
async def sessions(request: Request, principal: dict[str, object] = Depends(get_current_auth)):
    return await user_service.sessions(request, principal)


@user_router.post("/sessions/{session_id}/revoke", response_model=ApiResponse[object])
async def revoke_session(session_id: str, request: Request, principal: dict[str, object] = Depends(get_current_auth)):
    return await user_service.revoke_session(session_id, request, principal)


@user_router.post("/grants", response_model=ApiResponse[object])
async def create_grant(payload: GrantPayload, request: Request, principal: dict[str, object] = Depends(get_current_auth)):
    return await user_service.create_grant(payload, request, principal)


@user_router.post("/grants/{grant_id}/approve", response_model=ApiResponse[object])
async def approve_grant_route(grant_id: str, payload: GrantDecisionPayload, request: Request, approver_id: str = Depends(require_security_admin)):
    return await user_service.approve_grant_route(grant_id, payload, request, approver_id)


@user_router.post("/grants/{grant_id}/revoke", response_model=ApiResponse[object])
async def revoke_grant_route(grant_id: str, payload: GrantDecisionPayload, request: Request, revoker_id: str = Depends(require_security_admin)):
    return await user_service.revoke_grant_route(grant_id, payload, request, revoker_id)


@user_router.get("/audit", response_model=ApiResponse[object])
async def audit_events(
    request: Request,
    correlation_id: UUID | None = Query(default=None),
    action: str | None = Query(default=None, min_length=1, max_length=128, pattern=r"^[a-z0-9_.-]+$"),
    limit: int = Query(default=200, ge=1, le=200),
    security_admin_id: str = Depends(require_security_admin),
):
    return await user_service.audit_events(request, correlation_id, action, limit, security_admin_id)
