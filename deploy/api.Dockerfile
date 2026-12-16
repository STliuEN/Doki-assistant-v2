FROM ghcr.io/astral-sh/uv:0.13.0 AS uv
FROM python:3.12-slim-bookworm AS base
WORKDIR /srv/backend
ENV PATH="/srv/backend/.venv/bin:$PATH" PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 \
    DOKI_LOG_DIR=/tmp/doki-logs ANONYMIZED_TELEMETRY=False
RUN groupadd -g 10001 doki && useradd -m -u 10001 -g doki doki \
 && mkdir -p data/chromadb data/extracted_images data/skill_packages \
 && chown -R doki:doki data
COPY backend/pyproject.toml backend/uv.lock ./
RUN sha256sum uv.lock > /srv/uv.lock.sha256

FROM base AS core-deps
COPY --from=uv /uv /usr/local/bin/uv
ENV UV_LINK_MODE=copy UV_HTTP_TIMEOUT=180
RUN --mount=type=cache,target=/srv/.uv-cache uv sync --frozen --no-dev --no-install-project

FROM core-deps AS retrieval-deps
RUN --mount=type=cache,target=/srv/.uv-cache uv sync --frozen --no-dev --no-install-project --extra retrieval

FROM base AS runtime
COPY backend/app app/
COPY backend/alembic alembic/
COPY backend/scripts/backup_restore.py scripts/
COPY backend/alembic.ini backend/main.py ./
ARG REVISION=local
LABEL org.opencontainers.image.revision=$REVISION
USER doki
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]

FROM runtime AS retrieval
USER root
RUN apt-get update && apt-get install -y --no-install-recommends libmagic1 libgomp1 \
 && rm -rf /var/lib/apt/lists/*
USER doki
COPY --from=retrieval-deps /srv/backend/.venv .venv

FROM runtime AS core
ENV DOKI_PROFILE=core
COPY --from=core-deps /srv/backend/.venv .venv
