# Doki 与独立检索面 `doki-rag-mcp` 解耦集成指南

本文档定义 **Doki 工作台（控制面）** 与独立仓库 **`doki-rag-mcp`（只读检索面）** 之间的职责边界、版本化存储契约与接入规范（对应 Issue `#4`）。

---

## 1. 控制面与检索面分工

为了保证“即使 Doki 面板停服、升级或重构，个人知识库与笔记依然可以被任意本地 Agent Harness 稳定检索”，系统将写路径与只读检索路径彻底拆分为两个独立仓库：

| 平面 | 所属仓库 | 核心职责 | 读写权限 |
| --- | --- | --- | --- |
| **控制面（运维与建库）** | `Doki-assistant-v2`（本仓库） | 文档上传、PDF 多模态解析、切片与检索参数配置、索引任务调度、构建/切换/清理 Chroma 投影、图形化控制台 | MySQL + Chroma **读写权威** |
| **检索面（只读 MCP）** | `doki-rag-mcp`（独立仓库） | 对外暴露标准 MCP 只读检索工具（`rag_search`、`rag_list_sources`、`rag_get_source_chunks`、`rag_search_and_summarize`、`rag_status`），支持 `stdio` 与 `streamable-http` | MySQL 纯 `SELECT` + Chroma 纯 `get_collection`（**严格只读**） |

---

## 2. 唯一耦合点：存储契约 v1

两个仓库**零 Python 代码复用**（`doki-rag-mcp` 严禁 `import app.*`），双方通过版本化 JSON 契约 [`contracts/rag_projection_storage_v1.json`](../contracts/rag_projection_storage_v1.json) 保持同步。

### 控制面（本仓库）必须遵守的契约约束

1. **MySQL 活跃指针与状态表**：
   - `rag_user_states`：维护 `status`（`building` / `ready` / `failed`）、`revision`、`query_revision`、`index_config`、`query_config`、`source_digest`。仅当投影完整落盘且校验通过后才置为 `ready`。
   - `rag_generation_heads`：维护 `(owner_scope_type='user', owner_scope_id, index_kind)` 的 `active_generation_id` 与 `staging_generation_id`。切换完成后必须清空 `staging_generation_id`。
   - `rag_generations` 与 `rag_artifacts`：维护 `collection_name`（匹配 `^e5_(knowledge|notes)_[a-f0-9]{32}$`）、`manifest_digest`、`embedding_config`、`receipt`、`chunk_count`、`cleanup_status`。
2. **Chroma 集合与切片元数据**：
   - 集合 metadata 必须包含 `e5_owner`、`e5_generation`、`e5_kind`（可选 `e5_format: 1`）。
   - 每条切片 metadata 必须包含 `user_id`、`generation`、`chunk_id`、`source_id`、`source_digest`、`index_kind`、`position`、`title`、`page`。
3. **契约变更纪律**：
   - 凡修改上述表结构、字段语义、Chroma 集合命名或切片 metadata，**必须先升级契约版本**并在 `Doki-assistant-v2` 与 `doki-rag-mcp` 两侧同步更新契约测试，严禁静默破坏只读检索面。

---

## 3. Doki 侧接入 `doki-rag-mcp`

Doki 工作台自身的 Agent 可通过本地 MCP 配置（`backend/app/config/mcp.local.yaml`，不入 Git）以 `stdio` 模式挂载 `doki-rag-mcp`：

```yaml
servers:
  - id: doki_rag_mcp
    label: Doki RAG MCP
    description: Independent read-only hybrid RAG search over Doki knowledge base and notes.
    enabled: true
    transport: stdio
    command: uv
    args:
      - run
      - --project
      - <path-to-doki-rag-mcp>
      - --frozen
      - doki-rag-mcp
    env:
      DOKI_RAG_OWNER_ID: <your-user-uuid>
      DOKI_CHROMA_PERSIST_DIRECTORY: <path-to-chroma-dir>
    allow_tools:
      - rag_search
      - rag_list_sources
      - rag_get_source_chunks
      - rag_search_and_summarize
      - rag_status
    deny_tools: []
    default_risk_level: low
    default_requires_confirmation: false
    timeout_seconds: 120
    max_output_chars: 30000
```

### 安全边界

- **防越权**：`doki-rag-mcp` 的工具入参不暴露可由 LLM 填写的 `user_id`；单用户本地模式通过 `DOKI_RAG_OWNER_ID` 绑定，多用户部署时须由 Doki 宿主侧受信任认证上下文注入 owner。
- **按需唤醒协同**：`doki-rag-mcp` 支持 `OPENAI_COMPATIBLE` Embedding（回环地址自动绕过系统代理），可与本地按需唤醒网关（如 `http://127.0.0.1:8088/v1`）无缝配合，闲置 0 显存、0 模型内存。

---

## 4. 本仓库后续开发任务（Issue `#4`）

1. 在 `backend/tests/` 新增存储契约测试，校验 ORM 模型（`rag_user_states` / `rag_generation_heads` / `rag_generations` / `rag_artifacts`）与 `ChromaProjectionAdapter` 输出严格满足 [`contracts/rag_projection_storage_v1.json`](../contracts/rag_projection_storage_v1.json)。
2. 在 [`backend/app/config/mcp.example.yaml`](../backend/app/config/mcp.example.yaml) 中补充 `doki_rag_mcp` 示例项（默认 `enabled: false`）。
3. 在 Doki Agent 工具装配层增加可选开关，支持优先通过 `doki-rag-mcp` 执行检索，逐步收敛内部直连检索耦合。
