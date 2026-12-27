"""Create/check synthetic SQL, image and Skill records inside a disposable API container."""

import asyncio
import base64
import hashlib
import json
import os
import sys
from io import BytesIO
from uuid import NAMESPACE_URL, UUID, uuid5

from docx import Document
from PIL import Image
from sqlalchemy import select

from app.db.db_config import AsyncSessionLocal, async_engine
from app.models.identity_domain import User
from app.models.knowledge_document import KnowledgeSourceDocument as Source
from app.models.model_config import UserModelConfig
from app.models.projection_domain import SkillPackageUpload
from app.services.sql_media import extract_images, source_images
from app.skills.package import parse_skill_zip
from app.skills.sql_storage import SqlSkillPackageStorage
from app.skills.storage import SkillPackageStorage, build_skill_archive, package_digest, render_skill_markdown
from app.utils.crypto_utils import decrypt_text, encrypt_text
from app.utils.knowledge_image_paths import resolve_image_storage_dir


def sha(data):
    return hashlib.sha256(data).hexdigest()


async def sample(db, owner, seed):
    assert await db.get(User, owner) is not None
    marker = "restore-" + owner
    filename = marker + ".docx"
    identity = str(uuid5(NAMESPACE_URL, marker))
    png = BytesIO()
    Image.new("RGB", (16, 16), tuple(hashlib.sha256(owner.encode()).digest()[:3])).save(png, "PNG")
    image = png.getvalue()
    raw = build_skill_archive({"SKILL.md": render_skill_markdown(
        name=marker, description="Recovery fixture", instructions="Report " + marker,
    )})
    digest = package_digest(parse_skill_zip(raw))
    key = f"objects/{digest[:2]}/{digest}.zip"
    sql = SqlSkillPackageStorage(db, actor_id=owner)
    fs = SkillPackageStorage()

    if seed:
        doc = Document()
        doc.add_paragraph(marker)
        doc.add_picture(BytesIO(image))
        buf = BytesIO()
        doc.save(buf)
        blob = buf.getvalue()
        db.add(UserModelConfig(id=identity, user_id=owner, model_type="chat", model_name="fixture",
                               provider="openai", api_key_encrypted=encrypt_text(marker)))
        images = extract_images(blob, "docx")
        assert len(images) == 1 and images[0][2] == image
        # Exercise the legacy image volume in addition to the API's SQL media.
        path = resolve_image_storage_dir(owner, hashlib.md5(blob).hexdigest(), create=True)
        (path / images[0][0]).write_bytes(image)
        assert (await sql.store_archive(raw)).digest == digest
        assert fs.store_archive(raw).digest == digest
        return dict(filename=filename, body=base64.b64encode(blob).decode(), sha256=sha(blob))

    config = await db.get(UserModelConfig, identity)
    assert config.user_id == owner and decrypt_text(config.api_key_encrypted, strict=True) == marker
    row = (await db.scalars(select(Source).where(Source.canonical_user_id == owner, Source.filename == filename))).one()
    assert row.user_id == row.canonical_user_id == owner
    assert row.filename == filename and row.file_size == len(row.content_blob) and row.status == 'indexed'
    assert row.artifact_digest == sha(row.content_blob)
    assert Document(BytesIO(row.content_blob)).paragraphs[0].text == marker
    media, = await source_images(db, owner, md5=row.md5)
    assert media["content"] == image
    path = resolve_image_storage_dir(owner, row.md5)
    assert (path / media["filename"]).read_bytes() == image
    assert await sql.read_archive(key, expected_digest=digest) == raw
    assert fs.read_archive(key, expected_digest=digest) == raw
    upload = (await db.scalars(select(SkillPackageUpload).where(SkillPackageUpload.request_archive_digest == sha(raw)))).one()
    assert upload.uploaded_by == owner and upload.raw_archive == raw and upload.original_size_bytes == len(raw)
    return dict(filename=filename, marker=marker, source_sha256=sha(row.content_blob), image_url=media["url"],
                image_sha256=sha(image), skill_sha256=sha(raw), package_digest=digest)


async def main():
    mode, a, b = sys.argv[1:]
    if not __debug__ or os.environ.get("DOKI_DRILL") != "1" or mode not in ("seed", "check") or UUID(a) == UUID(b):
        raise RuntimeError("Use only in the synthetic two-user Compose drill")
    try:
        async with AsyncSessionLocal.begin() as db:
            report = [await sample(db, owner, mode == "seed") for owner in (a, b)]
        print(json.dumps(report, sort_keys=True))
    finally:
        await async_engine.dispose()


asyncio.run(main())
