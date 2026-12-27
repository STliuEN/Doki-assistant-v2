<h1 align="center">Doki Assistant</h1>

<p align="center"><strong>可配置的个人 AI 工作台</strong></p>
<p align="center">按自己的工作习惯安排对话、翻译和工具。</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-15803d?style=flat-square" alt="License: MIT"></a>
  <img src="https://img.shields.io/badge/Python-3.12-3776ab?style=flat-square" alt="Python 3.12">
  <img src="https://img.shields.io/badge/React-19-087ea4?style=flat-square" alt="React 19">
  <img src="https://img.shields.io/badge/Backend-FastAPI-009688?style=flat-square" alt="Backend: FastAPI">
</p>

<p align="center">
  <a href="#功能一览">功能一览</a> &nbsp; / &nbsp;
  <a href="#界面预览">界面预览</a> &nbsp; / &nbsp;
  <a href="#开始使用">开始使用</a> &nbsp; / &nbsp;
  <a href="docs/README.md">项目文档</a>
</p>

---

Doki Assistant 是面向个人创作者的 AI 工作台。每个账户可以在「系统设置 → 我的工作台」保存一套配置，选择首页、调整导航和工具权限。默认进入 AI 对话。你也可以把翻译设为首页，停用笔记和内置检索，使用术语表翻译文本、预览并下载译文。

你可以接入任意 OpenAI-compatible 模型服务（含本地按需唤醒网关、vLLM、LM Studio）、Ollama 或阿里云百炼；对话、视觉与向量嵌入均支持按需切换，通过标准 Skill 包与 MCP 插槽扩展助手能力。

## 界面预览

**AI 对话** · 模型选择、回答模式与上下文策略集中在对话窗口。

![Doki Assistant 对话工作台](docs/assets/doki-chat.png)

<details>
<summary><strong>查看知识库与检索设置</strong></summary>

配置关键词检索、HyDE 扩展、结果重排、文档切片和 Embedding 模型。

![Doki Assistant 知识库与检索设置](docs/assets/doki-knowledge.png)

</details>

## 功能一览

| 能力 | 你可以做什么 |
| --- | --- |
| **我的工作台** | 选择首页和默认模型，调整模块顺序、显示与启用状态，设置工作台提示词和工具确认策略。 |
| **翻译** | 使用术语表逐句或整篇翻译，流式预览后复制、下载 TXT，或在启用笔记时主动保存双语内容。 |
| **AI 对话** | 选择模型与回答风格，调整上下文策略，查看流式回答并继续历史会话。 |
| **可选知识库** | 导入 PDF、Word、PPT、Markdown 和文本，结合语义检索与关键词检索查找资料。 |
| **可选笔记** | 编辑富文本和 Markdown 内容，管理分类、标签与置顶笔记，使用 AI 辅助整理。 |
| **记忆中心** | 管理复习、待办、提醒、长期记忆和备忘，让助手围绕已有信息协助工作。 |
| **Skill 与 MCP** | 导入和管理标准 Skill 包，通过 `stdio` MCP 插槽在授权与确认机制下调用本地工具或按需唤醒本地模型网关。 |
| **可拔插模型层** | 统一支持 `OPENAI_COMPATIBLE`、`OLLAMA` 与 `ALIYUN`，独立配置对话、多模态视觉、Embedding 和本地重排模型。 |
| **工作空间** | 按用户管理会话、知识、笔记和记忆，支持中英文界面与明暗主题。 |

## 开始使用

在 Linux x86_64 或 Docker Desktop 上可按 [Docker 部署与恢复](docs/docker-readiness.md)启动整套工作台。本地入口为 `http://127.0.0.1:18081`。默认 CPU 镜像可接外部模型对话和翻译，如需内置检索可改用 `retrieval` 镜像。

本机开发环境以 **Windows、Python 3.12、uv、Node.js 22.12+、MySQL** 为基础，按所选功能配置 Redis 和模型服务。

从仓库根目录安装开发依赖：

```powershell
uv sync --project backend --extra dev
npm --prefix front ci
```

接着按 [本地开发指南](docs/development.md) 核对 Doki 专用数据库、备份并升级至 `20261216_0012_workbench`，再启动服务。已运行的本地工作区可访问：

| 入口 | 地址 |
| --- | --- |
| Doki 工作台 | <http://127.0.0.1:18080> |
| API 文档 | <http://127.0.0.1:18000/docs> |

## 技术栈

| 层级 | 技术 |
| --- | --- |
| 界面 | React 19 · TypeScript · Vite · Tailwind CSS · Zustand · Tiptap |
| 应用 | FastAPI · SQLAlchemy · Alembic |
| Agent 与检索 | LangChain · LangGraph · ChromaDB · BM25 |
| 数据 | MySQL 持久化 · Chroma 检索索引 · Redis 缓存与限流 |
| 模型 | Ollama · OpenAI-compatible API · 本地 Reranker |
| 文档解析 | PyMuPDF · pypdf · Unstructured |

## 项目结构

```text
backend/          API、Agent、RAG、Skill、MCP 与数据库
front/            React 前端与界面组件
contracts/        跨端 API / 认证契约
benchmarks/       评测用例与运行器
scripts/          开发与维护脚本
docs/             使用、开发、模型接入与架构文档
```

## 深入了解

| 文档 | 内容 |
| --- | --- |
| [工作台指南](docs/workbench.md) | 配置首页、独立翻译、可选笔记和检索、固定步骤与事件 |
| [产品方向](docs/product-direction-workbench.md) | 工作台、云部署与音乐制作路线 |
| [P1.5 音乐制作工作台设计](docs/song-studio-hub-integration.md) | 规划中的工程进度界面、Song Studio Hub 只读接入与验收范围 |
| [Docker 部署与恢复](docs/docker-readiness.md) | Linux CPU 镜像、Compose 启动、独立 Worker、加密备份和恢复演练 |
| [仓库规则](AGENTS.md) | 分工、分支与 PR 机制、远端白名单与标准流程 |
| [协作流程](docs/CONTRIBUTING.md) | 新人上手、分支操作、提交规范与 PR 自查 |
| [本地开发](docs/development.md) | 环境准备、启动方式与开发检查 |
| [系统架构](docs/architecture.md) | C/S 契约分层、MySQL 权威与 Chroma 检索投影 |
| [模型与 MCP](docs/models-and-mcp.md) | `OPENAI_COMPATIBLE` / `OLLAMA` / `ALIYUN` 接入与本地网关 MCP 配置 |
| [文档中心](docs/README.md) | 完整文档导航与运维入口 |

## 参与贡献

欢迎通过 Issue 反馈问题或讨论改进，按 [协作流程](docs/CONTRIBUTING.md) 与 [仓库规则](AGENTS.md) 通过 Pull Request 提交代码。开发检查命令见 [本地开发指南](docs/development.md#开发检查)。

## 许可

本项目由 LangChain-RAG-FastAPI-Service 演进而来，保留原项目 Git 历史，采用 [MIT License](LICENSE)。
