"""Direct MySQL profile behavior on isolated SQL fixtures."""

import asyncio
import base64
import hashlib
from io import BytesIO

import pytest
from fastapi import HTTPException
from PIL import Image
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.core.workbench import read_workbench, workbench_scope
from app.models.e4_migration import MediaAsset
from app.models.e6_e7_domain import SourceMedia
from app.models.note import Note
from app.schemas.workbench import WorkbenchConfig
from app.services.knowledge_document_service import KnowledgeDocumentService, KnowledgeFileInput
from app.services.note_service import NoteService
from app.services.sql_media import source_images
from app.services.workbench import save_workbench
from tests.test_e4_business_authority import OTHER, OWNER, database


def test_core_profile_defaults_and_keyword_search_do_not_overwrite_saved_preferences(tmp_path, monkeypatch):
    monkeypatch.setenv("DOKI_PROFILE", "core")
    monkeypatch.setattr("app.services.note_service.find_spec", lambda _: None)

    async def scenario():
        async with database(tmp_path / "core.db") as managed:
            factory = async_sessionmaker(managed.kw["bind"], expire_on_commit=False)
            async with factory.begin() as db:
                assert not (await read_workbench(db, OWNER)).enabled("knowledge")
                await save_workbench(db, OWNER, WorkbenchConfig())
                for owner in (OWNER, OTHER):
                    db.add(Note(id=owner, user_id=owner, title=owner, content="chorus 100%"))
            async with factory() as db:
                config = await read_workbench(db, OWNER)
                assert config.enabled("knowledge")
                with workbench_scope(OWNER, config):
                    hits = await NoteService().search_notes(db, OWNER, "100%")
                    assert [n.id for n in hits] == [OWNER]
                assert not (await read_workbench(db, OTHER)).enabled("knowledge")

    asyncio.run(scenario())


def test_direct_document_upload_persists_source_images_by_owner(tmp_path):
    image = BytesIO()
    Image.new("RGB", (1, 1), "red").save(image, "PNG")
    body = b"![red](data:image/png;base64," + base64.b64encode(image.getvalue()) + b")"
    upload = KnowledgeFileInput(filename="score.md", content=body, mime_type="text/markdown", file_index=1)

    async def scenario():
        async with database(tmp_path / "media.db") as managed:
            engine = managed.kw["bind"]
            async with engine.begin() as conn:
                for model in (MediaAsset, SourceMedia):
                    await conn.run_sync(model.__table__.create)
            factory = async_sessionmaker(engine, expire_on_commit=False)
            async with factory() as db:
                service = KnowledgeDocumentService()
                for first in (True, False):
                    source, created = await service.upsert_source(db, OWNER, upload, {})
                    assert created is first and source.canonical_user_id == OWNER
                    assert source.artifact_digest == hashlib.sha256(body).hexdigest()
            async with factory() as db:
                media, = await source_images(db, OWNER, md5=source.md5)
                assert media["content"] == image.getvalue()
                with pytest.raises(HTTPException) as exc:
                    await source_images(db, OTHER, md5=source.md5)
                assert exc.value.status_code == 404

    asyncio.run(scenario())
