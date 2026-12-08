import json
from collections.abc import AsyncIterator
from typing import Any
from urllib.parse import urlparse

import httpx
from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import AIMessage, AIMessageChunk, BaseMessage
from langchain_core.outputs import ChatGeneration, ChatGenerationChunk, ChatResult
from langchain_core.tools import BaseTool
from langchain_core.utils.function_calling import convert_to_openai_tool
from pydantic import Field


def is_loopback_url(url: str) -> bool:
    """Return True when the URL targets localhost / loopback (bypass system proxy)."""
    try:
        host = (urlparse(url).hostname or "").strip().lower()
    except ValueError:
        return False
    return host in {"127.0.0.1", "localhost", "::1"}


class CleanOpenAIChatModel(BaseChatModel):
    """OpenAI-compatible chat model with true SSE streaming and loopback proxy bypass."""

    model_name: str
    api_key: str = ""
    base_url: str
    streaming: bool = False
    temperature: float | None = None
    top_p: float | None = None
    timeout: float = 120.0
    verify_ssl: bool = True
    bound_tools: list[dict[str, Any]] = Field(default_factory=list)

    @property
    def _llm_type(self) -> str:
        return "clean-openai-chat"

    @property
    def _trust_env(self) -> bool:
        return not is_loopback_url(self.base_url)

    def bind_tools(
        self,
        tools: list[dict[str, Any] | type | BaseTool | Any],
        *,
        tool_choice: str | None = None,
        **kwargs: Any,
    ):
        converted = [convert_to_openai_tool(tool) for tool in tools]
        return self.model_copy(update={"bound_tools": converted})

    def _generate(
        self,
        messages: list[BaseMessage],
        stop: list[str] | None = None,
        run_manager: Any | None = None,
        **kwargs: Any,
    ) -> ChatResult:
        payload = self._build_payload(messages, stop=stop, stream=False, **kwargs)
        data = self._post_sync(payload)
        return self._data_to_chat_result(data)

    async def _agenerate(
        self,
        messages: list[BaseMessage],
        stop: list[str] | None = None,
        run_manager: Any | None = None,
        **kwargs: Any,
    ) -> ChatResult:
        payload = self._build_payload(messages, stop=stop, stream=False, **kwargs)
        data = await self._post_async(payload)
        return self._data_to_chat_result(data)

    async def _astream(
        self,
        messages: list[BaseMessage],
        stop: list[str] | None = None,
        run_manager: Any | None = None,
        **kwargs: Any,
    ) -> AsyncIterator[ChatGenerationChunk]:
        payload = self._build_payload(messages, stop=stop, stream=True, **kwargs)
        url = f"{self.base_url.rstrip('/')}/chat/completions"
        headers = self._headers(accept="text/event-stream")

        async with httpx.AsyncClient(
            timeout=self.timeout,
            verify=self.verify_ssl,
            trust_env=self._trust_env,
        ) as client:
            async with client.stream("POST", url, headers=headers, json=payload) as response:
                if response.status_code >= 400:
                    body = (await response.aread()).decode("utf-8", errors="replace")
                    raise RuntimeError(f"{response.status_code} {body}")

                content_type = (response.headers.get("content-type") or "").lower()
                if "application/json" in content_type and "text/event-stream" not in content_type:
                    data = json.loads((await response.aread()).decode("utf-8", errors="replace"))
                    result = self._data_to_chat_result(data)
                    if result.generations:
                        msg = result.generations[0].message
                        text = msg.content if isinstance(msg.content, str) else ""
                        chunk = ChatGenerationChunk(
                            message=AIMessageChunk(
                                content=text,
                                additional_kwargs=dict(msg.additional_kwargs),
                                response_metadata=dict(msg.response_metadata),
                            )
                        )
                        if text and run_manager:
                            await run_manager.on_llm_new_token(text, chunk=chunk)
                        yield chunk
                    return

                async for raw_line in response.aiter_lines():
                    line = raw_line.strip()
                    if not line or not line.startswith("data:"):
                        continue
                    data_str = line[5:].strip()
                    if not data_str or data_str == "[DONE]":
                        continue
                    try:
                        data = json.loads(data_str)
                    except json.JSONDecodeError:
                        continue

                    chunk = self._sse_data_to_chunk(data)
                    if chunk is None:
                        continue
                    text = chunk.message.content if isinstance(chunk.message.content, str) else ""
                    if text and run_manager:
                        await run_manager.on_llm_new_token(text, chunk=chunk)
                    yield chunk

    async def _post_async(self, payload: dict[str, Any]) -> dict[str, Any]:
        url = f"{self.base_url.rstrip('/')}/chat/completions"
        async with httpx.AsyncClient(
            timeout=self.timeout,
            verify=self.verify_ssl,
            trust_env=self._trust_env,
        ) as client:
            response = await client.post(url, headers=self._headers(), json=payload)
        if response.status_code >= 400:
            raise RuntimeError(f"{response.status_code} {response.text}")
        return response.json()

    def _post_sync(self, payload: dict[str, Any]) -> dict[str, Any]:
        url = f"{self.base_url.rstrip('/')}/chat/completions"
        with httpx.Client(
            timeout=self.timeout,
            verify=self.verify_ssl,
            trust_env=self._trust_env,
        ) as client:
            response = client.post(url, headers=self._headers(), json=payload)
        if response.status_code >= 400:
            raise RuntimeError(f"{response.status_code} {response.text}")
        return response.json()

    def _headers(self, accept: str = "application/json") -> dict[str, str]:
        headers = {
            "Content-Type": "application/json",
            "Accept": accept,
            "User-Agent": "Mozilla/5.0",
        }
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        return headers

    @staticmethod
    def _sse_data_to_chunk(data: dict[str, Any]) -> ChatGenerationChunk | None:
        choices = data.get("choices") or []
        if not choices:
            return None
        choice = choices[0] or {}
        delta = choice.get("delta") or {}
        content = delta.get("content") or ""
        raw_tool_calls = delta.get("tool_calls") or []
        tool_call_chunks: list[dict[str, Any]] = []
        for item in raw_tool_calls:
            fn = item.get("function") or {}
            tool_call_chunks.append(
                {
                    "name": fn.get("name"),
                    "args": fn.get("arguments"),
                    "id": item.get("id"),
                    "index": item.get("index", 0),
                }
            )
        finish_reason = choice.get("finish_reason")
        if not content and not tool_call_chunks and not finish_reason:
            return None

        response_metadata: dict[str, Any] = {}
        if finish_reason:
            response_metadata["finish_reason"] = finish_reason
        if data.get("model"):
            response_metadata["model"] = data.get("model")

        return ChatGenerationChunk(
            message=AIMessageChunk(
                content=content,
                tool_call_chunks=tool_call_chunks,
                response_metadata=response_metadata,
            )
        )

    @staticmethod
    def _data_to_chat_result(data: dict[str, Any]) -> ChatResult:
        choice = data.get("choices", [{}])[0]
        message = choice.get("message") or {}
        additional_kwargs: dict[str, Any] = {}
        if message.get("tool_calls"):
            additional_kwargs["tool_calls"] = message["tool_calls"]

        ai_message = AIMessage(
            content=message.get("content") or "",
            additional_kwargs=additional_kwargs,
            response_metadata={
                "id": data.get("id"),
                "model": data.get("model"),
                "finish_reason": choice.get("finish_reason"),
                "usage": data.get("usage"),
            },
        )
        return ChatResult(generations=[ChatGeneration(message=ai_message)])

    def _build_payload(
        self,
        messages: list[BaseMessage],
        stop: list[str] | None = None,
        stream: bool = False,
        **kwargs: Any,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "model": self.model_name,
            "messages": [self._message_to_dict(message) for message in messages],
            "stream": stream,
        }
        if self.temperature is not None:
            payload["temperature"] = self.temperature
        if self.top_p is not None:
            payload["top_p"] = self.top_p
        if stop:
            payload["stop"] = stop
        if self.bound_tools:
            payload["tools"] = self.bound_tools
        return payload

    @staticmethod
    def _message_to_dict(message: BaseMessage) -> dict[str, Any]:
        if message.type == "human":
            return {"role": "user", "content": message.content}
        if message.type == "ai":
            data: dict[str, Any] = {"role": "assistant", "content": message.content or ""}
            tool_calls = message.additional_kwargs.get("tool_calls")
            if tool_calls:
                data["tool_calls"] = tool_calls
                if not message.content:
                    data["content"] = None
            return data
        if message.type == "system":
            return {"role": "system", "content": message.content}
        if message.type == "tool":
            return {
                "role": "tool",
                "content": message.content,
                "tool_call_id": getattr(message, "tool_call_id", None),
            }

        role = getattr(message, "role", None) or message.type
        data = {"role": role, "content": message.content}
        if message.additional_kwargs:
            data.update(json.loads(json.dumps(message.additional_kwargs, default=str)))
        return data
