<h1 align="center">Doki Assistant</h1>

<p align="center"><strong>个人 AI 助手与知识工作台</strong></p>
<p align="center">整理资料，记录想法，让对话连接你的知识与工具。</p>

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

Doki Assistant 是面向个人使用的 AI Agent 工作台。它把文档检索、笔记、记忆和工具调用放在同一个工作空间，让日常积累的资料能够参与对话，也让对话中的想法继续沉淀为笔记。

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
| **AI 对话** | 选择模型与回答风格，调整上下文策略，查看流式回答并继续历史会话。 |
| **个人知识库** | 导入 PDF、Word、PPT、Markdown 和文本，结合语义检索与关键词检索查找资料。 |
| **笔记写作** | 编辑富文本和 Markdown 内容，管理分类、标签与置顶笔记，使用 AI 辅助整理。 |
| **记忆中心** | 管理复习、待办、提醒、长期记忆和备忘，让助手围绕已有信息协助工作。 |
| **Skill 与 MCP** | 导入和管理标准 Skill 包，通过 `stdio` MCP 插槽在授权与确认机制下调用本地工具或按需唤醒本地模型网关。 |
| **可拔插模型层** | 统一支持 `OPENAI_COMPATIBLE`、`OLLAMA` 与 `ALIYUN`，独立配置对话、多模态视觉、Embedding 和本地重排模型。 |
| **实时翻译** | 通过对话式界面获取流式翻译结果。 |
| **工作空间** | 按用户管理会话、知识、笔记和记忆，支持中英文界面与明暗主题。 |

## 开始使用

当前开发环境以 **Windows、Python 3.12、uv、Node.js 22.12+、MySQL** 为基础，按所选功能配置 Redis 和模型服务。

从仓库根目录安装开发依赖：

```powershell
uv sync --project backend --extra dev
npm --prefix front ci
```

接着按 [本地开发指南](docs/development.md) 配置并启动服务。已运行的本地工作区可访问：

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
