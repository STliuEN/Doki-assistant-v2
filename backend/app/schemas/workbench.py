"""The closed set of built-in pages and the user's single workbench policy."""

from typing import Literal, Self, get_args

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.rag.mcp_bridge import doki_rag_mcp_enabled

ModuleId = Literal["chat", "translate", "sessions", "skills", "tools", "memory", "notes", "knowledge", "music"]
MODULE_IDS = get_args(ModuleId)
NOTE_TOOLS = ("create_note", "note_stats", "search_notes", "related_notes")
MEMORY_TOOLS = (
    "archive_memory", "complete_memory", "create_memory", "delete_memory", "generate_review_question",
    "get_memory", "list_memories", "mark_memory_reviewed", "postpone_memory", "today_reviews", "update_memory",
)
PROJECTION_JOBS = ("e4.note.project", "e4.knowledge.project", "e4.embedding.rebuild", "e5.rag.rebuild")
NOTE_JOBS = ("e4.note.enrich",)


class WorkbenchConfig(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)

    home: ModuleId = "chat"
    order: list[ModuleId] = Field(default_factory=lambda: list(MODULE_IDS))
    hidden: list[ModuleId] = Field(default_factory=list)
    disabled: list[ModuleId] = Field(default_factory=lambda: ["music"])
    default_model_id: str | None = Field(default=None, min_length=1, max_length=64)
    workspace_prompt: str = Field(default="", max_length=2000)
    translation_glossary: str = Field(default="", max_length=4000)
    note_tools: bool = True
    retrieval_tool: bool = True
    mcp_tools: bool = True
    doki_rag_mcp: bool = False
    confirmation: Literal["confirm", "block"] = "confirm"

    @model_validator(mode="after")
    def validate_navigation(self) -> Self:
        if sorted(self.order) != sorted(MODULE_IDS):
            raise ValueError("order must include every module exactly once")
        if len(set(self.disabled)) != len(self.disabled) or len(set(self.hidden)) != len(self.hidden):
            raise ValueError("module ids must be unique")
        if not self.enabled(self.home) or self.home in self.hidden:
            raise ValueError("home must be visible and enabled")
        return self

    def enabled(self, module: ModuleId) -> bool:
        return module not in self.disabled and (module != "sessions" or "chat" not in self.disabled)

    def allows_job(self, job_type: str) -> bool:
        if job_type in NOTE_JOBS or job_type == "e4.note.project":
            if not self.enabled("notes"):
                return False
        return job_type not in PROJECTION_JOBS or self.enabled("knowledge")

    @property
    def local_retrieval(self) -> bool:
        return self.doki_rag_mcp and doki_rag_mcp_enabled()

    def permits(self, tool_id: str, *, source: str = "local", confirmation: bool = False) -> bool:
        if not all(self.enabled(name) for name in ("chat", "skills", "tools")):
            return False
        if confirmation and self.confirmation == "block":
            return False
        if source == "mcp" and not self.mcp_tools:
            return False
        if tool_id in NOTE_TOOLS:
            return self.enabled("notes") and self.note_tools and (tool_id != "related_notes" or self.enabled("knowledge"))
        if tool_id in MEMORY_TOOLS:
            return self.enabled("memory")
        if tool_id == "rag_summary":
            return self.retrieval_tool and (self.enabled("knowledge") or self.local_retrieval)
        return True


class ModuleDefinition(BaseModel):
    id: ModuleId
    version: int = 1
    route: str
    dependencies: tuple[str, ...] = ()
    tools: tuple[str, ...] = ()
    jobs: tuple[str, ...] = ()
    events: tuple[str, ...] = ()
    steps: tuple[str, ...] = ()
    scope: Literal["user", "admin-managed"] = "user"
    execution: Literal["request", "stream", "worker"] = "request"


class WorkbenchResponse(BaseModel):
    config: WorkbenchConfig
    modules: list[ModuleDefinition]
    local_connector_available: bool
