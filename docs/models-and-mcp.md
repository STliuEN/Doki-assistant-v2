# 模型接入与 MCP 指南

本文档说明 Doki Assistant 当前主线的**可拔插模型兼容层**（对话、视觉、Embedding）与 **MCP 工具网关**配置方式。完整环境变量模板见 [`backend/.env.example`](../backend/.env.example)。

## 1. 模型接入矩阵

后端通过 [`backend/app/utils/factory.py`](../backend/app/utils/factory.py) 与 [`backend/app/utils/model_provider.py`](../backend/app/utils/model_provider.py) 统一管理三类模型，均可在 `backend/.env` 中独立切换：

| 能力 | 环境变量开关 | 支持模式 | 典型用途 |
| --- | --- | --- | --- |
| **对话基模** | `LLM_TYPE` | `OPENAI_COMPATIBLE` / `OLLAMA` / `ALIYUN` | 主工作台流式对话、Agent 规划与工具调用 |
| **多模态视觉** | `VISION_MODEL_TYPE`（留空则跟随 `LLM_TYPE`） | `OPENAI_COMPATIBLE` / `OLLAMA` / `ALIYUN` | PDF 图表/页面多模态描述（非流式） |
| **向量嵌入** | `EMBED_MODEL_TYPE` | `OPENAI_COMPATIBLE` / `OLLAMA` / `ALIYUN` | 知识库文档切片入库与语义检索 |
| **重排序（可选）** | `RERANKER_MODEL_PATH` | 本地 CrossEncoder 权重目录 | 混合检索结果精排 |

## 2. 可拔插 `OPENAI_COMPATIBLE` 兼容层（推荐本地/网关接入）

适用于任意 OpenAI 兼容服务端，例如本地 `llama.cpp` 按需唤醒网关、vLLM、LM Studio 或兼容聚合网关。

### 核心特性

- **真 SSE 流式输出**：对话模型通过 `CleanOpenAIChatModel` 原生解析 `text/event-stream`，支持工具调用增量片段。
- **回环自动绕过代理**：目标地址为 `127.0.0.1`、`localhost` 或 `::1` 时自动设置 `trust_env=False`，不受本机 HTTP/SOCKS 代理影响。
- **Embedding 分批与顺序保护**：`CleanOpenAIEmbeddings` 按 `batch_size` 分批调用 `/v1/embeddings`，并严格按响应 `index` 排序还原向量顺序。
- **无 Key 本地免鉴权**：`API_KEY` 留空时不附带 `Authorization` 头；需要鉴权时自动注入 `Bearer <key>`。

### 环境变量示例

```dotenv
# 对话与视觉（VISION_MODEL_TYPE 留空则复用 LLM_TYPE）
LLM_TYPE=OPENAI_COMPATIBLE
OPENAI_COMPATIBLE_PROVIDER=local-openai
OPENAI_COMPATIBLE_BASE_URL=http://127.0.0.1:8088/v1
OPENAI_COMPATIBLE_API_KEY=local-no-key
OPENAI_COMPATIBLE_MODEL_NAME=your-chat-model
OPENAI_COMPATIBLE_TIMEOUT_SECONDS=120

# 向量嵌入（未单独设置 BASE_URL / API_KEY 时自动回退复用上方配置）
EMBED_MODEL_TYPE=OPENAI_COMPATIBLE
OPENAI_COMPATIBLE_EMBED_BASE_URL=http://127.0.0.1:8088/v1
OPENAI_COMPATIBLE_EMBED_API_KEY=local-no-key
OPENAI_COMPATIBLE_EMBED_MODEL_NAME=your-embedding-model
OPENAI_COMPATIBLE_EMBED_TIMEOUT_SECONDS=120
OPENAI_COMPATIBLE_EMBED_BATCH_SIZE=32
# 可选：支持 MRL 降维的模型可指定目标维度，留空使用模型默认维度
OPENAI_COMPATIBLE_EMBED_DIMENSIONS=
```

> 切换不同 Embedding 模型（或修改向量维度）后，需重建 Chroma 向量投影以保证维度与向量空间一致。

## 3. Ollama 与阿里云百炼

- **Ollama**：设置 `LLM_TYPE=OLLAMA`、`EMBED_MODEL_TYPE=OLLAMA`，配置 `OLLAMA_BASE_URL`（默认 `http://localhost:11434`）、`OLLAMA_MODEL_NAME` 与 `TEXT_EMBEDDING_MODEL_NAME`，本地回环调用同样自动绕过系统代理。
- **阿里云百炼**：设置 `LLM_TYPE=ALIYUN`（及可选 `EMBED_MODEL_TYPE=ALIYUN`），填写 `ALIYUN_ACCESS_KEY_SECRET`、`ALIYUN_BASE_URL`、`CHAT_MODEL_NAME` 与 `ALIYUN_EMBED_MODEL_NAME`。
- **用户级模型配置**：除环境变量默认模型外，前端工作台「模型配置」支持按用户保存并加密存储多套 `ollama` / `openai_compatible` 对话模型配置。

## 4. 通用本地模型网关 MCP 插槽

如果本地模型通过具备按需唤醒/空闲休眠能力的轻量网关运行（闲置不占显存或模型内存，调用时再拉起推理进程），可启用内置的通用 MCP 插件 `backend/mcp_servers/local_model_gateway_server.py`。

### 启用方式

参考 [`backend/app/config/mcp.example.yaml`](../backend/app/config/mcp.example.yaml)，在 `backend/app/config/mcp.local.yaml` 中启用 `local_model_gateway`（本地配置文件不提交 Git）：

```yaml
servers:
  - id: local_model_gateway
    label: Local Model Gateway
    description: Pluggable local OpenAI-compatible model gateway control (status, wake, sleep, and local inference).
    enabled: true
    transport: stdio
    command: python
    args:
      - mcp_servers/local_model_gateway_server.py
    env:
      LOCAL_MODEL_GATEWAY_URL: http://127.0.0.1:8088
    allow_tools:
      - local_model_status
      - wake_local_model
      - sleep_local_model
      - ask_local_model
    deny_tools: []
    default_risk_level: medium
    default_requires_confirmation: true
    timeout_seconds: 120
    max_output_chars: 20000
```

### 网关契约约定

`local_model_gateway` 通过 `LOCAL_MODEL_GATEWAY_URL`（默认 `http://127.0.0.1:8088`）与本地网关通信，依赖以下标准端点：

| 端点 | 方法 | 用途 |
| --- | --- | --- |
| `/admin/status` | `GET` | 查询本地模型运行状态、模式与资源占用 |
| `/admin/wake` | `POST` | 按需唤醒本地模型（支持 `vision` 与 `idle_timeout_sec` 参数） |
| `/admin/sleep` | `POST` | 立即休眠并释放本地模型资源 |
| `/v1/chat/completions` | `POST` | OpenAI 兼容对话/视觉推理 |
| `/v1/embeddings` | `POST` | OpenAI 兼容向量嵌入（可由网关独立调度纯 CPU 嵌入进程并空闲自动卸载） |

## 5. 独立只读 RAG MCP 服务（`doki-rag-mcp`）

如需将 Doki 知识库与笔记检索作为完全解耦的只读 MCP 服务暴露给 Doki Agent 及外部 Harness（Codex、Claude Code、DeepSeek Harness、Antigravity 等），详见 [独立检索面 `doki-rag-mcp` 集成指南](rag-mcp-integration.md) 与存储契约 [`contracts/rag_projection_storage_v1.json`](../contracts/rag_projection_storage_v1.json)。
