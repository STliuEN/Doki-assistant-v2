"""Public music responses. Never pass an MCP object through to an API consumer."""

from datetime import UTC, datetime
from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, NonNegativeInt, PositiveInt, field_validator, model_validator

MusicScope = Literal["project", "resources"]
Label = Annotated[str, Field(min_length=1, max_length=80, pattern=r"^[\p{L}\p{N} _.,+#()（）·-]+$")]
Percent = Annotated[float, Field(ge=0, le=100)]


class MusicConsent(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    confirmation_token: str = Field(pattern="^[0-9a-f]{64}$")


class Permission(BaseModel):
    available: bool
    granted: bool
    alias: Label | None = None
    confirmation_token: str | None = None


class MusicAccess(BaseModel):
    project: Permission
    resources: Permission


class Summary(BaseModel):
    model_config = ConfigDict(strict=True, allow_inf_nan=False, extra="ignore")


class Iteration(Summary):
    revision: PositiveInt
    start_bar: PositiveInt
    end_bar: PositiveInt
    notes: PositiveInt
    tracks: PositiveInt
    trimmed_notes: NonNegativeInt
    vocal_render: Literal["rendered", "skipped", "blocked", "failed"]
    vocal_mixed: bool
    lufs_integrated: float | None
    true_peak_db: float
    clipped_samples: NonNegativeInt
    cubase_validated: bool
    cubase_applied: Literal[False]

    @field_validator("cubase_applied", mode="before")
    @classmethod
    def require_explicit_false(cls, value):
        if value is not False:
            raise ValueError("Unsupported DAW state")
        return value

    @model_validator(mode="after")
    def bounds(self) -> Self:
        if self.start_bar > self.end_bar or self.trimmed_notes > self.notes:
            raise ValueError("Invalid iteration")
        return self


class AudioSpec(Summary):
    sample_rate: PositiveInt
    bit_depth: PositiveInt
    ppq: PositiveInt


class Position(Summary):
    bar: PositiveInt
    beat: float = Field(ge=1)


class Tempo(Position):
    bpm: float = Field(gt=20, lt=400)


class Section(Position):
    name: Label


class Signature(Summary):
    bar: PositiveInt
    numerator: PositiveInt
    denominator: Literal[1, 2, 4, 8, 16, 32]


class Grid(Summary):
    total_bars: PositiveInt
    pickup_beats: float = Field(default=0, ge=0)
    tempo_events: list[Tempo]
    time_signatures: list[Signature]
    sections: list[Section] = Field(default_factory=list)


class Part(Summary):
    part_name: Label
    version: Label
    status: Literal["confirmed", "needs_review", "candidate"]
    pending_count: NonNegativeInt


class Snapshot(Summary):
    captured_at: datetime = Field(default_factory=lambda: datetime.now(UTC))


class MusicProject(Snapshot):
    alias: Label
    revision: PositiveInt
    workflow: Literal["original", "transcription"] | None = None
    latest_iteration: Iteration | None = None
    audio_spec: AudioSpec | None = None
    grid_summary: Grid | None = None
    part_adoptions: list[Part]
    track_count: NonNegativeInt
    asset_count: NonNegativeInt

    @model_validator(mode="after")
    def revision_order(self) -> Self:
        if self.latest_iteration and self.latest_iteration.revision > self.revision:
            raise ValueError("Invalid production revision")
        return self


class GpuUsage(Summary):
    load_percent: Percent
    used_mib: NonNegativeInt
    total_mib: PositiveInt


class CubaseStatus(Summary):
    protected: bool | None


class JobLimits(Summary):
    jobs: NonNegativeInt
    threads_per_job: PositiveInt
    realtime: bool


class MusicResources(Snapshot):
    cpu_percent: Percent
    logical_processors: PositiveInt | None
    available_mib: NonNegativeInt
    total_mib: PositiveInt
    gpu: list[GpuUsage] | None
    cubase: list[CubaseStatus]
    effective: JobLimits
