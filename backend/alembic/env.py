import asyncio
import os
from logging.config import fileConfig
from pathlib import Path
from urllib.parse import quote_plus

from dotenv import load_dotenv
from sqlalchemy import pool
from sqlalchemy.ext.asyncio import async_engine_from_config

from alembic import context

_GUARD_MODE = bool(
    os.environ.get("E4_MIGRATION_ENABLED")
    or os.environ.get("E3_MIGRATION_ENABLED")
    or os.environ.get("E2_MIGRATION_ENABLED")
)
if os.environ.get("E4_MIGRATION_ENABLED"):
    from app.db.e4_guard import inspect_e4_container, load_guard_from_environment, verify_database_fingerprint
elif os.environ.get("E3_MIGRATION_ENABLED"):
    from app.db.e3_guard import load_guard_from_environment, verify_database_fingerprint
elif os.environ.get("E2_MIGRATION_ENABLED"):
    from app.db.e2_guard import load_guard_from_environment, verify_database_fingerprint
else:
    load_guard_from_environment = None
    verify_database_fingerprint = None
from app.models import (
    chat_history,
    e4_migration,
    e6_e7_domain,
    embedding_config,
    identity_domain,
    job_domain,
    knowledge_document,
    memory_item,
    model_config,
    note,
    note_template,
    pending_action,
    projection_domain,
    rag_runtime,
    skill_domain,
)
from app.models.chat_history import Base

_MODELS = (
    chat_history,
    embedding_config,
    knowledge_document,
    memory_item,
    model_config,
    note,
    note_template,
    identity_domain,
    job_domain,
    projection_domain,
    rag_runtime,
    skill_domain,
    e4_migration,
    e6_e7_domain,
)

def _direct_mysql_url() -> str:
    load_dotenv(Path(__file__).resolve().parents[1] / ".env", override=False)
    user = quote_plus(os.getenv("MYSQL_USER", "root").strip() or "root")
    password = quote_plus(os.getenv("MYSQL_PASSWORD", ""))
    host = os.getenv("MYSQL_HOST", "127.0.0.1").strip() or "127.0.0.1"
    port = os.getenv("MYSQL_PORT", "18010").strip() or "18010"
    database = os.getenv("MYSQL_DATABASE", "doki_assistant").strip() or "doki_assistant"
    return f"mysql+aiomysql://{user}:{password}@{host}:{port}/{database}?charset=utf8mb4"


config = context.config
guard = None
if os.environ.get("E4_MIGRATION_ENABLED"):
    guard = load_guard_from_environment("migrate", container_inspector=inspect_e4_container)
    database_url = guard.database_url
elif _GUARD_MODE:
    guard = load_guard_from_environment("migrate")
    database_url = guard.database_url
else:
    database_url = _direct_mysql_url()
config.set_main_option("sqlalchemy.url", database_url.replace("%", "%%"))
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def run_migrations_offline() -> None:
    context.configure(
        url=database_url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def do_run_migrations(connection) -> None:
    if guard is not None and verify_database_fingerprint is not None:
        verify_database_fingerprint(connection, guard)
    context.configure(connection=connection, target_metadata=target_metadata, compare_type=True)
    with context.begin_transaction():
        context.run_migrations()


async def run_async_migrations() -> None:
    connectable = async_engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )
    # Keep the final Alembic version-row update inside an explicit transaction.
    # MySQL commits each DDL statement implicitly; without this outer context
    # the last revision's bookkeeping update can be rolled back when the async
    # connection closes even though all of its tables were created.
    async with connectable.begin() as connection:
        await connection.run_sync(do_run_migrations)
    await connectable.dispose()


def run_migrations_online() -> None:
    asyncio.run(run_async_migrations())


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
