# 协作流程与 PR 指南

目标：每个人都能随时从 `main` 拉到能跑、能测的代码，互不打断。仓库硬规则以根目录 [`AGENTS.md`](../AGENTS.md) 为准，本文讲日常怎么操作。规则就三条：

1. 每个任务一条分支 `<域>-dev-<issue 号>-<用途>`，从最新 `main` 拉出来。
2. 只推自己这一条分支，不直接推 `main`。并行工作树、子智能体的分支只留本地。
3. 通过 PR 合进 `main`，等 CI 全绿与 Review 通过后 **Squash and merge**，合完删分支。

## 分支怎么分

| 层 | 分支 | 用途 |
| --- | --- | --- |
| 一级（主线） | `main` | 唯一主线。受 CI 与 PR 保护；发版 tag `v<版本>` 打在这里 |
| 二级（任务） | `feat-dev-<issue 号>-<用途>` | 新功能（前后端全栈或单端功能） |
| 二级（任务） | `fix-dev-<issue 号>-<用途>` | 缺陷修复 |
| 二级（任务） | `refactor-dev-<issue 号>-<用途>` | 不改对外行为的整理与重构 |
| 二级（任务） | `infra-dev-<issue 号>-<用途>` | 改 `.github/`、`scripts/`、`AGENTS.md`、本文件、依赖或 CI 配置 |

完整规则、合并方式与远端白名单见根目录 [`AGENTS.md`](../AGENTS.md) 第 2–3 节。

## 第一次（只做一次）

环境前置条件见 [本地开发指南](development.md)。拉取仓库并装好依赖：

```powershell
git clone git@github.com:STliuEN/Doki-assistant-v2.git
cd Doki-Assistant
git config pull.rebase true
uv sync --project backend --extra dev
npm --prefix front ci
```

## 每个任务的完整流程

1. 在 GitHub 开 Issue，记下编号（例如 `42`）。
2. 从最新 `main` 切出任务分支：

```powershell
git switch main
git pull
git switch -c feat-dev-42-note-export
```

3. 写代码与测试，本地按职责随时提交（前后端、契约、迁移和文档在同一条分支上同步改好）。
4. 完成后先同步最新 `main` 并跑本地必跑检查：

```powershell
git fetch origin
git merge origin/main

# 1. 文档与 Diff 卫生
./scripts/check-docs.ps1
git diff --check

# 2. 后端检查（改了 backend/、contracts/ 或 benchmarks/ 时）
uv lock --directory backend --check
Push-Location backend
$env:ENV = "test"
uv run --frozen ruff check main.py app tests scripts
uv run --frozen pytest -p no:cacheprovider
uv run --frozen alembic heads
uv run --frozen python scripts/export_openapi.py --check
uv run --frozen python ../benchmarks/runners/run_benchmarks.py --suite smoke --offline --fail-under 0.9
uv run --frozen python ../benchmarks/runners/run_benchmarks.py --mode offline --tag regression --fail-on-veto
Pop-Location

# 3. 前端检查（改了 front/ 时）
npm --prefix front run check:api-types
npm --prefix front run lint -- --max-warnings 0
npm --prefix front test
npm --prefix front run build
```

5. 推送自己的任务分支并开 PR 到 `main`（会自动套用 [PR 模板](../.github/PULL_REQUEST_TEMPLATE.md)）：

```powershell
git push -u origin feat-dev-42-note-export
gh pr create -B main -t "feat(notes): 支持笔记导出 Markdown" -b "Closes #42

## 改了什么
- ...

## 怎么验证的
- ...

## 哪些没验证 / 已知风险
- ..."
```

6. 等待 [CI](../.github/workflows/ci.yml) 全绿并完成 Review 后，使用 **Squash and merge** 合并。合完删除远端分支，本地清理：

```powershell
git switch main
git pull
git branch -D feat-dev-42-note-export
```

PR 合并前如果有人提修改意见：继续在同一个分支上改、提交、`git push`，PR 会自动更新，不用重开。

## 什么时候推送

推送就等于准备开 PR。一天没做完、怕本机丢代码，可以推自己的任务分支并同时开一个 **Draft PR**；不开 PR 的分支不要留在远端。永远不要 force push `main`，不要把 `worktree-*`、`claude/*`、`codex/*` 等本地并行分支推上远端。

## 提交信息怎么写

格式：`类型(范围): 一句话说做了什么`，中文英文都行。

| 类型 | 用在 |
| --- | --- |
| `feat` | 新功能 |
| `fix` | 修 bug |
| `perf` | 性能优化 |
| `refactor` | 不改行为的整理 |
| `docs` | 只改文档 |
| `test` | 只改测试 |
| `chore` | 配置、依赖、脚本、CI |

常用范围：`chat`、`rag`、`notes`、`memory`、`skills`、`auth`、`front`、`backend`、`contracts`、`ci`、`docs`。

例：`fix(rag): 修复空切片入库时的重排越界异常`。
一个提交只做一件事；"改了一堆"的提交别人没法审，也没法回退。

## 不要提交的东西

- **密钥和本地配置**：`.env`、数据库凭据、JWT/加密密钥、模型 API Key、`backend/app/config/*.local.yaml`。一旦推上去就算泄露，要马上轮换。
- **运行产物与缓存**：`.runtime/`、`*.log`、`*.db`、`*.sqlite3`、`node_modules/`、`.venv/`、`dist/`、`backend/models/`。
- **无关锁文件**：`backend/uv.lock`、`front/package-lock.json` 只在确实改了依赖时才提交。
- **别人的文件**：`git status` 里看到不是你改的文件，先问清楚再加。

提交前看一眼：

```powershell
git status
git diff --staged
```

## 遇到冲突

`git merge origin/main` 报冲突时：

1. `git status` 看哪些文件冲突。
2. 打开文件，找 `<<<<<<<`、`=======`、`>>>>>>>`，保留正确的内容，删掉这三行标记。
3. `git add <文件>`，然后 `git commit`。
4. 拿不准别人那部分该怎么留，**先问写那段的人**，不要直接删掉别人的代码。

## 开 PR 前自查

- [ ] 分支是从最新 `main` 拉的，或者已经同步 `origin/main` 且无冲突。
- [ ] PR 标题符合 Conventional Commits，描述里关联了 `Closes #<issue 号>`。
- [ ] 改了接口/模型/依赖时，已同步更新 `backend/openapi.json`、`contracts/`、Alembic 迁移、`uv.lock` 与 `requirements.txt`。
- [ ] 已在本地跑通与改动范围对应的检查（`check-docs.ps1`、`git diff --check`、后端 / 前端测试与构建）。
- [ ] 没有混进 `.env`、`.runtime/`、密钥、大文件或无关改动。
- [ ] PR 描述写清：改了什么、怎么验证的、哪些没验证（尤其是涉及真实 MySQL/Ollama 的部分）。
