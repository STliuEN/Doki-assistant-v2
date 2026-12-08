## 关联 Issue

Closes #

## 改了什么

<!-- 简述本次改动的背景、核心方案与影响范围 -->

- 

### 涉及范围（勾选适用项）

- [ ] `front/` 前端界面与交互
- [ ] `backend/` 后端 API / Agent / RAG / Skill
- [ ] `contracts/` 或 `backend/openapi.json` 接口契约
- [ ] Alembic 数据库迁移 / 依赖锁文件（`uv.lock`、`requirements.txt`）
- [ ] `benchmarks/` 评测用例或运行器
- [ ] `docs/` / `scripts/` / `.github/` 文档与工程配置

## 怎么验证的

<!-- 贴出实际运行过的本地验证命令与结果 -->

- [ ] `./scripts/check-docs.ps1` 与 `git diff --check`
- [ ] 后端检查（`ruff` / `pytest` / `alembic` / `export_openapi.py --check` / offline benchmarks）
- [ ] 前端检查（`lint` / `test` / `build`）
- [ ] 其他手工 / 联调验证：

## 哪些没验证 / 已知风险

<!-- 明确列出未覆盖的场景（例如依赖真实 MySQL / Ollama / 外部模型服务的部分） -->

- 

## 合并前自查

- [ ] 分支命名符合 `<域>-dev-<issue 号>-<用途>` 且已同步最新 `main`
- [ ] 前后端、契约、迁移与文档已在同一 PR 内同步，无遗留死代码
- [ ] 未提交 `.env`、`.runtime/`、密钥、日志或无关文件
- [ ] 合并方式确认使用 **Squash and merge**，合并后删除本任务分支
