import asyncio
import json
from dataclasses import replace
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi import HTTPException
from langchain_core.documents import Document
from pydantic import ValidationError
from sqlalchemy import func, select

from app.agent.skill_registry import skill_registry
from app.core.workbench import current_owner, read_workbench, workbench_scope
from app.db.db_config import get_db
from app.models.identity_domain import UserWorkbench
from app.models.job_domain import Job
from app.models.note import Note
from app.router import workbench as routes
from app.schemas.translate import DialogueTranslateRequest
from app.schemas.workbench import WorkbenchConfig
from app.services import translate_service, translation_workflow
from app.services.agent_run_service import prepare_agent_run
from app.services.note_service import NoteService
from app.services.workbench import describe, save_workbench
from app.utils.auth_utils import get_current_user_id
from tests.test_e4_business_authority import OTHER, OWNER, database, note

TRANSLATE = "/api/translate/dialogue/stream"
REQUEST = {"language_a": "中文", "language_b": "英语", "text": "你好"}


def test_module_contract_matches_defaults():
    path = Path(__file__).resolve().parents[2] / "contracts" / "workbench_v1.json"
    contract = json.loads(path.read_text(encoding="utf8"))
    response = describe(WorkbenchConfig()).model_dump(mode="json")
    assert response["config"] == contract["defaults"]
    assert response["modules"] == contract["modules"]
    assert [item["id"] for item in response["modules"]] == response["config"]["order"]
    assert contract["translation"]["event"] == DialogueTranslateRequest(**REQUEST).event


@pytest.mark.parametrize("invalid", [
    {"home": "unknown"}, {"home": "notes", "hidden": ["notes"]}, {"order": ["chat"]},
    {"home": "sessions", "disabled": ["chat"]}, {"hidden": ["notes", "notes"]},
    {"confirmation": "skip"}, {"user_id": OTHER}, {"disabled": ["settings"]}, {"mcp_tools": "yes"},
])
def test_invalid_workbench_fails_closed(invalid):
    with pytest.raises(ValidationError):
        WorkbenchConfig.model_validate(invalid)


def test_http_workbench_is_per_owner_and_protects_disabled_routes(tmp_path, monkeypatch):
    from main import app

    async def scenario():
        async with database(tmp_path / "workbench.db") as factory:
            async def session():
                async with factory.begin() as db:
                    yield db

            owner = OWNER
            monkeypatch.setattr(routes, "AsyncSessionLocal", factory)
            monkeypatch.setitem(app.dependency_overrides, get_current_user_id, lambda: owner)
            monkeypatch.setitem(app.dependency_overrides, get_db, session)
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as http:
                api = "/api/workbench"
                initial = (await http.get(api)).json()["data"]["config"]
                assert initial["home"] == "chat" and initial["disabled"] == ["music"]
                assert (await http.put(api, json={"user_id": OTHER})).status_code == 400
                config = {**initial, "home": "translate", "disabled": ["notes", "knowledge"], "hidden": ["chat"]}
                saved = await http.put(api, json=config)
                assert saved.status_code == 200, saved.text
                assert (await http.get(api)).json()["data"]["config"] == config
                for path in ("/api/note/list", "/api/note-template/list", "/api/knowledge/list"):
                    assert (await http.get(path)).status_code == 403
                assert (await http.post(TRANSLATE, json={**REQUEST, "event": "command.run"})).status_code == 400
                assert (await http.post(TRANSLATE, json={**REQUEST, "user_id": OTHER})).status_code == 400
                # Hidden translation still validates a request. Disabled translation rejects it at the gate.
                assert (await http.put(api, json={"hidden": ["translate"]})).status_code == 200
                invalid = await http.post(TRANSLATE, json={**REQUEST, "language_b": "中文"})
                assert invalid.status_code == 400
                assert (await http.put(api, json={"disabled": ["translate", "sessions"]})).status_code == 200
                assert (await http.post(TRANSLATE, json=REQUEST)).status_code == 403
                assert (await http.get("/api/chat/sessions")).status_code == 403
                owner = OTHER
                assert (await http.get(api)).json()["data"]["config"] == initial
            async with factory() as db:
                assert await db.scalar(select(func.count()).select_from(UserWorkbench)) == 1
                assert not (await read_workbench(db, OWNER)).enabled("translate")
                with pytest.raises(HTTPException) as denied:
                    await translation_workflow.dispatch_translation(db, OWNER, DialogueTranslateRequest(**REQUEST))
                assert denied.value.status_code == 403
        assert current_owner() is None

    asyncio.run(scenario())


def test_disabled_knowledge_skips_projection_but_keeps_notes_and_sql_search(tmp_path):
    async def scenario():
        async with database(tmp_path / "notes.db") as factory:
            config = WorkbenchConfig(disabled=["knowledge"])
            async with factory.begin() as db:
                await save_workbench(db, OWNER, config)
            async with factory.begin() as db:
                row = note(tags=[], category="study")
                db.add(row)
            async with factory() as db:
                assert await db.scalar(select(func.count()).select_from(Job)) == 0
                with workbench_scope(OWNER, config):
                    service = NoteService()
                    result = await service.search_notes(db, OWNER, "private")
                    assert [item.id for item in result] == [row.id]
                    assert await service.search_notes(db, OTHER, "private") == []
                    assert await service.get_related_notes(db, row.id, OWNER) == []
            async with factory.begin() as db:
                await save_workbench(db, OWNER, WorkbenchConfig(disabled=["notes"]))
            async with factory.begin() as db:
                assert (await db.get(Note, row.id)).content == "private content"
                await save_workbench(db, OWNER, WorkbenchConfig())
            async with factory() as db:
                assert (await NoteService().get_note(db, row.id, OWNER)).content == "private content"

    asyncio.run(scenario())


def test_queued_enrichment_stops_before_model_when_notes_are_disabled(tmp_path):
    from app.jobs.business_handlers import business_handlers
    from app.jobs.runner import SqlJobRunner

    async def scenario():
        async with database(tmp_path / "queue.db") as factory:
            async with factory.begin() as db:
                await save_workbench(db, OWNER, WorkbenchConfig(disabled=["knowledge"]))
            async with factory.begin() as db:
                row = note()
                db.add(row)
            async with factory.begin() as db:
                assert list(await db.scalars(select(Job.job_type))) == ["e4.note.enrich"]
                await save_workbench(db, OWNER, WorkbenchConfig(disabled=["knowledge", "notes"]))
            tagger = AsyncMock()
            consumer = SqlJobRunner(factory, registry=business_handlers(factory, tagger=tagger), claim_registered_only=True)
            assert await consumer.run_once()
            tagger.assert_not_awaited()
            async with factory() as db:
                assert (await db.get(Note, row.id)).tags is None
                assert (await db.scalar(select(Job))).status == "succeeded"

    asyncio.run(scenario())


def test_disabled_services_reject_before_sql_or_model_calls():
    from app.services.knowledge_service import KnowledgeService
    from app.services.memory_service import memory_service

    async def scenario():
        with workbench_scope(OWNER, WorkbenchConfig(disabled=["notes", "knowledge", "memory"])):
            for call in (NoteService().get_note(None, "id", OWNER), KnowledgeService().handle_get_user_knowledge(OWNER),
                         memory_service.get_memory(None, OWNER, "id")):
                with pytest.raises(HTTPException) as error:
                    await call
                assert error.value.status_code == 403

    asyncio.run(scenario())


def test_disabled_modules_strip_grants_and_preserve_admin_catalog():
    registry = skill_registry.tool_registry
    high = replace(registry.get("current_time"), risk_level="high", requires_confirmation=False)
    assert high.to_public_dict()["requires_confirmation"] is True
    assert not high.requires_confirmation  # The digest still sees the original flag.
    config = WorkbenchConfig(disabled=["notes", "knowledge"], confirmation="block", mcp_tools=False)
    with workbench_scope(OWNER, config):
        tools = {item["id"] for item in registry.public_catalog(for_chat=True)}
        assert "current_time" in tools
        assert not ({"create_note", "related_notes", "rag_summary"} & tools)
        assert not config.permits("current_time", confirmation=True)
        assert not config.permits("external", source="mcp")
    with workbench_scope(OWNER, WorkbenchConfig(disabled=["skills"])):
        assert registry.public_catalog() and registry.public_catalog(for_chat=True) == []


def test_disabled_skills_do_not_require_registry_or_route(tmp_path, monkeypatch):
    from app.services import agent_run_service

    reconcile = AsyncMock(side_effect=AssertionError("registry not needed"))
    monkeypatch.setattr(agent_run_service.skill_service, "reconcile_registry", reconcile)
    monkeypatch.setattr(agent_run_service, "route_skills", AsyncMock(side_effect=AssertionError("routing not needed")))

    async def scenario():
        async with database(tmp_path / "plain.db") as factory:
            async with factory.begin() as db:
                await save_workbench(db, OWNER, WorkbenchConfig(disabled=["skills"], workspace_prompt="简短作答"))
            async with factory() as db:
                plan = await prepare_agent_run(db, OWNER, query="hi", model_config_id=None, prompt_type=None, skill_ids=None, tool_ids=None)
                assert plan.tools == [] and "简短作答" in plan.system_prompt
                assert plan.skill_ids == []

    asyncio.run(scenario())


def test_old_confirmation_cannot_restore_disabled_grants():
    from app.services.confirmation_service import PendingActionBindingError, resolve_confirmed_tool

    action = {"run_id": "run", "registry_revision": 1, "tool_id": "create_note", "tool_digest": "0" * 64}
    for config in (WorkbenchConfig(disabled=["notes"]), WorkbenchConfig(confirmation="block")):
        with workbench_scope(OWNER, config), pytest.raises(PendingActionBindingError, match="workbench"):
            asyncio.run(resolve_confirmed_tool(None, action, OWNER))


def test_legacy_retrieval_ignores_stale_and_missing_notes_after_reactivation(tmp_path, monkeypatch):
    from app.db import db_config
    from app.rag import vector_store
    from app.rag.rag_service import RagService

    async def scenario():
        async with database(tmp_path / "reactivation.db") as factory:
            monkeypatch.setattr(db_config, "AsyncSessionLocal", factory)
            async with factory.begin() as db:
                ref, removed, changed, retained = [note(tags=[], category="study") for _ in range(4)]
                db.add_all([ref, removed, changed, retained])
                await save_workbench(db, OWNER, WorkbenchConfig(disabled=["knowledge"]))
            docs = [Document(page_content=row.content, metadata={"note_id": row.id, "title": "stale"})
                    for row in (removed, changed, retained)]
            async with factory.begin() as db:
                await db.delete(await db.get(Note, removed.id))
                (await db.get(Note, changed.id)).content = "updated"
            async with factory.begin() as db:
                await save_workbench(db, OWNER, WorkbenchConfig())
            store = SimpleNamespace(similarity_search=lambda *args, **kwargs: docs,
                                    similarity_search_with_score=lambda *args, **kwargs: [(item, 0.1) for item in docs])
            rag = object.__new__(RagService)
            rag.user_id = OWNER
            rag.retriever = SimpleNamespace(ainvoke=AsyncMock(return_value=[]))
            rag.vector_store = SimpleNamespace(get_user_notes_store=AsyncMock(return_value=store))
            rag.thinking_callback = rag.retrieval_plan = rag.retrieval_settings = None
            rag.generate_hypothetical_document = AsyncMock(return_value="private")
            results = await rag.retrieve_document("private")
            assert [(doc.metadata["note_id"], doc.metadata["title"]) for doc in results] == [(retained.id, retained.title)]

            service = NoteService()
            monkeypatch.setattr(service, "_get_user_notes_store", AsyncMock(return_value=store))
            empty = SimpleNamespace(similarity_search_with_score=lambda *a, **kw: [])
            monkeypatch.setattr(vector_store, "VectorStoreService", lambda: SimpleNamespace(get_user_rag_store=AsyncMock(return_value=empty)))
            async with factory() as db:
                related = await service.get_related_notes(db, ref.id, OWNER)
                assert [item["id"] for item in related] == [retained.id]

    asyncio.run(scenario())


def test_default_chat_uses_shared_provider(monkeypatch):
    from app.agent import factory

    model = object()
    monkeypatch.setattr(factory, "create_chat_model_from_config", lambda config, streaming: model if config is None and streaming else None)
    assert factory.agent_factory.create_chat_model() is model


def test_translation_stream_uses_authorized_model_and_glossary(monkeypatch):
    model = SimpleNamespace(is_active=True)
    get_config = AsyncMock(return_value=model)
    monkeypatch.setattr(translation_workflow, "get_model_config_service", lambda: SimpleNamespace(get_config=get_config))

    class Provider:
        async def astream(self, messages):
            prompt = messages[0].content
            assert all(word in prompt for word in ("保留格式", "和弦 chord", "你好", "简洁"))
            for part in ["<thi", "nk>internal</thi", "nk>Hello", " ", "world\n", "!"]:
                yield part

    def create(config, streaming):
        assert config == model and streaming
        return Provider()

    monkeypatch.setattr(translate_service, "create_chat_model_from_config", create)

    async def scenario():
        request = DialogueTranslateRequest(**REQUEST, custom_instruction="简洁")
        config = WorkbenchConfig(disabled=["notes", "knowledge"], default_model_id="mine",
                                 workspace_prompt="保留格式", translation_glossary="和弦 chord")
        with workbench_scope(OWNER, config):
            stream = await translation_workflow.dispatch_translation(None, OWNER, request)
            events = [json.loads(line[6:]) async for line in stream]
            assert "".join(item.get("content", "") for item in events) == "Hello world\n!"
            assert events[-1]["event"] == "translation.completed"
            assert [e["type"] for e in events].count("done") == 1
            get_config.assert_awaited_once_with(None, OWNER, "mine")
            get_config.return_value = None
            with pytest.raises(HTTPException) as error:
                await translation_workflow.dispatch_translation(None, OWNER, request.model_copy(update={"model_config_id": "other"}))
            assert error.value.status_code == 404
            with pytest.raises(HTTPException):
                await translation_workflow.dispatch_translation(None, OTHER, request)

    asyncio.run(scenario())


def test_translation_partial_failure_is_never_done(monkeypatch):
    class Provider:
        async def astream(self, messages):
            yield "partial"
            raise RuntimeError("provider details")

    monkeypatch.setattr(translate_service, "create_chat_model_from_config", lambda *a, **kw: Provider())

    async def scenario():
        stream = translate_service.stream_dialogue_translation("中文", "英语", "你好")
        events = [json.loads(line[6:]) async for line in stream]
        assert events[-1]["event"] == "translation.failed"
        assert events[-1]["type"] == "error" and "provider details" not in events[-1]["content"]
        assert not any(item["type"] == "done" for item in events)

    asyncio.run(scenario())
