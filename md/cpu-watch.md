# CPU 资源监测

`openclaw/scripts/cpu-watch.cjs` 是纯本地的 OpenClaw Cron 命令脚本。它只读取 `/proc/stat` 和自身的状态文件，不调用 OpenClaw Agent、模型、网络接口或 shell 命令，因此 CPU 采样和固定告警不会消耗模型 API Token。

脚本由每分钟触发的 Cron 调用时，内部状态机会决定是否真正采样：首次调用只建立 CPU 基线；正常采样后下一次采样安排在 3 分钟后。首次采样结果达到阈值（默认 CPU 使用率 `85%`）时，下一次采样改为 1 分钟后；下一次未达到阈值时立即恢复 3 分钟间隔。每分钟触发不会导致每分钟读取 CPU。

高负载告警首次在进入高负载状态时发送，之后按 30 分钟、1 小时、3 小时、12 小时、24 小时重复；达到 24 小时后保持该间隔。恢复正常发送一次恢复提示并清零告警周期。无输出表示没有新的告警，不会形成 Cron 失败。

默认参数位于 `runtime/cpu-watch.json`，状态位于 `data/cpu-watch/state.json`。状态文件使用临时文件加原子替换，权限为用户私有；损坏时安全重置。脚本使用单实例锁，异常终止留下的锁超过 5 分钟会自动视为过期。

仓库此前没有 `cpu-watch` 的 Cron 定义，因此发布过程只携带这个独立脚本和配置，不覆盖现场已有任务、通道投递目标或其它 Cron。现场已有同名任务应将其 payload 改为 command，argv 指向：

```text
node /opt/a100-private-ai-assistant/openclaw/scripts/cpu-watch.cjs
```

调度可固定为每 1 分钟；采样频率由脚本状态机控制。原任务的通道、账号、接收人和失败告警设置应在修改 payload 时保留。
