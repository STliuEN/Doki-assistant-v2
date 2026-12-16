import asyncio
import json
import time
from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock

import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.core.workbench import workbench_scope
from app.db.transaction_context import mark_managed_transaction
from app.jobs.business_handlers import business_handlers
from app.jobs.config import JobRuntimeConfig
from app.jobs.note_queue import enqueue_enrichment
from app.jobs.runner import SqlJobRunner
from app.jobs.worker import healthy, publish, serve, validate_environment
from app.models.job_domain import Job
from app.models.memory_item import MemoryItem
from app.models.note import Note
from app.schemas.models import NoteCreate
from app.schemas.workbench import WorkbenchConfig
from app.services.note_service import NoteService
from app.services.workbench import save_workbench
from tests.test_e4_business_authority import OTHER, OWNER, database


def test_explicit_direct_worker_target(monkeypatch):
    monkeypatch.setenv("DOKI_SQL_WORKER_ENABLED", "true")
    for key, value in dict(MYSQL_HOST="mysql", MYSQL_USER="app", MYSQL_PASSWORD="fixture", MYSQL_DATABASE="doki_test").items():
        monkeypatch.setenv(key, value)
    validate_environment()
    for key, value in (("MYSQL_DATABASE", "other"), ("MYSQL_USER", "root"), ("E4_MIGRATION_ENABLED", "false"), ("E2_RUNNER_ENABLED", "1")):
        with monkeypatch.context() as patch:
            patch.setenv(key, value)
            with pytest.raises(RuntimeError):
                validate_environment()


def test_direct_queue_and_note_share_transaction(tmp_path, monkeypatch):
    monkeypatch.setenv("DOKI_SQL_WORKER_ENABLED", "true")
    service = NoteService()
    tag_local = AsyncMock()
    monkeypatch.setattr(service, "_auto_tag_and_review", tag_local)

    async def scenario():
        async with database(tmp_path / "tasks.db") as managed:
            factory = async_sessionmaker(managed.kw["bind"], expire_on_commit=False)
            with workbench_scope(OWNER, WorkbenchConfig(disabled=["knowledge"])):
                payload = NoteCreate(title="fixture", content="body")
                async with factory() as db:
                    mark_managed_transaction(db)
                    await service.create_note(db, OWNER, payload)
                    assert await db.scalar(select(func.count()).select_from(Job)) == 1
                    await db.rollback()
                async with factory() as db:
                    assert await db.scalar(select(Note)) is None
                    assert await db.scalar(select(Job)) is None
                    item = await service.create_note(db, OWNER, payload)
                    await service.create_note(db, OWNER, payload.model_copy(update={"tags": []}))
                tagger = AsyncMock(return_value={"tags": ["fixture"], "category": "study"})
                runner = SqlJobRunner(factory, registry=business_handlers(factory, tagger=tagger), claim_registered_only=True)
                assert runner.registry.names() == ("e4.note.enrich",)
                assert await runner.run_once()
                assert not await runner.run_once()
                async with factory.begin() as db:
                    assert (await db.get(Note, item.id)).tags == ["fixture"]
                    await enqueue_enrichment(db, OWNER, item.id, force=True)
                assert await runner.run_once()
                tag_local.assert_not_awaited()
                assert tagger.await_count == 2
                async with factory() as db:
                    assert await db.scalar(select(func.count()).select_from(MemoryItem)) == 1
                    assert list(await db.scalars(select(Job.status))) == ["succeeded", "succeeded"]

    asyncio.run(scenario())


@pytest.mark.parametrize("mode", ["queued", "during", "mismatch"])
def test_enrichment_rechecks_policy_and_identity(mode, tmp_path, monkeypatch):
    monkeypatch.setenv("DOKI_SQL_WORKER_ENABLED", "true")

    async def scenario():
        async with database(tmp_path / "guard.db") as managed:
            factory = async_sessionmaker(managed.kw["bind"], expire_on_commit=False)

            async def disable():
                async with factory.begin() as db:
                    await save_workbench(db, OWNER, WorkbenchConfig(disabled=["notes"]))

            async def tagger(_):
                assert mode == "during"
                await disable()
                return {"category": "work", "tags": ["generated"]}

            async with factory.begin() as db:
                row = Note(id=OWNER, user_id=OWNER, title="fixture", content="body")
                db.add(row)
                job = await enqueue_enrichment(db, OWNER, row.id)
                if mode == "mismatch":
                    job.owner_scope_id = OTHER
            if mode == "queued":
                await disable()
            generate = AsyncMock(side_effect=tagger)
            runner = SqlJobRunner(factory, registry=business_handlers(factory, tagger=generate), claim_registered_only=True)
            assert await runner.run_once()
            assert generate.await_count == (1 if mode == "during" else 0)
            async with factory() as db:
                assert (await db.get(Note, row.id)).tags is None
                assert await db.scalar(select(MemoryItem)) is None
                if mode != "mismatch":
                    assert (await db.get(Job, job.id)).result_json["skipped"]

    asyncio.run(scenario())


def test_health_expiry_lock_and_shutdown(tmp_path):
    async def scenario():
        async with database(tmp_path / "probe.db") as factory:
            path = tmp_path / "worker.json"
            runner = SqlJobRunner(factory, registry=business_handlers(factory), claim_registered_only=True)
            await runner.start()
            await runner.started.wait()
            try:
                async with asyncio.timeout(3):
                    while runner.snapshot.last_poll_at is None:
                        await asyncio.sleep(0.01)
                await publish(runner, path)
                snapshot = json.loads(path.read_text())
                assert healthy(snapshot) and snapshot["backlog"] == 0
                assert not healthy(dict(snapshot, heartbeat=time.time() - 60))
                runner._set_snapshot(last_poll_at=datetime.now(UTC) - timedelta(minutes=1), last_completed_at=datetime.now(UTC))
                assert await publish(runner, path)
                runner._set_snapshot(active_job_id=OTHER, active_fencing_token=99)
                assert not await publish(runner, path)
            finally:
                await runner.stop()
            runner._acquire_process_lock = AsyncMock(return_value=False)
            with pytest.raises(RuntimeError, match="lock"):
                await serve(runner, asyncio.Event(), path)
            assert path.exists() and runner.task is None

    asyncio.run(scenario())


def test_failed_heartbeat_cancels_pending_handler(tmp_path):
    async def scenario():
        async with database(tmp_path / "renewal.db") as factory:
            started, cancelled = asyncio.Event(), asyncio.Event()

            async def handler(payload, context):
                started.set()
                try:
                    await asyncio.Event().wait()
                finally:
                    cancelled.set()

            async def broken_heartbeat(**_):
                await started.wait()
                raise RuntimeError("database unavailable")

            runner = SqlJobRunner(factory, config=JobRuntimeConfig(heartbeat_seconds=0.05))
            runner._heartbeat = broken_heartbeat
            context = AsyncMock(sql_completed=asyncio.Event())
            with pytest.raises(RuntimeError, match="database unavailable"):
                await runner._execute_handler(handler, {}, context, "test", 1)
            assert cancelled.is_set()

    asyncio.run(scenario())
