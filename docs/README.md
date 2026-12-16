# Doki Assistant 文档中心

本目录维护 **Doki-assistant-v2** 当前主线的全部有效文档（早期 v1 迁移阶段记录与历史服务已归档于旧私有仓库 `Doki-Assistant`）。

## 快速上手

- [工作台使用与开发指南](workbench.md)介绍首页和导航设置、独立翻译、模块停用及索引恢复。
- [项目介绍](../README.md)：产品功能、界面预览、技术栈与仓库目录概览。
- [本地开发指南](development.md)：依赖安装、环境变量准备、前后端直连启动与提交前验证门禁。
- [模型接入与 MCP 指南](models-and-mcp.md)：`OPENAI_COMPATIBLE` / `OLLAMA` / `ALIYUN`（对话、视觉、Embedding）接入矩阵与本地模型网关 MCP 插槽配置。

## 系统架构

- [系统架构总览](architecture.md)：当前 C/S 分层、OpenAPI 契约同步、MySQL 唯一业务权威、Chroma 可重建投影与核心请求流。
- [独立检索面 `doki-rag-mcp` 集成指南](rag-mcp-integration.md)：Doki 控制面与独立只读 RAG MCP 检索面的职责边界、存储契约 v1 与接入方式。

## 产品方向

- [产品方向与部署路线](product-direction-workbench.md)列出 P0 成果和后续 Docker、云端与音乐制作的验收目标。
- [Docker 部署准备清单](docker-readiness.md)盘点 Linux 依赖、运行角色、数据卷、密钥、健康检查和恢复演练。

## 协作与规范

- [仓库规则](../AGENTS.md)：全栈分工、分支与 PR 机制、远端白名单、工程红线与每次改动的标准流程。
- [协作流程](CONTRIBUTING.md)：日常开发步骤、提交规范、PR 模板与合前自查清单。
