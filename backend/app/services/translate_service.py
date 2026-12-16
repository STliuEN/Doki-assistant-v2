from collections.abc import AsyncGenerator
from typing import Any

from langchain_core.messages import HumanMessage

from app.core.logger_handler import logger
from app.models.model_config import UserModelConfig
from app.schemas.sse import encode_sse
from app.utils.model_provider import create_chat_model_from_config
from app.utils.prompt_loader import load_prompt


def _sse_event(payload: dict[str, Any]) -> str:
    return encode_sse(payload)


def _content_to_text(content: Any) -> str:
    if content is None:
        return ""
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts: list[str] = []
        for item in content:
            if isinstance(item, dict):
                parts.append(str(item.get("text") or item.get("content") or ""))
            else:
                parts.append(str(item))
        return "".join(parts)
    return str(content)


class _TranslationText:
    """Filter provider reasoning tags, including markers split across SSE chunks."""

    def __init__(self):
        self.pending = ""
        self.thinking = False

    def feed(self, text: str, *, final: bool = False) -> str:
        self.pending += text
        output = []
        while self.pending:
            marker = "</think>" if self.thinking else "<think>"
            lower = self.pending.lower()
            index = lower.find(marker)
            if index >= 0:
                if not self.thinking:
                    output.append(self.pending[:index])
                self.pending = self.pending[index + len(marker):]
                self.thinking = not self.thinking
                continue
            # Keep only a possible prefix of the next marker.
            keep = 0
            if not final:
                for size in range(1, len(marker)):
                    if lower.endswith(marker[:size]):
                        keep = size
            boundary = len(self.pending) - keep
            if not self.thinking:
                output.append(self.pending[:boundary])
            self.pending = self.pending[boundary:]
            break
        return "".join(output)


def _format_prompt(
    language_a: str,
    language_b: str,
    text: str,
    fast_mode: bool,
    custom_instruction: str | None = None,
) -> str:
    template = load_prompt("bidirectional_translate_prompt")
    mode_instruction = (
        "快速实时翻译模式。禁止输出思考过程，禁止输出 <think>、</think>、推理说明或判断依据。只输出简洁译文。"
        if fast_mode
        else "整篇翻译模式。可以进行必要的内部思考来保证整段内容一致，但最终只输出译文。"
    )
    body = template.format(
        language_a=language_a.strip(),
        language_b=language_b.strip(),
        mode_instruction=mode_instruction,
        text=text.strip(),
    )
    extra = (custom_instruction or "").strip()
    if extra:
        body = f"用户额外翻译要求：{extra}\n\n{body}"
    if fast_mode:
        return "/no_think\n" + body
    return body


async def stream_dialogue_translation(
    language_a: str,
    language_b: str,
    text: str,
    model_config: UserModelConfig | None = None,
    fast_mode: bool = True,
    custom_instruction: str | None = None,
) -> AsyncGenerator[str, None]:
    yield _sse_event({"type": "response", "content": ""})

    try:
        prompt = _format_prompt(
            language_a,
            language_b,
            text,
            fast_mode=fast_mode,
            custom_instruction=custom_instruction,
        )
        model = create_chat_model_from_config(model_config, streaming=True)

        visible = _TranslationText()
        received = False
        async for chunk in model.astream([HumanMessage(content=prompt)]):
            content = visible.feed(_content_to_text(getattr(chunk, "content", chunk)))
            if content:
                received = received or bool(content.strip())
                yield _sse_event({"type": "response", "content": content})

        tail = visible.feed("", final=True)
        if tail:
            received = received or bool(tail.strip())
            yield _sse_event({"type": "response", "content": tail})
        if not received:
            response = await model.ainvoke([HumanMessage(content=prompt)])
            content = _TranslationText().feed(_content_to_text(getattr(response, "content", response)), final=True)
            if not content.strip():
                raise ValueError("Empty translation")
            yield _sse_event({"type": "response", "content": content})

        yield _sse_event({"type": "done", "event": "translation.completed"})
    except Exception:
        logger.exception("双语实时翻译失败")
        yield _sse_event({"type": "error", "event": "translation.failed", "content": "翻译失败，请检查模型配置后重试"})
