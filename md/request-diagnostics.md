# 请求失败定位

`scripts/openclaw-runtime/request-diagnostics.cjs` 是独立的被动日志模块，由 `scripts/patch-openclaw-request-diagnostics.sh` 接入固定版本 OpenClaw 2026.6.8 的模型尝试与工具执行入口。`deploy-local-release.sh` 自动携带模块并应用接入脚本。未修改升级协议、签名校验或用户模型配置。

日志以 `[A100 request diagnostic]` 开头，输出到 Gateway 标准错误，沿用已有日志收集及轮转。

- 每次模型尝试结束记录一条结果；工具仅失败时记录。一次任务可以有多次模型尝试，`completed` 只表示该次尝试完成，并非整个任务成功。
- `run`、`session` 为脱敏摘要，可关联同一次任务中的模型与工具事件。`channel` 表示消息入口；`kind=tool` 结合 `tool` 区分搜索、命令等失败，`kind=model` 表示模型尝试的结果。
- `provider`、`model`、`api` 和 `endpoint` 来自实际模型尝试参数。`endpoint` 仅记录 origin，不含路径、查询串、用户名和密码；工具事件继承所属模型尝试的字段，**不是工具请求目标地址**。
- `credentialSource` 区分显式认证配置、已解析运行时 Key 和运行时认证存储。只有尝试参数实际提供 Key 时才记录其 SHA-256 截断摘要 `credential`；不主动读取认证数据库，不推测缺失字段。`profile` 同样只记录摘要。
- 错误只提取 `category`、HTTP 状态码和数字提供商错误码。不记录原始错误正文、对话文本、命令参数、工具输出、Key 或 Token。
- 不增加模型调用、请求重试、轮询、文件写入或后台线程。日志失败不影响原任务的返回值或异常。没有修改原有错误提示及认证选择行为。

失败事件还会附带被动稳定性诊断的当前阶段及最近资源快照；采样频率、日志容量规则和查看方法见[稳定性诊断与日志容量保护](stability-diagnostics-and-logs.md)。

验证：`node --test scripts/test-request-diagnostics.mjs`。诊断模块的参数与接入独立于资源阈值，后续可单独调整。
