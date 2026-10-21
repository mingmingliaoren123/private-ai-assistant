# A100 能力迁移实施指南

> 目标：将现有 A100 应用中的 **模型管理、通道管理、邮箱智能体、离线升级** 四项能力迁移到另一个应用中，保留现有行为、安全边界、数据和升级兼容性；不改动其它应用功能。
>
> 适用读者：在新应用中使用 AI 或人工实现迁移的研发人员。本文以当前仓库已实现的行为为准，不是产品概念稿。
>
> 迁移原则：先保持后端协议和数据所有权兼容，再替换页面。不要把当前单页前端或 Web 二进制整体复制到新应用。

## 1. 结论与范围

这四项能力由三层共同组成，不能只迁移界面：

```mermaid
flowchart LR
  UI[新应用页面] --> API[A100 能力适配层]
  API --> OC[OpenClaw 编排器]
  API --> DB[(A100 SQLite)]
  API --> SEC[受限凭据存储]
  API --> UP[升级 Web API]
  UP --> H[独立升级 Helper]
  OC --> GW[OpenClaw Gateway]
  OC --> CFG[OpenClaw 配置与插件状态]
```

迁移范围：

| 能力 | 必须迁移的内容 | 不在本次迁移范围内 |
| --- | --- | --- |
| 模型 | 模型目录、真实调用测试、保存/删除、默认模型、测试状态、提供商端点处理 | OpenClaw 核心模型实现本身 |
| 通道 | 目录、安装/卸载、启停、账号配置、二维码/登录、状态和冲突提示 | 不改造各通道官方协议 |
| 邮箱智能体 | 账号、凭据隔离、连通性测试、聊天、附件、已发送/草稿/垃圾邮件/废纸篓查询、受控发信确认 | 其它业务 Agent 功能 |
| 离线升级 | 导入、校验、安装确认、进度、历史、升级中全局写门禁 | 不让新 Web 自行覆盖运行文件 |

必须保持以下外部事实不变：

1. OpenClaw 仍是模型、通道和 Agent 执行引擎。
2. A100 仍是本机控制面；新应用不得将 API Key、通道 Secret、邮箱密码/授权码发送到第三方服务。
3. 邮箱账号非敏感配置仍归 A100 SQLite 所有；邮箱凭据仍归独立 `0600` secret store 所有。
4. 升级仍由 `a100-upgrade-helper` 执行。任何 Web、Node、Java、Python 或桌面进程不得自行覆盖其正在运行的代码。
5. 运行中的旧 A100 页面与迁移后的新应用不得同时对 OpenClaw 写配置，切换期间只能有一个“写控制面”。

## 2. 推荐迁移架构

### 2.1 推荐方案：能力适配层 + 新应用前端

新应用增加一个 A100 能力模块，例如 `a100-capabilities`，将当前 Go 实现中的路由和业务服务迁入或通过本机 HTTP 调用复用。新应用页面只调用该模块，不直接读写 `openclaw.json`、`.upgrade/` 或邮箱 secret 文件。

```text
新应用 UI
  -> 新应用 BFF / a100-capabilities API
      -> OpenClaw orchestrator（唯一模型/通道写入口）
      -> A100 SQLite（唯一业务状态入口）
      -> Mail Adapter（唯一 IMAP/SMTP 凭据使用入口）
      -> Upgrade Helper（唯一运行时替换入口）
```

建议分两个发布阶段：

1. **兼容阶段**：新应用调用现有 A100 API，先完成页面迁移和行为验收。此阶段不迁数据、不替换后端，风险最低。
2. **后端迁移阶段**：将 A100 能力适配层迁入新应用后端，但维持本文第 6 节的 HTTP 协议、状态文件和存储格式。旧页面停止写入后再删除旧入口。

禁止以下做法：

- 前端直接修改 `data/openclaw-state/openclaw.json`；
- 前端直接调用 `openclaw` CLI；
- 将邮箱凭据保存到浏览器 localStorage、普通数据库字段、聊天内容或日志；
- 新应用在升级时自己解压 ZIP 并替换 `/opt/a100-private-ai-assistant`；
- 为了“方便迁移”而在两个后端同时维护不同的模型、通道或邮箱配置副本。

### 2.2 建议模块边界

| 新模块 | 职责 | 当前实现参考 |
| --- | --- | --- |
| `model-service` | 模型目录、真实探测、保存、默认模型、测试状态 | `sta100-web/model_native_flow.go`、`retained_api.go`、`openclaw-orchestrator/orchestrator/model_config_native.go` |
| `channel-service` | 通道目录、状态、账号绑定、二维码/登录、全局串行操作 | `sta100-web/main.go`、`openclaw-orchestrator/orchestrator/plugins.go`、`channel_runtime.go` |
| `mail-service` | 邮箱账户、secret store、IMAP/SMTP、邮件工具、Mail Agent 会话、附件 | `sta100-web/mail_agent.go`、`email_delivery.go`、`openclaw-plugins/a100-mail/` |
| `upgrade-service` | 导入、状态读取、受限授权、调用 Helper | `sta100-web/upgrade_api.go` |
| `gateway-operation-service` | Gateway readiness、全局写操作锁、重启/等待就绪 | `openclaw-orchestrator/orchestrator/gateway_operation.go` |
| `i18n-error-service` | 用稳定错误码映射中英文 UI 文案 | 当前 `writeOpenClawError`、`app.js` 本地化映射 |

## 3. 迁移前必须确认的运行时契约

新应用实现前必须从部署环境读取或配置以下值，不能硬编码为开发机路径：

| 配置 | 示例 | 用途 |
| --- | --- | --- |
| `A100_RUNTIME_ROOT` | `/opt/a100-private-ai-assistant` | 受控运行目录及升级根目录 |
| `OPENCLAW_BIN` | `<root>/openclaw/bin/openclaw` | OpenClaw CLI 唯一入口 |
| `OPENCLAW_HOME` | `<root>/data/openclaw-home` | OpenClaw HOME |
| `OPENCLAW_STATE_DIR` | `<root>/data/openclaw-state` | OpenClaw 可写状态目录 |
| `OPENCLAW_CONFIG_PATH` | `<state>/openclaw.json` | OpenClaw 配置文件 |
| `OPENCLAW_PROFILE` | `a100` | A100 OpenClaw profile |
| `OPENCLAW_GATEWAY_PORT` | `18789` | Gateway 端口 |
| `STA100_DB_PATH` | `<root>/data/sta100.db` | A100 SQLite 数据库 |
| `STA100_MAIL_TOOL_URL` | `http://127.0.0.1:18080/api/v1/mail-agent/tool` | 邮件插件本地工具回调 |
| `A100_UPGRADE_STATE_DIR` | `<root>/.upgrade/state` | 升级控制面目录 |

新应用需要使用独立的配置对象注入这些路径。不得用当前用户的 `~/.openclaw`、浏览器地址、请求 Host 或字符串猜测运行目录。

## 4. 跨能力的强制规则

### 4.1 OpenClaw 就绪门禁

所有会写入 OpenClaw 配置或调用 Agent 的操作，执行前必须检查 Gateway 状态：

- 模型保存、模型测试；
- 通道安装、卸载、启停、配置、二维码/登录、删除账号；
- Mail Agent 聊天、邮箱账号保存/删除、RAG 操作；
- Gateway 重启。

允许例外：邮箱 IMAP/SMTP 连通性测试不依赖 Gateway，可在 Gateway 启动期间使用。

状态对 UI 的要求：

| Gateway 状态 | 写操作行为 | UI 行为 |
| --- | --- | --- |
| `ready` | 可以执行 | 正常可用 |
| `starting` | 拒绝，返回 `OPENCLAW_STARTING` | 展示等待，不要重复提交 |
| `restarting` | 拒绝，返回 `OPENCLAW_RESTARTING` | 展示恢复中，继续轮询 |
| `failed` | 拒绝，返回 `OPENCLAW_FAILED` | 给出重启/查看日志入口 |

### 4.2 全局写操作锁

模型、通道和 Gateway 操作必须共享一个全局互斥锁，而不是按页面各自加锁。当前语义是“冲突立即返回 409”，不排队执行，避免 ARM 设备上排队请求过期后仍写入配置。

锁返回格式应至少包含：

```json
{
  "error": {
    "code": "CHANNEL_OPERATION_BUSY",
    "message": "已有 OpenClaw 操作正在处理，请等待完成后重试",
    "id": "operation-id",
    "kind": "model-config",
    "channel": "",
    "phase": "running",
    "startedAt": "2026-10-21T...Z"
  }
}
```

UI 必须禁用会冲突的按钮，并显示当前操作；不能自动并发重试。

### 4.3 升级写门禁

只要 `.upgrade/state/public-status.json` 中的阶段不是 `committed`、`rolled_back` 或 `failed`，所有写接口必须返回：

```http
409 Conflict
Retry-After: 3
```

```json
{"error":{"code":"UPGRADE_IN_PROGRESS","message":"系统正在升级，请等待升级完成后再操作","phase":"replacing"}}
```

可继续读取：健康状态、升级状态、升级历史、静态页面资源。新应用不能因为页面切换而绕过此门禁。

### 4.4 日志与敏感信息

绝不记录以下内容：API Key、模型 Token、通道 Secret、邮箱密码、授权码、邮件正文完整敏感内容、附件内容、升级私钥。

日志必须记录稳定错误码、操作 ID、耗时、阶段和脱敏后的上游错误类别。例如模型过载应记录 `MODEL_PROVIDER_OVERLOADED` 或来源状态 `503`，而不是只有“请求失败”。

## 5. 数据与所有权迁移

### 5.1 现有状态来源

| 数据 | 当前权威来源 | 新应用迁移要求 |
| --- | --- | --- |
| 模型提供商、API Key、默认模型、模型选择 | `openclaw.json`，通过 OpenClaw 编排器修改 | 新应用只能通过编排器读写；不得复制 API Key 到自己的设置表 |
| 模型测试状态 | A100 SQLite `settings.model_test_states` | 保持键名、状态语义；或迁移时一次性导入并审计 |
| 通道插件、账号、绑定 | `openclaw.json` + OpenClaw 状态目录 | 继续由编排器管理，不建第二份真实配置 |
| 邮箱账户非敏感字段 | A100 SQLite `mail_accounts` | 迁移数据库或保持原库访问；主键不可随意重建 |
| 邮箱凭据 | 独立 `0600` secret 文件 | 迁移时保留所有者和权限；读取接口绝不回显 |
| 邮件 RAG | A100 SQLite `mail_rag_items` | 保持可选、串行、可暂停；不阻塞聊天 |
| 邮箱聊天历史 | OpenClaw `mail_reader/a100-mail-reader` 会话 | 固定 Agent ID 和 session key，保持历史连续 |
| 升级事务/导入包/日志 | `<root>/.upgrade/` | 新应用只读/调用 Helper，不自行重建状态 |

### 5.2 数据迁移顺序

1. 备份 A100 SQLite、邮箱 secret store、OpenClaw 状态目录和 `.upgrade/state/`。
2. 启用新应用的只读模式：只读取模型、通道、邮箱和升级状态，不提供写入口。
3. 对比新旧应用读取结果：模型数量/默认模型、通道账号数、邮箱账号 ID、升级版本和事务状态。
4. 关闭旧应用的写入口或将其置为只读。
5. 开启新应用写入口，先验证一个模型保存、一个通道状态查询、一个邮箱连接测试。
6. 保留回退开关：旧应用只能恢复为只读或唯一写入者，不能与新应用同时写。

不能通过“首次启动自动清空、自动重建配置”完成迁移；这会丢失模型、通道、邮箱和聊天历史。

## 6. 建议保持的 HTTP API 契约

新应用可以改变内部代码与 UI，但建议在过渡期完整保留下列 API。这样旧自动化、升级 Helper 和现有集成不受影响。

### 6.1 通用约定

- 根路径：`/api/v1`。
- 所有 JSON 写请求需 `Content-Type: application/json` 与 `X-STA100-Request: 1`。
- 严格解析 JSON：拒绝未知字段、多个 JSON 对象和超限负载。
- 统一错误信封：`{"error":{"code":"...","message":"..."}}`。
- HTTP 状态码表达协议错误；模型测试等“调用成功但模型测试失败”的业务结果仍可用 HTTP 200，前端必须检查 `ok`。
- 所有读取与写入响应添加 `Cache-Control: no-store`。

### 6.2 模型 API

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| GET | `/settings/model` | 获取模型目录、已配置模型、默认模型、提供商和测试状态 |
| PATCH | `/settings/model` | 保存模型选择、默认模型、API Key、端点模式；支持删除/清空选择 |
| POST | `/settings/model/test` | 真实请求模型提供商，不保存任何配置 |
| GET | `/openclaw/providers` | 提供商目录摘要 |
| GET | `/openclaw/models` | OpenClaw 原始模型快照 |
| PUT | `/openclaw/models/default` | 快速切换默认模型 |
| POST | `/openclaw/models/auth` | 快速更新提供商 API Key |

模型保存/测试请求：

```json
{
  "model": "provider/model-id",
  "provider": "provider",
  "apiKey": "仅写入，不回显",
  "endpointMode": "auto",
  "defaultModel": "provider/model-id",
  "selectedModels": ["provider/model-id"],
  "clearProviderCredentials": false,
  "preserveTestResult": true
}
```

模型实现要点：

- `model` 必须为 `provider/model-id`；provider 与前缀不一致时拒绝。
- 测试必须是真实生成调用，不是仅检查 Key 非空或网络可达。
- 测试不能写入 API Key、模型白名单或触发 Gateway 重启。
- 保存可能需要启用提供商插件并重启 Gateway；必须等待 Gateway RPC 恢复。
- 默认模型必须来自已配置模型；建议只自动选择“真实测试通过”的模型。
- 模型实体要保留 `reasoning` 能力，模型新建默认启用 Reasoning；不要因 UI 迁移将其默认为关闭。
- MiniMax 必须保留 `auto`、`domestic`、`international` 端点逻辑；不得把中国区 Key 固定发送到国际端点。

模型测试失败需分类展示，至少区分：认证失败、余额/额度不足、限流、模型无权限、网络/DNS、超时、上游过载。当前真实案例表明，Gateway 健康不代表模型服务可用：上游可能返回 `503 overloaded_error`，或在 `agents.defaults.timeoutSeconds` 内无响应。

### 6.3 通道 API

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| GET | `/openclaw/channels` | 通道目录及汇总状态 |
| GET | `/openclaw/channels/{channel}/status` | 运行时通道状态 |
| POST | `/openclaw/channels/{channel}` | 保存/新增通道账号 |
| POST | `/openclaw/channels/{channel}/enabled` | 启用或停用通道 |
| POST | `/openclaw/channels/{channel}/install` | 安装允许的通道包 |
| POST | `/openclaw/channels/{channel}/uninstall` | 卸载可卸载通道包 |
| DELETE | `/openclaw/channels/{channel}/accounts/{account}` | 删除账号 |
| POST | `/openclaw/channels/{channel}/message` | 经指定通道账号发送消息 |

通道目录最少字段：

```json
{
  "id": "wecom",
  "name": "WeCom",
  "description": "...",
  "pluginId": "wecom-openclaw-plugin",
  "bindingMode": "config",
  "installed": true,
  "enabled": true,
  "configured": true,
  "running": true,
  "lastError": "",
  "origin": "bundled",
  "accountCount": 1,
  "accounts": ["default"],
  "status": "connected"
}
```

通道实现和 UI 要点：

- 搜索框只按通道名称及其中文/英文本地化名称过滤，不能在输入时自动选中或修改用户输入。
- 通道操作必须先检查：Gateway ready、全局操作锁、至少一个已测试通过的模型、通道已安装/启用。
- 对“内置通道”只允许启用/停用，不提供误导性的卸载按钮。
- 二维码、登录、企业微信保存可能很慢；按钮需显示处理中并禁止重复提交，状态通过轮询刷新。
- 企业微信出现 `disconnected_event`、`a new connection was established`、`kicked by server` 时，必须转换为“同一 Bot 被另一实例连接”的明确提示，而不是笼统的绑定失败。
- 保留中文和英文两套完整文案。任何后端中文原始错误进入英文页面前必须做错误码/已知文本映射，不能直接展示中文。
- 弹窗默认不得因点击遮罩层自动关闭；只有显式取消、关闭按钮或完成操作后才能关闭。

### 6.4 邮箱智能体 API

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| GET | `/mail-agent/providers` | 邮箱服务商预设，支持 custom |
| GET / POST | `/mail-agent/accounts` | 列表/创建账号 |
| GET / PUT / POST / DELETE | `/mail-agent/accounts/{id}` | 单账号读取、更新、删除 |
| POST | `/mail-agent/accounts/{id}/secret` | 单独保存密码或授权码 |
| POST | `/mail-agent/accounts/{id}/test` | IMAP/SMTP 连通性测试，不要求 Gateway ready |
| POST | `/mail-agent/accounts/{id}/test-save` | 保存并测试，测试失败仍保留账号和凭据 |
| GET | `/mail-agent/accounts/{id}/activity` | 查询账号是否正被任务使用 |
| POST | `/mail-agent/chat` | Mail Agent 专用聊天 |
| GET | `/mail-agent/history` | 固定读取邮箱智能体会话历史 |
| GET / POST | `/mail-agent/rag` 与子路径 | 邮件 RAG 状态/控制 |
| POST | `/mail-agent/tool` | 仅供 A100 Mail OpenClaw 插件调用的本机工具 |

邮箱账户至少包含：

```json
{
  "id": "mail-...",
  "label": "显示名称",
  "provider": "aliyun-enterprise",
  "address": "user@example.com",
  "username": "user@example.com",
  "protocol": "imap",
  "mailbox": "INBOX",
  "imapHost": "imap.example.com",
  "imapPort": 993,
  "imapSecurity": "tls",
  "smtpHost": "smtp.example.com",
  "smtpPort": 465,
  "smtpSecurity": "tls",
  "authMethod": "authorization-code",
  "enabled": true
}
```

邮箱后端强制规则：

1. `label` 最大 99 字符；邮箱、主机、端口、TLS 值均需服务端校验。端口必须按整数解析并限制在 `1..65535`，不能依赖浏览器 `input[type=number]`。
2. 密码与授权码只能通过写接口接收；所有读取接口、审计日志、聊天历史和 OpenClaw workspace 都不得回显。
3. 账号保存后同步一份**不含凭据**的账号摘要到 OpenClaw；删除账号时清理摘要、凭据和对应 RAG 数据。
4. 邮箱聊天固定 `agentId=mail_reader`、`sessionKey=a100-mail-reader`。客户端不得指定任意 Agent、命令、路径或工具。
5. 聊天中识别到“配置邮箱”意图时，先返回 `account_setup` 和非敏感草稿，转到安全凭据弹窗；聊天文本内看似密码/授权码的内容必须脱敏且不得下传到通用 Agent。
6. 附件只能来自当前邮箱会话已上传的受控文件，不能接受模型或用户任意本机路径；一条消息最多 10 个附件。上传附件时必须保留输入框中未发送的文本。
7. 发信必须两阶段：`draft` 生成短期确认 token，用户明确确认后才允许 `send_confirmed`。确认 token 必须一次性、过期、账号绑定。
8. SMTP “成功”只表示 SMTP 接受，不表示收件人最终入箱；UI 用语必须准确。

邮箱文件夹兼容性要求：

- `inbox`、`sent`、`drafts`、`junk`、`trash` 都应可被工具查询。
- 不能硬编码 `Sent`、`已发送` 等文件夹名。
- 必须通过 IMAP `LIST` 的 special-use 标记 `\\Sent`、`\\Drafts`、`\\Junk`、`\\Trash` 定位真实目录。
- 必须支持 IMAP modified UTF-7，因此阿里企业邮箱等以编码名称提供“已发送”的服务器也能使用。
- 收件箱默认 `INBOX`；该名称是协议标准，通常不存在中文文件夹名问题，但仍应对 LIST/SELECT 的返回做正确编码处理。

Mail Agent 聊天失败提示应根据真实原因分类。至少覆盖：Gateway 未就绪、模型上游过载、模型超时、模型额度/权限、邮箱账号缺失、附件无效、邮件工具参数错误。不得统一展示“请检查 Gateway、模型配置或账户额度”。

### 6.5 离线升级 API

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| GET | `/system/upgrade/status` | 公开升级状态；无事务为 `idle` |
| GET | `/system/upgrade/history` | 升级历史 |
| POST | `/system/upgrade/import` | 上传并校验 ZIP |
| DELETE | `/system/upgrade/import/{uploadId}` | 取消未安装的已验证包 |
| POST | `/system/upgrade/install` | 启动独立 Helper 的异步安装 |

升级 UI 必须是状态机，而不是“上传后直接刷新页面”：

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> importing: 选择 ZIP
  importing --> verified: 签名/摘要/架构校验通过
  importing --> import_failed: 校验失败
  verified --> accepted: 用户确认安装
  accepted --> validating
  validating --> staged
  staged --> quiescing
  quiescing --> replacing
  replacing --> restarting
  restarting --> committed: 新服务稳定
  restarting --> rolling_back: 验收失败
  rolling_back --> rolled_back
  import_failed --> idle
  committed --> idle
  rolled_back --> idle
```

升级后端要求：

- 上传仅接受 `.zip`，最大 8 GiB；先检查可用磁盘空间。
- 上传到 `<root>/.upgrade/incoming/<id>.zip` 后，必须由 Helper 验签、验摘要、验架构、验客户 profile、验本地工具协议和载荷。
- 只有生成对应 `<id>.json` 验证记录后才允许安装；不要相信客户端上传 ID。
- 安装请求只接受已验证的 24 位十六进制 ID。
- Deb 部署时，新应用只能通过受限 `sudo -n a100-upgrade-authorize ...` 启动 Helper；不要把 root shell 或通用 sudo 权限授予 Web 用户。
- Web 请求收到 `202 accepted` 后应持久化本地展示状态，轮询 `status`。Web 停止期间页面可保留“正在切换版本”，新 Web 恢复后继续读状态。
- `preserve` 包仅替换 A100 Web 二进制，必要时更新清单声明的受管 Agent 插件；不覆盖 OpenClaw、通道、用户状态。
- `factory-reset` 包替换固定运行时目录并清空 `data/`；必须让用户明确输入 `RESET`，并展示模型、通道、邮箱、会话、工作空间会被清空。
- 已提交或回滚后删除导入 ZIP 与事务备份；保留 `installation.json`、`installed-release.json`、`current.json`、`public-status.json`、升级历史和脱敏日志。
- 保留配置包目标 `appVersion` 必须严格高于当前已安装应用版本，同时其 `releaseSequence` 必须更大，防止“恢复出厂到 1.0.2 后再装 1.0.1 保留配置包”降级。

## 7. 新应用 UI 实施规范

### 7.1 页面组织

建议将四项能力作为新应用中的独立一级页面或功能模块：

```text
模型
  - 已配置模型列表
  - 添加/编辑模型弹窗
  - 真实连通性测试

通道
  - 名称搜索
  - 通道状态列表
  - 账号绑定/二维码/登录弹窗

邮箱智能体
  - 账号管理
  - 独立安全凭据弹窗
  - Mail Reader 聊天
  - 附件与邮件发送确认

离线升级
  - 当前版本与升级历史
  - ZIP 导入、校验结果、确认安装
  - 实时阶段/百分比/失败原因
```

不要把四项能力混入一个“系统设置”大表单。模型、通道、邮件和升级都有异步状态与独立风险，页面必须能扫描当前状态和恢复动作。

### 7.2 模态框规范

- 所有模型、通道、邮箱账号、凭据、升级确认弹窗默认 `closeOnOverlay=false`。
- 关闭按钮必须在长操作期间禁用或先询问是否取消；不能因点击页面空白区域丢失正在填写的内容。
- 密码、授权码、API Key 都默认隐藏，显示/隐藏使用图标按钮和 tooltip。
- 表单错误应贴近字段，并同时设置浏览器原生校验文本的中英文版本；不能只在 toast 中显示笼统错误。
- 错误消息必须使用稳定错误码映射语言，不要依赖服务端中文字符串判断。

### 7.3 异步反馈

| 场景 | 必须反馈 |
| --- | --- |
| 模型测试 | 测试中禁用保存/重复测试；显示阶段、耗时和成功/失败原因 |
| 模型保存 | 显示“正在同步 OpenClaw / 正在重启 Gateway”；完成后刷新模型与 Gateway 状态 |
| 通道操作 | 单通道按钮 loading + 全局操作提示；禁止重复点击 |
| 二维码/登录 | 轮询会话状态、提供取消、处理超时但配置已保存的中间状态 |
| 邮箱账号测试 | 显示 IMAP 与 SMTP 分项结果；测试失败仍可说明账号已保存 |
| Mail Agent 聊天 | 用户消息立即插入、显示思考中、取消请求、附件提交状态；刷新历史时显示加载中 |
| 升级导入 | 上传中百分比或不可重复提交状态；校验中、已验证、安装中、完成/回滚/失败均有明确状态 |

### 7.4 中英文国际化

迁移时把所有显示文案改为 key，而不是散落在组件中：

```text
model.test.providerOverloaded
model.test.timeout
channel.wecom.duplicateConnection
mail.chat.modelOverloaded
mail.account.addressInvalid
upgrade.phase.restarting
upgrade.error.packageRejected
```

规则：

1. 后端返回 `error.code`、可选 `details`，不返回需要二次翻译的任意异常文本。
2. UI 依据 code 映射中文/英文；未知错误只显示通用文案与可复制的操作 ID。
3. 所有动态状态、tooltip、HTML `title`、浏览器原生 validation message 都必须覆盖中英文。
4. 重点回归企业微信重复实例提示、模型鉴权失败、邮箱地址/端口校验、升级失败和升级阶段提示。

## 8. 后端实现顺序

### 阶段 A：只读接入

1. 在新应用配置中接入 A100/OpenClaw 运行时路径。
2. 实现 Gateway readiness 读取与 OpenClaw operation state 读取。
3. 接入模型、通道、邮箱账户、升级状态的 GET 接口。
4. 用同一环境与旧应用逐项比对结果。

验收：新应用只读不改变任何 `openclaw.json`、SQLite、secret store 或 `.upgrade/` 文件。

### 阶段 B：模型与通道写入

1. 移植全局 OpenClaw 写操作锁。
2. 移植模型真实探测、保存、测试状态持久化和默认模型逻辑。
3. 移植通道目录、状态、账号保存、启停与登录/二维码工作流。
4. 在新应用 UI 中实现按钮禁用、轮询、错误码国际化。

验收：新旧应用不能同时开放写操作；模型与通道修改后 `openclaw.json` 只发生一次可预期变化。

### 阶段 C：邮箱智能体

1. 迁移 `mail_accounts`、RAG 表和 secret store 访问逻辑。
2. 迁移账号字段校验、服务商预设、IMAP/SMTP 连接测试。
3. 迁移 Mail Agent 固定会话、附件受控上传和两阶段发信。
4. 迁移 IMAP special-use 文件夹发现和 modified UTF-7 支持。
5. 增加模型失败分类，将模型 503 过载、超时、额度不足与邮件账号错误分开提示。

验收：新旧环境对同一邮箱账号的收件箱、已发送、草稿、垃圾邮件、废纸篓查询一致；凭据不出现在日志、页面读取接口或会话历史。

### 阶段 D：离线升级

1. 新应用先只读取升级状态和历史。
2. 再接入上传、Helper verify 和导入取消。
3. 最后接入受限授权的 Helper 异步安装与升级门禁。
4. 在 AMD64 和 ARM64 分别验证 preserve、受管邮箱插件升级、factory-reset、失败回滚、断电恢复。

验收：新应用不会直接替换文件；只会调用 Helper；升级过程中所有写入口返回 `UPGRADE_IN_PROGRESS`。

## 9. 关键测试矩阵

### 9.1 模型

- 添加模型后 Reasoning 默认开启。
- 真实测试成功但未保存：显示“测试通过”，不改 OpenClaw 配置。
- API Key 错误、余额不足、限流、超时、503 过载分别映射到不同中英文提示。
- 一个模型超时/过载时，Gateway 仍显示 ready，页面不能错误提示“Gateway 故障”。
- 保存模型时并发点击通道操作，第二个请求得到 `CHANNEL_OPERATION_BUSY`。

### 9.2 通道

- 搜索仅按中英文通道名称过滤，输入文本不被自动选中或改变。
- 内置通道启用/停用正常，不能被卸载。
- 二维码会话可轮询、取消、超时后重试。
- 企业微信同一 Bot 双实例连接时显示单实例冲突原因和处理建议。
- 所有绑定弹窗点击遮罩不关闭。

### 9.3 邮箱

- 邮箱地址、端口、主机、长度、TLS 值均有前后端校验。
- 保存账号不回显 secret；删除账号清理 secret 与 RAG。
- 附件上传后未发送输入文本仍存在。
- 上方向键可取回上一条已发送文本，且不破坏聊天历史。
- 查询 163、阿里企业邮箱及至少一个英文文件夹服务商的 sent/drafts/junk/trash。
- 发信时 CC 与附件正确进入草稿确认；SMTP 接收和最终送达提示不混淆。
- Mail Agent 第一次消息发送期间用户消息立即可见，刷新后历史不会丢失。

### 9.4 升级

- Deb `1.0.0 -> preserve 1.0.1 -> preserve 1.0.2`。
- Deb `1.0.0 -> factory-reset 1.0.0`。
- `1.0.0 -> factory-reset 1.0.1 -> preserve 1.0.2`。
- `1.0.0 -> factory-reset 1.0.2 -> preserve 1.0.1` 必须拒绝。
- 导入校验失败后，`incoming/` 中 ZIP 与 metadata 被清理。
- 安装成功后，导入 ZIP 与事务 backup 被清理，控制状态/历史/日志保留。
- 升级时模型、通道、邮箱和其它写接口均被拦截；状态和历史可读。
- Helper 失败、Gateway 恢复失败、Web 恢复失败、端口被占用、管理员授权失败均产生可诊断状态，不虚报升级成功。

## 10. 新应用 AI 的实施提示词

可把以下内容作为新应用 AI 的首轮任务约束：

```text
在不修改 OpenClaw 核心、不重置现有 A100 数据、不直接写 openclaw.json，
不直接替换运行目录文件的前提下，实现 A100 模型、通道、邮箱智能体和离线升级模块。

必须：
1. 复用或兼容 /api/v1 的模型、通道、mail-agent、system/upgrade 接口；
2. 所有 OpenClaw 写操作使用单一全局互斥锁和 Gateway readiness gate；
3. 邮箱 secret 独立 0600 存储，永不回显或记录；
4. 邮件 special folders 以 IMAP special-use 标记发现；
5. 升级只调用独立 a100-upgrade-helper，Web 只负责导入、状态和授权启动；
6. 升级非终态时拦截所有写接口；
7. 所有错误通过稳定 code 映射中英文；
8. 弹窗不可因点击遮罩关闭；
9. 新旧应用不能同时作为 OpenClaw 写控制面；
10. 为每项迁移增加 API、并发、权限、ARM/X86 回归测试。

先输出文件级实施计划、接口映射和数据迁移清单；确认后再修改代码。
```

## 11. 交付检查清单

- [ ] 新应用四个模块均可只读展示且与旧应用数据一致。
- [ ] 新应用是唯一 OpenClaw 写控制面，旧应用已退出写入路径。
- [ ] 所有模型、通道、邮箱、升级写接口都有 Gateway/升级/并发门禁。
- [ ] API Key、Secret、密码、授权码未出现在浏览器存储、GET 响应、日志、审计、聊天或 RAG 中。
- [ ] 中英文页面无遗留另一语言的后端错误文本。
- [ ] 模态框不会因点击空白处关闭。
- [ ] 邮箱 sent/drafts/junk/trash 对中文和英文 IMAP 文件夹均可用。
- [ ] preserve 与 factory-reset 升级流程在 ARM64、AMD64 均完成测试。
- [ ] 升级过程、回滚与错误状态在新应用中可恢复展示。
- [ ] 不迁移、不删除新应用原有无关功能；所有改动有模块级回归测试。

## 12. 源码索引

| 内容 | 源码/文档 |
| --- | --- |
| HTTP 路由与 Gateway 门禁 | `sta100-web/main.go`、`app_api.go` |
| 模型业务逻辑 | `sta100-web/model_native_flow.go`、`retained_api.go` |
| 通道 HTTP 层 | `sta100-web/main.go` |
| 通道与 Gateway 编排 | `openclaw-orchestrator/orchestrator/plugins.go`、`channel_runtime.go`、`gateway_operation.go` |
| 邮箱账户、聊天、工具 | `sta100-web/mail_agent.go` |
| 邮箱插件 | `openclaw-plugins/a100-mail/` |
| 附件与邮件发送 | `sta100-web/attachments.go`、`email_delivery.go` |
| 升级 Web API | `sta100-web/upgrade_api.go` |
| 独立升级事务 | `sta100-web/cmd/a100-upgrade-helper/main.go` |
| 升级设计 | `md/offline-upgrade-plan.md` |
| 当前完整 API 契约 | `md/a100-api.md` |
| 邮箱设计 | `md/mail-agent-plan.md` |

