# 系统架构总览

本文档描述 **Doki Assistant（v2）当前主线架构**（单 FastAPI 业务入口、MySQL 唯一业务权威、Chroma 可重建检索投影、全流程 C/S 契约解耦与可拔插模型兼容层）。早期 v1 迁移阶段历史记录保留于已归档的旧仓库 `Doki-Assistant`。

## 1. 总体分层

Doki Assistant 采用 **单产品全栈 C/S 架构**，以 **FastAPI + MySQL** 作为唯一业务权威，以 **Chroma** 作为可重建检索投影，通过 **OpenAPI 契约生成** 保持前后端严格同步。

```mermaid
flowchart LR
  subgraph Front["front/ (React 19 + TS + Vite)"]
    UI["工作台 UI / Zustand"]
    API_CLIENT["HTTP / SSE 客户端<br/>(openapi.generated.ts)"]
    UI --> API_CLIENT
  end

  subgraph Backend["backend/ (FastAPI)"]
    ROUTER["薄路由层 (/api/*, /health/*)"]
    SVC["Service / Domain 层"]
    AGENT["Agent / RAG / Skill / MCP"]
    MODEL["可拔插模型兼容层<br/>(OPENAI_COMPATIBLE / OLLAMA / ALIYUN)"]
    ROUTER --> SVC
    SVC --> AGENT
    AGENT --> MODEL
  end

  subgraph Data["数据与运行时"]
    MYSQL[("MySQL 8.0<br/>唯一业务权威")]
    CHROMA[("ChromaDB<br/>可重建检索投影")]
    REDIS[("Redis<br/>可选缓存与限流")]
  end

  API_CLIENT -->|"HTTP / SSE"| ROUTER
  SVC -->|"事实事务 / 审计 / 任务"| MYSQL
  AGENT -->|"owner 隔离检索"| CHROMA
  MYSQL -->|"SQL generation 重建"| CHROMA
  SVC -. "可选" .-> REDIS
```

## 2. 模块与边界

| 模块 | 路径 | 职责与边界 |
| --- | --- | --- |
| **前端工作台** | `front/` | React 19 + TypeScript + Vite；仅通过 `/api/*` 与 `/health/*` 的 HTTP/SSE 接口与后端交互，类型由 `backend/openapi.json` 自动生成至 `front/src/types/openapi.generated.ts` |
| **工作台配置** | `front/src/features/workbench/`、`backend/app/services/workbench.py`、`backend/app/core/workbench.py` | 每位用户一套设置。页面、受保护接口、工具执行与后台任务按模块策略检查。隐藏仅改变导航。 |
| **翻译流程** | `backend/app/services/translation_workflow.py`、`front/src/pages/RealtimeTranslate.tsx` | 代码注册事件，逐句与整篇共用 SSE。收到完成事件后才允许导出。 |
| **后端应用** | `backend/` | FastAPI 路由保持薄封装，核心业务逻辑下沉至 `app/services/` 与领域层；`backend/openapi.json` 为接口契约快照 |
| **跨端契约** | `contracts/` | 认证 Token 和[工作台 v1](../contracts/workbench_v1.json) 等跨端契约定义，与前后端同 PR 同步演进 |
| **Agent 与知识检索** | `backend/app/agent/`、`backend/app/rag/` | LangGraph Agent 运行时、混合检索（向量 + BM25 + HyDE + 可选 Reranker）、多模态 PDF 解析与后台 SQL 任务消费 |
| **可拔插模型层** | `backend/app/utils/` | 统一抽象对话、视觉与 Embedding 工厂，支持 `OPENAI_COMPATIBLE`（含真 SSE 流式与回环绕过代理）、`OLLAMA`、`ALIYUN` |
| **Skill 与 MCP** | `backend/app/skills/`、`backend/mcp_servers/` | 标准 Skill 包管理与 `stdio` MCP 工具插件体系，支持工具白名单、风险等级、人工确认弹窗与超时控制 |
| **离线评测门禁** | `benchmarks/` | Agent 与 RAG 离线夹具与评分器，作为 CI `smoke` / `regression` 强门禁 |

[工作台指南](workbench.md)说明配置更新、模块权限、索引恢复与翻译事件。[Docker 部署与恢复](docker-readiness.md)说明普通 MySQL 模式下 API 与独立 SQL Worker 的分工。API 独占嵌入式 Chroma 卷，Worker 按领取租约和用户当前权限补全笔记。

## 3. 数据权威与一致性

| 存储 | 定位 | 约束 |
| --- | --- | --- |
| **MySQL** | **唯一业务权威** | 持久化用户、工作台配置、会话、笔记、记忆、知识库元数据、RAG generation、模型配置、审计日志、Pending Action 与后台任务队列 |
| **ChromaDB** | **派生检索投影** | 严格按 owner 隔离查询；写入失败保留 SQL 事实并可按 generation 全量重建，不作为业务事实源 |
| **Redis** | **可选运行时层** | 用于全局限流（`RATE_LIMIT_ENABLED=true`）与认证状态缓存；可丢失，不承载持久事实 |

> v2 仓库已彻底移除早期 `DjangoUserService/` 与历史阶段归档目录，保持单 FastAPI 主线清爽可维护。

## 4. 核心请求流

```mermaid
sequenceDiagram
  participant U as Browser (Vite :18080)
  participant A as FastAPI (:18000)
  participant S as MySQL (:18010)
  participant C as ChromaDB
  participant M as LLM / Embedding Gateway

  U->>A: POST /api/chat (SSE)
  A->>S: 鉴权、加载上下文与用户模型配置
  A->>C: owner 隔离混合检索 (按需)
  A->>M: 流式对话 / 向量嵌入 / MCP 工具调用
  M-->>A: SSE Token / Embeddings / Tool Result
  A-->>U: SSE 流式输出
  A->>S: 持久化消息、审计与异步任务状态
```

## 5. 备份恢复与工程红线

- **恢复原则**：业务事实以 MySQL 备份恢复为准，完成 Alembic schema 与业务对账后，由 SQL generation 重建 Chroma 投影，Redis 按需重建缓存/限流状态。
- **本机环境隔离**：数据库操作仅针对 Doki 专用 MySQL 实例；严禁修改主机 MySQL 全局只读设置，严禁重启或修改本机 `new-api` 服务。
- **详细配置与接入**：本地启动见 [本地开发指南](development.md)，模型与本地网关接入见 [模型接入与 MCP 指南](models-and-mcp.md)，与独立只读检索面 `doki-rag-mcp` 的解耦契约见 [独立检索面集成指南](rag-mcp-integration.md)。
