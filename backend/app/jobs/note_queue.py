"""Durable note enrichment for the standalone SQL worker."""

import os
from uuid import uuid4

from app.db.business_authority import uses_business_authority
from app.jobs.config import JobRuntimeConfig
from app.jobs.repository import JobRepository


def standalone_enabled() -> bool:
    return os.getenv("DOKI_SQL_WORKER_ENABLED", "").strip().lower() in {"true", "1", "yes", "on"}


async def enqueue_enrichment(db, owner: str, note_id: str, *, force: bool = False):
    """Return the queued job or None for the in-process path / existing ORM hook."""
    managed = uses_business_authority(db)
    if (managed and not force) or (not managed and not standalone_enabled()):
        return None

    from app.agent.tool_context import get_current_run_binding_from_context, get_current_session_id_from_context

    event_id = str(uuid4())
    payload = {
        "schema_version": 1, "entity_type": "notes", "entity_id": note_id,
        "owner_id": owner, "event_id": event_id, "force": force,
    }
    origin = get_current_run_binding_from_context()
    if origin:
        payload["skill_origin"] = {"run_id": origin["run_id"], "session_id": get_current_session_id_from_context()}
    repository = JobRepository(db, None if managed else JobRuntimeConfig.from_environment())
    result = await repository.enqueue(
        job_type="e4.note.enrich", owner_scope_type="user", owner_scope_id=owner,
        idempotency_key=event_id, payload=payload, payload_schema_version=1,
    )
    return result.job
