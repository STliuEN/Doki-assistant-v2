# Doki-Assistant 仓库规则

本仓库是 **Doki Assistant**（个人 AI 助手与知识工作台）的全栈代码库，以 `main` 为唯一主线。**改任何代码或文档前先读本文件，再按需查阅 [`docs/README.md`](docs/README.md) 与 [`docs/development.md`](docs/development.md)。**

## 0. 分工：一个功能由一个人全栈一起改好

- 一个功能或一个 bug，由同一个人在同一条任务分支上从前端改到后端：`front/`、`backend/`、`contracts/`、`backend/openapi.json`、Alembic 迁移、测试和文档一起改，一起跑通第 6 节的验证。
- 不按人拆分前端和后端，也不按人划分目录或文件。代码、文档、提交和 PR 里不写"这是某某的文件，请某某看""后端交给某某"这类话。谁做哪个功能、会不会改到同一处，协作者之间直接沟通。
- 改好后开 PR，CI 全绿并经过 review 再合并进 `main`。
- 前后端与契约必须严格同步：一个功能的全栈改动放在同一条分支、同一个 PR 里一起合入，合进 `main` 的版本就是最终版本，不为旧版前端保留冗余兼容分支（第 4 节）。
- 改 `.github/`、`scripts/`、本文件、`docs/CONTRIBUTING.md` 这类全仓工程规范或基础设施，按第 2 节另开 `infra-dev-*` 分支，也由提出的人一起改完。

## 1. 模块与目录边界

| 目录 | 职责 | 边界与约定 |
| --- | --- | --- |
| `backend/` | FastAPI 应用、Agent、RAG、Skill、SQLAlchemy/Alembic、运维脚本与测试 | E8 唯一业务权威；API 变动需同步 `backend/openapi.json` |
| `front/` | React 19 + TypeScript + Vite 前端工作台 | 只通过 HTTP/SSE API 与 `backend/` 通信，不直接读后端内部实现 |
| `contracts/` | 跨模块/跨端契约定义（如 `auth_access_token.json`） | 接口/认证契约变更须与 `backend/`、`front/` 同 PR 同步更新 |
| `benchmarks/` | Agent 与 RAG 评测用例、离线夹具与运行器 | CI 强门禁（smoke 与 regression）；新增或调整核心链路行为时同步维护 |
| `scripts/` | 仓库级开发与检查脚本（`check-docs.ps1`、`export-requirements.ps1` 等） | 保持 Windows PowerShell 兼容；改动走 `infra-dev-*` |
| `docs/` | 当前有效的开发、架构与协作文档 | 所有 Markdown 须通过 `./scripts/check-docs.ps1`（代码块平衡、本地链接有效） |

## 2. 分支与 PR 机制

本仓库为单产品全栈仓库，采用**二级分支模型**：

| 层 | 分支 | 用途 |
| --- | --- | --- |
| 一级（主线） | `main` | 唯一主线。受 PR 与 CI 保护，始终保持可构建、可测试状态；发版 tag `v<版本>` 打在这里 |
| 二级（任务） | `<域>-dev-<issue 号>-<用途>` | 一个任务一条，从最新 `main` 拉出，完成后开 PR 合回 `main` |

常用 `<域>` 前缀：
- `feat-dev-<issue 号>-<用途>`：新功能（前后端全栈或单端功能）
- `fix-dev-<issue 号>-<用途>`：缺陷修复
- `refactor-dev-<issue 号>-<用途>`：不改对外行为的重构
- `infra-dev-<issue 号>-<用途>`：改 `.github/`、`scripts/`、`AGENTS.md`、`docs/CONTRIBUTING.md`、依赖/构建/CI 规范

分支与合并铁律：
- **先开 Issue，再拉分支**：编号用 GitHub issue 号，用途用小写英文加连字符（例如 `feat-dev-42-note-export`、`infra-dev-18-pr-workflow`），PR 描述里写 `Closes #<号>`。
- **合并方式**：任务分支 → `main` 统一使用 **Squash and merge**，合并后立即删除远端与本地任务分支。
- **合前同步**：`main` 有新提交后，在任务分支上执行 `git fetch origin && git merge origin/main`（或 rebase），解决冲突并重新跑通全部验证后再合并。
- **禁止直接推 `main`**、**永远不要 force push 或删除 `main`**。

## 3. 远端白名单（严禁越线）

远端只允许存在：
- **分支**：`main`；有打开 PR（含 Draft PR）的任务分支（`<域>-dev-<issue 号>-<用途>`）。
- **tag**：`v<版本>`（正式发版）；`archive/<YYYY-MM-DD>/*`（历史分支重整或清理前的存档）。

禁止：
1. 把并行工作树、子智能体或工具自动建的分支（`claude/*`、`codex/*`、`worktree-*` 等）推到远端。这些只留在本地；做完先在本地整理进一条规范命名的任务分支（按职责拆提交），只推这一条。
2. 推还没准备开 PR 的分支。一个任务在远端只有一条分支；临时备份未完成工作时，必须同步开 Draft PR。
3. `git push --all`、`git push --mirror`，或推送不符合上面命名的分支和 tag。
4. 智能体在用户没有明确要求时推送。默认只做本地提交，推送与建 PR 由用户拍板或明确授权后执行。

定期巡检：仓库 owner 定期列出远端分支（`gh api repos/STliuEN/Doki-assistant-v2/branches --paginate --jq '.[].name'`）核对。不合规的分支先通知作者；联系不上作者时，先打 `archive/<日期>/<分支名>` tag 推到远端，再删除该分支。

## 4. 前后端、契约与数据同步

- `main` 上的版本就是最终版本，前后端严格同步：
  - 接口字段或路径要改就直接改，前端 `front/`、后端 `backend/`、`contracts/`、`backend/openapi.json` 在同一个 PR 里一起改好；不为旧前端保留废弃字段或兼容分支。
  - 不再用的接口、字段、配置和死代码随这次改动一起删，不留到以后。
  - 改了 `backend/pyproject.toml` 依赖时，同 PR 更新 `backend/uv.lock`（以 `uv.lock` 为唯一依赖锁权威）。
  - 改了 API 接口或 Schema 时，同 PR 运行 `ENV=test python scripts/export_openapi.py` 更新 `backend/openapi.json`，并运行 `npm --prefix front run generate:api-types` 同步 `front/src/types/openapi.generated.ts`。
  - 改了数据库模型时，同 PR 提交 Alembic 迁移，并确保 `alembic heads` 只有一个 head 且 `test_migration_contract.py` 通过。
- 合并进 `main` 前，前后端测试、契约检查与离线 benchmark 必须在同一个提交上全部通过。

## 5. Doki 工程与环境红线

1. **单权威数据边界**：FastAPI + MySQL 为唯一业务权威，Chroma 为派生的可重建检索投影，Redis 为可选缓存/限流层；任何改动不得破坏这一数据流向。
2. **本机环境隔离**：数据库操作仅针对已核对的 Doki 专用 MySQL 实例；**严禁修改 MySQL 全局只读设置，严禁重启或修改本机 `new-api` 服务**。
3. **启动入口约定**：当前工作区推荐使用单终端统一启动器 [`scripts/dev.ps1`](scripts/dev.ps1)（或手动直连启动：`docker start doki-mysql` + 按需启动模型网关 + `uv run --frozen uvicorn main:app --host 127.0.0.1 --port 18000` + `npm --prefix front run dev`，详见 [`docs/development.md`](docs/development.md)）；[`backend/ops/e6_e7/start_development.py`](backend/ops/e6_e7/start_development.py) 为早期阶段脚本，不作为当前主线推荐入口。
4. **敏感信息与运行产物零提交**：严禁将 `.env`、数据库凭据、JWT/加密密钥、模型 API Key、`.runtime/`、本地日志、数据库文件或大型数据集提交进 Git。

## 6. 每次改动的标准流程（SOP）

0. **先给方案、后执行（最高优先级）**：任何功能改动、重构或 Bug 修复前，先向用户给出根因分析和修改方案，用户明确确认后再改代码。只有用户在同一条指令里明确要求"直接执行 / 直接改并提交"时例外。
1. **接手核对**：动工前先读本文件、[`docs/README.md`](docs/README.md)、[`docs/development.md`](docs/development.md) 和最近 5 条 `git log --oneline`。以最新代码、测试和文档为准。
2. **实现与解耦**：保持路由薄封装、核心逻辑下沉到 service / domain 层，同步维护单测与契约测试；避免无关格式化和越界修改。
3. **必跑验证**（按改动范围跑齐对应项，全部通过才允许提交）：
   - **所有改动必跑**：
     - `./scripts/check-docs.ps1`（所有 Markdown 代码块平衡 + 非历史归档文档的本地链接校验）
     - `git diff --check`（无空白符/冲突标记残留）
   - **改了 `backend/`、`contracts/` 或 `benchmarks/`**：
     - `uv lock --directory backend --check`
     - `cd backend` 并设置 `ENV=test` 后运行：
       - `uv run --frozen ruff check main.py app tests scripts`
       - `uv run --frozen pytest -p no:cacheprovider`
       - `uv run --frozen alembic heads`
       - `uv run --frozen python scripts/export_openapi.py --check`
       - `uv run --frozen python ../benchmarks/runners/run_benchmarks.py --suite smoke --offline --fail-under 0.9`
       - `uv run --frozen python ../benchmarks/runners/run_benchmarks.py --mode offline --tag regression --fail-on-veto`
   - **改了 `front/`**：
     - `npm --prefix front run check:api-types`
     - `npm --prefix front run lint -- --max-warnings 0`
     - `npm --prefix front test`
     - `npm --prefix front run build`
4. **文档同步**：对外行为、启动方式、架构边界变了，同步更新 [`docs/development.md`](docs/development.md) 或 [`docs/README.md`](docs/README.md)；仓库协作规则变了，同步更新本文件与 [`docs/CONTRIBUTING.md`](docs/CONTRIBUTING.md)。
5. **提交规范**：用 Conventional Commits（`feat(<scope>): ...`、`fix(<scope>): ...`、`perf(<scope>): ...`、`refactor(<scope>): ...`、`docs: ...`、`test: ...`、`chore: ...`）；常用 scope：`chat`、`rag`、`notes`、`memory`、`skills`、`auth`、`front`、`backend`、`contracts`、`ci`、`docs`。按职责拆提交（核心逻辑、迁移/契约、文档各自独立）。除非用户明确指示，只做本地提交，不主动 `git push`；推送时严格遵守第 3 节。
