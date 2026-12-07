# 技能与工具权限一致性

适用版本：A100 打包的 OpenClaw 2026.6.8，ARM64 与 X86。

本机制只调整发给模型的技能列表，不安装/删除技能、不改工具权限、不修改通道绑定和发送流程。原有 `tools.profile = "coding"`、`alsoAllow`、`deny`、Agent/模型/群组权限继续由 OpenClaw 原生逻辑解析。

每次任务在工具权限筛选完成后，按实际可调用工具过滤明确依赖这些工具的内置技能。工具搜索中经过授权、仍可动态调用的工具也计入。已缓存的技能快照不改写；用户授权后，下一次任务可重新展示技能。隐藏不等于授权，不能绕过其他层的拒绝规则。

| 技能 | 必需工具 |
| --- | --- |
| browser-automation | browser |
| canvas | canvas |
| feishu-doc / feishu-drive / feishu-perm / feishu-wiki | 对应的 feishu_doc / feishu_drive / feishu_perm / feishu_wiki |
| 企业微信 MCP 业务技能及 wecom-preflight | wecom_mcp |
| discord | message |
| slack | slack |

企业微信 `wecom-send-media`、`wecom-send-template-card` 使用普通通道出站格式，不要求 `wecom_mcp`，因此不因 MCP 工具缺失而隐藏。天气、Himalaya、节点诊断等命令型技能，以及没有明确依赖记录的自定义技能保持原样；不根据名称前缀或描述猜测依赖。现有其他限制不变。

普通模型任务、主/子 Agent、邮箱和通道共用的提示构建路径，以及原生 Codex app-server 的技能提示路径均处理。中文、英文描述原样保留，不新增用户提示或每回合诊断消息。原生技能管理页面仍用于管理已安装技能，不将隐藏误报成卸载。

实现：`scripts/openclaw-runtime/skill-tool-visibility.cjs`。依赖关系是对固定版本逐项核对的清单；新增内置技能或升级 OpenClaw 时需重新核对。过滤不读取磁盘、不联网、不调用模型，不额外消耗 API Token。

发布构建复用现有部署/打包链路携带 helper 并应用 `scripts/patch-openclaw-skill-visibility.mjs`，不改升级框架、数据迁移或恢复出厂规则。现有设备需部署包含运行时更新的新包才会生效；只替换 Web 程序不会更新 Gateway 的技能提示。

验证命令：`node --test scripts/test-skill-tool-visibility.mjs`。原生模块默认来自本机 X86 发布目录，也可通过 `A100_TEST_OPENCLAW_ROOT` 指定完整运行时。
