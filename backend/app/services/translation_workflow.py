"""Versioned translation command. Only registered events reach this workflow."""

from fastapi import HTTPException

from app.core.workbench import command_workbench, current_workbench, require_enabled
from app.schemas.translate import DialogueTranslateRequest
from app.schemas.workbench import ModuleDefinition
from app.services.model_config_service import get_model_config_service
from app.services.translate_service import stream_dialogue_translation


async def _translate(db, owner: str, request: DialogueTranslateRequest):
    source, target, text = request.language_a.strip(), request.language_b.strip(), request.text.strip()
    if not source or not target or source.casefold() == target.casefold() or not text:
        raise HTTPException(400, "Text and two different languages are required")

    config = current_workbench()
    model_id = request.model_config_id or config.default_model_id
    model = None
    if model_id and model_id != "system-default":
        model = await get_model_config_service().get_config(db, owner, model_id)
        if model is None or not model.is_active:
            raise HTTPException(404, "Active model config not found")

    instructions = [config.workspace_prompt, request.custom_instruction]
    if config.translation_glossary.strip():
        instructions.append("术语表（按翻译方向使用）\n" + config.translation_glossary)
    return stream_dialogue_translation(
        source, target, text, model_config=model, fast_mode=request.fast_mode,
        custom_instruction="\n".join(item.strip() for item in instructions if item and item.strip()),
    )


_HANDLERS = {"translation.requested": _translate}
TRANSLATION = ModuleDefinition(
    id="translate", route="/translate", dependencies=("model",), execution="stream",
    events=tuple(_HANDLERS), steps=("validate", "select_model", "apply_glossary", "translate", "preview", "export"),
)


async def dispatch_translation(db, owner: str, request: DialogueTranslateRequest):
    async with command_workbench(db, owner):
        require_enabled(TRANSLATION.id)
        return await _HANDLERS[request.event](db, owner, request)
