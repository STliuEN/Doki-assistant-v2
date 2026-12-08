# 本地开发指南

本指南说明当前 Windows 工作区的依赖安装、配置、启动与提交前验证流程。系统架构见 [系统架构总览](architecture.md)，模型与网关配置细则见 [模型接入与 MCP 指南](models-and-mcp.md)。

## 1. 环境准备

| 依赖 | 当前要求 |
| --- | --- |
| 系统 | Windows；后端 `uv` 配置限定 Windows 平台 |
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

## 2. 配置文件准备

1. **环境变量**：参考 [`backend/.env.example`](../backend/.env.example) 准备 `backend/.env`（已有时保留其中的密钥与数据库连接）。严禁将 `.env`、密钥或模型 API Key 提交进 Git。
2. **模型与 MCP**：按 [模型接入与 MCP 指南](models-and-mcp.md) 配置 `LLM_TYPE`、`EMBED_MODEL_TYPE` 及可选的 `backend/app/config/mcp.local.yaml`。

## 3. 启动本地开发环境

### 方式一：单终端一键启动（推荐）

使用统一启动器 [`scripts/dev.ps1`](../scripts/dev.ps1)（底层 [`scripts/dev.py`](../scripts/dev.py)）在一个终端内顺序拉起 **Docker MySQL**、**可选本地模型网关**、**FastAPI 后端**与 **Vite 前端**，按一次 `Ctrl+C` 即可优雅清理整个进程树：

```powershell
# 默认拉起全部服务（按 backend/.env 配置，绝不覆盖模型设置）
.\scripts\dev.ps1

# 常用组合开关
.\scripts\dev.ps1 --reload --open          # 后端热重载 + 就绪后自动打开浏览器
.\scripts\dev.ps1 --runner                 # 同时开启后台 SQL 任务消费者
.\scripts\dev.ps1 --no-gateway             # 跳过本地模型网关
.\scripts\dev.ps1 --no-front               # 仅启动后端
```

> 若使用本地按需唤醒网关，在 `backend/.env` 中配置 `DOKI_LOCAL_GATEWAY_CMD`（见 [`backend/.env.example`](../backend/.env.example)），`.\scripts\dev.ps1` 会自动检测端口并纳入统一生命周期管理。
>
> **注意**：当前 `backend/app/db/db_config.py` 在 `ENV=dev` 下默认校验 `E3_DATABASE_URL` / `E4_DATABASE_URL` 守卫；若尚未配置对应守卫环境变量，可先用 `.\scripts\dev.ps1 --no-backend` 验证 MySQL + 模型网关 + 前端，或先补齐数据库守卫配置后再拉起后端。

### 方式二：手动分终端启动（备用）

如需独立调试单个进程，仍可手动分终端启动：

### 第一步：启动基础依赖

1. **启动 Doki 专用 MySQL 容器**：

   ```powershell
   docker start doki-mysql
   ```

   （全新数据库首次建表请在 `backend/` 下执行 `uv run --frozen alembic upgrade head`。）

2. **按需启动模型服务**：
   - 使用 `OPENAI_COMPATIBLE` 本地按需唤醒网关时，先启动本地网关（默认监听 `127.0.0.1:8088`，闲置不占显存与模型内存）。
   - 使用 `OLLAMA` 时，确认 Ollama 服务（`127.0.0.1:11434`）已启动并拉取对应模型。
   - 使用 `ALIYUN` 时，确认 `ALIYUN_ACCESS_KEY_SECRET` 已配置。

### 第二步：启动后端（FastAPI）

在仓库根目录执行：

```powershell
Push-Location backend
# 如需启用后台 SQL 任务消费者（文档索引等排队任务），取消下一行注释：
# $env:E4_RUNNER_ENABLED = 'true'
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
