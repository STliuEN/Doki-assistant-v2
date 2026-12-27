"""Failure drills limited to the disposable development stack."""

import json
import subprocess
import time
from uuid import UUID

from configure import ROOT
from drill.client import TRANSLATE


def wait_for(check, timeout=65):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        if check():
            return
        time.sleep(0.5)
    raise TimeoutError("Expected state did not arrive")


def exercise_worker(stack, client):
    def state(identifier):
        note_id = str(UUID(identifier))
        return stack.sql(
            "SELECT status,attempt_count FROM jobs "
            f"WHERE JSON_UNQUOTE(JSON_EXTRACT(payload_json,'$.entity_id'))='{note_id}'"
        )

    start = time.monotonic()
    note = client.create_note("DELAY_WORKER TAG_ME")
    wait_for(lambda: state(note) == "running\t1")
    stack.run("kill", "-s", "SIGKILL", "worker")
    stack.run("restart", "--no-deps", "worker")
    wait_for(lambda: state(note) == "succeeded\t2")
    assert client.call("/api/note/" + note)["tags"] == ["fixture"]
    assert stack.sql(f"SELECT COUNT(*) FROM memory_items WHERE source_id='{note}' AND type='review'") == "1"
    print(f"Worker recovered after {time.monotonic() - start:.1f}s, two attempts, one review", flush=True)

    stack.run("stop", "worker")
    try:
        skipped = client.create_note("TAG_ME")
        assert state(skipped) == "queued\t0"
        client.configure(["notes", "knowledge"])
    finally:
        stack.run("restart", "--no-deps", "worker")
    wait_for(lambda: state(skipped) == "succeeded\t1")
    client.configure(["knowledge"])
    assert not client.call("/api/note/" + skipped)["tags"]
    assert stack.sql(f"SELECT COUNT(*) FROM memory_items WHERE source_id='{skipped}'") == "0"

    def ready():
        try:
            probe = stack.run("exec", "-T", "worker", "python", "-m", "app.jobs.worker", "--health")
            record = json.loads(probe)
            return record["backlog"] == 0 and record["last_completed_at"] and record["succeeded_count"] >= 1
        except subprocess.CalledProcessError:
            return False

    wait_for(ready)
    print("Disabled queue skipped without writeback", flush=True)


def faults(stack, client):
    start = time.monotonic()
    stack.run("stop", "redis")
    try:
        assert client.call("/health/ready")["dependencies"]["redis"] == "degraded_optional"
        client.call("/api/workbench", status=503)
    finally:
        stack.run("start", "redis")
    wait_for(lambda: client.call("/health/ready")["dependencies"]["redis"] == "ready")
    client.check_settings(["knowledge"])
    print(f"Redis outage and recovery {time.monotonic() - start:.1f}s", flush=True)

    for service, setting, expected in (
        ("api", "MODEL_CONFIG_ENCRYPTION_KEY=", b"MODEL_CONFIG_ENCRYPTION_KEY"),
        ("migrate", "MYSQL_PORT=1", b"OperationalError"),
    ):
        start = time.monotonic()
        result = subprocess.run(
            stack.command + ["run", "--rm", "--no-deps", "-T", "-e", setting, service],
            capture_output=True, env=stack.env, cwd=ROOT, timeout=45,
        )
        assert result.returncode and expected in result.stderr + result.stdout, service
        print(f"{service} refused invalid deployment in {time.monotonic() - start:.1f}s", flush=True)

    client.configure([])
    try:
        client.call("/api/knowledge/embedding/switch", {"model_name": "fixture", "base_url": "http://mock:8080"}, status=503)
        client.stream(TRANSLATE, "STREAM_SMOKE")
    finally:
        client.configure(["knowledge"])
    print("Retrieval absent, translation still streams", flush=True)
