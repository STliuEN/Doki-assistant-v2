import os

from langchain_community.chat_models import ChatTongyi
from langchain_ollama import ChatOllama, OllamaEmbeddings

from app.models.model_config import UserModelConfig
from app.utils.clean_openai_chat import CleanOpenAIChatModel
from app.utils.clean_openai_embeddings import CleanOpenAIEmbeddings
from app.utils.crypto_utils import decrypt_text

LOCAL_OLLAMA_CLIENT_KWARGS = {"trust_env": False}


def normalize_openai_base_url(base_url: str) -> str:
    value = (base_url or "").strip().rstrip("/")
    if not value:
        return value
    if value.endswith("/v1"):
        return value
    return f"{value}/v1"


def _default_openai_compatible_timeout() -> float:
    raw = os.getenv("OPENAI_COMPATIBLE_TIMEOUT_SECONDS", "120").strip()
    try:
        return max(5.0, float(raw))
    except ValueError:
        return 120.0


def _default_openai_compatible_embed_timeout() -> float:
    raw = (
        os.getenv("OPENAI_COMPATIBLE_EMBED_TIMEOUT_SECONDS")
        or os.getenv("OPENAI_COMPATIBLE_TIMEOUT_SECONDS")
        or "120"
    ).strip()
    try:
        return max(5.0, float(raw))
    except ValueError:
        return 120.0


def create_openai_compatible_embedding_model(
    model_name: str, base_url: str, api_key: str = "", timeout: float | None = None, batch_size: int = 32, dimensions: int | None = None
) -> CleanOpenAIEmbeddings:
    return CleanOpenAIEmbeddings(
        model_name=model_name,
        base_url=normalize_openai_base_url(base_url),
        api_key=api_key,
        timeout=timeout if timeout is not None else _default_openai_compatible_embed_timeout(),
        batch_size=batch_size,
        dimensions=dimensions,
    )


def create_openai_compatible_chat_model(
    model_name: str,
    base_url: str,
    api_key: str = "",
    streaming: bool = True,
    timeout: float | None = None,
) -> CleanOpenAIChatModel:
    return CleanOpenAIChatModel(
        model_name=model_name,
        api_key=api_key,
        base_url=normalize_openai_base_url(base_url),
        streaming=streaming,
        timeout=timeout if timeout is not None else _default_openai_compatible_timeout(),
    )


def create_default_chat_model(streaming: bool = True):
    llm_type = os.getenv("LLM_TYPE", "ALIYUN").strip().upper()
    if llm_type == "OLLAMA":
        model_name = os.getenv("OLLAMA_MODEL_NAME", os.getenv("OLLAMA_CHAT_MODEL_NAME", "qwen3:7b"))
        base_url = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
        return create_ollama_chat_model(
            model_name=model_name,
            base_url=base_url,
            streaming=streaming,
        )
    if llm_type == "OPENAI_COMPATIBLE":
        model_name = os.getenv("OPENAI_COMPATIBLE_MODEL_NAME", os.getenv("CHAT_MODEL_NAME", "local-model"))
        base_url = os.getenv("OPENAI_COMPATIBLE_BASE_URL", "http://127.0.0.1:8088/v1")
        api_key = os.getenv("OPENAI_COMPATIBLE_API_KEY", "")
        return create_openai_compatible_chat_model(
            model_name=model_name,
            base_url=base_url,
            api_key=api_key,
            streaming=streaming,
        )
    model_name = os.getenv("ALIYUN_MODEL_NAME", os.getenv("CHAT_MODEL_NAME", "qwen3-max"))
    api_key = os.getenv("ALIYUN_ACCESS_KEY_SECRET")
    base_url = os.getenv("ALIYUN_BASE_URL")
    return ChatTongyi(
        model=model_name,
        api_key=api_key,
        base_url=base_url,
        streaming=streaming,
        top_p=0.7,
    )


def create_ollama_chat_model(model_name: str, base_url: str | None = None, streaming: bool = True) -> ChatOllama:
    return ChatOllama(
        model=model_name,
        base_url=base_url or "http://localhost:11434",
        streaming=streaming,
        top_p=0.7,
        client_kwargs={**LOCAL_OLLAMA_CLIENT_KWARGS},
    )


def create_ollama_embedding_model(model_name: str, base_url: str | None = None) -> OllamaEmbeddings:
    return OllamaEmbeddings(
        model=model_name,
        base_url=base_url or "http://localhost:11434",
        client_kwargs={**LOCAL_OLLAMA_CLIENT_KWARGS},
    )


def create_chat_model_from_config(config: UserModelConfig | None, streaming: bool = True):
    if config is None or config.model_type == "default":
        return create_default_chat_model(streaming=streaming)

    if config.model_type == "ollama":
        return create_ollama_chat_model(
            model_name=config.model_name,
            base_url=config.base_url,
            streaming=streaming,
        )

    if config.model_type == "openai_compatible":
        return create_openai_compatible_chat_model(
            model_name=config.model_name,
            api_key=decrypt_text(config.api_key_encrypted),
            base_url=config.base_url,
            streaming=streaming,
        )

    raise ValueError(f"Unsupported model_type: {config.model_type}")
