import json
import re
from pathlib import Path

import yaml

from app.models.embedding_config import UserEmbeddingConfig
from app.models.projection_domain import RagGeneration, RagGenerationHead
from app.models.rag_runtime import RagArtifact, RagUserState
from app.rag.projection.chroma_adapter import ChromaProjectionAdapter
from app.rag.projection.contracts import Chunk

ROOT = Path(__file__).parents[2]
CONTRACT = json.loads((ROOT / "contracts/rag_projection_storage_v1.json").read_text(encoding="utf-8"))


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
