from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class DialogueTranslateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    event: Literal["translation.requested"] = "translation.requested"
    language_a: str = Field(max_length=64)
    language_b: str = Field(max_length=64)
    text: str = Field(max_length=100000)
    model_config_id: str | None = None
    fast_mode: bool = True
    custom_instruction: str | None = Field(default=None, max_length=2000)
