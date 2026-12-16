# Docker 部署准备清单

**D0 已完成运行条件盘点。** 当前开发入口见[本地开发指南](development.md)。仓库中的数据库测试配置只用于隔离测试。生产 Dockerfile、整套 Compose、独立 Worker 入口和云部署清单留在后续阶段。以下设计供 P1 实现和验收。

## 1. 先打通无检索的 CPU 部署

第一条验收路径是两位用户登录、各自保存工作台、停用笔记与知识库，使用可达的外部模型完成对话和翻译。该路径应能在没有 GPU、Embedding 服务、向量数据和桌面进程的 Linux 主机上运行。

[后端依赖声明](../backend/pyproject.toml)限定 Python 3.12 和 Windows，Torch 指向 `pytorch-cu132`。Chroma、Torch、Transformers、Sentence Transformers、Unstructured 和 PyMuPDF 目前仍在必装列表里。P0 已把 Embedding 和视觉模型改为按需初始化，但[向量组件](../backend/app/rag/vector_store.py)等仍有顶层依赖。停用工作台里的模块只约束运行行为，不能直接删包构建镜像。

P1 的依赖与构建改动单独走 `infra-dev-*` 任务，按下面顺序验证。

1. 保留现有 Windows 开发环境，为 Linux CPU 补充平台标记和依赖来源。用同一份 [uv.lock](../backend/uv.lock) 锁定各平台依赖。在两端验证冻结安装与启动，Linux 默认构建应无需 CUDA。
2. 先解除 API 导入对可选包的依赖，再拆出检索、文档解析和本地推理依赖。Linux 解析环境补充 libmagic，`python-magic-bin` 仅按现有平台标记安装。根据 PDF 和 OCR 用例验证 Poppler、Tesseract 等系统包。
3. Web 在 Node.js 22.12+ 环境用 `npm ci` 和 `npm run build` 构建。运行镜像仅提供静态资产与反向代理，支持单页路由回退。保留 `/api`、`/health` 和 `/file` 前缀，SSE 关闭代理缓冲，配置长连接超时，验证首块可见和客户端断开。
4. 使用非 root 账户启动应用。构建上下文排除 `.env`、本地 MCP 配置、`.runtime/`、数据库、虚拟环境、日志、缓存、模型权重和用户素材。为每个镜像记录提交号、基础镜像版本与依赖锁摘要。

## 2. 角色、启动与退出

| 角色 | P1 运行边界 |
| --- | --- |
| MySQL 8 | 持久化业务事实、工作台偏好、任务与审计。只向内网开放，初始化与升级前核对目标实例。 |
| Redis | 生产限流默认按必需服务部署。纯开发环境可按实际配置省略。缓存不作为恢复来源。 |
| migrate | 复用后端镜像，数据库就绪后由单个一次性任务执行 `alembic upgrade head`。成功后再启动 API 和 Worker。升级前备份，迁移失败时停止发布。 |
| API | 运行 FastAPI，监听容器网络。处理认证、业务请求、工作台策略和 HTTP/SSE。数据库版本必须与镜像一致。 |
| Web | 同源提供页面和 API 代理。只暴露所需的外部入口。云端阶段终止 TLS。 |
| SQL Worker | 单独消费任务，先运行一个实例。按所有者重新核验策略，记录重试、租约与失败。关停时停止领取，等待在途工作或交还租约。 |
| 可选检索 | 先明确嵌入式 Chroma 的唯一进程所有者，或验证独立服务方案后再启用。禁止让 API 和 Worker 并发写同一嵌入式卷。 |
| 本机代理与音频 Worker | 后续在授权电脑运行 DAW 代理。分轨、转码和 GPU 模型单独打包，按需引入 FFmpeg 和 GPU 运行库。 |

当前 [API 生命周期](../backend/main.py)内的 [E4 runner](../backend/app/jobs/e4_runtime.py) 依赖 `E4_MIGRATION_ENABLED`、目标角色、数据库指纹等专用校验。`scripts/dev.ps1 --runner` 仅设置 `E4_RUNNER_ENABLED`。普通 MySQL 直连仍缺独立任务入口。P1 需提供独立入口、状态探针、租约恢复和停机测试，保留原有数据库隔离校验。不要为启动 Worker 打开迁移模式。

本机 `doki-rag-mcp` 在 **API 所在主机** 启动子进程。容器内的回环地址、路径和进程均属于容器运行环境。云端无法沿用用户电脑上的本地路径。未来由用户授权的本地代理主动连接，按项目限定只读范围，支持断连与撤销。首版不自动上传音乐工程或素材。

## 3. 数据与文件去向

| 当前数据或路径 | 持久化与恢复要求 |
| --- | --- |
| MySQL | 唯一业务权威。覆盖用户、工作台、模型配置、笔记、任务、投影指针及 `knowledge_source_documents.content_blob` 原文。E8 的媒体和 SQL Skill 存档也需纳入备份。 |
| `backend/data/extracted_images/<user>/<md5>/` | 仍使用文件抽图的模式需挂载持久卷，按用户隔离，与 SQL 一起恢复并验证图片引用。 |
| `backend/data/skill_packages/` | [Skill 存储](../backend/app/skills/storage.py)在生产仍校验 `filesystem`。提供绝对路径 `SKILL_STORAGE_DIR`，挂载可共享、可读写的持久卷并验证后设置 `SKILL_STORAGE_SHARED=true`。 |
| `backend/data/chromadb/` | [直连检索配置](../backend/app/config/chroma.yaml)使用的旧目录。保留独立卷，损坏时按 SQL 原文重建。 |
| `E5_CHROMA_PERSIST_DIRECTORY` | [E5 投影](../backend/app/rag/projection/chroma_adapter.py)使用独立位置，避免与仓库根目录下的 `data/`、`backend/data/`、`project_changes/` 或旧索引路径重叠。MCP 通过 `DOKI_CHROMA_PERSIST_DIRECTORY` 选择对应投影。 |
| `backend/data/routing_calibration/`、`RERANKER_MODEL_PATH` | 路由缓存可重建。重排模型按版本提供只读权重目录，记录版本、校验值及恢复来源。 |
| `DOKI_LOG_DIR`、`TMPDIR` | 日志默认位于 `backend/logs/`。容器提供可写路径和集中采集，限制保留期并脱敏。为解析临时文件指定有配额的目录，处理完成或失败后清理。 |
| 翻译导出与未来音频 | TXT 在浏览器下载。显式保存的笔记进入 MySQL。大音频默认留在本地，后续仅将用户选中的文件写入对象存储，SQL 保存引用、权限与校验值。 |

将 SQL 与需持久化的文件卷按同一恢复点加密备份，保留独立离线副本。密钥单独保管。恢复时先隔离写流量，恢复数据库与文件，挂接对应版本的密钥，再校验版本、模型配置解密、文件摘要和账户边界。最后按需重建投影并校验检索结果。不能只恢复 Chroma 目录。

## 4. 配置、密钥和探针

- 生产显式设置 `ENV=production`、`CORS_ALLOWED_ORIGINS` 和 `MYSQL_*`。连接地址使用内部服务名。分别注入 `AUTH_JWT_SECRET` 与 `MODEL_CONFIG_ENCRYPTION_KEY`，两者使用不同的随机值。模型服务密钥由运行环境独立注入。避免在构建参数、前端变量、日志和仓库示例中写入真实值。
- [健康检查](../backend/app/router/health.py)中，`GET /health/live` 只检查 API 存活。`GET /health/ready` 依赖 MySQL 与 Skill 存储。Redis 或 Chroma 降级仍可能返回 HTTP 200，应解析 `data.dependencies`。
- [限流逻辑](../backend/app/core/rate_limit.py)在生产默认启用 `RATE_LIMIT_ENABLED=true` 和 `REDIS_REQUIRED=true`。Redis 故障时业务请求可能返回 503。额外执行需认证的工作台请求与模型冒烟测试，分别记录依赖故障和模型故障。
- `GET /health/runner` 反映当前进程中的 runner。独立 Worker 需上报自己的心跳、队列积压和最近完成时间。E5 用认证后的 `GET /api/knowledge/rag/status` 按用户核对投影。

## 5. P1 交付验收

1. 在干净 Linux 主机上从冻结依赖构建镜像，用空卷启动 Compose。确认迁移只执行一次，重启后数据仍可读。
2. 走通本文第 1 节的双用户路径。验证 SSE 分块、译文下载、停用模块的拒绝响应和高风险工具的确认或阻止行为。
3. 用隔离样本执行一次允许的后台任务，在领取后重启 Worker，验证租约恢复且业务结果只写入一次。排队后停用模块时不得继续写入。
4. 在独立环境恢复备份。核对工作台配置、笔记、文档、抽取图片和 Skill 存档。启用检索后重建索引，确认两名用户的结果隔离。
5. 演练 Redis 不可用、缺少密钥、迁移失败、模型断流与可选检索不可用。记录探针、用户可见错误、恢复步骤和耗时。以上通过后再进入[云端试运行](product-direction-workbench.md)。
