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

该命令交叉编译源码目录 `sta100-web`，发布目录中的运行文件为 `bin/a100-web`，复制 ARM64 OpenClaw 依赖和 Himalaya，并在结束时检查关键 ELF/Node 原生模块架构。之后可以使用现有 `scripts/package-deb.sh`、`scripts/package-release.sh` 或 `scripts/package-zip.sh` 打包。

ARM64 包必须在 ARM64 Ubuntu、ARM64 虚拟机或 `linux/arm64` 容器中做最终启动验收。x86 本机通过的测试不能替代该验收。
