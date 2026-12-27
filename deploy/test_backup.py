"""Offline archive integrity and recovery precondition checks. No Docker needed."""

import io
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from backup import API, BLOCK, CHECK_EMPTY, Archive, Stack, backup, restore, verify
from configure import create, load_model_key
from cryptography.exceptions import InvalidTag


class BackupTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        self.path = self.folder / "copy.doki"
        self.key = os.urandom(32)
        self.source = self.stack("doki-source")
        self.target = self.stack("doki-target")
        self.sql = b"first" + b"x" * BLOCK + b"last"
        self.files = b"synthetic file stream"
        self.source.pipe.side_effect = lambda argv, send: send(io.BytesIO(self.files if argv[:len(API)] == API else self.sql))

    @staticmethod
    def stack(name):
        stack = Mock(spec=Stack)
        stack.name = name
        stack.settings = {"MODEL_CONFIG_ENCRYPTION_KEY": "fixture"}
        stack.sql.side_effect = lambda query: "" if query == "SHOW TABLES" else "revision"
        return stack

    def test_round_trip_and_overwrite_protection(self):
        backup(self.source, self.path, self.key)
        received = []

        def receive(argv, transfer, *, restore):
            self.assertTrue(restore)
            data = io.BytesIO()
            transfer(data)
            received.append(data.getvalue())

        self.target.pipe.side_effect = receive
        restore(self.target, self.path, self.key)
        self.assertEqual(received, [self.sql, self.files])
        with self.assertRaises(FileExistsError):
            backup(self.source, self.path, self.key)
        with self.assertRaises(ValueError):
            restore(self.source, self.path, self.key)

    def test_wrong_key_corruption_truncation_trailing_and_missing_commit(self):
        backup(self.source, self.path, self.key)
        with self.assertRaises(InvalidTag):
            restore(self.target, self.path, os.urandom(32))
        raw = self.path.read_bytes()
        damaged = bytearray(raw)
        damaged[BLOCK // 2] ^= 1
        with self.path.open("rb") as fp:
            archive = Archive(fp, self.key)
            archive.get()
            archive.unpack()
            archive.unpack()
            end = fp.tell()
        for invalid in (b"", damaged, raw[:-1], raw[:end], raw + b"junk"):
            self.path.write_bytes(invalid)
            with self.assertRaises((ValueError, InvalidTag)):
                restore(self.target, self.path, self.key)
        self.target.run.assert_not_called()

    def test_interrupted_backup_never_publishes(self):
        def interrupted(argv, transfer):
            transfer(io.BytesIO(b"partial"))
            if argv[:len(API)] == API:
                raise RuntimeError("archive failure")

        self.source.pipe.side_effect = interrupted
        with self.assertRaises(RuntimeError):
            backup(self.source, self.path, self.key)
        self.assertFalse(list(self.folder.iterdir()))

    def test_writer_restart_during_backup_prevents_publication(self):
        self.source.ensure_offline.side_effect = [None, ValueError("worker restarted")]
        with self.assertRaisesRegex(ValueError, "restarted"):
            backup(self.source, self.path, self.key)
        self.assertFalse(self.path.exists())

    def test_existing_volume_wrong_model_key_and_nonempty_target(self):
        backup(self.source, self.path, self.key)
        self.assertEqual(verify(self.path, self.key)["project"], "doki-source")
        self.target.settings["MODEL_CONFIG_ENCRYPTION_KEY"] = "different"
        with self.assertRaisesRegex(ValueError, "original model"):
            restore(self.target, self.path, self.key)
        self.target.settings = self.source.settings
        self.target.require_new.side_effect = ValueError("volume exists")
        with self.assertRaisesRegex(ValueError, "volume exists"):
            restore(self.target, self.path, self.key)
        self.target.run.assert_not_called()
        self.target.require_new.side_effect = None
        self.target.sql.side_effect = None
        self.target.sql.return_value = "users"
        with self.assertRaisesRegex(ValueError, "non-empty database"):
            restore(self.target, self.path, self.key)
        self.target.sql.return_value = ""
        self.target.run.side_effect = [None, RuntimeError("volume not empty")]
        with self.assertRaisesRegex(RuntimeError, "volume not empty"):
            restore(self.target, self.path, self.key)
        self.target.run.assert_called_with(*API, "python", "-c", CHECK_EMPTY)
        self.target.pipe.assert_not_called()

    def test_only_stopped_writers_and_verified_source_mounts(self):
        for state, temporary in (("restarting", "False"), ("paused", "False"), ("exited", "True")):
            self.source.containers.return_value = [("api", state, "test", temporary)]
            with self.assertRaises(ValueError):
                Stack.ensure_offline(self.source, source=True)
        self.source.containers.return_value = [("mysql", "running", "db", "False")]
        with self.assertRaisesRegex(ValueError, "stopped source"):
            Stack.ensure_offline(self.source, source=True)
        self.source.containers.return_value.append(("api", "exited", "api", "False"))
        self.source.check_mounts.side_effect = [None, ValueError("missing images")]
        with self.assertRaisesRegex(ValueError, "missing images"):
            Stack.ensure_offline(self.source, source=True)

    def test_recovery_config_reuses_only_model_key(self):
        model = self.folder / "model.key"
        with patch("configure.directory", side_effect=lambda p: self.folder / p):
            original = create("doki-source", 18081, "core")
            model.write_text(original["DOKI_MODEL_KEY"] + "\n")
            restored = create("doki-target", 18082, "retrieval", model_key=load_model_key(model))
            self.assertEqual(original["DOKI_MODEL_KEY"], restored["DOKI_MODEL_KEY"])
            for key in ("DOKI_JWT_SECRET", "DOKI_DB_PASSWORD", "DOKI_ROOT_PASSWORD"):
                self.assertNotEqual(original[key], restored[key])
            with self.assertRaises(FileExistsError):
                create("doki-target", 18082, "core")
            model.write_text("malformed")
            with self.assertRaises(ValueError):
                load_model_key(model)
