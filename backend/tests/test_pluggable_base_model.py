from __future__ import annotations

import asyncio
import importlib.util
from pathlib import Path

import httpx
import pytest
from langchain_core.messages import HumanMessage

from app.services.model_config_service import ModelConfigService
from app.utils.clean_openai_chat import CleanOpenAIChatModel, is_loopback_url
from app.utils.clean_openai_embeddings import CleanOpenAIEmbeddings
from app.utils.factory import ChatModelFactory, EmbedModelFactory, VisionModelFactory
from app.utils.model_provider import create_default_chat_model, create_openai_compatible_embedding_model


def _load_local_gateway_mcp_module():
    path = Path(__file__).resolve().parents[1] / "mcp_servers" / "local_model_gateway_server.py"
    spec = importlib.util.spec_from_file_location("local_model_gateway_server", path)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_is_loopback_url_and_trust_env() -> None:
    assert is_loopback_url("http://127.0.0.1:8088/v1") is True
    assert is_loopback_url("http://localhost:8080/v1") is True
    assert is_loopback_url("http://[::1]:8088/v1") is True
    assert is_loopback_url("https://api.openai.com/v1") is False

    local_model = CleanOpenAIChatModel(model_name="Qwen4-35B-A3B", base_url="http://127.0.0.1:8088/v1")
    remote_model = CleanOpenAIChatModel(model_name="gpt-4o", base_url="https://api.openai.com/v1", api_key="sk-test")
    assert local_model._trust_env is False
    assert remote_model._trust_env is True
    assert "Authorization" not in local_model._headers()
    assert remote_model._headers()["Authorization"] == "Bearer sk-test"


def test_clean_openai_chat_model_true_sse_astream(monkeypatch: pytest.MonkeyPatch) -> None:
    sse_lines = [
        'data: {"id":"1","model":"Qwen4-35B-A3B","choices":[{"delta":{"content":"你"}}]}',
        "",
        "data: {malformed-json",
        'data: {"id":"1","model":"Qwen4-35B-A3B","choices":[{"delta":{"content":"好"}}]}',
        (
            'data: {"id":"1","model":"Qwen4-35B-A3B","choices":[{"delta":{"tool_calls":'
            '[{"index":0,"id":"call_1","function":{"name":"ping","arguments":"{}"}}]},'
            '"finish_reason":"tool_calls"}]}'
        ),
        "data: [DONE]",
    ]

    class _FakeStreamResponse:
        status_code = 200
        headers = {"content-type": "text/event-stream"}

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def aiter_lines(self):
            for line in sse_lines:
                yield line

    captured: dict = {}

    class _FakeAsyncClient:
        def __init__(self, **kwargs):
            captured["client_kwargs"] = kwargs

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        def stream(self, method: str, url: str, headers=None, json=None):
            captured["method"] = method
            captured["url"] = url
            captured["json"] = json
            return _FakeStreamResponse()

    monkeypatch.setattr(httpx, "AsyncClient", _FakeAsyncClient)

    model = CleanOpenAIChatModel(
        model_name="Qwen4-35B-A3B",
        base_url="http://127.0.0.1:8088/v1",
        streaming=True,
    )

    async def collect():
        return [chunk async for chunk in model._astream([HumanMessage(content="hi")])]

    chunks = asyncio.run(collect())
    assert captured["client_kwargs"]["trust_env"] is False
    assert captured["json"]["stream"] is True
    assert "".join(str(c.message.content) for c in chunks) == "你好"
    assert chunks[-1].message.tool_call_chunks[0]["name"] == "ping"
    assert chunks[-1].message.response_metadata["finish_reason"] == "tool_calls"


def test_clean_openai_embeddings_batch_order_and_headers(monkeypatch: pytest.MonkeyPatch) -> None:
    requests = []
    client_options = []

    class _FakeClient:
        def __init__(self, **kwargs):
            client_options.append(kwargs)

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, headers=None, json=None):
            requests.append((url, headers, json))
            return httpx.Response(
                200,
                request=httpx.Request("POST", url),
                json={"data": [{"index": i, "embedding": [float(i)]} for i in reversed(range(len(json["input"])))]},
            )

    monkeypatch.setattr(httpx, "Client", _FakeClient)
    local = CleanOpenAIEmbeddings("embed", "http://127.0.0.1:8088/v1", batch_size=2, dimensions=768)
    assert local._trust_env is False
    assert "Authorization" not in local._headers()
    assert local.embed_documents([]) == []
    assert local.embed_documents(["a", "b", "c"]) == [[0.0], [1.0], [0.0]]
    assert client_options[0]["trust_env"] is False
    assert [call[2]["input"] for call in requests] == [["a", "b"], ["c"]]
    assert all(call[2]["dimensions"] == 768 for call in requests)

    remote = CleanOpenAIEmbeddings("embed", "https://api.example/v1", api_key="secret")
    assert remote._trust_env is True
    assert remote._headers()["Authorization"] == "Bearer secret"
    remote.embed_documents(["remote"])
    assert client_options[-1]["trust_env"] is True
    assert create_openai_compatible_embedding_model("embed", "http://localhost:8088").base_url == "http://localhost:8088/v1"


def test_clean_openai_embeddings_query_and_async(monkeypatch: pytest.MonkeyPatch) -> None:
    class _FakeClient:
        def __init__(self, **kwargs):
            self.options = kwargs

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, headers=None, json=None):
            return httpx.Response(
                200,
                request=httpx.Request("POST", url),
                json={"data": [{"index": index, "embedding": [1.0, 2.0]} for index, _ in enumerate(json["input"])]},
            )

    class _FakeAsyncClient:
        def __init__(self, **kwargs):
            self.options = kwargs

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, headers=None, json=None):
            return httpx.Response(
                200,
                request=httpx.Request("POST", url),
                json={"data": [{"index": index, "embedding": [1.0, 2.0]} for index, _ in enumerate(json["input"])]},
            )

    monkeypatch.setattr(httpx, "Client", _FakeClient)
    monkeypatch.setattr(httpx, "AsyncClient", _FakeAsyncClient)
    model = CleanOpenAIEmbeddings("embed", "http://localhost:8088/v1")
    assert model.embed_query("q") == [1.0, 2.0]

    async def _check_async():
        assert await model.aembed_documents([]) == []
        assert await model.aembed_documents(["a", "b"]) == [[1.0, 2.0], [1.0, 2.0]]
        assert await model.aembed_query("q") == [1.0, 2.0]

    asyncio.run(_check_async())


def test_embed_model_factory_openai_compatible_config_and_fallback(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("EMBED_MODEL_TYPE", "OPENAI_COMPATIBLE")
    monkeypatch.setenv("OPENAI_COMPATIBLE_BASE_URL", "http://127.0.0.1:8088")
    monkeypatch.setenv("OPENAI_COMPATIBLE_API_KEY", "shared")
    monkeypatch.setenv("OPENAI_COMPATIBLE_EMBED_BATCH_SIZE", "7")
    monkeypatch.setenv("OPENAI_COMPATIBLE_EMBED_DIMENSIONS", "1024")
    for key in ("OPENAI_COMPATIBLE_EMBED_BASE_URL", "OPENAI_COMPATIBLE_EMBED_API_KEY", "OPENAI_COMPATIBLE_EMBED_MODEL_NAME"):
        monkeypatch.delenv(key, raising=False)
    model = EmbedModelFactory().generator()
    assert isinstance(model, CleanOpenAIEmbeddings)
    assert model.model_name == "Qwen3-Embedding-0.6B"
    assert model.base_url == "http://127.0.0.1:8088/v1"
    assert model.api_key == "shared"
    assert model.batch_size == 7
    assert model.dimensions == 1024

    monkeypatch.setenv("OPENAI_COMPATIBLE_EMBED_BASE_URL", "https://embed.example/v1")
    monkeypatch.setenv("OPENAI_COMPATIBLE_EMBED_API_KEY", "independent")
    model = EmbedModelFactory().generator()
    assert model.base_url == "https://embed.example/v1"
    assert model.api_key == "independent"


def test_pluggable_openai_compatible_base_model_factories_and_system_default(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LLM_TYPE", "OPENAI_COMPATIBLE")
    monkeypatch.setenv("VISION_MODEL_TYPE", "OPENAI_COMPATIBLE")
    monkeypatch.setenv("OPENAI_COMPATIBLE_PROVIDER", "local-qwen4")
    monkeypatch.setenv("OPENAI_COMPATIBLE_BASE_URL", "http://127.0.0.1:8088")
    monkeypatch.setenv("OPENAI_COMPATIBLE_API_KEY", "local-no-key")
    monkeypatch.setenv("OPENAI_COMPATIBLE_MODEL_NAME", "Qwen4-35B-A3B")
    monkeypatch.setenv("OPENAI_COMPATIBLE_TIMEOUT_SECONDS", "150")

    default_model = create_default_chat_model(streaming=True)
    factory_chat = ChatModelFactory().generator()
    factory_vision = VisionModelFactory().generator()
    sys_cfg = ModelConfigService().get_system_default_config()

    for m in (default_model, factory_chat, factory_vision):
        assert isinstance(m, CleanOpenAIChatModel)
        assert m.model_name == "Qwen4-35B-A3B"
        assert m.base_url == "http://127.0.0.1:8088/v1"
        assert m.timeout == 150.0
        assert m._trust_env is False

    assert factory_chat.streaming is True
    assert factory_vision.streaming is False
    assert sys_cfg.provider == "local-qwen4"
    assert sys_cfg.model_name == "Qwen4-35B-A3B"
    assert sys_cfg.base_url == "http://127.0.0.1:8088/v1"


def test_local_model_gateway_mcp_tools(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    mod = _load_local_gateway_mcp_module()
    calls: list[tuple[str, str, dict | None]] = []

    def fake_request(method: str, path: str, payload=None, timeout: float = 90.0):
        calls.append((method, path, payload))
        if path == "/admin/status":
            return {"running": False, "mode": "stopped", "vram_used_mib": 4100}
        if path == "/admin/wake":
            return {"running": True, "mode": "vision" if payload and payload.get("vision") else "text"}
        if path == "/admin/sleep":
            return {"running": False, "released": True}
        if path == "/v1/chat/completions":
            return {"model": "Qwen4-35B-A3B", "choices": [{"message": {"content": "ok"}}], "usage": {"total_tokens": 5}}
        raise AssertionError(f"Unexpected path: {path}")

    monkeypatch.setattr(mod, "_request_json", fake_request)

    assert mod.local_model_status()["running"] is False
    assert mod.wake_local_model(vision=True, idle_timeout_sec=180)["mode"] == "vision"
    assert mod.sleep_local_model()["released"] is True

    with pytest.raises(RuntimeError, match="asleep"):
        mod.ask_local_model("hello", auto_wake=False)

    img = tmp_path / "sample.png"
    img.write_bytes(b"\x89PNG\r\n\x1a\n")
    res = mod.ask_local_model("describe this", image_path=str(img), auto_wake=True, model="Qwen4-35B-A3B")
    assert res["content"] == "ok"
    assert calls[-1][1] == "/v1/chat/completions"
    assert isinstance(calls[-1][2]["messages"][0]["content"], list)
