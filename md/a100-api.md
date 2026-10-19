# A100 应用 HTTP API 文档

> 适用范围：A100 Private AI Assistant 当前 Web 服务实现（`a100-web`）。
> 本文以代码实际注册的 HTTP 路由为准，不将未注册的内部函数或 OpenClaw 上游 CLI 接口列为 A100 API。

## 1. 概览

### 1.1 服务地址与版本

服务监听地址由 `a100-web -addr` 指定。桌面/正式部署通常通过本机 `http://127.0.0.1:18080` 访问；开发环境默认值为 `:8080`。除 `/api/health`、`/api/branding` 外，业务接口统一使用：

```text
http://127.0.0.1:18080/api/v1/...
```

这是本机设备管理 API，不是面向公网的多租户 API。当前没有浏览器登录会话、Bearer Token 或 OAuth 网关。必须仅监听可信网络或通过本机反向代理访问，不能直接向不可信局域网或公网暴露。

### 1.2 通用请求约定

| 项目 | 规则 |
| --- | --- |
| 字符编码 | JSON 请求与响应均为 UTF-8。响应 `Content-Type` 为 `application/json; charset=utf-8`。 |
| JSON 写操作 | 必须同时带 `Content-Type: application/json` 与 `X-STA100-Request: 1`。缺少后者返回 `403 REQUEST_HEADER_REQUIRED`。 |
| JSON 严格性 | JSON 最大 64 KiB；未知字段、无效 JSON、多个 JSON 对象均被拒绝。 |
| 上传 | 附件、升级包使用 `multipart/form-data`，写操作仍需 `X-STA100-Request: 1`。 |
| 缓存 | API 响应均带 `Cache-Control: no-store`。 |
| 时间 | 一般为 RFC 3339 字符串；个别旧备份接口的 `createdAt` 为 `YYYY-MM-DD HH:mm`。 |
| 写操作并发 | OpenClaw 模型/通道操作为互斥操作；冲突时返回 `409 CHANNEL_OPERATION_BUSY`。 |
| 离线升级期间 | 所有写接口被拦截，返回 `409 UPGRADE_IN_PROGRESS` 和 `Retry-After: 3`；健康、升级状态/历史仍可读。 |

标准 JSON 写请求示例：

```bash
curl -X POST 'http://127.0.0.1:18080/api/v1/openclaw/restart' \
  -H 'Content-Type: application/json' \
  -H 'X-STA100-Request: 1' \
  -d '{}'
```

### 1.3 通用错误响应

所有业务错误使用以下信封。HTTP 状态码是主要判断依据，`error.code` 适合程序处理，`error.message` 面向界面展示，不能依赖其中文文本做逻辑判断。

```json
{
  "error": {
    "code": "INVALID_JSON",
    "message": "请求数据格式无效：..."
  }
}
```

部分并发错误会额外带操作信息：

```json
{
  "error": {
    "code": "CHANNEL_OPERATION_BUSY",
    "message": "已有 OpenClaw 操作正在处理，请等待完成后重试",
    "id": "...",
    "kind": "save-account",
    "channel": "wecom",
    "phase": "running",
    "startedAt": "2026-10-14T...Z"
  }
}
```

通用状态码：`400` 参数或业务校验失败，`403` 本机写请求头/内部工具授权不满足，`404` 路由或资源不存在，`409` 资源忙或升级中，`413` 上传过大，`415` JSON Content-Type 不正确，`502` 外部邮件/OpenClaw 命令失败，`503` OpenClaw 或升级组件不可用，`504` 超时。

常见通用错误码：

| 错误码 | 含义 |
| --- | --- |
| `JSON_REQUIRED` / `INVALID_JSON` | 写请求不是 JSON，或 JSON 不符合严格解析规则。 |
| `METHOD_NOT_ALLOWED` | HTTP 方法不匹配，响应同时带 `Allow`。 |
| `REQUEST_HEADER_REQUIRED` | 缺少 `X-STA100-Request: 1`。 |
| `UPGRADE_IN_PROGRESS` | A100 正在升级，暂停一切写操作。 |
| `OPENCLAW_STARTING` / `OPENCLAW_RESTARTING` / `OPENCLAW_FAILED` | Gateway 正在启动、重启或启动失败；前两者建议按 `Retry-After` 重试。 |
| `OPENCLAW_UNAVAILABLE` | 未找到 OpenClaw CLI 或运行时不可用。 |
| `OPENCLAW_TIMEOUT` | OpenClaw 操作超过该接口的超时。 |
| `OPENCLAW_COMMAND_FAILED` | 上游 OpenClaw 调用失败，详细诊断应查看 A100/OpenClaw 日志。 |

## 2. 数据模型

### 2.1 模型配置请求 `ModelMutationRequest`

用于 `PATCH /api/v1/settings/model` 与 `POST /api/v1/settings/model/test`。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `model` | string | 模型键，格式为 `provider/model-id`，例如 `deepseek/deepseek-chat`。保存时为空可配合 `selectedModels` 清空/删除选择。 |
| `defaultModel` | string | 默认模型键；为空时保存逻辑会尝试保留已真实测试通过的可用默认模型。 |
| `provider` | string | 提供商 ID；省略时由 `model` 前缀推导，若两者不一致返回 `MODEL_PROVIDER_MISMATCH`。 |
| `apiKey` | string | 新凭据。空值代表保存时不覆盖已有凭据；测试时会尝试读取已保存凭据。绝不从读取接口返回。 |
| `endpointMode` | string | `auto`、`domestic`、`international`。主要用于 MiniMax 国内/国际端点选择。 |
| `selectedModels` | string[] | 允许用于 A100 的模型集合；默认模型会自动包含在集合内。显式传空数组可清空选择。 |
| `clearProviderCredentials` | boolean | 保存时清除该提供商的凭据。 |
| `preserveTestResult` | boolean | 保存已测试成功的模型时保留其连通性测试状态。 |

测试接口不会保存凭据、修改插件、模型白名单或 Gateway 状态；保存接口会同步配置，并可能因提供商插件变化重启 Gateway。

### 2.2 邮件 SMTP 设置 `EmailSettings`

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `host` | string | SMTP 主机。 |
| `port` | integer | `1` 至 `65535`；省略时默认 `587`。 |
| `security` | string | `starttls`、`tls` 或 `none`；省略时默认 `starttls`。 |
| `username` | string | SMTP 登录名。 |
| `password` | string | 密码或授权码；仅写入，读取时不返回。空值表示保留原值。 |
| `fromName` | string | 发件人展示名。 |
| `fromEmail` | string | 发件邮箱，必须为合法邮箱地址。 |
| `purpose` | string | 用途标识；默认 `primary-sender`。 |

### 2.3 邮箱账号 `MailAccount`

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | A100 邮箱账号 ID。新建时可省略，由服务生成。 |
| `label` | string | 显示名称；空时使用 `address`。 |
| `provider` | string | 预设提供商 ID 或 `generic`。预设由 `GET /mail-agent/providers` 返回。 |
| `address` / `username` | string | 邮箱地址与登录名。 |
| `protocol` | string | 协议配置。 |
| `mailbox` | string | 默认收件目录；空时为 `INBOX`。邮件工具读取支持逻辑别名 `inbox`、`sent`、`drafts`、`junk`、`trash`；特殊目录通过 IMAP special-use 标记自动定位。 |
| `imapHost` / `imapPort` / `imapSecurity` | string/integer/string | IMAP 连接信息；安全方式常用 `tls`。 |
| `smtpHost` / `smtpPort` / `smtpSecurity` | string/integer/string | SMTP 连接信息；安全方式可为 `tls`、`starttls`、`none`。 |
| `authMethod` | string | 常见值 `password`、`authorization-code`、`oauth-or-password`、`bridge`。 |
| `backend` | string | 后端选择，空时为 `auto`。 |
| `password` / `authorizationCode` | string | 仅保存请求使用，最大各 4096 字符；响应的账号对象绝不回显。 |
| `enabled` / `hasSecret` / `status` | boolean/boolean/string | 服务端状态。常见 `status`：`ready`、`secret_required`、`disabled`。 |
| `createdAt` / `updatedAt` | string | RFC 3339 创建/更新时间。 |

### 2.4 OpenClaw 通道账号请求 `ChannelAccountRequest`

用于 `POST /api/v1/openclaw/channels/{channel}`。`channel` 由路径强制设置，JSON 中同名字段会被覆盖。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `account` / `name` | string | 通道账号 ID/显示名。 |
| `token` / `secret` / `password` | string | 通道对应凭据，例如 Telegram Token、企业微信 Bot Secret。不得记录或展示。 |
| `url` / `baseUrl` / `httpUrl` | string | 通道或桥接服务地址。 |
| `cliPath` / `dbPath` / `service` | string | 仅适用于特定本地桥接型通道。 |
| `region` | string | 区域信息。 |
| `useEnv` | boolean | 由环境变量读取凭据的标记。 |
| `config` | object | 通道特有的配置对象。字段必须符合 OpenClaw 对相应通道的要求。 |

企业微信保存动作最长可等待 300 秒，以等待官方连接器完成认证；其他通道默认 45 秒。

## 3. 基础与系统接口

| 方法 | 路径 | 写请求头 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/health` | 否 | Web 进程存活检查。 |
| GET | `/api/branding` | 否 | 当前客户品牌与支持信息。 |
| GET | `/api/v1/system/health` | 否 | 数据库、运行架构、构建版本和 OpenClaw 综合状态。 |
| POST | `/api/v1/agent-backups` | 是 | 创建 OpenClaw 状态目录的 `.tar.gz` 备份；仅备份，不提供 API 恢复。 |

`GET /api/health` 示例：

```json
{"status":"ok","service":"a100-web","prototype":false,"time":"2026-10-14T10:00:00+08:00"}
```

`GET /api/branding` 响应字段为 `profile`、`logoAsset`、`supportEmail`、`supportWebsite`。品牌文件不可读时使用安富华默认值。

`GET /api/v1/system/health` 主要响应结构：

```json
{
  "status": "ok",
  "runtime": {"os": "linux", "arch": "arm64", "archLabel": "ARM"},
  "build": {"version": "1.0.1", "time": "2026-10-14T..."},
  "service": {"ok": true, "database": true, "name": "a100-web", "checkedAt": "..."},
  "openclaw": {"ok": true, "status": {}, "error": ""}
}
```

备份成功返回 `201`：`{"path":".../backups/openclaw-state-*.tar.gz","bytes":123,"createdAt":"...","restoreSupported":false}`。未设置或找不到 `OPENCLAW_STATE_DIR` 时返回 `503 OPENCLAW_STATE_UNAVAILABLE`。

## 4. 模型与 SMTP 接口

### 4.1 模型

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/v1/settings/model` | 获取 A100 可见模型快照，并合并本地真实测试状态。 |
| PATCH | `/api/v1/settings/model` | 保存模型、提供商凭据、端点和选中模型。 |
| POST | `/api/v1/settings/model/test` | 对指定模型执行真实提供商调用验证，不保存配置。 |
| GET | `/api/v1/openclaw/models` | 获取原始 OpenClaw 模型快照。 |
| PUT | `/api/v1/openclaw/models/default` | 快速切换默认模型。 |
| POST | `/api/v1/openclaw/models/auth` | 快速更新单一提供商 API Key。 |
| GET | `/api/v1/openclaw/providers` | 获取提供商摘要和目录版本。 |

`GET /settings/model` / `GET /openclaw/models` 的模型项包含 `key`、`name`、`input`、`contextWindow`、`maxTokens`、`local`、`available`、`source`、`tags`、`missing`。业务层读取还可能包含 `lastTestStatus`（`passed`/`failed`）、`lastTestMessage` 和 `lastTestAt`。

保存示例：

```json
{
  "model": "deepseek/deepseek-chat",
  "provider": "deepseek",
  "apiKey": "sk-***",
  "endpointMode": "auto",
  "defaultModel": "deepseek/deepseek-chat",
  "selectedModels": ["deepseek/deepseek-chat"]
}
```

保存成功返回 `saved`、`apiKeySaved`、`modelSet`、`modelCount`、`model`、`defaultModel`、`provider`、`endpointMode`、`providerBaseUrl`、`gatewayRestarted`、`gatewayReloaded`、`gatewaySyncState`、`gatewaySyncError`。

模型测试始终返回 HTTP `200` 表达业务性失败，调用方必须检查 `ok`、`stage`、`gatewayOK`、`configurationOK`、`generationOK` 和 `message`。成功示例：

```json
{
  "ok": true,
  "generationOK": true,
  "stage": "complete",
  "model": "deepseek/deepseek-chat",
  "providerProbe": "https://api.deepseek.com",
  "durationMs": 438,
  "testedAt": "2026-10-14T...Z"
}
```

快速默认模型请求：`PUT /openclaw/models/default`，正文 `{"model":"provider/model"}`。快速凭据请求：`POST /openclaw/models/auth`，正文 `{"provider":"deepseek","apiKey":"..."}`。

### 4.2 SMTP 发信

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/v1/email` | 读取 SMTP 配置，不回显密码。 |
| PATCH | `/api/v1/email` | 保存 `EmailSettings`。 |
| GET | `/api/v1/email/diagnostics` | 返回 SMTP 配置诊断。 |
| POST | `/api/v1/email/test` | 用已保存 SMTP 配置发送测试邮件。`to` 省略时发给 `fromEmail`。 |
| POST | `/api/v1/email/send` | 发送正式 SMTP 邮件。 |

发信请求体：

```json
{"to":["user@example.com"],"cc":["copy@example.com"],"subject":"主题","body":"正文"}
```

测试成功返回 `{"ok":true,"message":"SMTP test email sent"}`；正式发送成功返回 `{"sent":true,"deliveryStatus":"accepted_by_smtp","message":"邮件已被 SMTP 服务接收，等待服务商投递"}`。该状态仅表示 SMTP 服务已接受邮件，不能同步保证收件服务商最终入箱；带附件的邮箱智能体发送还会返回 `messageId` 用于服务商侧排查。未配置时返回 `400 EMAIL_NOT_CONFIGURED`，连接或 SMTP 拒收返回 `502 EMAIL_TEST_FAILED` 或 `EMAIL_SEND_FAILED`。

## 5. 助手、应用与 OpenClaw Agent

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/v1/assistant/attachments` | 上传一个助手附件，字段名固定为 `file`；单文件上限 25 MiB。 |
| POST | `/api/v1/assistant/query` | 向主 Agent 或 `context.targetAgent` 指定的 Agent 发送消息。 |
| GET | `/api/v1/assistant/history?agentId={id}&sessionKey={key}` | 返回最多 200 条指定会话的用户可见历史。 |
| GET | `/api/v1/openclaw/agents` | 获取 Agent 清单。 |
| POST | `/api/v1/openclaw/agents/sync` | 同步 Agent 清单。 |
| GET | `/api/v1/apps` | 获取 A100 已安装应用，目前包含邮箱智能体。 |
| GET | `/api/v1/apps/mail` | 获取邮箱智能体安装/运行与账号数量摘要。 |

附件上传请求：

```bash
curl -X POST 'http://127.0.0.1:18080/api/v1/assistant/attachments' \
  -H 'X-STA100-Request: 1' \
  -F 'file=@/path/report.pdf'
```

成功响应中的 `attachment` 可直接放入邮箱智能体聊天的 `attachments`：

```json
{"attachment":{"name":"report.pdf","path":"/受控本地路径/report.pdf","mime":"application/pdf","size":1024}}
```

助手查询请求与响应：

```json
// request
{"message":"总结今天的邮件","model":"provider/model","sessionKey":"optional","context":{"targetAgent":"main"}}

// response
{"agentId":"main","sessionKey":"sta100-main","text":"...","runId":"...","status":"completed","usage":{}}
```

`sessionKey` 未提供时自动为 `sta100-{agent}`。消息为空、超过 32 KiB、Agent 或会话不合法时分别返回 `INVALID_MESSAGE`、`INVALID_AGENT`、`INVALID_SESSION`。

## 6. 邮箱智能体 API

### 6.1 账号与会话

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/v1/mail-agent/providers` | 邮箱预设清单，响应含 `providers` 和 `customSupported:true`。 |
| GET | `/api/v1/mail-agent/accounts` | 获取邮箱账号列表。 |
| POST | `/api/v1/mail-agent/accounts` | 新建账号。 |
| GET | `/api/v1/mail-agent/accounts/{id}` | 获取一个账号。 |
| PUT / POST | `/api/v1/mail-agent/accounts/{id}` | 更新账号。 |
| DELETE | `/api/v1/mail-agent/accounts/{id}` | 删除账号、凭据、RAG 条目及 OpenClaw 镜像配置。 |
| POST | `/api/v1/mail-agent/accounts/save` | 新建或保存账号，等价于账号保存快捷入口。 |
| POST | `/api/v1/mail-agent/accounts/{id}/save` | 保存指定账号。 |
| POST | `/api/v1/mail-agent/accounts/test-save` | 新建/保存前连接测试；即使测试失败也会返回已保存状态和 `testError`。 |
| POST | `/api/v1/mail-agent/accounts/{id}/test-save` | 指定账号的保存前测试。 |
| POST | `/api/v1/mail-agent/accounts/{id}/secret` | 单独保存密码或授权码。 |
| POST | `/api/v1/mail-agent/accounts/{id}/test` | 使用已保存凭据测试 IMAP/SMTP，最长 25 秒；此接口不依赖 Gateway 就绪。 |
| GET | `/api/v1/mail-agent/accounts/{id}/activity` | `{"accountId":"...","active":true|false}`。 |
| POST | `/api/v1/mail-agent/chat` | 邮箱智能体会话。 |
| GET | `/api/v1/mail-agent/history` | 固定读取 `mail_reader/a100-mail-reader` 最多 200 条历史。 |

账号保存请求就是 `MailAccount` 加 `password` 或 `authorizationCode`，例如：

```json
{
  "provider": "tencent-enterprise",
  "address": "user@example.com",
  "username": "user@example.com",
  "imapHost": "imap.exmail.qq.com",
  "imapPort": 993,
  "imapSecurity": "tls",
  "smtpHost": "smtp.exmail.qq.com",
  "smtpPort": 465,
  "smtpSecurity": "tls",
  "authorizationCode": "仅在请求中提供"
}
```

新建成功通常返回 `201`，更新返回 `200`。保存结果的顶层字段是 `account`、`tested`、`testPassed`、`saved`，响应中的 `account` 不会包含 `password` 或 `authorizationCode`；测试失败额外带 `testError`。账号被邮件操作占用时写操作返回 `409 MAIL_ACCOUNT_BUSY`；未保存凭据返回 `400 MAIL_SECRET_REQUIRED`。

聊天请求：

```json
{
  "message": "查询今天已发送的报价邮件",
  "model": "provider/model",
  "sessionKey": "a100-mail-reader",
  "lang": "zh",
  "attachments": [{"name":"report.pdf","path":"/受控路径/report.pdf","mime":"application/pdf","size":1024}]
}
```

`sessionKey` 只能省略或等于 `a100-mail-reader`；其他值返回 `MAIL_SESSION_INVALID`。单消息最多 10 个附件。用户聊天中看似密码/授权码的文本会被脱敏，不会传给通用对话；识别到邮箱设置意图时响应 `status:"account_setup"` 和 `accountSetup`，由界面转到安全凭据输入流程。

### 6.2 RAG 控制

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/v1/mail-agent/rag` | 返回 `state`、`processed`、`pending`、`threads`、`lastRun`、`lastError`、`paused`、`batchSize`、`serial`。 |
| POST | `/api/v1/mail-agent/rag/sync` | 解除暂停并后台同步。 |
| POST | `/api/v1/mail-agent/rag/resume` | 等价于 `sync`。 |
| POST | `/api/v1/mail-agent/rag/pause` | 暂停。 |
| POST | `/api/v1/mail-agent/rag/cleanup` | 清空本地 RAG 条目，返回 `deleted` 和更新后的 `status`。 |

### 6.3 内部邮件工具接口

`POST /api/v1/mail-agent/tool` 是 OpenClaw 邮件插件的本机内部能力，不应由普通浏览器页面或第三方直接调用。若设置 `STA100_MAIL_TOOL_TOKEN`，必须传 `X-A100-Mail-Tool: {token}`；否则调用来源必须是 `127.0.0.1` 或 `::1`。

通用请求字段：`action`、`accountId`、`mailbox`、`query`、`messageId`、`to`、`cc`、`subject`、`body`、`attachments`、`confirmationToken`。`mailbox` 支持 `inbox`（默认）、`sent`、`drafts`、`junk` 和 `trash`；A100 优先使用 IMAP 的 `\\Sent`、`\\Drafts`、`\\Junk`、`\\Trash` special-use 标记定位目录，并兼容 modified UTF-7 目录名。`search`、`message` 及显式指定 `mailbox` 的 `unread` 均可查询这些目录；`unread` 未指定时仍只查询收件箱。

| `action` | 必填字段 | 作用与响应 |
| --- | --- | --- |
| `capabilities` | 无 | 返回动作、邮箱目录、后端和使用说明。 |
| `accounts` | 无 | 返回 `accounts`。 |
| `unread` | `accountId` | 返回未读邮件 `messages`。 |
| `search` | `accountId`、`query` | 搜索邮件；查询最多 256 字符，返回 `messages`。 |
| `message` | `accountId`、`messageId` | 返回指定邮件，支持 `mailbox:"sent"`。 |
| `draft` | `accountId`、`to`、`subject`、`body`；可选 `cc`、`attachments` | 创建 10 分钟有效的发送确认令牌，不发信。附件必须是当前邮箱智能体会话已上传的受控文件。 |
| `send_confirmed` | `accountId`、`confirmationToken` | 按已创建草稿发信并消费令牌。 |

邮件列表项：`id`、`subject`、`from`、`date`、`preview`；读取详情时附加截断后的 `body`。草稿成功响应：

```json
{
  "confirmationToken":"...",
  "expiresAt":"2026-10-14T...Z",
  "accountId":"...",
  "to":["user@example.com"],
  "subject":"主题",
  "bodyPreview":"正文前 500 字"
}
```

收件人数必须是 1 至 20，主题最多 512 字符，正文最多 1 MiB。确认令牌失效、账号不匹配分别返回 `MAIL_CONFIRMATION_INVALID`、`MAIL_CONFIRMATION_MISMATCH`。

## 7. OpenClaw 管理 API

### 7.1 运行时、插件与记忆

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/v1/openclaw/status` | Gateway/服务状态。 |
| GET | `/api/v1/openclaw/operation-state` | 当前互斥操作状态；用于轮询恢复。 |
| POST | `/api/v1/openclaw/restart` | 重启 Gateway 并等待就绪，最长 5 分钟。 |
| POST | `/api/v1/openclaw/restore-initial` | 还原初始 OpenClaw 配置，失败不会拿旧配置覆盖。 |
| GET / POST | `/api/v1/openclaw/memory-core` | GET 查看内置记忆状态；POST `{"enabled":true}` 开关。 |
| GET / POST | `/api/v1/openclaw/memory-plugin` | GET 查看记忆插件；POST `{"enabled":true}` 开关。 |
| GET | `/api/v1/openclaw/dashboard?lang=zh|en` | 获取 OpenClaw 控制台 URL；模型未配置时 `modelConfigurationRequired:true`。 |
| GET | `/api/v1/openclaw/plugins` | 获取插件目录：`catalogVersion`、`count`、`plugins`。 |
| POST | `/api/v1/openclaw/plugins/{pluginId}` | 插件开关，请求 `{"enabled":true}`。 |

插件项含 `id`、`name`、`description`、`version`、`enabled`、`status`、`source`、`providers`、`channels`、`capabilities`、`configurable`。`operation-state` 的字段由当前 OpenClaw 编排器返回，调用方应将其作为状态展示而非持久化协议。

### 7.2 通道目录与账号

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/v1/openclaw/channels` | 通道目录与汇总状态。 |
| POST | `/api/v1/openclaw/channels/{channel}` | 保存/新增通道账号，正文为 `ChannelAccountRequest`。 |
| POST | `/api/v1/openclaw/channels/{channel}/enabled` | 开关通道，正文 `{"enabled":true}`。 |
| GET | `/api/v1/openclaw/channels/{channel}/status` | 实时探测通道状态。 |
| DELETE | `/api/v1/openclaw/channels/{channel}/accounts/{account}` | 删除通道账号。 |
| POST | `/api/v1/openclaw/channels/{channel}/message` | 通过通道发消息。 |
| POST | `/api/v1/openclaw/channels/{channel}/install` | 安装允许的通道包，正文 `{"packageSpec":"..."}`。 |
| POST | `/api/v1/openclaw/channels/{channel}/uninstall` | 卸载通道包。 |

通道目录项包含 `id`、`name`、`description`、`pluginId`、`installSpec`、`bindingMode`、`canInstall`、`canUninstall`、`installed`、`enabled`、`configured`、`running`、`lastError`、`origin`、`accountCount`、`accounts`、`status`。

通道发消息：

```json
{"account":"default","target":"recipient-or-chat-id","message":"测试消息","media":"optional-url-or-path"}
```

路径中的 `{channel}` 会覆盖请求体的 `channel`，且 `target` 必填，避免由服务猜测接收者。通道保存、安装、卸载、二维码/登录操作互斥；繁忙时返回 `CHANNEL_OPERATION_BUSY`，不可盲目并发重试。

状态接口会将原始状态归一化为：`channel`、`label`、`message`、`queryState`、`configured`、`running`、`connected`、`lastError`、`lastInboundAt`、`lastOutboundAt`、`accounts`、`checkedAt`。企业微信发生同一 Bot 多实例互踢时，`lastError` 会返回可执行的单实例处理提示。

### 7.3 通道专用交互

| 方法 | 路径 | 请求/说明 |
| --- | --- | --- |
| GET | `/api/v1/openclaw/channels/telegram/pairing?account=default` | 返回 `requests`、`approved` 与归一化 `status`。 |
| POST | `/api/v1/openclaw/channels/telegram/pairing/approve` | `{"account":"default","code":"ABCDEFGH"}`，批准配对。 |
| POST | `/api/v1/openclaw/channels/telegram/reconnect` | `{"account":"default"}`，重新连接。 |
| POST | `/api/v1/openclaw/channels/{channel}/qr/start` | `{"account":"...","domain":"..."}`，开始飞书类二维码会话。 |
| GET | `/api/v1/openclaw/channels/{channel}/qr/{session}/status` | 轮询飞书类二维码状态。 |
| POST | `/api/v1/openclaw/channels/openclaw-weixin/login` | `{"account":"default","force":false}`，启动微信二维码登录。 |
| POST | `/api/v1/openclaw/channels/whatsapp/login` | `{"account":"default","force":false}`，启动 WhatsApp 二维码登录。 |
| GET | `/api/v1/openclaw/channels/{openclaw-weixin|whatsapp}/login/{session}/status` | 轮询微信/WhatsApp 登录状态。 |
| POST | `/api/v1/openclaw/channels/{openclaw-weixin|whatsapp}/login/{session}/cancel` | 取消对应二维码会话。 |
| POST | `/api/v1/openclaw/channels/{other-channel}/login` | `{"account":"...","force":false}`，调用通用通道登录。 |

WhatsApp 二维码网络故障会返回 `WHATSAPP_QR_FAILED`，消息会明确提示代理/VPN 以及 `web.whatsapp.com`、`mmg.whatsapp.net` 连通性；二维码服务缺失返回 `503 WHATSAPP_QR_UNAVAILABLE`。

## 8. 离线升级 API

升级只支持已安装在受控 A100 目录中的运行时。升级状态、已导入 ZIP、事务文件和日志都在应用根目录 `.upgrade/` 下；Web 不会自行覆盖自身，由独立 Helper 完成替换。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/v1/system/upgrade/status` | 当前升级公开状态。无事务时返回 `{"phase":"idle"}`。 |
| GET | `/api/v1/system/upgrade/history` | 当前实现返回最近一条公开状态：`items` 和 `total`。 |
| POST | `/api/v1/system/upgrade/import` | 上传并验签 `.zip` 离线升级包。 |
| POST | `/api/v1/system/upgrade/install` | 根据已验签上传 ID 启动独立升级任务。 |

导入请求字段名固定为 `file`，后缀必须为 `.zip`，最大 8 GiB：

```bash
curl -X POST 'http://127.0.0.1:18080/api/v1/system/upgrade/import' \
  -H 'X-STA100-Request: 1' \
  -F 'file=@a100-private-ai-assistant-1.0.1-anfu-linux-arm64-upgrade-1.zip'
```

服务端先以 Helper 验证 ZIP 格式、白名单、摘要、Ed25519 签名、架构、客户 profile、邮件工具协议和 payload 二进制，再写入受控导入目录。成功响应：

```json
{
  "uploadId":"24 位小写十六进制 ID",
  "verification":{"manifest":{},"packageSha256":"..."},
  "message":"升级包校验通过，请确认安装"
}
```

安装请求：

```json
{"uploadId":"从导入响应取得的 24 位 ID"}
```

成功返回 HTTP `202`：`{"phase":"accepted","uploadId":"...","message":"正在升级，当前页面将在新版本服务恢复后自动刷新"}`。随后轮询 `status`。常见状态字段为 `id`、`phase`、`progress`（0-100）、`message`、`appVersion`、`releaseSequence`、`startedAt`、`updatedAt`、`completedAt`、`errorCode`、`error`。终态为 `committed`、`rolled_back` 或 `failed`；非终态会拦截全部写接口。

升级错误码重点：

| 错误码 | 处理建议 |
| --- | --- |
| `UPGRADE_PACKAGE_REQUIRED` / `UPGRADE_PACKAGE_TYPE_INVALID` / `UPGRADE_PACKAGE_TOO_LARGE` | 重新选择符合要求的 ZIP。 |
| `UPGRADE_PACKAGE_REJECTED` | 检查签名、架构、客户 profile、发行序号、完整 Deb 版本和 ZIP 完整性。 |
| `UPGRADE_PACKAGE_NOT_FOUND` | 已验签 ZIP 或元数据不存在，重新导入后立即安装。 |
| `UPGRADE_SUDO_NOT_AUTHORIZED` | 当前安装用户无受限 `sudo` 授权，重新安装完整 Deb。 |
| `UPGRADE_STATE_PERMISSION_DENIED` | 检查应用根目录 `.upgrade/state` 权限和安装用户。 |
| `UPGRADE_TRANSACTION_CONFLICT` | 先查询状态/日志并等待或恢复当前事务，不能重复启动。 |
| `UPGRADE_HELPER_START_TIMEOUT` | 管理员授权或 Helper 启动超过两分钟，检查日志与 sudo 配置。 |
| `UPGRADE_UNAVAILABLE` | 当前运行时、Helper、状态目录或安装方式不支持原地升级。 |

## 9. 运维与集成限制

1. 不要把密码、授权码、通道 Secret、API Key、升级私钥写入浏览器日志、代理访问日志或第三方监控。A100 的读取接口已经避免回显部分敏感字段，但调用方仍应自行脱敏请求日志。
2. `X-STA100-Request: 1` 不是身份认证，只是本地 Web 写操作的请求来源约束；部署方必须用网络边界保证调用者可信。
3. OpenClaw 返回的部分目录/状态对象随其版本变化。对 `status`、`dashboard`、通道操作结果应读取本文明确的稳定字段，其余字段仅作展示，不应作为长期存储协议。
4. Gateway 启动、重启、模型同步、通道安装或通道认证期间，应按照 `Retry-After` 和 `CHANNEL_OPERATION_BUSY` 串行重试，不能同时提交多项配置。
5. 离线升级导入成功不代表已安装；必须调用 `install`，然后持续读取 `status` 直到终态。升级完成后，浏览器应重新加载并重新读取品牌、健康和模型状态。
