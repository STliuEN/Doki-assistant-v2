# Doki Assistant 文档中心

本目录维护 **Doki-assistant-v2** 当前主线的全部有效文档（早期 v1 迁移阶段记录与历史服务已归档于旧私有仓库 `Doki-Assistant`）。

## 快速上手

- [工作台使用与开发指南](workbench.md)介绍新版导航、聊天输入区、笔记、独立翻译、模块停用及索引恢复。
- [项目介绍](../README.md)：产品功能、界面预览、技术栈与仓库目录概览。
- [本地开发指南](development.md)：依赖安装、环境变量准备、前后端直连启动与提交前验证门禁。
- [模型接入与 MCP 指南](models-and-mcp.md)：`OPENAI_COMPATIBLE` / `OLLAMA` / `ALIYUN`（对话、视觉、Embedding）接入矩阵与本地模型网关 MCP 插槽配置。

## 系统架构

- [系统架构总览](architecture.md)：当前 C/S 分层、OpenAPI 契约同步、MySQL 唯一业务权威、Chroma 可重建投影与核心请求流。
- [独立检索面 `doki-rag-mcp` 集成指南](rag-mcp-integration.md)：Doki 控制面与独立只读 RAG MCP 检索面的职责边界、存储契约 v1 与接入方式。

## 产品方向

- [产品方向与部署路线](product-direction-workbench.md)说明 P0 到 P1.4 的交付范围和后续云端与音乐制作计划。
- [P1.5 音乐制作工作台](song-studio-hub-integration.md)说明如何在 Windows 本机分别授权查看工程进度和资源，在聊天页本机预览进度、核对隔离副本 MIDI、筛选声部或撤销访问。可选的[隔离编曲](music-arrangement.md)分别确认模型请求与本机生成。报告保存与导出仍在规划中。
- [Docker 部署与恢复](docker-readiness.md)提供本地 Compose 启动、独立 Worker 排障、加密备份和双账户恢复演练。

## 协作与规范

- [仓库规则](../AGENTS.md)：全栈分工、分支与 PR 机制、远端白名单、工程红线与每次改动的标准流程。
- [协作流程](CONTRIBUTING.md)：日常开发步骤、提交规范、PR 模板与合前自查清单。
