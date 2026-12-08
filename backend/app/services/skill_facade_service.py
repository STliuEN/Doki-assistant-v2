from fastapi import HTTPException, status

from app.agent.skill_registry import skill_registry
from app.skills.package import SkillPackageError
from app.skills.service import (
    SKILL_REGISTRY_STALE_MESSAGE,
    SkillConflictError,
    SkillNotFoundError,
    SkillRegistryStaleError,
)


def raise_skill_service_error(exc: Exception) -> None:
    if isinstance(exc, SkillNotFoundError):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="skill not found") from exc
    if isinstance(exc, SkillConflictError):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    if isinstance(exc, SkillPackageError):
        if exc.code == "storage_unavailable":
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail={"code": exc.code, "message": exc.detail, "path": exc.path},
            ) from exc
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": exc.code, "message": exc.detail, "path": exc.path},
        ) from exc
    if isinstance(exc, SkillRegistryStaleError):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=SKILL_REGISTRY_STALE_MESSAGE,
        ) from exc
    raise exc


def validate_skill_tool_ids(tool_ids: list[str]) -> None:
    known = skill_registry.tool_registry.ids()
    invalid = [tool_id for tool_id in dict.fromkeys(tool_ids) if tool_id not in known]
    if invalid:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"unknown or unavailable tools: {', '.join(invalid)}",
        )
