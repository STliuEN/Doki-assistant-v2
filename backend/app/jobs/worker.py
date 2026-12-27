"""Single-process worker for direct MySQL deployments. No embedded vector client."""

import argparse
import asyncio
import json
import os
import signal
import time
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import func, select

from app.jobs.business_handlers import business_handlers
from app.jobs.note_queue import standalone_enabled
from app.jobs.runner import SqlJobRunner
from app.models.job_domain import Job

STATE = Path.home() / ".doki-worker.json"
INTERVAL = 5


def validate_environment():
    if not standalone_enabled():
        raise RuntimeError("DOKI_SQL_WORKER_ENABLED must be explicitly enabled")
    if any(os.getenv(f"E{n}_{key}") for n in (2, 3, 4) for key in ("MIGRATION_ENABLED", "DATABASE_URL", "RUNNER_ENABLED")):
        raise RuntimeError("Standalone worker cannot run with migration or in-process runner settings")
    if any(os.getenv(name, "").lower() in {"1", "true", "yes", "on"} for name in ("E5_RAG_ENABLED", "E8_ENABLED")):
        raise RuntimeError("Standalone worker requires direct MySQL mode")
    if any(not os.getenv(key, "").strip() for key in ("MYSQL_HOST", "MYSQL_DATABASE", "MYSQL_USER", "MYSQL_PASSWORD")):
        raise RuntimeError("Explicit dedicated MySQL settings required")
    if os.environ["MYSQL_USER"].strip().lower() == "root" or not os.environ["MYSQL_DATABASE"].startswith("doki_"):
        raise RuntimeError("Use a dedicated non-root account and doki_ database")


def healthy(record):
    return record.get("status") == "running" and 0 <= time.time() - record["heartbeat"] < INTERVAL * 4


async def publish(runner, path):
    snapshot = runner.snapshot
    if snapshot.status != "running" or not await runner.check_process_lock():
        raise RuntimeError("Standalone SQL worker lost process lock")
    async with runner.session_factory() as db:
        if snapshot.active_job_id:
            current = await db.scalar(select(Job.id).where(
                Job.id == snapshot.active_job_id,
                Job.status.in_(("leased", "running", "cancel_requested")),
                Job.lease_owner == snapshot.lease_owner,
                Job.fencing_token == snapshot.active_fencing_token,
                Job.lease_expires_at > func.current_timestamp(),
            ))
            # A completed job may have just cleared its lease before the
            # runner observes the commit. Recheck on the next poll.
            if not current:
                if runner.snapshot.active_job_id == snapshot.active_job_id:
                    return False
                snapshot = runner.snapshot
        else:
            progress = max((v for v in (snapshot.last_poll_at, snapshot.last_completed_at) if v), default=None)
            if not progress or (datetime.now(UTC) - progress).total_seconds() > runner.config.poll_seconds + INTERVAL * 2:
                raise RuntimeError("SQL polling stalled")
        backlog = await db.scalar(
            select(func.count()).select_from(Job).where(
                Job.job_type.in_(runner.registry.names()), Job.status.in_(("queued", "retry_wait")),
            )
        )
    status = runner.status()
    record = {k: status[k] for k in ("status", "last_poll_at", "last_completed_at", "succeeded_count", "failed_count")}
    record.update(heartbeat=time.time(), backlog=backlog, active=bool(snapshot.active_job_id))
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(record), encoding="utf-8")
    temporary.replace(path)
    return True


async def serve(runner, stop, path=STATE):
    owns_probe = False
    await runner.start()
    try:
        await asyncio.wait_for(runner.started.wait(), timeout=15)
        if runner.snapshot.status != "running":
            raise RuntimeError("Standalone worker could not acquire SQL lock")
        owns_probe = True
        path.unlink(missing_ok=True)
        async with asyncio.timeout(INTERVAL * 3):
            while not runner.snapshot.last_poll_at and not stop.is_set():
                if runner.snapshot.status != "running" or runner.snapshot.last_error:
                    raise RuntimeError("Initial SQL poll failed")
                await asyncio.sleep(0.1)
        last_probe = time.monotonic()
        while not stop.is_set():
            if await asyncio.wait_for(publish(runner, path), timeout=INTERVAL):
                last_probe = time.monotonic()
            elif time.monotonic() - last_probe >= INTERVAL * 2:
                raise RuntimeError("Active job lost its SQL lease")
            try:
                await asyncio.wait_for(stop.wait(), timeout=INTERVAL)
            except TimeoutError:
                pass
    finally:
        if owns_probe:
            path.unlink(missing_ok=True)
        await runner.stop()


async def main():
    validate_environment()
    from app.db.db_config import AsyncSessionLocal, async_engine, verify_database_schema

    stop = asyncio.Event()
    for sig in (signal.SIGINT, signal.SIGTERM):
        signal.signal(sig, lambda *_: stop.set())
    try:
        await verify_database_schema()
        runner = SqlJobRunner(
            AsyncSessionLocal, registry=business_handlers(AsyncSessionLocal),
            claim_registered_only=True, lock_name="doki-e4-business-runner",
        )
        await serve(runner, stop)
    finally:
        await async_engine.dispose()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--health", action="store_true")
    if parser.parse_args().health:
        record = json.loads(STATE.read_text(encoding="utf-8")) if STATE.exists() else {}
        print(json.dumps(record))
        raise SystemExit(0 if healthy(record) else 1)
    asyncio.run(main())
