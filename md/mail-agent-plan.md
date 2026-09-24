# Mail Agent 邮箱改造方案

## 1. 目标与约束

- 将 A100 应用中的 `Claws Mail` 改为 `Mail Agent`，点击后进入 A100 内置 Agent 聊天窗口。
- Mail Agent 使用 OpenClaw 2026.06.08 的 `mail_reader` Agent，并复用现有 Agent 聊天、模型选择、流式/处理中状态和 Gateway readiness/restart 门禁。
- `mail_reader` 不再设置专属工具 deny，继承普通 OpenClaw Agent 能力，并额外使用固定的 A100 Mail Adapter；凭据保护和发送确认仍由平台及后端强制执行。
- 密码、授权码和 SMTP/IMAP secret 只经独立安全输入弹窗提交到本地受控 API；不写入聊天消息、Agent session、日志、RAG 文档或前端 localStorage。
- 支持 IMAP、SMTP、密码/授权码、多账号、ChinaEmail、QQ、163、企业邮箱和 TLS/STARTTLS/无加密模式。
- 邮箱 RAG 在本地 A100 数据目录中运行：收到/已发送邮件去重、线程合并、单封摘要、线程摘要、周期汇总；后台串行、限批、可暂停/恢复，不阻塞聊天。
- 删除 Claws Mail 桌面客户端、桌面启动链路、随包二进制、专用桥接和专用依赖，不修改模型、通道、Gateway 和其它应用能力。
- 保持 OpenClaw 版本固定为 2026.06.08。

## 2. 当前实现与差距

- `businessAPI` 目前通过 `clawsMailManager` 暴露 `/api/v1/apps/mail`，前端应用页渲染 Claws Mail 启动/停止/安装/卸载。
- `email_delivery.go` 只有单个 SMTP 发件设置和旧的 Claws Mail 非敏感账号发现逻辑；凭据会存入 A100 settings，不能满足多账号和安全输入边界。
- 通用 Agent 聊天位于 `assets/app.js` 的 `showAgentChat`/`sendAgentMessage`，后端已有 OpenClaw agent message 调用和 Gateway operation gate，可复用。
- OpenClaw 启动脚本已经准备 `mail_reader` 工作区和 Himalaya 依赖，但旧发布脚本仍复制 Claws Mail 包并含历史删除分支。

## 3. 目标架构

### 3.1 Mail Agent 入口

1. Application 列表只保留 Mail Agent 应用卡片。
2. 点击应用卡片直接打开 Agent 聊天模态框，Agent ID 固定为 `mail_reader`，session key 固定为 `a100-mail-reader`，模型下拉与普通 Agent 聊天一致。
3. 聊天发送走专用 `/api/v1/mail-agent/chat`，请求只允许 `message`、`model`、`sessionKey`；服务端固定 `mail_reader` 和邮箱来源策略，普通 Agent 的逻辑不改变。
4. 三个快捷命令以普通聊天消息形式发送，分别为查看未读邮件、搜索并总结邮件、写邮件并发送。
5. 聊天中的邮箱地址、用户名、IMAP/SMTP 主机、端口和 TLS 信息由邮箱意图控制器识别，复用同一账号中心保存并同步 OpenClaw；密码和授权码始终转入独立安全弹窗。

### 3.2 邮箱账户与凭据

新增 Mail Agent 专用 API：

- `GET /api/v1/mail-agent/accounts`：只返回账号 ID、标签、邮箱、协议、服务器、端口、TLS 模式、能力和状态，不返回 secret。
- `POST /api/v1/mail-agent/accounts`：保存非敏感账号配置；必须先通过 Gateway readiness gate。
- `DELETE /api/v1/mail-agent/accounts/{id}`：删除账号和关联 RAG 元数据。
- `POST /api/v1/mail-agent/accounts/{id}/secret`：只接收一次性密码/授权码，写入本地权限为 0600 的 secret store；响应永不回显 secret。
- `POST /api/v1/mail-agent/accounts/{id}/test`：由 A100 Mail Adapter/Himalaya 进行 IMAP/SMTP 连通性测试。
- `POST /api/v1/mail-agent/accounts/{id}/test-save`：先保存账号和凭据，再返回 IMAP/SMTP 测试结果；测试失败不能阻止账号保存。
- `GET /api/v1/mail-agent/rag`、`POST .../sync`、`POST .../pause`、`POST .../resume`、`POST .../cleanup`：RAG 状态和后台作业控制。

账号字段包括 `provider`、`address`、`username`、IMAP host/port/security、SMTP host/port/security、`authMethod`（password/app-password/authorization-code）、`mailbox`、`enabled`。provider 只影响默认值和提示，服务器参数始终可覆盖。

secret store 使用本地文件或 SQLite 独立表均可，但不进入通用 settings、聊天上下文、OpenClaw workspace、日志和 RAG；本实现采用独立 0600 JSON 文件并在内存中短暂使用，安装目录迁移时不打包。

### 3.3 邮箱执行与自然语言配置

- Mail Agent workspace 的 `AGENTS.md` 声明它是普通 OpenClaw Agent，可使用正常工具进行诊断和修复，并在邮箱任务中优先使用 A100 Mail Adapter；不请求或暴露密码/授权码。
- A100 后端只为已注册账号生成固定 Mail Adapter 请求，不接受模型拼接任意命令或路径；发送必须经过独立确认令牌。
- 聊天配置流程先识别邮箱非敏感信息，自动创建或更新账号草稿；缺少主机、端口等必要信息时只询问缺失项，不重复询问已经识别的字段。
- Himalaya 作为可选实现由固定二进制和固定参数调用；无法使用 Himalaya 时返回 A100 Mail Adapter 能力状态，不回退到任意 Shell。
- 发送邮件必须经过用户在聊天中明确确认，secret 仅由 Adapter 读取。

### 3.4 RAG

- A100 SQLite 新增 `mail_rag_messages`、`mail_rag_threads`、`mail_rag_jobs` 表。
- 同一账号、Message-ID、规范化主题和发件时间窗口用于去重/线程合并；正文保存前做大小限制和敏感 header 清理。
- 后台 worker 单 goroutine 串行处理，每批最多 20 封，支持状态 `idle/running/paused/failed`，应用退出后可从 checkpoint 恢复。
- 单封、线程和周期摘要先通过受控 mail_reader 请求生成；失败时保留索引状态和错误，不阻塞聊天。

## 账号互通与服务商能力

- A100 本地 SQLite 保存账号的非敏感配置，是界面和受控 Mail Adapter 的统一事实来源；密码/授权码只保存到权限为 `0600` 的独立 secret store。
- 保存或更新账号后同步 OpenClaw 可读的非敏感 IMAP 账号快照；OpenClaw 已存在的标准 IMAP 配置也会被界面发现并合并显示。合并键为稳定账号 ID 或邮箱地址，来源标记为 `a100`、`openclaw` 或 `shared`。
- OpenClaw 原生配置中的账号若缺少 A100 secret，界面显示“需要安全凭据”；界面录入凭据后不会写入聊天、模型上下文、日志、OpenClaw 普通配置或 RAG。
- 服务商预设只是连接参数模板，不是能力白名单。支持 QQ、163、126、新浪、阿里/腾讯/网易企业邮箱、Gmail/Workspace、Outlook/Microsoft 365、Exchange、Yahoo、iCloud、Zoho、Fastmail、Proton Mail Bridge、ChinaEmail、国内/国际通用和 custom；custom 允许任意合法 IMAP/SMTP 主机、端口及 TLS/STARTTLS/无加密组合。
- 标准 IMAP/SMTP 由 A100 Mail Adapter 执行；OAuth-only 的 Microsoft 365/Exchange、需要 Bridge 的 Proton 等情况必须返回明确的原因和配置指引，不能伪装成密码错误。

## Mail Agent 聊天边界

- Mail Agent 使用独立的 OpenClaw 原生风格聊天视图，只保留历史消息、流式/处理中状态、停止、模型选择和三个邮件快捷命令；不显示业务 Agent 的知识库、联网白名单、协调器、当前智能体技术管线、案例入库或业务附件。
- 前端请求只包含 `message`、`model` 和固定 `sessionKey`；服务端固定 `mail_reader`，不接受客户端传入工具、Agent、路径、命令或来源策略。
- `mail_reader` 可以使用普通 OpenClaw 工具和 `a100_mail`；`a100_mail` 的账号、查询、草稿和发送动作仍由后端校验账号、凭据和确认令牌。

## RAG 的实际价值

邮箱 RAG 将收件和已发送邮件去重、按主题线程合并并生成单封/线程摘要与周期汇总，使 Agent 能跨大量历史沟通回答“客户承诺了什么、报价/交期/付款条件是什么、我是否需要回复、风险在哪里”，而不只是做关键词搜索。索引在本机生成，减少每次把整箱邮件塞入模型的 token 和延迟，也避免敏感邮件离开设备。ARM 弱资源模式串行、小批量、可暂停恢复，支持磁盘清理和保留策略；RAG 在后台失败不会阻塞即时聊天。
- cleanup 只删除已同步且超过保留期的原文/摘要，保留统计和 checkpoint；操作返回删除数量。

## 4. 删除与保留清单

删除：`apps/claws-mail`、`apps/claws-mail-amd64`、`claws_mail_manager.go`、`claws_mail_bridge.go` 及其测试、Claws Mail 应用路由和桌面启动/安装/卸载动作、打包脚本中的复制和依赖分支、`runtime/sta100-mail-*` 历史专用依赖。

保留：通用 SMTP 发送设置（兼容其它模块）、OpenClaw Gateway supervision、模型/通道/插件、Himalaya 发布依赖、通用 Agent 聊天和 OpenClaw 2026.06.08 适配。

## 5. 实施顺序

1. 新增本方案文件并记录基线。
2. 新增 Mail Agent 数据模型、secret store、账号 API、受控 Adapter 和 RAG worker。
3. 将 `businessAPI`/`main.go` 接入 Mail Agent 路由和 readiness gate。
4. 修改前端 Application 和聊天入口，移除 Claws Mail UI 与按钮，加入快捷命令、凭据弹窗和 RAG 状态。
5. 更新 OpenClaw workspace bootstrap 与发布脚本，移除 Claws Mail 包、桌面链路和历史专用依赖。
6. 增加 Go 单元测试、API 安全测试、前端静态检查和构建测试。
7. 在本机部署到临时 release，验证 Web、Gateway、模型、通道接口仍可用，确认 release 不含 Claws Mail 和 secret。

## 6. 验收标准

- Application 中只显示 Mail Agent；点击后能进入 `mail_reader` 聊天，消息有处理中/停止/模型选择状态。
- Gateway 未 ready 时 Mail Agent 聊天、账号变更和 RAG mutation 得到明确门禁提示；不重复启动 Gateway。
- secret 输入弹窗独立提交，抓取聊天历史、OpenClaw workspace、日志和 RAG 文件均无 secret。
- 至少覆盖一个通用 TLS、STARTTLS 和无加密配置；多账号互不覆盖。
- RAG 后台可启动、暂停、恢复、清理；ARM 模式串行限批且聊天仍可发送。
- `go test ./...`、前端现有 smoke/token 检查和本机部署验证通过。
- 发布目录不包含 Claws Mail 二进制、桌面文件、旧 bridge 或 `sta100-mail` 专用依赖；模型、通道、Gateway 回归检查通过。
