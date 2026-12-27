"""Small, closed contracts for a single isolated MIDI change."""

from datetime import datetime
from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, NonNegativeInt, PositiveInt, field_validator, model_validator

Hex64 = Annotated[str, Field(pattern="^[a-f0-9]{64}$")]
RunId = Annotated[str, Field(pattern="^[a-f0-9]{16}$")]


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, frozen=True)


class ArrangementPreset(_Strict):
    track: int = Field(ge=1, le=128)
    start_bar: PositiveInt
    end_bar: PositiveInt
    operation: Literal["velocity", "transpose", "echo", "pulse"]

    @model_validator(mode="after")
    def check_range(self) -> Self:
        if not 0 <= self.end_bar - self.start_bar < 16:
            raise ValueError("Invalid arrangement range")
        return self


class ArrangementDraft(ArrangementPreset):
    amount: int

    @model_validator(mode="after")
    def check_bounds(self) -> Self:
        allowed = {
            "velocity": 1 <= abs(self.amount) <= 24,
            "transpose": 1 <= abs(self.amount) <= 12,
            "echo": self.amount in (240, 480, 720, 960),
            "pulse": self.amount in (240, 480, 960),
        }
        if not allowed[self.operation]:
            raise ValueError("Invalid arrangement value")
        return self


class _Change(_Strict):
    project_revision: PositiveInt
    iteration_revision: PositiveInt
    draft: ArrangementDraft
    changed_notes: NonNegativeInt
    added_notes: NonNegativeInt
    total_notes: PositiveInt
    tracks: PositiveInt
    scope: Literal["isolated_arrangement"]
    cubase_applied: Literal[False]

    @field_validator("cubase_applied", mode="before")
    @classmethod
    def check_scope(cls, value):
        if value is not False:
            raise ValueError("Unexpected DAW operation")
        return value


class ArrangementPreview(_Change):
    preview_id: Hex64
    expires_at: datetime


class ArrangementExecution(_Strict):
    preview_id: Hex64
    confirm: Literal["create_isolated_arrangement"]


class ArrangementResult(_Change):
    run_id: RunId
    audited: Literal[True]


class HubArrangement(_Change):
    """Private stdio response. Never serialize this object to a browser or audit log."""

    ok: bool
    plan_id: Hex64 = Field(repr=False)
    confirmation: Hex64 | None = Field(repr=False)
    run_id: RunId | None
    audited: bool

    @model_validator(mode="after")
    def check_phase(self) -> Self:
        if not self.ok or self.audited != (self.run_id is not None) or self.audited == (self.confirmation is not None):
            raise ValueError("Unexpected arrangement phase")
        return self

    def summary(self) -> dict:
        return self.model_dump(include=set(_Change.model_fields))
