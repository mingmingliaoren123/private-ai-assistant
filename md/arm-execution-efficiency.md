# ARM 任务执行效率策略

本策略减少重复检查、重复启动命令和无进展重试。它不设置任务命令总数上限，不限制下载或安装工具，也不调整原有子 Agent 队列、内存阈值、并发和执行超时。

## 配置位置与生效方式

- 仓库配置：`config/arm-execution-policy.json`。
- 发布后配置：`runtime/arm-execution-policy.json`。
- 运行时实现：`openclaw/scripts/arm-execution-policy.cjs`。
- 可通过 `A100_EXECUTION_POLICY_PATH` 指定其它配置文件；默认使用安装目录中的上述配置。

配置只在 ARM64 生效。运行进程首次读取后缓存，修改提示词配置后需重启 Gateway。

`enabled` 控制本策略，`promptEnabled` 控制执行效率提示词，`instructions` 是可修改的提示词列表。提示词通过原生共用入口追加，覆盖常规聊天、通道、邮箱智能体和使用常规提示词的子 Agent；不修改用户工作区文件。显式使用 OpenClaw `promptMode=none` 的调用保持原行为。

## 原生循环检测

Gateway 初始化时，仅在 `tools.loopDetection` 尚未配置时，从独立配置的 `loopDetection` 写入原生设置。默认启用，历史窗口 30 次，告警阈值 10 次、严重阈值 20 次、全局无进展保护阈值 30 次。使用 OpenClaw 原生的重复调用、轮询和交替调用检测。

这些阈值针对重复模式，并非整个任务的命令数量上限。每个运行使用原生 runId 隔离计数。

已有 `tools.loopDetection` 配置和每个 Agent 的覆盖项保留不变。初始化后，调整现有设备上的检测参数应修改 `openclaw.json` 的 `tools.loopDetection`，或者通过 OpenClaw 配置界面修改。仓库 JSON 中的阈值是新初始化配置的默认值，不会覆盖用户已保存的值；关闭独立策略也不会删除已保存的原生配置。

## 保护后台等待

`preserveActiveProcessWaits=true` 时，仅当以下条件全部满足，才不把该次结果计为无进展证据：

- 工具为 `process`，动作是 `poll`，有有效的进程会话 ID。
- 请求的阻塞等待时间至少为 1000 毫秒。
- 工具未报错，并明确返回 `details.status=running`。

这样，仍在运行但长时间没有输出的任务可以正常等待。立即返回的快速轮询、已结束的进程、工具报错及其它命令继续使用原生检测。此保护不延长原任务超时，也不创建或终止进程。

## 发布与验证

发布脚本自动复制策略配置、运行时模块和初始化脚本，仅为 ARM64 发布树接入提示词及后台等待保护。Deb 和恢复出厂包通过原有完整运行时目录携带这些文件。现有保留配置升级包只包含 Web 和选中的托管插件，不会额外替换 OpenClaw 运行时；本次没有改变其升级范围。

回归命令：

```bash
A100_TEST_OPENCLAW_ROOT=/path/to/built-release/openclaw \
  node --test scripts/test-openclaw-arm-execution-policy.mjs \
  scripts/test-openclaw-bootstrap-identity.mjs
bash scripts/test-gateway-supervision.sh
```

验证覆盖 ARM 初始化、X86 行为、用户配置保留、补丁幂等、实际提示词渲染、重复失败保护、持续推进任务和安静后台进程等待。提示词引导不能保证所有模型都减少相同比例的命令，实际提速需要在 ARM 设备上用代表性任务测量。
