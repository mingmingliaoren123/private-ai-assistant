# OpenClaw 还原与内置记忆实现说明

## 目标与边界

设置页面提供“OpenClaw 还原”：处理错误配置、运行状态污染，以及随包 OpenClaw 程序或依赖被修改、缺失等导致无法启动的问题。还原流程始终创建全新状态，绝不导入旧配置、认证或会话。

清除当前发布目录中的：

- `data/openclaw-state`：模型、通道、认证、插件配置、Agent、会话、记忆及其他 OpenClaw 状态。
- `data/openclaw-home`：OpenClaw 专用用户目录及其中的数据。
- `data/openclaw-compile-cache`：OpenClaw 编译缓存。
- `openclaw/workspace`：本次安装的默认工作空间。
- 对应 Gateway 的 PID、监督脚本和停止标记。

保留 A100 应用数据库、邮箱账户与邮箱凭据、品牌信息和其他应用数据。不遍历或删除用户在安装目录之外自行指定的工作目录；新配置不再引用这些旧目录。

该功能不能修复操作系统、系统 Node.js、磁盘硬件、权限策略、A100 启动器或还原脚本自身损坏。此类问题需要修复环境或重新安装应用。还原也不能解决模型额度、网络或第三方通道服务故障。

## 打包时生成独立代码副本

`scripts/create-openclaw-recovery.sh` 在发布时生成 `recovery/`：

- `openclaw-runtime.tar.gz`：OpenClaw、依赖与离线通道插件的独立压缩副本，不使用指向运行代码的硬链接。
- `runtime.sha256`：程序文件内容校验清单。
- `runtime-layout.json`：文件类型、符号链接目标及可执行权限清单。
- `expanded-bytes`：修复所需空间的保守估计。
- `archives.sha256`：以上归档与清单的完整性校验。

排除工作空间、测试和无关文档，保留初始化所需的模板。DEB 在生产文件完成暂存后生成副本，避免备份包含被打包步骤排除的文件。

## 还原顺序与进程残留处理

1. 获取 OpenClaw 全局操作锁，阻止模型、通道及其他 OpenClaw 写操作与还原交叠。Gateway 无法启动时也允许发起还原。
2. 取消旧运行期的模型同步、扫码后续任务并清除扫码会话。延迟任务在获得锁后再次检查运行期是否失效，防止旧账户或配置重新写入。
3. 校验随包代码副本。副本缺失或损坏时直接失败，不停机、不删除现有状态。
4. 写入还原标记，阻止桌面启动器、初始化和 OpenClaw CLI 并发启动。仅允许本次还原发起的新启动。
5. 停止属于本次安装的 systemd Gateway 服务，禁止便携版监督进程重新拉起 Gateway。
6. 扫描 `/proc`，按本次安装路径、运行环境和进程父子关系识别 Gateway、CLI、扫码桥接及其子进程。先发送 TERM，等待最多 10 秒；仍存活则发送 KILL，再等待最多 5 秒。使用 PID 与进程启动时间共同识别，避免 PID 复用误杀；不清理其他安装实例或 A100 Web 主进程。
7. 复查进程，并实际尝试绑定 Gateway 端口。残留未清理或端口被无关程序占用时失败，不删除现有状态。
8. 校验运行代码的内容、链接和可执行权限；损坏时先解压到临时目录、验证，再通过目录重命名替换。替换失败只允许回退程序目录，不允许回退配置。
9. 排空旧初始化锁，清空前述 OpenClaw 状态和默认工作空间，按服务用户权限建立新目录。
10. 使用全新状态初始化、启动并验证配置文件与 `/readyz`。每轮启动等待最多 300 秒，适应低资源 ARM。
11. 如代码原本校验正常但全新启动失败，停止并再次清理进程，使用离线代码副本替换，再清空状态并重试一次。已修复代码后仍失败则停止，保留诊断日志，绝不使用旧配置恢复，也不无限重试。

还原脚本另有文件锁，避免多个 Web 进程或命令行同时还原。关闭浏览器不会取消正在执行的还原事务。日志为发布目录下 `logs/openclaw-restore.log`；前端只返回通用恢复错误，不将脚本日志原文返回给用户。

## 权限和 ARM 资源

安装到 `/opt/a100-private-ai-assistant` 后，程序目录由管理员维护。还原通过 `pkexec` 请求管理员授权；可变数据与日志以 Gateway 服务用户身份写入，代码由管理员替换。DEB 声明 `pkexec | policykit-1` 和 `util-linux` 依赖。便携发布目录由当前用户执行还原。

systemd 使用 `PassEnvironment=A100_RESTORE_OWNER_PID`，仅在还原启动期间传入标记例外，结束后移除。不会改动其他服务的配置或重启策略。

压缩、校验和解包全部按顺序执行，不在内存中加载整个代码包；普通启动不做全量文件扫描、不生成代码副本。代价是安装包与磁盘占用增加，还原时存在一次全量读取；修复程序前检查可用空间须大于记录的展开体积再加 64 MiB。ARM 实际耗时取决于磁盘和 CPU，需要在目标设备验收。

## 设置页面与 OpenClaw 记忆

- “应用还原”改为“OpenClaw 还原”，确认提示说明永久清除范围、重配模型和通道、管理员授权及 A100 数据保留范围。
- 还原中显示进行状态，禁用重复提交和冲突操作；其他本地功能保持原有入口。
- “OpenClaw 外部记忆插件”改为“OpenClaw 记忆”，使用随包的 `memory-core`，无需下载。
- 开启选择 `plugins.slots.memory=memory-core` 并启用对应 entry；关闭选择 `none`，不删除记忆文件。切换会重启 Gateway。
- 保留其他模型、通道、插件设置和已有记忆。只按需补充 `memory-core` 的 allow/deny 项；全局禁用插件时不擅自启用全部插件。
- 新接口为 `/api/v1/openclaw/memory-core`；原 `memory-lancedb` 的 `/memory-plugin` 接口保留。
- 设置页面条目铺满可用宽度，样式限制在设置面板内。

## 验证与限制

已在隔离目录验证真实随包 OpenClaw 从空状态初始化并通过就绪检查，未读取或清空本机应用配置。

自动化检查覆盖：代码缺失/损坏、执行权限丢失、依赖链接损坏、模板及离线插件损坏、副本校验失败、端口被无关进程占用、首次启动失败后的代码兜底、TERM 无效时清理桥接子进程、保留其他安装及文件查看进程、托管服务环境标记传递与清理、互斥操作、旧任务取消、记忆切换保留其他配置与记忆数据。

相关命令：

```bash
cd openclaw-orchestrator
../.tools/go/bin/go test ./...
../.tools/go/bin/go test -race ./orchestrator -run 'TestRecovery|TestRestore|TestBuiltinMemory|Test.*Deferred' -count=1
cd ../sta100-web
../.tools/go/bin/go test ./...
cd ..
node --test scripts/test-openclaw-recovery.mjs
bash scripts/test-gateway-supervision.sh
```

真实运行时测试可设置 `A100_RECOVERY_REAL_RUNTIME` 为已有发布目录，再运行上述 Node 测试；测试会复制代码到临时目录，使用独立状态与端口。

本机没有 `/opt` 安装和可用管理员免密权限：真实 systemd/管理员授权及目标 ARM 设备性能尚未实机验证，托管服务分支目前使用隔离桩验证。本轮不部署、不打包、不清除本机配置。
