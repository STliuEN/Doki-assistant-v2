# Docker 部署与恢复

[工作台](workbench.md)可用 [Compose](../compose.yaml) 在 Linux x86_64 或 Docker Desktop 的 Linux 容器模式下单机运行。默认仅向本机开放 `http://127.0.0.1:18081`。本指南覆盖 P1.1 至 P1.4。云端上线与本机音乐代理见[后续路线](product-direction-workbench.md)。

## 1. 首次启动

在 Git 工作区根目录操作。需要 Docker、支持 `up --wait` 的 Compose、Git 和 Python 3.12。下面使用 PowerShell。部署工具仅依赖标准库和 `cryptography`，下例用 uv 单独运行，已有后端虚拟环境时也可直接用其中的 Python。

```powershell
$py = @('run', '--no-project', '--python', '3.12', '--with', 'cryptography==49.0.0', 'python')
uv @py deploy/configure.py doki-local --port 18081 --profile core
$src = @('compose', '-p', 'doki-local', '--env-file', '.runtime/compose/doki-local/.env', '-f', 'compose.yaml')
```

[配置生成器](../deploy/configure.py)在 `.runtime/compose/<项目名>/.env` 写入随机数据库口令、JWT 签名密钥与模型配置加密密钥，拒绝覆盖。每套环境使用独立的 `doki-` 项目名和端口。妥善限制配置文件的读取权限。不要把它、备份文件、密钥或展开后的 `docker compose config` 输出提交到 Git 或贴在日志里。

启动前只编辑新生成的项目配置。避免在当前终端提前设置同名 `DOKI_*` 或 `COMPOSE_*` 变量，以免覆盖项目文件。备份工具会忽略这些覆盖值。

| 设置 | 用途 |
| --- | --- |
| `DOKI_MODEL_URL`、`DOKI_MODEL_NAME`、`DOKI_MODEL_API_KEY` | 设置 API 和 Worker 都能访问的 OpenAI 兼容模型地址、实际模型名及所需凭据。默认地址为 `http://host.docker.internal:8088/v1`。宿主服务若仅监听回环地址，Linux 容器可能无法访问。可填写受控内网的可达地址。 |
| `DOKI_PROFILE=core` | 无需 GPU 和 Embedding。新账户默认停用内置知识库，既有偏好保持原值。可对话、翻译、下载 TXT、使用笔记和 SQL 关键词搜索。 |
| `DOKI_PROFILE=retrieval` | 安装 Chroma、文档解析库和 libmagic。`DOKI_EMBEDDING_URL`、`DOKI_EMBEDDING_MODEL` 指向可访问的 Ollama 兼容服务和模型。账户已有的模型设置优先。两种镜像均不打包模型权重、Torch 或 CUDA。 |
| `DOKI_MODEL_KEY` | 加解密已保存的用户模型凭据。首次启动前，将它的 64 位十六进制值单独保存在受控密钥库，恢复时需要原值。与模型供应商凭据、JWT 密钥和备份密钥分开保管。 |
| `DOKI_ORIGIN`、`DOKI_WEB_PORT`、`DOKI_SECURE_COOKIE` | 本机 HTTP 使用精确的回环来源和 `false`。公网部署前需要 TLS、精确来源、Secure Cookie、访问控制和可信代理配置。 |
| `DOKI_REVISION` | 生成配置时记录的 Git 提交。升级构建前同步到实际部署版本，保留对应镜像及配置用于回滚。 |

```powershell
docker @src config --quiet
docker @src build api web
docker @src up -d --no-build --wait --wait-timeout 240
docker @src ps -a
(Invoke-RestMethod http://127.0.0.1:18081/health/ready).data.dependencies
docker @src exec -T worker python -m app.jobs.worker --health
```

访问 <http://127.0.0.1:18081>，注册并登录。前往「系统设置 → 我的工作台」，保存一套偏好并重新登录。用两个账户分别验证对话和翻译，实际收到完整译文后下载 TXT。模型故障不一定反映在 API 就绪探针中。

切换检索镜像时，先按第 3 节备份，再修改 `DOKI_PROFILE` 及 Embedding 配置，重新构建并启动。使用已有账户时，进入工作台启用知识库并按第 4 节重建。若只需暂停服务可运行 `docker @src stop`。删除容器或卷之前先核实恢复点，尤其不要对业务项目使用 `down --volumes`。

## 2. 进程与故障定位

| 角色 | 边界与判定 |
| --- | --- |
| MySQL 8 | 仅在项目网络中开放。`database` 卷保存账户、笔记、配置、任务、审计、原文、SQL 媒体与 Skill 存档。应用使用 `doki_app` 连接 `doki_assistant`，不使用 root。 |
| Redis | 生产限流依赖，故障时业务请求返回 503。恢复后重新检查认证请求。全局 IP 预算仍会覆盖共享网关，路由预算按已认证账户、方法和路由模板区分。 |
| migrate | 等待数据库健康后运行一次 `alembic upgrade head`。退出码 0 后才允许 API、Worker 启动。当前 head 为 `20261216_0012_workbench`。失败先查 `docker @src logs migrate`，核对目标和版本后再重试。 |
| API | 单实例，独占 `chroma` 卷。`/health/live` 检查进程，`/health/ready` 提供依赖详情。Compose 要求 MySQL、Redis 和 Skill 存储全部就绪。可选检索不可用时重建返回 503，对话和翻译仍可用。 |
| [SQL Worker](../backend/app/jobs/worker.py) | 单实例，仅消费 `e4.note.enrich`。探针报告进程锁、心跳对应的状态、积压、最近轮询与完成时间。`/health/runner` 仅反映 API 进程。发生故障时查看 `docker @src logs worker` 及独立探针。 |
| Web | [Nginx](../deploy/nginx.conf) 同源代理 `/api`、`/health`、`/file`。SSE 关闭缓冲，读超时 600 秒。代理请求上限 210 MiB，应用按单文件 20 MiB、批次 200 MiB 校验知识库上传。 |

API 和 Worker 同时启用 `DOKI_SQL_WORKER_ENABLED=true`。普通直连无需注入 E2 至 E4 的迁移环境变量。笔记与补全任务在同一 SQL 事务提交。Worker 在调用模型和写回时核对所有者、任务令牌、租约及账户策略，写回时还核对原始内容和标签。默认租约 60 秒、心跳 15 秒、停机排空 30 秒。强制中断可能触发再次调用模型，成功写回与任务完成处于同一事务。

[API 镜像](../deploy/api.Dockerfile)和 [Web 镜像](../deploy/web.Dockerfile)用非 root 账户运行。镜像记录 Git 版本，分别在 `/srv/uv.lock.sha256` 和 `/srv/npm.lock.sha256` 保留锁文件摘要。[构建白名单](../.dockerignore)排除开发机配置和运行数据。Windows 保留原有完整依赖。检索镜像的实测样本为 DOCX 和嵌入图片，扫描件 OCR、GPU 推理及本地重排权重未纳入本次验收。

## 3. 停写和加密备份

[备份工具](../deploy/backup.py)针对本仓库生成的独立 Compose 项目。先停止全部写入方，保留已停止的 API 容器和 MySQL 服务。整个备份窗口内禁止其他客户端写库和挂载业务卷。工具会在开始与结束核验容器状态、项目卷归属和 MySQL 身份，并严格检查已存模型密文能否解密。

以下示例沿用第 1 节的 `$py`、`$src`。先在受限目录准备空间。示例归档临时放在项目运行目录，备份密钥放在账户目录下的独立位置。正式使用时将密钥转入独立密钥库，并把已验证的加密归档复制到异机存储。

```powershell
$archive = ".runtime/compose/doki-local/$(Get-Date -Format yyyyMMdd-HHmmss).doki"
$key = Join-Path $HOME 'doki-local-backup.key'
docker @src stop web api worker
uv @py deploy/backup.py backup $archive --key $key --project doki-local
uv @py deploy/backup.py verify $archive --key $key
```

首次备份会创建随机 32 字节的二进制密钥，后续可复用。工具通过 `mysqldump --single-transaction --hex-blob` 读取 SQL，打包 `images` 和 `skills` 卷，按块用 AES-256-GCM 认证加密。两段数据完成、子进程成功且停写状态复核通过后写入完成标记。检查通过才发布，拒绝覆盖。临时文件与目标归档放在同一文件系统，Linux 要求支持硬链接。归档不含 `.env`、Redis 和 Chroma。

如任一命令失败，先检查退出码和错误原因，保留原库与上一次有效备份。核对成功后可用 `docker @src up -d --no-build --wait` 恢复原项目。若正在切换环境，请保持停写直到确认使用哪个项目，避免两处产生新数据。

## 4. 恢复到独立项目

从密钥库取回原 `DOKI_MODEL_KEY` 的值，作为只含该值的文本文件保存至下例 `$modelKey` 的位置。备份密钥仍指向第 3 节的二进制文件。使用与备份一致的版本构建目标镜像。目标必须是全新的独立项目，先构建，恢复完成前不要启动整套服务。

```powershell
$modelKey = Join-Path $HOME 'doki-model-key.txt'
uv @py deploy/configure.py doki-recovery --port 18082 --profile retrieval --model-key-file $modelKey
$dst = @('compose', '-p', 'doki-recovery', '--env-file', '.runtime/compose/doki-recovery/.env', '-f', 'compose.yaml')
docker @dst build api web
uv @py deploy/backup.py restore $archive --key $key --project doki-recovery
```

工具在新卷创建前校验归档、源项目和模型密钥。只启动目标 MySQL，确认库与文件卷均为空，再导入数据。恢复后复查版本和模型密文。若中途失败，保留现场，排查后换新项目重试。备份源、已有容器或已有卷均不可作为恢复目标。

恢复成功后在目标配置中重新填写模型服务地址和供应商凭据，保留新生成的数据库口令和 JWT 签名密钥，再启动服务。

```powershell
docker @dst up -d --no-build --wait --wait-timeout 240
docker @dst ps -a
docker @dst exec -T worker python -m app.jobs.worker --health
```

1. 在 <http://127.0.0.1:18082> 重新登录两个账户，逐一核对工作台、笔记、用户模型配置、文档原文、内嵌图片与 Skill 文件。检查对方资源不可读。
2. 需要检索时，按[索引恢复说明](workbench.md)确认配置，在知识库内执行「切换并重建」。每个账户分别执行，核对文档成功数、切片数、笔记数和实际命中。`core` 可跳过重建。
3. 原服务和备份保留到切换确认完成。若目标不符合要求，停止目标服务并恢复原项目。涉及版本回滚时使用匹配的旧镜像和独立恢复点，避免旧应用直接读写新结构。

## 5. 自动验收

[演练脚本](../deploy/rehearse.py)生成一对随机项目和合成用户，只连接演练内的[模拟模型](../deploy/drill/mock.py)。首次构建需要下载基础镜像和依赖。确保两个回环端口空闲，使用第 1 节的 `$py` 执行。

```powershell
uv @py -m unittest discover -s deploy -p "test_*.py"
uv @py deploy/rehearse.py --port 19831 --recovery-port 19832
```

演练从空卷启动，检查两套账户偏好、工具限制、SSE、模型断流和客户端断开，强制中断 Worker，停用已排队任务所属模块，模拟 Redis 故障、缺密钥和迁移失败。随后切换检索镜像，上传带图文档，再停写、备份、恢复和重建索引。成功时只删除本次创建的项目和测试卷。失败会保留现场，按输出的项目名检查日志。只在镜像输入没有变化时使用 `--no-build`。

本次数据与故障记录见[恢复演练记录](compose-rehearsal.md)。这套验证不涉及真实云资源、用户数据库、本地 `doki-rag-mcp` 或音乐工程。容器内的路径和进程属于容器，后续 DAW 集成要在用户授权的电脑上运行。
