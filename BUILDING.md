# 本机开发与 ARM64 发布

项目源码保持一份。x86 开发和 ARM64 发布只隔离 OpenClaw 的平台依赖、Go/CLI 二进制和目标系统运行库。

## 初始化依赖

当前目录中的 ARM 依赖可以继续作为发布基线使用。首次准备 x86 依赖：

```bash
./scripts/prepare-openclaw-deps.sh amd64
```

如果需要从锁文件重新准备 ARM64 依赖：

```bash
./scripts/prepare-openclaw-deps.sh arm64
```

依赖分别放在 `.deps/openclaw/linux-amd64` 和 `.deps/openclaw/linux-arm64`，不会覆盖源码目录中的依赖。

## x86 开发

```bash
./scripts/dev-x86.sh
RELEASE_DIR=release/sta100-dev-amd64 STA100_DEPLOY_START=1 ./scripts/dev-x86.sh
```

开发发布目录使用 x86 Go 二进制和 x86 OpenClaw 原生模块。Mail Agent 不再依赖桌面邮箱客户端。

## ARM64 构建

```bash
./scripts/build-arm64.sh
```

该命令交叉编译源码目录 `a100-web`，发布目录中的运行文件为 `bin/a100-web`，复制 ARM64 OpenClaw 依赖和 Himalaya，并在结束时检查关键 ELF/Node 原生模块架构。之后可以使用现有 `scripts/package-deb.sh`、`scripts/package-release.sh` 或 `scripts/package-zip.sh` 打包。

ARM64 包必须在 ARM64 Ubuntu、ARM64 虚拟机或 `linux/arm64` 容器中做最终启动验收。x86 本机通过的测试不能替代该验收。

## 源码目录与运行时名称

Web 源码及其 Go 模块统一使用 `a100-web/`。旧业务页面（客户、单据、周报等）不属于当前 A100 功能，已移除前端实现及专用资源。模型、通道、邮箱智能体、系统和离线升级继续使用原有接口。

运行文件仍为 `bin/a100-web`，服务引用统一为 `a100-web.service`，Web 仍按需启动，不新增开机常驻服务；日志清理使用 `a100-log-cleanup.service` 和 `a100-log-cleanup.timer`。`STA100_*` 环境变量、数据库及升级载荷路径保持不变。源码目录改名不迁移已安装数据，也不改变签名校验或升级回滚机制。仓库不保留预编译 Web 二进制；默认构建从源码编译，使用 `STA100_DEPLOY_SKIP_BUILD=1` 前必须自行准备当前架构的 `a100-web/a100-web`。

### 完整回归入口

从项目根目录执行 `node --test --test-concurrency=2 scripts/test-*.mjs`。
Go 模块分别在 `a100-web`、`openclaw-orchestrator` 内运行 `../.tools/go/bin/go test -race ./...`。
原生固定版本兼容检查可设置 `A100_TEST_OPENCLAW_ROOT` 和 `A100_TEST_MEMORY_RUNTIME` 为 OpenClaw 包的绝对路径后运行 Orchestrator 测试。
`scripts/openai-terra-runtime-fixture.mjs` 是 Go 测试传参调用的内部辅助程序，不作为独立 Node 测试运行。
