from __future__ import annotations

from typing import Any

import httpx
from langchain_core.embeddings import Embeddings

from app.utils.clean_openai_chat import is_loopback_url


class CleanOpenAIEmbeddings(Embeddings):
    """OpenAI-compatible embeddings client with loopback proxy bypass."""

    def __init__(
        self,
        model_name: str,
        base_url: str,
        api_key: str = "",
        timeout: float = 120.0,
        batch_size: int = 32,
        dimensions: int | None = None,
        verify_ssl: bool = True,
    ) -> None:
        self.model_name = model_name
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self.timeout = timeout
        self.batch_size = max(1, int(batch_size))
        self.dimensions = dimensions
        self.verify_ssl = verify_ssl
        self._trust_env = not is_loopback_url(self.base_url)

    def _headers(self) -> dict[str, str]:
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        return headers

    def _payload(self, batch: list[str]) -> dict[str, Any]:
        payload: dict[str, Any] = {"model": self.model_name, "input": batch}
        if self.dimensions is not None:
            payload["dimensions"] = self.dimensions
        return payload

    @staticmethod
    def _parse_response(response: httpx.Response, expected_count: int) -> list[list[float]]:
        try:
            response.raise_for_status()
            data = response.json()["data"]
            if not isinstance(data, list) or len(data) != expected_count:
                raise ValueError(f"expected {expected_count} embedding items")
            indexed: list[tuple[int, list[float]]] = []
            for item in data:
                index = item["index"]
                embedding = item["embedding"]
                if not isinstance(index, int) or not isinstance(embedding, list):
                    raise ValueError("invalid embedding item")
                indexed.append((index, embedding))
            indexed.sort(key=lambda entry: entry[0])
            if [index for index, _ in indexed] != list(range(expected_count)):
                raise ValueError("embedding indexes are missing, duplicated, or out of range")
            return [[float(value) for value in embedding] for _, embedding in indexed]
        except (httpx.HTTPStatusError, KeyError, TypeError, ValueError) as exc:
            raise RuntimeError(f"OpenAI-compatible embeddings response error: {exc}; body={response.text[:500]}") from exc

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        output: list[list[float]] = []
        try:
            with httpx.Client(timeout=self.timeout, trust_env=self._trust_env, verify=self.verify_ssl) as client:
                for start in range(0, len(texts), self.batch_size):
                    batch = texts[start : start + self.batch_size]
                    response = client.post(f"{self.base_url}/embeddings", headers=self._headers(), json=self._payload(batch))
                    output.extend(self._parse_response(response, len(batch)))
        except httpx.HTTPError as exc:
            raise RuntimeError(f"OpenAI-compatible embeddings request failed: {exc}") from exc
        return output

    def embed_query(self, text: str) -> list[float]:
        return self.embed_documents([text])[0]

    async def aembed_documents(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        output: list[list[float]] = []
        try:
            async with httpx.AsyncClient(timeout=self.timeout, trust_env=self._trust_env, verify=self.verify_ssl) as client:
                for start in range(0, len(texts), self.batch_size):
                    batch = texts[start : start + self.batch_size]
                    response = await client.post(f"{self.base_url}/embeddings", headers=self._headers(), json=self._payload(batch))
                    output.extend(self._parse_response(response, len(batch)))
        except httpx.HTTPError as exc:
            raise RuntimeError(f"OpenAI-compatible embeddings request failed: {exc}") from exc
        return output

    async def aembed_query(self, text: str) -> list[float]:
        return (await self.aembed_documents([text]))[0]
