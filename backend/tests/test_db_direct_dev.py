from __future__ import annotations

import pytest

from app.db import db_config
from app.db.e3_guard import E3GuardError


def test_direct_dev_mysql_url_used_when_no_migration_guard(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ENV", "dev")
    monkeypatch.setenv("MYSQL_USER", "doki_user")
    monkeypatch.setenv("MYSQL_PASSWORD", "p@ss/word")
    monkeypatch.setenv("MYSQL_HOST", "127.0.0.1")
    monkeypatch.setenv("MYSQL_PORT", "18010")
    monkeypatch.setenv("MYSQL_DATABASE", "doki_assistant")
    monkeypatch.setattr(db_config, "E3_PROCESS_ENVIRONMENT", {})
    monkeypatch.setattr(db_config, "E4_PROCESS_ENVIRONMENT", {})

    url = db_config._database_url_from_environment()
    assert url == "mysql+aiomysql://doki_user:p%40ss%2Fword@127.0.0.1:18010/doki_assistant?charset=utf8mb4"


def test_e3_guard_still_enforced_when_explicitly_configured(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ENV", "dev")
    monkeypatch.setattr(db_config, "E4_PROCESS_ENVIRONMENT", {})
    monkeypatch.setattr(db_config, "E3_PROCESS_ENVIRONMENT", {"E3_DATABASE_URL": "invalid-url"})

    with pytest.raises(E3GuardError):
        db_config._database_url_from_environment()
