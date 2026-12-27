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
2. **查询 Embedding 身份**（契约 `query_embedding`，1.1.0 起）：
   - `rag_artifacts.embedding_config` 必须恰好包含 `provider`、`model_type`、`model_name`、`base_url`、`model_digest`、`dimension`、`normalization`、`preprocessing`，且 `rag_generations.embedding_fingerprint` 等于它按契约算法得出的指纹。
   - 这份记录是检索面生成查询向量的唯一依据。检索面不读自己的 Embedding 环境变量；记录与 `user_embedding_configs`、receipt 或 Ollama 实际安装的模型 digest 任一不一致时，返回降级。
3. **Chroma 集合与切片元数据**：
   - 集合 metadata 必须包含 `e5_owner`、`e5_generation`、`e5_kind`（可选 `e5_format: 1`）。
   - 每条切片 metadata 必须包含 `user_id`、`generation`、`chunk_id`、`source_id`、`source_digest`、`index_kind`、`position`、`title`、`page`。
4. **契约变更纪律**：
   - 凡修改上述表结构、字段语义、Chroma 集合命名或切片 metadata，**必须先升级契约版本**并在 `Doki-assistant-v2` 与 `doki-rag-mcp` 两侧同步更新契约测试，严禁静默破坏只读检索面。

---

## 3. Doki 侧接入 `doki-rag-mcp`

以下固定 owner 的方式只适合单人本机环境。通用 MCP 工具受「通用 MCP 工具」开关与既有授权控制，不能依靠内置检索的模块开关来限制外部服务。多用户部署请使用第 4 节按请求绑定身份的方式。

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
- **模型选择**：查询向量由建库记录指定的 Ollama 模型生成。可选的 HyDE 和摘要功能使用独立的对话模型配置，不影响查询向量。

---

## 4. Doki Agent 内置检索开关

第 3 节把 `doki-rag-mcp` 作为普通 MCP 工具挂给 Agent，owner 固定写在配置里。另一种方式是打开内置开关：Agent 自带的知识库检索工具 `rag_summary_tools` 改走 `doki-rag-mcp`，owner 按每次请求从认证上下文注入，适合多用户部署。实现见 [`backend/app/rag/mcp_bridge.py`](../backend/app/rag/mcp_bridge.py)。

需要部署和账户两层配置。先在 API 所在主机启用连接器并指定项目路径，再到[系统设置 → 我的工作台](workbench.md)打开「检索工具」和「优先使用本机 doki-rag-mcp」，保存后生效。首次登录默认关闭本机连接器，即使服务器已经配置也需要用户主动选择。对话、Skill、工具库和相关工具授权必须有效。

启用本机连接器后，可单独停用「知识库与内置 RAG」。若部署开关关闭、项目路径为空或用户未选中连接器，只有内置检索开启时该工具才可走内部路径。配置齐全只代表可尝试调用，实际可用性取决于本机进程、模型与投影状态。

### 环境变量（`backend/.env`）

| 变量 | 说明 |
| --- | --- |
| `DOKI_RAG_MCP_ENABLED` | 默认 `false`；取值 `1` / `true` / `yes` / `on` 时开启 |
| `DOKI_RAG_MCP_PROJECT_DIR` | 开启后必填，`doki-rag-mcp` 本地仓库路径 |
| `DOKI_CHROMA_PERSIST_DIRECTORY` | 可选，Chroma 持久化目录；未设置时沿用 `E5_CHROMA_PERSIST_DIRECTORY` |

### 调用行为

- 每次检索都新起一个 `stdio` 子进程 `uv run --project <DOKI_RAG_MCP_PROJECT_DIR> --frozen doki-rag-mcp`，调用 `rag_search`（`top_k=6`，开启 BM25，`include_notes` 跟随账户的笔记启用状态，停用时明确传 `false`）。
- 除 MCP SDK 默认继承的系统变量（如 `PATH`）外，Doki 只传入 `MYSQL_*`、`DOKI_CHROMA_PERSIST_DIRECTORY` 和 `DOKI_RAG_OWNER_ID`。查询 Embedding 配置从建库记录读取（见第 2 节）。
- `DOKI_RAG_OWNER_ID` 取自当前认证用户，必须是规范的小写 UUID。缺少认证上下文，或模型传入的 `user_id` 与认证用户不一致时，工具直接返回错误，不发起检索。
- `doki-rag-mcp` 返回 `status='degraded'` 时，工具把 `degraded_reason` 返回给 Agent；子进程启动失败或调用出错时返回“检索服务暂不可用”。两种情况都不会回退到内部检索。

### 前置条件

- 检索面只读 E5 投影。建库时，Doki 需启用 `E5_RAG_ENABLED=true` 并运行已注册 `e5.rag.rebuild` 的任务消费者。普通 MySQL 直连模式下，单独使用 `--runner` 或独立笔记 Worker 都不会构建 E5 投影，详见[开发指南](development.md)。投影未就绪时返回 `rag_rebuild_in_progress`。
- E5 投影目前只支持 Ollama Embedding。建库记录里 `base_url` 指向的 Ollama 需要在线，并且已安装记录的模型、digest 一致。重新拉取模型导致 digest 变化后返回 `rag_embedding_changed`，需要重建投影。

### 对应测试

- [`backend/tests/test_rag_mcp_bridge.py`](../backend/tests/test_rag_mcp_bridge.py)：owner 注入与校验、降级提示。
- [`backend/tests/test_rag_projection_storage_contract.py`](../backend/tests/test_rag_projection_storage_contract.py)：
  - ORM 表结构、Chroma 集合与切片 metadata 符合存储契约；
  - 指纹算法与契约测试向量一致；
  - 真实重建写入的 `embedding_config`、指纹和 receipt 满足契约 `query_embedding`；
  - [`mcp.example.yaml`](../backend/app/config/mcp.example.yaml) 中的 `doki_rag_mcp` 示例默认关闭、只开放只读工具、路径用占位符。
