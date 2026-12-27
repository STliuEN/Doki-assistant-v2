# 本地开发指南

本指南说明当前 Windows 工作区的依赖安装、配置、启动与提交前验证流程。系统架构见 [系统架构总览](architecture.md)，模型与网关配置细则见 [模型接入与 MCP 指南](models-and-mcp.md)。

## 1. 环境准备

| 依赖 | 当前要求 |
| --- | --- |
| 系统 | Windows 本机开发，Linux x86_64 支持 CPU 容器部署 |
| Python | 3.12，使用 `uv` 管理依赖 |
| Node.js | 建议 22.12+（确保 `node` / `npm` 在 `PATH` 中） |
| MySQL | Docker 中的 Doki 专用 MySQL 8.0 实例（默认映射 `127.0.0.1:18010->3306`） |
| Redis | 可选；仅在开启限流（`RATE_LIMIT_ENABLED=true`）或认证状态校验时需要（默认 `127.0.0.1:18020`） |
| 模型服务 | 按 `LLM_TYPE` / `EMBED_MODEL_TYPE` 任选：`OPENAI_COMPATIBLE`（推荐本地网关）、`OLLAMA` 或 `ALIYUN` |

在仓库根目录安装前后端依赖：

```powershell
uv sync --project backend --extra dev
npm --prefix front ci
```

如果 Python 3.12 已由 uv 安装，仓库的 `only-system` 设置可能导致找不到解释器。可在当前 PowerShell 会话中设置 `$env:UV_PYTHON_PREFERENCE = 'managed'`，再运行安装命令。运行后端测试和代码检查前可设置 `$env:UV_EXTRA = 'dev'` 以保留开发依赖。

## 2. 配置文件准备

1. **环境变量**：参考 [`backend/.env.example`](../backend/.env.example) 准备 `backend/.env`（已有时保留其中的密钥与数据库连接）。严禁将 `.env`、密钥或模型 API Key 提交进 Git。
2. **模型与 MCP**：按 [模型接入与 MCP 指南](models-and-mcp.md) 配置 `LLM_TYPE`、`EMBED_MODEL_TYPE` 及可选的 `backend/app/config/mcp.local.yaml`。

## 3. 启动本地开发环境

### 首次建库或升级工作台

当前代码要求数据库版本为 `20261227_0013_music`。[迁移 0013](../backend/alembic/versions/20261227_0013_music.py) 为 `user_workbenches` 新增独立的 `music_access` 列，并把默认停用的音乐模块追加到原有排序末尾。启动器不会自动升级数据库。

对空库或已经由 Alembic 管理的旧库，先启动并核对 **Doki 专用 MySQL 实例** 与 `backend/.env` 中的目标，停止同库旧服务并备份已有数据。确认当前会话未设置 `ENV=test` 后，在仓库根目录执行以下命令。已有业务表但没有版本记录的数据库需要先核对表结构和迁移历史。

```powershell
Push-Location backend
uv run --frozen alembic current
uv run --frozen alembic upgrade head
uv run --frozen alembic current
Pop-Location
```

确认版本已到达上述唯一 head 后再启动应用。登录后前往「系统设置 → 我的工作台」，按照[独立翻译示例](workbench.md)验证保存和重新登录。也可以按 [Docker 部署与恢复](docker-readiness.md)使用独立的 Linux 容器和专用数据卷，默认入口为 `http://127.0.0.1:18081`。

容器环境在 API 和 Worker 同时设置 `DOKI_SQL_WORKER_ENABLED=true`，由 `python -m app.jobs.worker` 消费 SQL 笔记补全任务。常规本机开发保留进程内补全。不要只给 API 设置此开关，否则任务会持续排队。Linux 上单独运行完整后端测试时使用 `uv sync --project backend --frozen --extra dev --extra retrieval`，执行测试时也保留两个 extra。

[音乐制作工作台](song-studio-hub-integration.md#本地配置与使用)仅在 Windows 单进程 API 上按需连接受信任的 Song Studio Hub。没有配置时保持停用。恢复备份前先停掉 API，恢复后重新启动并由本人确认授权。

### 方式一：单终端一键启动（推荐）

使用统一启动器 [`scripts/dev.ps1`](../scripts/dev.ps1)（底层 [`scripts/dev.py`](../scripts/dev.py)）在一个终端内顺序拉起 **Docker MySQL**、**可选本地模型网关**、**FastAPI 后端**与 **Vite 前端**，按一次 `Ctrl+C` 即可优雅清理整个进程树：

```powershell
# 默认拉起全部服务（按 backend/.env 配置，绝不覆盖模型设置）
.\scripts\dev.ps1

# 常用组合开关
.\scripts\dev.ps1 --reload --open          # 后端热重载 + 就绪后自动打开浏览器
.\scripts\dev.ps1 --runner                 # 仅设置 E4_RUNNER_ENABLED，需已配置专用 E4 环境
.\scripts\dev.ps1 --no-gateway             # 跳过本地模型网关
.\scripts\dev.ps1 --no-front               # 仅启动后端
```

> 若使用本地按需唤醒网关，在 `backend/.env` 中配置 `DOKI_LOCAL_GATEWAY_CMD`（见 [`backend/.env.example`](../backend/.env.example)），`.\scripts\dev.ps1` 会自动检测端口并纳入统一生命周期管理。
>
> 普通 MySQL 直连下 `--runner` 不会启动独立 Worker。现有 [E4 runner](../backend/app/jobs/e4_runtime.py) 需要专用环境及数据库指纹校验。请勿为消费任务直接打开迁移模式。

### 方式二：手动分终端启动（备用）

如需独立调试单个进程，仍可手动分终端启动：

### 第一步：启动基础依赖

1. **启动 Doki 专用 MySQL 容器**：

   ```powershell
   docker start doki-mysql
   ```

   首次部署或升级请先按本节开头的步骤检查并迁移数据库。

2. **按需启动模型服务**：
   - 使用 `OPENAI_COMPATIBLE` 本地按需唤醒网关时，先启动本地网关（默认监听 `127.0.0.1:8088`，闲置不占显存与模型内存）。
   - 使用 `OLLAMA` 时，确认 Ollama 服务（`127.0.0.1:11434`）已启动并拉取对应模型。
   - 使用 `ALIYUN` 时，确认 `ALIYUN_ACCESS_KEY_SECRET` 已配置。

### 第二步：启动后端（FastAPI）

在仓库根目录执行：

```powershell
Push-Location backend
uv run --frozen uvicorn main:app --host 127.0.0.1 --port 18000
Pop-Location
```

### 第三步：启动前端（Vite）

另开一个终端，在仓库根目录执行：

```powershell
npm --prefix front run dev
```

[`front/vite.config.ts`](../front/vite.config.ts) 已固定开发端口为 `18080`（`strictPort: true`），默认将 `/api`、`/health`、`/file` 代理至 `http://127.0.0.1:18000`（可通过 `VITE_BACKEND_TARGET` 覆盖）。

### 第四步：访问入口与就绪检查

| 入口 | 地址 |
| --- | --- |
| 工作台 | <http://127.0.0.1:18080> |
| API 文档 | <http://127.0.0.1:18000/docs> |
| 就绪检查 | <http://127.0.0.1:18000/health/ready> |

验证后端就绪状态：

```powershell
Invoke-RestMethod http://127.0.0.1:18000/health/ready
```

## 4. 历史入口与环境红线

- [`backend/ops/e6_e7/start_development.py`](../backend/ops/e6_e7/start_development.py) 为早期阶段验收脚本，依赖私有运行目录并会强行覆盖 `LLM_TYPE=OLLAMA`，**不再作为当前日常开发入口**。
- 数据库操作仅针对已核对的 Doki 专用实例；**严禁修改主机 MySQL 全局只读设置，严禁重启或修改本机 `new-api` 服务**。

## 5. 开发检查（提交前必跑）

按改动范围在仓库根目录执行对应检查（完整规则见 [`AGENTS.md`](../AGENTS.md)）：

```powershell
# 所有改动必跑
./scripts/check-docs.ps1
git diff --check

# 后端 / 契约 / 评测改动
uv lock --directory backend --check
Push-Location backend
$env:ENV = 'test'
uv run --frozen ruff check main.py app tests scripts
uv run --frozen pytest -p no:cacheprovider
uv run --frozen alembic heads
uv run --frozen python scripts/export_openapi.py --check
uv run --frozen python ../benchmarks/runners/run_benchmarks.py --suite smoke --offline --fail-under 0.9
uv run --frozen python ../benchmarks/runners/run_benchmarks.py --mode offline --tag regression --fail-on-veto
Pop-Location

# 前端改动
npm --prefix front run check:api-types
npm --prefix front run lint -- --max-warnings 0
npm --prefix front test
npm --prefix front run build
```
