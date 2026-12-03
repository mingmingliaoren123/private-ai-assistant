# 飞书持久化去重的安装登记

当前固定版本 OpenClaw 2026.6.8 只向内置插件或具有官方安装记录的外部插件开放插件状态存储。A100 随包复制的 `@openclaw/feishu` 原本缺少该记录，导致原生飞书去重逻辑退回内存，无法跨 Gateway 进程去重。

`scripts/openclaw-runtime/register-feishu-install.mjs` 在现有 bootstrap 完成插件复制后调用原生安装索引读写接口，只登记 `extensions/feishu`。不下载、不重新安装、不修改原生信任判断，也不改变账号、启停、绑定或消息处理逻辑。

- 记录缺失或路径/版本等登记字段不符时，更新飞书记录并由原生接口刷新注册表。
- 记录已经符合时不重复写入或刷新。
- 保留其它插件记录；不写 `openclaw.json`，不修改插件状态数据。
- 登记失败只记录不含配置内容的英文日志警告，下次初始化重试，不新增 Gateway 启动阻断。
- 帮助脚本随 `openclaw/scripts` 进入现有 Deb、保留配置升级、恢复出厂和运行时恢复包。保留配置升级沿用状态数据库；恢复出厂按原有规则重建状态并重新登记，不改变其数据清理语义。

验证：

```sh
node --test scripts/test-feishu-install-registration.mjs
node --test scripts/test-openclaw-bootstrap-identity.mjs scripts/test-openclaw-arm-execution-policy.mjs scripts/test-openclaw-recovery.mjs scripts/test-daily-logging.mjs
cd a100-web && ../.tools/go/bin/go test -count=1 ./cmd/a100-upgrade-helper
```

专用回归测试使用本机 release 的完整固定版本运行时依赖和临时状态目录，通过原生受信检查、状态数据库及原版飞书去重函数验证跨进程去重、账号隔离、新消息、记录补齐、升级路径变化、启停配置保留、重复初始化以及失败重试。测试不连接真实通道，不调用模型 API；ARM/X86 对应原生模块一致性另行校验。
