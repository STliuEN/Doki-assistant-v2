"""Offline backup/restore for this repository's dedicated Compose stack."""

import argparse
import hashlib
import json
import os
import secrets
import struct
import subprocess
from pathlib import Path
from tempfile import NamedTemporaryFile

from configure import ROOT, directory
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

MAGIC = b"DOKI-SQL-FILES-1\n"
BLOCK = 1024 * 1024
DB = ["exec", "-T", "mysql", "sh", "-ec"]
SQL = 'export MYSQL_PWD="$MYSQL_PASSWORD"; exec mysql --binary-mode --max-allowed-packet=256M -N -u "$MYSQL_USER" "$MYSQL_DATABASE"'
DUMP = ('export MYSQL_PWD="$MYSQL_PASSWORD"; exec mysqldump -u "$MYSQL_USER" --single-transaction --quick '
        '--hex-blob --max-allowed-packet=256M --no-tablespaces --skip-add-drop-table --set-gtid-purged=OFF "$MYSQL_DATABASE"')
API = ["run", "--rm", "--no-deps", "-T", "api"]
CHECK_KEYS = """
import asyncio
from sqlalchemy import text
from app.db.db_config import AsyncSessionLocal, async_engine
from app.utils.crypto_utils import decrypt_text

async def check():
    try:
        async with AsyncSessionLocal() as db:
            keys = await db.stream_scalars(text("SELECT api_key_encrypted FROM user_model_configs WHERE api_key_encrypted IS NOT NULL"))
            async for value in keys:
                decrypt_text(value, strict=True)
    finally:
        await async_engine.dispose()

asyncio.run(check())
"""
CHECK_EMPTY = """
import sys
from pathlib import Path
root = Path("data")
for name in ("extracted_images", "skill_packages", "chromadb"):
    if any((root / name).iterdir()):
        sys.exit("Target file or projection volume is not empty")
"""
MEMBERS = """
import sys, tarfile
from pathlib import PurePosixPath
folders = ("extracted_images", "skill_packages")
def checked(member):
    parts = PurePosixPath(member.name).parts
    if not parts or parts[0] not in folders or ".." in parts or not (member.isfile() or member.isdir()):
        sys.exit("Unexpected volume member")
    return member
"""
PACK = MEMBERS + """
with tarfile.open(fileobj=sys.stdout.buffer, mode="w|gz") as archive:
    for folder in folders:
        archive.add("data/" + folder, arcname=folder, filter=checked)
"""
EXTRACT = CHECK_EMPTY + MEMBERS + """
with tarfile.open(fileobj=sys.stdin.buffer, mode="r|gz") as archive:
    for member in archive:
        archive.extract(checked(member), path=root, filter="data")
"""


class Stack:
    def __init__(self, name, *, drill=False):
        self.name = name
        self.root = directory(name)
        self.command = ["docker", "compose", "-p", name, "--env-file", str(self.root / ".env"), "-f", "compose.yaml"]
        if drill:
            self.command += ["-f", "deploy/drill/compose.yaml"]
        self.env = {k: v for k, v in os.environ.items() if not k.startswith(("DOKI_", "COMPOSE_"))}
        config = json.loads(self.run("config", "--format", "json"))
        self.settings = config["services"]["api"]["environment"]
        if (self.settings["MYSQL_HOST"], self.settings["MYSQL_DATABASE"], self.settings["MYSQL_USER"]) != ("mysql", "doki_assistant", "doki_app"):
            raise ValueError("Unexpected database target")
        for key, volume in config["volumes"].items():
            if volume.get("external") or volume["name"] != f"{name}_{key}":
                raise ValueError("Expected private, project-scoped volumes")

    def run(self, *args, data=None):
        return subprocess.run(self.command + list(args), cwd=ROOT, env=self.env, input=data, stdout=subprocess.PIPE, check=True).stdout

    def sql(self, query):
        return self.run(*DB, SQL, data=query.encode()).decode().strip()

    def require_new(self):
        # Do not create or reuse even a single target volume until verification succeeds.
        if self.containers():
            raise ValueError("Restore requires a new project without containers")
        volumes = subprocess.check_output(["docker", "volume", "ls", "-q"], env=self.env).decode().splitlines()
        if any(name.startswith(self.name + "_") for name in volumes):
            raise ValueError("Restore requires a new project without volumes")

    def containers(self):
        output = subprocess.check_output([
            "docker", "ps", "-a", "--filter", f"label=com.docker.compose.project={self.name}",
            "--format", '{{.Label "com.docker.compose.service"}}|{{.State}}|{{.ID}}|{{.Label "com.docker.compose.oneoff"}}',
        ], env=self.env)
        return [line.split("|") for line in output.decode().splitlines()]

    def check_mounts(self, container, expected):
        mounts = json.loads(subprocess.check_output([
            "docker", "inspect", "--format", "{{json .Mounts}}", container,
        ], env=self.env))
        names = {m["Destination"]: m["Name"] for m in mounts if m["Type"] == "volume"}
        for folder, role in expected.items():
            volume = f"{self.name}_{role}"
            if names.get(folder) != volume:
                raise ValueError(f"Unexpected {role} mount")
            labels = json.loads(subprocess.check_output([
                "docker", "volume", "inspect", "--format", "{{json .Labels}}", volume,
            ], env=self.env)) or {}
            if labels.get("com.docker.compose.project") != self.name or labels.get("com.docker.compose.volume") != role:
                raise ValueError(f"Unexpected {role} volume ownership")

    def ensure_offline(self, *, source=False):
        services = {}
        for service, state, identifier, oneoff in self.containers():
            if oneoff.lower() == "true" or service in services:
                raise ValueError("Unexpected one-off or duplicate container")
            if state != "exited" and not (state == "running" and service in ("mysql", "redis", "mock")):
                raise ValueError("Stop Web, API, migration and Worker before transferring data")
            services[service] = (state, identifier)
        if "mysql" not in services or services["mysql"][0] != "running":
            raise ValueError("Start MySQL before transferring data")
        self.check_mounts(services["mysql"][1], {"/var/lib/mysql": "database"})
        if source:
            if "api" not in services:
                raise ValueError("Expected a stopped source API container")
            self.check_mounts(services["api"][1], {
                "/srv/backend/data/extracted_images": "images",
                "/srv/backend/data/skill_packages": "skills",
            })
        if self.sql("SELECT DATABASE(), CURRENT_USER()") != "doki_assistant\tdoki_app@%":
            raise ValueError("Unexpected MySQL identity")

    def pipe(self, args, transfer, *, restore=False):
        with subprocess.Popen(self.command + args, cwd=ROOT, env=self.env, **{
            "stdin" if restore else "stdout": subprocess.PIPE,
        }) as process:
            stream = process.stdin if restore else process.stdout
            with stream:
                transfer(stream)
            if process.wait():
                raise RuntimeError("Compose data transfer failed")


def read_exact(source, size):
    data = source.read(size)
    if len(data) != size:
        raise ValueError("Truncated backup")
    return data


class Archive:
    """Independently authenticate bounded chunks, their order and both end markers."""

    def __init__(self, fp, key, writing=False):
        self.fp = fp
        self.cipher = AESGCM(key)
        self.counter = 0
        if writing:
            self.header = MAGIC + secrets.token_bytes(16)
            fp.write(self.header)
        else:
            self.header = read_exact(fp, len(MAGIC) + 16)
            if not self.header.startswith(MAGIC):
                raise ValueError("Unknown backup format")

    def aad(self):
        self.counter += 1
        return self.header + struct.pack(">Q", self.counter)

    def put(self, data):
        nonce = secrets.token_bytes(12)
        sealed = self.cipher.encrypt(nonce, data, self.aad())
        self.fp.write(struct.pack(">I", len(sealed)) + nonce + sealed)

    def get(self):
        size, = struct.unpack(">I", read_exact(self.fp, 4))
        if not 16 <= size <= BLOCK + 16:
            raise ValueError("Invalid backup frame")
        return self.cipher.decrypt(read_exact(self.fp, 12), read_exact(self.fp, size), self.aad())

    def finish(self):
        if self.get() != b"complete" or self.fp.read(1):
            raise ValueError("Incomplete backup or trailing data")

    def pack(self, source):
        while block := source.read(BLOCK):
            self.put(block)
        self.put(b"")

    def unpack(self, destination=None):
        size = 0
        while block := self.get():
            size += len(block)
            if destination:
                destination.write(block)
        if not size:
            raise ValueError("Empty backup stream")
        return size


def key_identity(stack):
    return hashlib.sha256(stack.settings["MODEL_CONFIG_ENCRYPTION_KEY"].encode()).hexdigest()


def backup(stack, path, key):
    if path.exists():
        raise FileExistsError(path)
    stack.ensure_offline(source=True)
    revision = stack.sql("SELECT version_num FROM alembic_version")
    if not revision or "\n" in revision:
        raise ValueError("Expected one database revision")
    stack.run(*API, "python", "-c", CHECK_KEYS)
    metadata = dict(project=stack.name, revision=revision, model_key=key_identity(stack))
    fp = NamedTemporaryFile(dir=path.parent, delete=False)
    temporary = Path(fp.name)
    try:
        with fp:
            archive = Archive(fp, key, writing=True)
            archive.put(json.dumps(metadata).encode())
            stack.pipe([*DB, DUMP], archive.pack)
            stack.pipe([*API, "python", "-c", PACK], archive.pack)
            stack.ensure_offline(source=True)
            archive.put(b"complete")
        verify(temporary, key)
        # Publish atomically without replacing an existing archive.
        if os.name == "nt":
            temporary.rename(path)  # Windows rename refuses an existing destination.
        else:
            os.link(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)


def verify(path, key):
    with path.open("rb") as fp:
        archive = Archive(fp, key)
        meta = json.loads(archive.get())
        sql = archive.unpack()
        files = archive.unpack()
        archive.finish()
        print(f"Verified {meta['revision']} | SQL {sql} bytes | files {files} bytes")
        return meta


def restore(stack, path, key):
    meta = verify(path, key)
    if meta["project"] == stack.name or meta["model_key"] != key_identity(stack):
        raise ValueError("Use a different project and the original model encryption key")
    stack.require_new()
    stack.run("up", "-d", "--wait", "mysql")
    stack.ensure_offline()
    if stack.sql("SHOW TABLES"):
        raise ValueError("Refusing to overwrite a non-empty database")
    stack.run(*API, "python", "-c", CHECK_EMPTY)
    with path.open("rb") as fp:
        archive = Archive(fp, key)
        if json.loads(archive.get()) != meta:
            raise ValueError("Backup changed after verification")
        stack.pipe([*DB, SQL], archive.unpack, restore=True)
        stack.pipe([*API, "python", "-c", EXTRACT], archive.unpack, restore=True)
        archive.finish()
    stack.ensure_offline()
    stack.run(*API, "python", "-c", CHECK_KEYS)
    if stack.sql("SELECT version_num FROM alembic_version") != meta["revision"]:
        raise ValueError("Restored database revision mismatch")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["backup", "restore", "verify"])
    parser.add_argument("archive", type=Path)
    parser.add_argument("--project")
    parser.add_argument("--key", required=True, type=Path)
    args = parser.parse_args()
    if args.action == "backup" and not args.key.exists():
        with os.fdopen(os.open(args.key, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as output:
            output.write(secrets.token_bytes(32))
    secret = args.key.read_bytes()
    if len(secret) != 32:
        parser.error("Expected a separate 32-byte backup key")
    if args.action == "verify":
        verify(args.archive, secret)
    elif not args.project:
        parser.error("--project is required for backup and restore")
    else:
        operation = backup if args.action == "backup" else restore
        operation(Stack(args.project), args.archive, secret)
