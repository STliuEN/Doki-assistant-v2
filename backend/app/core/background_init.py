import asyncio
import os
from threading import Lock

from app.core.logger_handler import logger


class _BackgroundInitManager:
    """Keep SQL notes and chat independent of optional retrieval resources."""

    def __init__(self):
        self._started = False
        self.note_service_ready = asyncio.Event()
        self.note_service_init_done = asyncio.Event()
        self.chat_model = None
        self.embed_model = None
        self.vision_model = None
        self.note_service = None
        self.reorder_service = None
        self.note_service_error = None
        self._embedding_lock = Lock()
        self._vision_lock = Lock()

    async def start(self):
        if self._started:
            return
        self._started = True
        asyncio.create_task(self._initialize_all())

    async def _initialize_all(self):
        from app.services.note_service import NoteService

        try:
            self.note_service = NoteService()
            self.note_service_ready.set()
        except Exception as exc:
            self.note_service_error = str(exc)[:500]
            logger.exception("笔记服务初始化失败")
        finally:
            self.note_service_init_done.set()

        if os.getenv("E5_RAG_ENABLED", "false").lower() not in {"1", "true", "yes", "on"}:
            # The shared reranker loads its weights on the first reorder request.
            from app.rag.reorder_service import reorder_service
            self.reorder_service = reorder_service
        try:
            await self._init_models()
        except Exception:
            logger.exception("默认模型初始化失败，仍可使用已配置的用户模型")

    async def _init_models(self):
        from app.utils.factory import ChatModelFactory
        self.chat_model = await asyncio.to_thread(lambda: ChatModelFactory().generator())

    def get_embedding(self):
        with self._embedding_lock:
            if self.embed_model is None:
                from app.utils.factory import EmbedModelFactory
                self.embed_model = EmbedModelFactory().generator()
            return self.embed_model

    def get_vision(self):
        with self._vision_lock:
            if self.vision_model is None:
                from app.utils.factory import VisionModelFactory
                self.vision_model = VisionModelFactory().generator()
            return self.vision_model


init_manager = _BackgroundInitManager()
