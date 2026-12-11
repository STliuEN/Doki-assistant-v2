import asyncio
import json
import re
from pathlib import Path
from types import SimpleNamespace

import httpx
import yaml
from sqlalchemy import select

from app.jobs.business_handlers import business_handlers
from app.jobs.runner import SqlJobRunner
from app.models.embedding_config import UserEmbeddingConfig
from app.models.projection_domain import RagGeneration, RagGenerationHead
from app.models.rag_runtime import RagArtifact, RagUserState
from app.rag.projection import embedding as projection_embedding
from app.rag.projection.chroma_adapter import ChromaProjectionAdapter
from app.rag.projection.contracts import Chunk
from app.rag.projection.service import E5ProjectionService
from app.rag.projection.sources import digest
from tests.test_e4_business_authority import note
from tests.test_e5_rag_projection import adapter, e5_database

ROOT = Path(__file__).parents[2]
CONTRACT = json.loads((ROOT / "contracts/rag_projection_storage_v1.json").read_text(encoding="utf-8"))
QUERY_EMBEDDING = CONTRACT["query_embedding"]
OLLAMA_MODEL = "qwen3-embedding:0.6b"
OLLAMA_DIGEST = "d" * 64


def test_projection_orm_tables_and_columns_match_contract() -> None:
    models = {
        RagUserState.__tablename__: RagUserState,
        RagGenerationHead.__tablename__: RagGenerationHead,
        RagGeneration.__tablename__: RagGeneration,
        RagArtifact.__tablename__: RagArtifact,
        UserEmbeddingConfig.__tablename__: UserEmbeddingConfig,
    }
    for table_name, specification in CONTRACT["mysql"]["required_tables"].items():
        model = models[table_name]
        assert model.__tablename__ == table_name
        assert set(specification["columns"]).issubset(model.__table__.columns.keys())


def test_chroma_locator_metadata_and_config_match_contract() -> None:
    chroma = CONTRACT["chroma"]
    pattern = re.compile(chroma["collection_name_pattern"])
    generation = "d9428888-122b-11e1-b85c-61cd3cbb3210"
    for kind in ("knowledge", "notes"):
        assert pattern.fullmatch(ChromaProjectionAdapter.locator(kind, generation))
    chunk = Chunk("chunk", "body", "source", "a" * 64, "knowledge", 1, "title", 2)
    metadata = ChromaProjectionAdapter._metadata(chunk, "owner", generation)
    assert set(chroma["chunk_metadata"]["required_keys"]).issubset(metadata)
    accepted = [set(variant) for variant in chroma["collection_metadata"]["exact_accepted_variants"]]
    adapter = object.__new__(ChromaProjectionAdapter)
    observed = {}

    class FakeClient:
        def create_collection(self, name, metadata, embedding_function):
            observed.update(metadata)
            return type("Collection", (), {"metadata": metadata})()

    adapter._client = lambda: FakeClient()
    adapter._collection(ChromaProjectionAdapter.locator("knowledge", generation), "owner", generation, create=True)
    assert set(observed) in accepted


def test_example_config_is_disabled_read_only_and_uses_placeholders() -> None:
    config = yaml.safe_load((ROOT / "backend/app/config/mcp.example.yaml").read_text(encoding="utf-8"))
    server = next(item for item in config["servers"] if item["id"] == "doki_rag_mcp")
    assert server["enabled"] is False
    assert server["transport"] == "stdio"
    assert server["command"] == "uv"
    assert server["args"] == ["run", "--project", "<path-to-doki-rag-mcp>", "--frozen", "doki-rag-mcp"]
    assert set(server["allow_tools"]) == {
        "rag_search", "rag_list_sources", "rag_get_source_chunks", "rag_search_and_summarize", "rag_status"
    }
    assert "user" not in str(server["env"]).lower() or all(value.startswith("<") for value in server["env"].values())
    assert not re.search(r"(?:[A-Z]:\\Users\\|/home/[^/]+/|/Users/[^/]+/)", str(server), re.I)
    assert all(isinstance(value, str) and value.startswith("<") and value.endswith(">") for value in server["env"].values())


def test_fingerprint_algorithm_matches_contract_test_vector() -> None:
    vector = QUERY_EMBEDDING["fingerprint"]["test_vector"]
    assert digest(vector["embedding_config"]) == vector["fingerprint"]


def fake_ollama(monkeypatch) -> None:
    def handler(request):
        if request.url.path == "/api/tags":
            return httpx.Response(200, json={"models": [{"name": OLLAMA_MODEL, "digest": OLLAMA_DIGEST}]})
        if request.url.path == "/api/show":
            return httpx.Response(200, json={"model_info": {"qwen3.embedding_length": 3}})
        return httpx.Response(404)

    transport = httpx.MockTransport(handler)
    monkeypatch.setattr(projection_embedding, "httpx", SimpleNamespace(
        AsyncClient=lambda **kwargs: httpx.AsyncClient(transport=transport, **kwargs)))


def test_rebuild_records_embedding_identity_that_satisfies_contract(tmp_path, monkeypatch) -> None:
    monkeypatch.setenv("EMBED_MODEL_TYPE", "OLLAMA")
    monkeypatch.setenv("TEXT_EMBEDDING_MODEL_NAME", OLLAMA_MODEL)
    monkeypatch.setenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434")
    fake_ollama(monkeypatch)

    async def scenario():
        async with e5_database(tmp_path / "contract.db", monkeypatch) as factory:
            async with factory() as db:
                db.add(note(tags=[], category="study"))
                await db.commit()
            # Default snapshot_provider: the real model_snapshot against the fake Ollama API.
            service = E5ProjectionService(factory, adapter=adapter(tmp_path / "vectors"))

            async def project(session, kind, payload, context):
                return await service.rebuild(session, payload["owner_id"], context)

            consumer = SqlJobRunner(
                factory, registry=business_handlers(factory, projector=project), claim_registered_only=True
            )
            assert await consumer.run_once()
            async with factory() as db:
                heads = list(await db.scalars(select(RagGenerationHead)))
                return [
                    (await db.get(RagGeneration, head.active_generation_id),
                     await db.get(RagArtifact, head.active_generation_id))
                    for head in heads
                ]

    records = asyncio.run(scenario())
    assert len(records) == 2
    config = records[0][1].embedding_config
    assert set(config) == set(QUERY_EMBEDDING["embedding_config_keys"])
    for field, supported in QUERY_EMBEDDING["supported_values"].items():
        value = config[field].lower() if field in {"provider", "model_type"} else config[field]
        assert value in supported
    assert type(config["dimension"]) is int and config["dimension"] == 3
    assert all(isinstance(value, str) and value for key, value in config.items() if key != "dimension")
    assert (config["model_name"], config["model_digest"]) == (OLLAMA_MODEL, OLLAMA_DIGEST)
    for generation, artifact in records:
        assert artifact.embedding_config == config
        assert generation.embedding_fingerprint == digest(artifact.embedding_config)
        assert artifact.receipt["dimension"] == config["dimension"]
        assert artifact.receipt["embedding_config"] == artifact.embedding_config
