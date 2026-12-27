"""Run the P1 recovery drill with two fresh Compose projects and synthetic users."""

import argparse
import json
import secrets
import time

from backup import API, Stack, backup, restore
from configure import ROOT, create
from drill.client import TRANSLATE, Client
from drill.tasks import exercise_worker, faults, wait_for


def samples(stack, clients, mode):
    program = (ROOT / "deploy" / "drill" / "sample.py").read_bytes()
    return json.loads(stack.run(*API, "python", "-", mode, *(c.owner for c in clients), data=program))


def up(stack):
    stack.run("up", "-d", "--no-build", "--wait", "--wait-timeout", "160")


def run(args):
    if not __debug__ or args.port == args.recovery_port:
        raise ValueError("Use two distinct loopback ports and enable Python assertions")
    base = "doki-drill-" + secrets.token_hex(5)
    settings = create(base + "-src", args.port, "core", drill=True)
    create(base + "-dst", args.recovery_port, "retrieval", model_key=settings["DOKI_MODEL_KEY"], drill=True)
    source, target = [Stack(base + suffix, drill=True) for suffix in ("-src", "-dst")]
    source.require_new()
    target.require_new()
    print(f"Using {source.name} and {target.name}", flush=True)
    if not args.no_build:
        source.run("build", "web", "api")
        target.run("build", "api")
    source.run(*API, "python", "-c", (
        "from importlib.util import find_spec; import main; "
        "assert main.app.openapi()['paths']; "
        "assert not any(find_spec(m) for m in ['torch','chromadb','fitz','unstructured'])"
    ))
    password = secrets.token_hex(18) + "aA#"
    names = ["fixturealice", "fixturebob"]
    started = time.monotonic()
    up(source)
    print(f"Started with empty volumes in {time.monotonic() - started:.1f}s", flush=True)
    clients = [Client(args.port, name, password, register=True) for name in names]
    for client in clients:
        assert client.call("/api/workbench")["config"]["disabled"] == ["knowledge", "music"]
        client.configure(["notes", "knowledge"])
    for client in clients:
        client.smoke()
    first, second = clients
    first.stream(TRANSLATE, "CUT_STREAM")
    first.stream(TRANSLATE, "STREAM_SMOKE", abort=True)
    first.stream(TRANSLATE, "STREAM_SMOKE")
    for client in clients:
        client.configure(["knowledge"])
    exercise_worker(source, first)
    faults(source, second)
    notes = [client.create_note("TAG_ME") for client in clients]
    wait_for(lambda: all(c.call("/api/note/" + n)["tags"] == ["fixture"] for c, n in zip(clients, notes)))
    source.run("restart", "--no-deps", "api")
    source.run("up", "-d", "--no-deps", "--no-build", "--wait", "api")
    for client in clients:
        client.check_settings(["knowledge"])
    source.run("stop", "web", "api", "worker")
    # Switch the source to the optional profile for real DOCX uploads via Web.
    source.env["DOKI_PROFILE"] = "retrieval"
    documents = samples(source, clients, "seed")
    up(source)
    for client, doc in zip(clients, documents):
        client.upload(doc)
    source.run("stop", "web", "api", "worker")
    before = samples(source, clients, "check")
    for doc, report in zip(documents, before):
        assert doc["sha256"] == report["source_sha256"]
    print("Verified DOCX uploads, embedded images and Skill archives", flush=True)
    key = secrets.token_bytes(32)
    path = source.root / "synthetic.doki"
    started = time.monotonic()
    backup(source, path, key)
    print(f"Backup verified in {time.monotonic() - started:.1f}s", flush=True)
    started = time.monotonic()
    restore(target, path, key)
    print(f"Restored to empty volumes in {time.monotonic() - started:.1f}s", flush=True)
    up(target)
    recovered = [Client(args.recovery_port, name, password) for name in names]
    assert samples(target, recovered, "check") == before
    started = time.monotonic()
    for i, client in enumerate(recovered):
        client.recovery(before[i], before[1 - i], notes[i], notes[1 - i])
    print(f"Both accounts verified with separate rebuilt indexes in {time.monotonic() - started:.1f}s", flush=True)
    # Only remove volumes proven absent before this run. Never clean other projects.
    for stack in (target, source):
        stack.run("down", "--volumes")
    print("P1 drill passed", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=19831)
    parser.add_argument("--recovery-port", type=int, default=19832)
    parser.add_argument("--no-build", action="store_true", help="Reuse the drill images from a previous build")
    run(parser.parse_args())
