# 模型、通道流程、邮箱智能体迁移实施说明（V2）

> 文档状态：待确认，当前仅描述迁移方案，未修改业务代码。  
> 适用对象：将本应用中的“模型”“通道流程”“邮箱智能体”能力移植到另一套应用，并由新应用中的 AI 按本文实现。  
> 原则：功能等价、数据边界清晰、可回滚、不影响新应用已有模块。

---

## 1. 迁移目标与范围

### 1.1 必须迁移的能力

1. **模型管理**
   - 提供商和模型目录展示。
   - 添加、保存、测试、设为默认、删除模型；当前 A100 界面没有模型编辑功能，新应用不得额外假定存在编辑接口。
   - API Key/凭据安全保存，不回显。
   - 已保存模型的真实连通性测试。
   - 默认模型设置，以及“首个已保存模型测试成功后自动成为默认模型”的语义。
   - Gateway/OpenClaw 模型配置同步和同步状态展示。
   - 模型插件启用、Gateway 重启、并发写保护。

2. **通道流程**
   - 仅展示当前 A100 界面支持的五个通道：飞书/Lark、微信、Telegram、企业微信、WhatsApp；通道列表、搜索、本地化名称、启用/停用。
   - 通道账号配置、保存、删除、连接测试。
   - 通道安装、复核、卸载。
   - 登录、二维码生成/刷新/轮询/取消。
   - Telegram 多账号和配对请求批准。
   - WeCom（企业微信）Bot 配置及特殊错误诊断。
   - 统一通道状态模型和前端 loading/轮询行为。

3. **邮箱智能体**
   - 邮箱应用入口、账号列表和账号表单。
   - IMAP/SMTP 参数及凭据管理。
   - 测试、测试并保存、即使测试失败仍保存。
   - 邮件查询、未读邮件、搜索、单封邮件读取、草稿和确认后发信。
   - Mail Agent 对话、历史消息、停止请求、快捷提问、联网查询开关。
   - 会话附件上传、预览、删除和受控发信。
   - RAG 同步、暂停、恢复、清理。
   - SMTP 全局发件配置及发送连通性测试。

### 1.2 本次明确不迁移的内容

- 离线升级包、恢复出厂包、安装包构建脚本和发布流程。
- 本应用的品牌、导航布局、其它业务模块和既有权限模型（除非新应用明确要求接入）。
- 目录名、文件名、数据库文件名等部署标识；这些属于新应用的实现细节，不应机械复制。
- 任何历史版本的兼容分支。新应用应以本文定义的当前行为为准。

### 1.3 迁移完成的定义

- 三个功能域的页面和操作结果与当前应用一致。
- API 的成功、失败、超时、取消和并发行为有明确契约。
- 凭据不出现在 GET 响应、日志、前端持久化、聊天记录或 OpenClaw workspace。
- 新应用其它页面、路由、数据库表、配置项和部署流程不被覆盖。
- 通过本文第 15 节验收矩阵后，才允许合入或发布。

---

## 2. 当前应用架构与数据所有权

### 2.1 请求入口

- API 根路径：`/api/v1`。
- Web/API 主要入口：`sta100-web/app_api.go`、`sta100-web/main.go`。
- 邮箱智能体：`sta100-web/mail_agent.go`、`sta100-web/email_delivery.go`、`sta100-web/attachments.go`。
- 模型原生流程：`sta100-web/model_native_flow.go`、`sta100-web/retained_api.go`。
- 前端页面及交互：`sta100-web/assets/app.js`。
- OpenClaw 编排器：`openclaw-orchestrator/orchestrator/`。

### 2.2 所有权分层

| 数据/动作 | 权威来源 | 新应用迁移要求 |
|---|---|---|
| UI 展示状态 | 新应用自己的 API 响应 | 不从浏览器缓存推断最终状态 |
| 模型目录 | 编排器/Provider catalog | 允许缓存，但必须有版本或刷新策略 |
| 模型凭据 | 新应用后端 secret store | 仅后端可读，永不回显 |
| 默认模型 | OpenClaw 模型配置 | 保存成功后再次读取确认 |
| 通道运行状态 | OpenClaw live channel status | 不能只依据本地表字段 |
| 邮箱账号元数据 | 新应用数据库 | 不含密码、授权码 |
| 邮箱凭据 | 独立 secret store | 与账号元数据分离，权限 0600 或等价 ACL |
| 邮件内容/RAG | 邮箱服务和新应用 RAG 存储 | 删除账号时按账号范围清理 |
| Mail Agent 历史 | OpenClaw session/history | 通过固定 agent/session 读取，不复制到任意模块 |

### 2.3 OpenClaw 写操作门禁

除邮箱账号的 IMAP/SMTP 独立测试外，涉及 OpenClaw 的写操作必须按以下顺序执行：

1. 检查升级/维护门禁（`upgradeGate` 或新应用等价机制）。
2. 获取 OpenClaw service operation gate。
3. 检查 Gateway readiness。
4. 使用全局 OpenClaw 操作锁或通道操作锁。
5. 执行写操作并等待状态同步。
6. 返回最终快照，而不是只返回“已提交”。

新应用若已有类似锁或维护状态，应复用已有机制，通过适配层接入，禁止绕过其它模块的门禁。

---

## 3. 迁移总原则（防止影响其它功能）

1. **路由隔离**：所有新接口放在独立的 `/api/v1/settings/model`、`/api/v1/openclaw/*`、`/api/v1/mail-agent/*` 命名空间；不得复用其它模块含义相同但字段不同的接口。
2. **服务层隔离**：前端不直接调用 OpenClaw CLI、IMAP 或 SMTP；必须通过后端 service/adapter。
3. **数据表隔离**：新增表或命名空间，不修改其它表字段语义；数据库迁移必须可重复执行。
4. **配置隔离**：模型、通道、邮箱配置使用各自的配置对象和校验器，禁止共享一个“万能配置 JSON”。
5. **凭据隔离**：模型 API Key、邮箱密码/授权码、通道 Secret 使用独立 secret store key；日志和错误信息做脱敏。
6. **异步可观测**：安装、登录、二维码、Gateway 同步和 RAG 均返回明确状态，前端轮询有超时和取消。
7. **幂等与并发**：保存、删除、启停、取消等操作必须可重复调用；并发冲突返回可理解错误，不覆盖较新的配置。
8. **兼容新应用认证**：沿用新应用认证/CSRF/CORS/审计体系，不复制原应用的硬编码信任边界。
9. **渐进发布**：先后端契约测试，再页面灰度，再启用真实通道和发信；每阶段均可关闭功能开关。
10. **不复制目录名**：源码目录和文件名仅作索引，不作为新应用的强制结构；新应用可按自身架构重命名。

---

## 4. 模型管理迁移

### 4.1 页面结构

模型页面至少包含：

- 当前默认模型卡片：provider/model、可用性、最后测试状态、测试时间。
- 已配置模型列表：provider、模型 ID、接入区域、测试状态、默认标记。
- Provider/模型目录选择区。
- 操作按钮：刷新配置状态、添加模型，以及每个已配置模型对应的测试、设为默认、删除。当前 A100 模型列表没有“编辑”按钮。
- Gateway 同步状态：`pending`、`syncing`、`ready`、`error`。

页面首次加载调用 `GET /api/v1/settings/model`；刷新按钮重新读取后端快照，不使用局部前端状态覆盖。

### 4.1.1 Provider 和模型目录来源

提供商和可选模型不是从前端临时拼接，也不是每次打开页面都向所有厂商实时抓取。当前 A100 使用以下来源组合：

1. **版本固定目录**：编排器随其固定 OpenClaw 版本维护 Provider 配置和模型目录，当前目录版本标记为 `openclaw-2026.6.8`。Provider 定义包含连接器配置能力；模型目录的 model key 使用 `provider/model-id`。新应用应将目录版本作为可追溯数据呈现/记录，更新目录时随 OpenClaw 兼容版本一起验证。
2. **运行时模型状态**：后端读取 OpenClaw `models status --json`，获得当前默认模型和认证/profile 等运行时状态；该状态用于“已配置/可用/默认”等状态呈现，不替代版本固定目录。
3. **本地已配置模型合并**：从本机 OpenClaw 配置中读取用户已配置的模型并合入返回结果。即使自定义模型不在固定 catalog 中，也必须继续展示和管理，不能因目录升级或 catalog 缺项而隐藏、自动删除。
4. **API 输出**：`GET /api/v1/openclaw/providers` 从同一模型状态返回 `catalogVersion` 和 providers；`GET /api/v1/openclaw/models` 返回模型列表/配置状态。前端优先使用后端返回的 provider catalog；不能仅靠 model key 前缀伪造完整 provider 元数据。

迁移到新应用时应明确区分“目录可选项”和“本机已配置项”，并保留未知/自定义已配置模型。Provider/model catalog 的维护来源是随版本维护的 OpenClaw/A100 固定目录，而非所有供应商的实时 API；如新应用要接入动态厂商目录，需作为独立需求实现，不得改变现有目录语义。

### 4.2 模型弹窗字段和按钮

字段：

- `provider`：提供商，必须来自后端 provider catalog。
- `model`：完整模型标识，格式 `provider/model-id`。
- `selectedModels`：可选的同一 provider 模型集合。
- `endpointMode`：`auto`、`domestic`、`international`。
- `apiKey`：添加模型/凭据时填写；留空时按请求类型使用已保存凭据或不替换已有凭据。密钥从不回显。
- `defaultModel`：添加保存时可按产品交互设置默认；已有模型通过列表的“设为默认”动作设置。

按钮行为：

| 按钮 | 行为 |
|---|---|
| 取消 | 关闭弹窗，丢弃未提交字段，不发请求 |
| 验证并保存 | 对新增表单做字段校验并保存；按现有交互执行验证/测试，成功后刷新快照 |
| 测试 | 使用当前新增表单值做真实连接测试；临时测试不自动保存模型 |
| 保存 | 保存新增模型/凭据；不表示更新一个既有模型记录 |
| API Key 显示/隐藏 | 只改变当前输入框显示，不写入 localStorage |
| 提供商/模型选择 | 重新加载对应 catalog，清空不兼容的模型值 |
| 接入区域 | 影响 endpoint 解析和请求路由，不改变模型 ID |

**不提供模型编辑接口**：当前 A100 的模型列表没有编辑动作，添加模型弹窗承担新增配置，不是编辑既有配置。文档中的 API 契约不得增加 `PUT/PATCH /models/{id}` 一类编辑路由；`PATCH /api/v1/settings/model` 是对模型配置快照的配置变更入口，并不等价于按模型 ID 编辑接口。对已保存模型的可见动作限于测试、设为默认和删除。若新应用要支持修改既有模型参数或轮换密钥，应先作为独立需求确认并定义影响范围，不能在移植时自行添加。

所有提交按钮在请求期间禁用；关闭弹窗或切换页面不能取消后端已提交的写操作，取消只影响前端等待状态。

### 4.3 模型 API 契约

```text
GET   /api/v1/settings/model
PATCH /api/v1/settings/model
POST  /api/v1/settings/model/test
GET   /api/v1/openclaw/providers
GET   /api/v1/openclaw/models
PUT   /api/v1/openclaw/models/default
POST  /api/v1/openclaw/models/auth
```

#### `GET /api/v1/settings/model`

返回示例（字段可按新应用命名适配，但语义不能改变）：

```json
{
  "catalogVersion": "openclaw-2026.6.8",
  "defaultModel": "minimax/MiniMax-M3",
  "resolvedDefault": "minimax/MiniMax-M3",
  "configuredModels": [
    {
      "model": "minimax/MiniMax-M3",
      "provider": "minimax",
      "endpointMode": "domestic",
      "lastTestStatus": "passed",
      "lastTestAt": "2026-10-22T10:01:00Z"
    }
  ],
  "providers": [],
  "models": [],
  "lastTestStatus": "passed",
  "lastTestMessage": "连接成功",
  "lastTestAt": "2026-10-22T10:01:00Z",
  "gatewaySyncState": "ready",
  "gatewaySyncError": ""
}
```

不得在任何响应中返回 API Key 原文；最多返回 `hasCredentials: true`。

#### `PATCH /api/v1/settings/model`

请求示例：

```json
{
  "provider": "minimax",
  "model": "minimax/MiniMax-M3",
  "selectedModels": ["minimax/MiniMax-M3"],
  "endpointMode": "domestic",
  "apiKey": "仅在新增或替换时提供",
  "defaultModel": "minimax/MiniMax-M3",
  "clearProviderCredentials": false,
  "preserveTestResult": false
}
```

后端必须校验：模型格式、provider 前缀一致、目录内模型的 provider 与目录匹配、endpointMode 合法、selectedModels 属于同一 provider。对已存在的本地自定义模型不能因为不在固定 catalog 而从快照中丢弃；新添加的模型若目录不可用，按明确的兼容策略报错或允许受控自定义添加，不能静默伪装成目录项。保存成功后返回更新后的快照或可立即查询快照的版本号。

#### `POST /api/v1/settings/model/test`

请求示例：

```json
{
  "model": "minimax/MiniMax-M3",
  "apiKey": "",
  "selectedModels": ["minimax/MiniMax-M3"],
  "endpointMode": "domestic"
}
```

空 `apiKey` 的含义是“使用后端已保存凭据”，不是匿名测试。测试必须执行真实模型生成/最小推理调用，不能只检查字符串非空。

### 4.4 保存流程

1. 解析并规范化请求字段。
2. 校验 provider、模型 ID、endpointMode 和 selectedModels。
3. 读取当前模型快照，记录版本/更新时间用于并发检测。
4. 如提供新 API Key，将其写入 secret store；不在日志中打印。
5. 必要时启用 provider plugin。
6. 进入 OpenClaw operation gate，应用模型配置变更。
7. 如配置要求，重启 Gateway 并等待 RPC ready。
8. 调用 `ApplyModelConfigMutation`，触发 `BeginConfiguredModelSync`。
9. 等待同步结果；返回 `gatewaySyncState` 和最终模型快照。
10. 若并发期间快照版本变化，拒绝覆盖并返回冲突，前端提示刷新后重试。

删除模型是独立的删除动作，不是编辑动作。如果它是该 provider 的最后一个模型，可清理该 provider 凭据；如果它是默认模型，应先清空默认模型或要求用户选择新默认模型，禁止产生“默认模型指向不存在模型”的状态。API 实现应复用当前模型配置变更契约，不臆造一个独立模型编辑或删除路由。

### 4.5 测试和默认模型自动选择（必须保持的语义）

测试有两种情况：

1. **临时测试**：表单中的模型尚未保存，或用户提供临时 API Key。测试成功不改变配置。
2. **已保存模型测试**：模型已在 `configuredModels`，请求 `apiKey` 为空，表示使用已保存凭据。若当前没有 `defaultModel`、没有 `resolvedDefault`，且真实测试成功，则自动把该模型设置为默认模型。

实现顺序：

```text
usesSavedCredentials := request.apiKey == ""
```

必须在加载已保存 API Key 之前保存该标记，避免加载凭据后错误判断。

成功测试后：

1. 写入 SQLite `settings` 的 `model_test_states`（成功和失败都记录）。
2. 再次读取模型快照，确认默认模型仍为空且被测模型仍已配置。
3. 等待 `WaitForModelSync`，获取 OpenClaw operation gate。
4. 应用默认模型变更并再次同步。
5. 成功响应至少包含：

```json
{
  "ok": true,
  "defaultModelSet": true,
  "defaultModel": "minimax/MiniMax-M3",
  "gatewaySyncState": "ready"
}
```

自动设置默认模型失败时，真实测试仍可标记为 `passed`，但响应必须包含 `defaultModelError`；前端要明确提示“连接测试成功，但默认模型设置失败”，不能显示为全部成功。

### 4.6 前端状态和错误处理

- 测试中：显示“测试中”，禁用测试/保存/删除按钮。
- 同步中：显示进度和轮询状态，禁止再次触发模型配置写入。
- 超时：保留后端操作结果查询入口，不直接假设失败。
- `401/403`：按新应用认证体系处理，不泄露配置内容。
- `409`：提示配置已被其它操作修改，刷新后重试。
- `422`：逐字段显示校验错误。
- `5xx`：显示 request ID 和可操作建议，不显示密钥、内部堆栈。
- 默认模型为空时，邮箱智能体和 OpenClaw 聊天入口应阻止进入聊天，但仍允许管理邮箱账号和模型配置。

---

## 5. 通道流程迁移

### 5.1 页面和按钮

#### 支持范围和默认列表

当前 A100 通道目录是后端固定白名单，页面默认且仅展示以下五种通道：

| channel id | 页面名称 | 主要绑定方式 |
|---|---|---|
| `feishu` | 飞书 / Lark | 扫码绑定，选择账号和飞书/Lark 区域 |
| `openclaw-weixin` | 微信 | 微信账号二维码登录 |
| `telegram` | Telegram | Bot Token 配置、多账号与配对批准 |
| `wecom` | 企业微信 | Bot ID + Secret 配置 |
| `whatsapp` | WhatsApp | WhatsApp 已关联设备二维码登录 |

新应用的默认列表、搜索结果和可执行通道操作必须受此白名单约束；不能把 OpenClaw 上游支持的其它 connector、插件元数据或遗留配置自动扩展为 A100 默认通道。遇到未知 channel id，后端应拒绝写操作，页面不应提供可操作卡片。若业务以后要支持第六种通道，应先单独确认范围。

#### 当前 A100 页面构成

当前界面是紧凑的“通道绑定”设置页，不是通用插件市场。页面包含：

- 页面标题和“刷新通道”按钮；刷新会重新拉取目录和各通道 live status。
- 搜索输入框和匹配数量；按通道本地化名称及 channel id 过滤，不更改服务端目录。
- 页面提示：其它 OpenClaw 通道需在 OpenClaw 管理，不在本页管理。
- 每个通道一行/一个设置项：本地化名称、channel id、说明、内置或已安装状态、启用/停用状态、绑定账号数及账号标识；企业微信还显示专有错误诊断。
- 依通道能力显示操作：安装（仅可安装插件）、启用/停用、配置、扫码绑定、登录绑定；没有能力的动作不显示。
- 全局 OpenClaw 操作进行中、Gateway 未就绪或该通道已有操作时，相关按钮禁用并显示忙碌/不可用状态，避免重复提交。
- 配置、扫码和登录采用模态弹窗；二维码/登录弹窗在请求期间展示 loading、进度、状态和错误。关闭时停止前端轮询；对仍在进行的登录会话先请求取消并处理结果。弹窗 backdrop 不应误触关闭正在进行的扫码流程。

页面加载时调用 `GET /api/v1/openclaw/channels` 获取固定目录，再按需调用各通道 `GET /api/v1/openclaw/channels/{channel}/status` 取实时状态；后端负责将 OpenClaw 原始状态归一化。刷新应重新获取两者，不允许只改本地按钮状态。

当前 A100 的实现对应关系（供迁移核对，不要求复制路径）：前端通道页为 `renderChannelSettings()`、`renderChannelSettingRow()`；前端目录/状态加载为 `loadOpenClawChannels()`、`refreshChannelStatus()`；扫码/登录弹窗和轮询为 `openChannelBinding()`、`pollChannelQRCode()`、`saveChannelBinding()` 及取消/关闭处理；Telegram 账号和 pairing 为 `renderTelegramAccountControl()`、`renderTelegramPairingRequests()`、`pollTelegramPairing()`。后端列表在 `channelsHandler`，通道分发和状态归一化在 `channelHandler`/`normalizeChannelStatusResponse`，编排器固定目录在 `channel_catalog.go`，插件和连接器实现集中在 `plugins.go` 及各 QR/login flow。迁移时应把这些职责拆到新应用的 ChannelService、Connector adapter 和页面 feature 中。

通用按钮：

- 刷新通道：重新获取通道目录和状态。
- 搜索通道：按本地化名称和 channel id 过滤，不改变后端数据。
- 启用/停用：调用 enabled API，成功后刷新状态。
- 测试连接：调用通道状态或消息测试，不伪造成功。
- 保存配置：提交账号/通道字段，成功后检查 live status。
- 删除账号绑定：二次确认后删除指定 account，不删除其它账号。
- 安装并复核：安装插件/连接器，完成后重新读取安装状态和运行状态。
- 卸载/停用：先确认影响，再执行卸载；正在运行时显示明确进度。

二维码/登录按钮：

- 登录/生成二维码。
- 刷新二维码：废弃旧 session 或复用仍有效 session，行为由后端返回。
- 取消二维码/登录。
- 重新连接。

Telegram 专有按钮：添加账号、返回已有账号、刷新配对请求、批准配对请求。

### 5.2 通道 API 清单

以下是当前路由形状示意，应用时所有 `{channel}` 均受上述五通道白名单校验；`login`/`qr` 不是每个通道都支持，按表后的逐通道流程开放能力。飞书当前接口提供 QR start/status，没有通用 QR cancel 路由；二维码刷新/过期按飞书 session 能力处理。微信和 WhatsApp 登录 session 提供 cancel。

```text
GET    /api/v1/openclaw/channels
GET    /api/v1/openclaw/channels/{channel}/status
POST   /api/v1/openclaw/channels/{channel}
POST   /api/v1/openclaw/channels/{channel}/enabled
POST   /api/v1/openclaw/channels/{channel}/install
POST   /api/v1/openclaw/channels/{channel}/uninstall
DELETE /api/v1/openclaw/channels/{channel}/accounts/{account}
POST   /api/v1/openclaw/channels/{channel}/message
POST   /api/v1/openclaw/channels/{channel}/login
GET    /api/v1/openclaw/channels/{channel}/login/{session}/status
POST   /api/v1/openclaw/channels/{channel}/login/{session}/cancel
POST   /api/v1/openclaw/channels/{channel}/qr/start
GET    /api/v1/openclaw/channels/{channel}/qr/{session}/status
GET    /api/v1/openclaw/channels/telegram/pairing
POST   /api/v1/openclaw/channels/telegram/pairing/approve
POST   /api/v1/openclaw/channels/telegram/reconnect
```

具体路径可按新应用路由规范调整，但不能把全部流程压缩成单一 `POST /channels/{channel}`。

### 5.3 统一状态模型

`GET /channels/{channel}/status` 应归一化为：

```json
{
  "channel": "telegram",
  "configured": true,
  "enabled": true,
  "running": true,
  "connected": true,
  "lastError": "",
  "queryState": "ready",
  "queryMessage": "已连接",
  "accounts": [
    {
      "id": "primary",
      "label": "主账号",
      "connected": true,
      "enabled": true,
      "lastError": ""
    }
  ],
  "lastInboundAt": "2026-10-22T10:20:00Z",
  "lastOutboundAt": "2026-10-22T10:21:00Z"
}
```

前端只根据该规范字段渲染；OpenClaw 原始字段在后端适配层转换，避免把供应商差异扩散到页面。

### 5.4 保存、启停、安装、卸载

#### 保存账号/配置

1. 前端做必填和格式校验。
2. 后端构造 `ChannelAccountRequest`，过滤未知字段并脱敏日志。
3. 获取 `WithChannelOperation("save-account", channel, ...)` 锁。
4. 调用 `AddChannelAccount` 或等价 adapter。
5. 等待通道状态变化，返回归一化 status。

#### 启用/停用

- 调用 `SetChannelEnabled`。
- 禁止前端仅修改本地开关。
- 停用成功后，状态必须反映 `enabled:false`；若连接器仍在退出，显示 `running:false` 前的过渡状态。

#### 安装/卸载

- 安装/卸载使用最长 5 分钟的后端超时。
- 安装完成必须复核插件存在、配置可读、Gateway 能加载。
- 卸载前确认是否存在账号；错误时不能删除用户配置作为“清理”。

### 5.5 登录和二维码状态机

状态建议：

```text
idle -> starting -> waiting_qr -> qr_ready -> scanning
     -> connected | failed | cancelled | expired
```

- 登录操作超时：2 分钟。
- 二维码会话超时：5 分钟。
- 前端按 1~2 秒轮询 status，遇到 `connected/failed/cancelled/expired` 停止轮询。
- 刷新二维码应取消或替换旧 session，避免两个会话同时生效。
- 取消按钮对支持 login cancel 的微信/WhatsApp 调用后端 cancel，前端等待确认后才关闭弹窗；飞书当前没有通用 QR cancel 路由，关闭时停止轮询并等待 session 过期或被新 session 替换。
- 页面离开时停止轮询；重新进入时先读取后端状态，不能创建隐形新会话。

### 5.6 Telegram 配对

- 配对列表必须结合 live channel status；通道未连接时不能误报“没有配对请求”。
- `GET /telegram/pairing` 返回请求 ID、用户标识、创建时间和过期时间，不返回 Bot token。
- 批准请求必须带 request ID 和一次性确认信息，后端再次检查请求仍存在且未过期。
- 重新连接使用专门 reconnect API，不通过删除并重建账号模拟。

### 5.7 五种通道逐项流程

以下步骤描述当前 A100 界面和后端的行为。新应用应逐通道实现适配器和页面状态，公共组件可复用，但不能把不同通道的凭据、扫码、超时或错误处理混为同一套假流程。

#### 5.7.1 飞书 / Lark（`feishu`）

1. 页面将其识别为内置通道；展示安装/运行状态、账号数和现有账号标识。用户点击“扫码绑定”后打开绑定弹窗。
2. 用户选择要绑定的账号标识（可添加多个账号）及飞书或 Lark 区域。后端据此创建 QR session，不要求用户在页面粘贴 app secret。
3. 页面调用 `POST /api/v1/openclaw/channels/feishu/qr/start`，展示返回的二维码，并按约 1-2 秒间隔轮询 `GET /api/v1/openclaw/channels/feishu/qr/{session}/status`。
4. 等待扫码、授权和连接器收尾。session 约 5 分钟过期；成功后后端写入 OpenClaw 对应账号配置、启动账号并核验 live status，页面刷新账号列表显示连接结果。
5. 用户刷新二维码时必须使旧 session 失效或由后端明确复用仍有效 session；关闭弹窗须停止前端轮询。当前飞书路由没有通用 QR cancel endpoint，因此关闭后由服务端 session 的过期/新 session 替换机制收敛；若新应用增加取消接口，必须保持幂等。成功、失败、取消（若适配器支持）、过期均停止轮询并给出可恢复操作。

#### 5.7.2 微信（`openclaw-weixin`）

1. 页面将微信作为 QR 登录通道；无需 Bot Token 或账号凭据表单。用户选择账号后点击登录/扫码绑定。
2. 调用 `POST /api/v1/openclaw/channels/openclaw-weixin/login` 创建 login session，展示 QR 并轮询 `GET /api/v1/openclaw/channels/openclaw-weixin/login/{session}/status`。
3. 用户在微信端扫码确认；后端完成授权数据写入、启动连接器并检查 live status，页面显示绑定成功及账号状态。
4. 关闭弹窗时，如果 session 仍为 `pending`、`connecting` 或 `finalizing`，调用对应 `.../login/{session}/cancel`；不能只隐藏弹窗而让前端遗留轮询。
5. 已有账号时，打开弹窗不自动替换绑定；只有用户明确选择重新绑定目标账号时才重建该账号会话。其它账号配置必须保持不变。

#### 5.7.3 Telegram（`telegram`）

1. 用户添加账号时填写 Bot Token（通常从 BotFather 获取）和账号标识。保存请求为 `POST /api/v1/openclaw/channels/telegram`；密钥写入后端 secret/config，不回显。
2. 保存后后端启动或检查 long polling。前端区分“已连接”和“配置已保存、后台仍在连接”；不得把保存成功直接当作连接成功。若已有账号，默认进入已保存账号管理，不应无故要求重新输入 Token。
3. 支持新增账号、切换/返回已有账号和显式重新连接。重新连接调用 `POST /api/v1/openclaw/channels/telegram/reconnect`，不要靠删除账号再添加来代替。
4. 用户需在 Telegram 中向 Bot 发送 `/start` 或私聊以触发 pairing。前端按当前账号调用 `GET /api/v1/openclaw/channels/telegram/pairing?account={account}`，显示请求的用户标识和配对码；批准时调用 `POST /api/v1/openclaw/channels/telegram/pairing/approve`。
5. 配对页先检查 live channel status。通道未连接或 pairing 查询失败时显示“暂不可查询/连接异常”，不能误报“没有配对请求”。请求须校验未过期、未批准后才可批准；Bot Token 不得进入响应。
6. 当前页面配对监视有时限：最多约 3 分钟，初始约每 8 秒刷新，异常时降低到约每 15 秒；状态变化后及时更新请求列表并停止不必要轮询。

#### 5.7.4 企业微信（`wecom`）

1. 用户点击配置/绑定，在账号表单填写 Bot ID 与 Secret，并指定账号标识。页面密钥输入框不预填旧 Secret。
2. 调用 `POST /api/v1/openclaw/channels/wecom` 保存配置；后端脱敏日志并启动连接器认证，随后读取 live status。配置保存成功不必然代表已经连通。
3. 认证重试可能使后端请求最长等待约 300 秒。等待期间显示“配置已保存，仍在连接”，允许刷新状态；禁止用户因超时提示而重复提交同一 Secret。
4. 对无效凭据、duplicate connection、被其它实例挤下线/kicked 等情况，后端保留可诊断分类，页面给出可操作提示；不得原样展示敏感堆栈或 Secret。

#### 5.7.5 WhatsApp（`whatsapp`）

1. 页面根据目录状态显示内置/已安装/可安装；未安装时先执行安装并复核插件加载，不能直接启动 QR 登录。
2. 绑定通过 `POST /api/v1/openclaw/channels/whatsapp/login` 创建 login session，展示二维码，提示用户在手机 WhatsApp 的“已关联设备”中扫码，然后轮询 `GET /api/v1/openclaw/channels/whatsapp/login/{session}/status`。
3. 已存在账号时打开绑定界面不自动生成新 QR。用户可选择绑定新账号，或明确选择某个旧账号重新绑定；重新绑定前说明会退出并清理目标账号凭据，只影响所选账号。
4. 登录轮询最小间隔约 1 秒。用户在 pending/connecting 阶段关闭弹窗时，调用 `.../login/{session}/cancel` 并确认取消；已连接、失败、取消或过期后停止轮询。
5. 重新扫码生成 session 必须处理旧 session，防止同一账号并行登录造成状态竞态。登录成功后再读取通道状态确认账号已连通。

### 5.8 通道错误分类

| 类别 | 示例 | 前端动作 |
|---|---|---|
| 参数错误 | 缺少 token、格式错误 | 定位字段并允许修改 |
| 未安装 | plugin missing | 显示安装并复核 |
| 未连接 | waiting/login required | 显示登录或二维码 |
| 认证失败 | token invalid、WeCom kicked | 显示诊断和重新连接 |
| 并发冲突 | operation in progress | 显示当前操作，禁止重复提交 |
| 超时 | connector timeout | 保留查询状态入口，不立即删除配置 |
| Gateway 未就绪 | readiness failure | 提示稍后重试 |

---

## 6. 邮箱智能体迁移

### 6.1 邮箱应用入口

`GET /api/v1/apps` 返回应用列表，`GET /api/v1/apps/mail` 返回邮箱应用详情。邮箱卡片至少显示：账号数、启用账号数、最近同步/错误、是否存在可用默认模型。

当没有可用默认模型时：

- 允许打开邮箱账号管理。
- 阻止进入聊天，提示先配置并测试模型。
- 不要把“邮箱账号已配置”误显示为“智能体可用”。

### 6.2 邮箱账号页面和表单

账号列表按钮：新增、编辑、删除、测试、测试并保存、启用/停用。

字段：

```text
id, label, address, username, provider, protocol, mailbox,
imapHost, imapPort, imapSecurity,
smtpHost, smtpPort, smtpSecurity,
authMethod, password, authorizationCode, enabled
```

服务商预设至少支持：QQ、163、126、Sina、阿里企业邮箱、腾讯企业邮箱、网易企业邮箱、ChinaEmail、Gmail、Outlook/Microsoft 365、Exchange、Yahoo、iCloud、Zoho、Fastmail、Proton Mail Bridge、国内通用企业邮箱、国际通用邮箱、自定义邮箱。

按钮行为：

- **保存账号**：校验并写入账号元数据；凭据写入 secret store；保存后同步不含凭据的摘要。
- **测试并保存**：先测试 IMAP/SMTP，再保存；即使测试失败也保存，并返回 `testPassed:false` 与 `testError`，方便用户修正。
- **不测试仍保存**：明确二次确认后保存，不伪造测试成功。
- **测试**：要求已有安全凭据，执行实际连接。
- **凭据显示/隐藏**：仅改变当前输入框显示，不持久化明文。
- **编辑**：GET 不返回旧密码/授权码；空凭据字段表示保持原值。
- **删除**：二次确认，删除账号、OpenClaw 摘要、RAG 数据和 secret store 凭据。

### 6.3 邮箱 API 清单

```text
GET    /api/v1/mail-agent/providers
GET    /api/v1/mail-agent/accounts
POST   /api/v1/mail-agent/accounts
GET    /api/v1/mail-agent/accounts/{id}
PUT    /api/v1/mail-agent/accounts/{id}
POST   /api/v1/mail-agent/accounts/{id}
DELETE /api/v1/mail-agent/accounts/{id}
POST   /api/v1/mail-agent/accounts/{id}/secret
POST   /api/v1/mail-agent/accounts/{id}/test
POST   /api/v1/mail-agent/accounts/{id}/test-save
GET    /api/v1/mail-agent/accounts/{id}/activity
GET    /api/v1/mail-agent/history
POST   /api/v1/mail-agent/chat
GET    /api/v1/mail-agent/rag
POST   /api/v1/mail-agent/rag/sync
POST   /api/v1/mail-agent/rag/resume
POST   /api/v1/mail-agent/rag/pause
POST   /api/v1/mail-agent/rag/cleanup
POST   /api/v1/mail-agent/tool
POST   /api/v1/assistant/attachments
GET    /api/v1/email
PATCH  /api/v1/email
GET    /api/v1/email/diagnostics
POST   /api/v1/email/test
POST   /api/v1/email/send
```

新应用可以合并重复的 REST 路径，但必须保留上述语义和权限边界。

### 6.4 账号保存和校验

后端流程：

1. 生成或复用 account ID。
2. 规范化邮箱地址、用户名、provider、protocol、TLS 选项。
3. 校验字段长度：label ≤ 99，address/username ≤ 254，host ≤ 253，credential ≤ 4096。
4. 校验端口为 1~65535 整数。
5. 校验 IMAP/SMTP security 与 authMethod 组合。
6. 账号元数据写入 SQLite `mail_accounts`。
7. 密码/授权码写入独立 secret store，不进入账号表响应。
8. 向 OpenClaw 同步不含凭据的账号摘要。
9. 返回账号摘要、保存时间和测试结果。

`test-save` 的失败不应回滚账号保存；响应示例：

```json
{
  "ok": true,
  "account": {"id": "mail-1", "address": "user@example.com", "enabled": true},
  "testPassed": false,
  "testError": "IMAP 认证失败"
}
```

### 6.5 IMAP/SMTP 测试

- `/accounts/{id}/test` 不依赖 Gateway ready，可在 OpenClaw 不可用时执行。
- 测试必须使用安全存储的凭据，不能接受任意本机文件路径。
- IMAP 测试：建立 TLS/STARTTLS 连接、认证、选择 mailbox、执行最小查询后关闭。
- SMTP 测试：建立连接、认证、执行 NOOP 或受控握手；不应在“测试连接”按钮中发送真实邮件。
- 错误分为 DNS、网络、TLS、认证、邮箱目录、服务商限制，并给出可操作建议。

### 6.6 Mail Agent 聊天

固定编排标识：

```text
agentId    = mail_reader
sessionKey = a100-mail-reader
```

聊天前置条件：

- 存在可用默认模型，且最后测试状态为 `passed`。
- 如用户选择特定模型，该模型必须属于已配置且测试通过的模型。
- 至少有一个启用邮箱账号（若请求涉及邮件读取或发送）。

前端行为：

- 用户消息先本地显示，再调用 `/mail-agent/chat`。
- Enter 发送，Shift+Enter 换行；上方向键复用上一条用户消息。
- 发送中显示停止按钮；停止调用取消接口或中止请求并刷新会话状态。
- 支持图片/文件附件上传、列表预览、删除。
- 支持联网查询开关；该开关作为明确字段传给后端。
- 快捷提问：查看未读邮件、搜索并总结邮件、写邮件并发送。
- 进入页面先调用 `/mail-agent/history`，历史加载失败不应清空本地草稿。

聊天请求建议：

```json
{
  "agentId": "mail_reader",
  "sessionKey": "a100-mail-reader",
  "message": "查看今天未读邮件并总结",
  "model": "minimax/MiniMax-M3",
  "webSearch": false,
  "attachmentIds": []
}
```

密码、授权码等自然语言输入必须通过 `redactMailChatMessage` 脱敏；聊天不能直接接收或输出凭据。若识别到邮箱设置意图，返回：

```json
{
  "status": "account_setup",
  "accountSetup": {
    "address": "user@example.com",
    "provider": "自定义邮箱",
    "imapHost": "imap.example.com",
    "smtpHost": "smtp.example.com"
  }
}
```

前端据此打开账号表单，让用户在安全字段中填写密码或授权码。

### 6.7 Mail Agent 固定工具接口

`POST /api/v1/mail-agent/tool` 只允许本机 OpenClaw Mail 插件调用：

- 配置 `STA100_MAIL_TOOL_TOKEN` 时，必须校验 `X-A100-Mail-Tool`。
- 未配置 token 时，仅允许 `127.0.0.1` 和 `::1`，并仍建议增加本地认证。
- action 白名单：`capabilities`、`accounts`、`unread`、`search`、`message`、`draft`、`send_confirmed`。
- 禁止执行任意 shell、任意 SQL、任意 IMAP 命令或任意本机路径。

逻辑邮箱目录：`inbox`、`sent`、`drafts`、`junk`、`trash`。通过 IMAP `LIST` 的 special-use 标记寻找 `\\Sent`、`\\Drafts`、`\\Junk`、`\\Trash`，不能硬编码英文或中文目录名。必须支持 IMAP modified UTF-7、中文文件夹名、`UNSEEN`/`ALL`、受控搜索、MIME/HTML/quoted-printable/base64 以及 GBK、GB18030、Big5 等内容解析。

### 6.8 发信两阶段确认

#### `draft`

1. 校验账号绑定、收件人、CC、主题、正文和附件。
2. 生成一次性 `confirmationToken`，有效期 10 分钟。
3. 返回收件人、CC、bodyPreview、附件摘要和 token 标识。
4. 不发送邮件。

#### `send_confirmed`

1. 校验 token 未过期、只使用一次。
2. 校验 token 绑定的账号、草稿 hash、收件人和附件没有改变。
3. 再次检查账号启用状态和凭据。
4. 通过 SMTP 发送。
5. 成功后删除 token，记录审计结果；失败时保留可诊断错误但不能复用已消费 token。

### 6.9 附件

- 只能引用当前邮箱聊天会话上传的 attachment ID，不能接受模型提供的任意本机路径。
- 最多 10 个附件；单个和总大小均不超过 25 MB（以产品最终限制为准，但前后端必须一致）。
- 存储在受控 attachments 目录，记录 SHA-256、大小、MIME、会话和创建者。
- 发送前重新校验文件仍存在且 SHA-256 未变化。
- 账号删除或会话过期时按生命周期清理，清理失败需进入后台重试队列。

### 6.10 RAG 和活动

- `/rag` 返回当前账号/全局索引状态、最近同步时间、错误和进度。
- `sync`、`resume`、`pause`、`cleanup` 均为异步操作，返回 operation ID 和状态查询方式。
- RAG 数据必须绑定 account ID；删除账号时删除对应 RAG 数据，不能污染其它账号。
- `/accounts/{id}/activity` 返回连接、同步、读取和发送活动摘要，不返回凭据和完整邮件正文（除非明确请求且有权限）。

### 6.11 SMTP 全局发件配置

`GET/PATCH /api/v1/email` 管理全局 SMTP 配置；`GET /diagnostics` 返回脱敏诊断；`POST /email/test` 只做连通性测试；`POST /email/send` 必须走权限、确认和审计流程。不要让全局 SMTP 配置覆盖账号级 SMTP，优先级必须在 API 文档中固定。

---

## 7. 存储、迁移和删除策略

### 7.1 数据表

当前应用使用 SQLite：

```sql
settings
mail_accounts
mail_rag_items
```

`settings` 中包含 `model_test_states`、`email` 等设置。新应用可采用其它数据库，但要保留：版本化迁移、事务、唯一约束、更新时间、软删除或可审计删除策略。

### 7.2 凭据存储

- 模型 API Key、邮箱 password/authorizationCode、通道 secret 分离存储。
- 默认凭据目录位于数据库路径旁的受控 `mail-agent` 等目录；新应用可改名。
- 文件权限至少 `0600`，目录权限按最小权限设置。
- GET、日志、错误、聊天历史、OpenClaw workspace 和备份中不得出现明文。
- 迁移或备份凭据必须使用新应用的密钥管理方案，禁止复制原文件后直接上线。

### 7.3 删除和恢复

- 删除模型：清理模型配置及必要的 provider 凭据，不影响其它 provider。
- 删除通道账号：只删除指定 account，保留通道插件和其它账号。
- 删除邮箱账号：事务删除账号元数据、OpenClaw 摘要、RAG 项、secret store 凭据；附件按生命周期清理。
- 所有删除操作需审计；用户取消确认时不产生副作用。

---

## 8. 前端状态机、加载和轮询规范

### 8.1 通用请求状态

每个模块至少区分：`idle`、`loading`、`saving`、`testing`、`syncing`、`success`、`error`、`cancelled`、`timeout`。按钮是否可点击由状态机决定，不能通过多个布尔变量拼接出非法状态。

### 8.2 刷新规范

- 刷新按钮统一显示和行为：点击后禁用并显示 loading，成功后更新时间，失败保留旧数据并显示错误。
- 不因自动轮询而反复闪烁页面；只有数据变化时更新必要区域。
- 页面销毁时取消定时器和 AbortController。
- 轮询上限和退避策略必须固定，并在超时后提供“继续查询”或“重试”。

### 8.3 防重复提交

- 以 operation ID 或幂等键防止重复保存、安装、删除、发信。
- 后端锁释放必须在成功、失败、panic/异常和超时路径执行。
- 前端重复点击只应复用正在进行的请求，不创建第二个操作。

---

## 9. 安全要求

1. 采用新应用现有认证、授权、CSRF、CORS 和审计策略。
2. 所有参数做长度、格式、枚举和权限校验。
3. 凭据字段使用专门类型，避免进入通用日志、错误包装或 tracing span。
4. Mail Agent 工具固定 action 白名单；拒绝路径穿越、命令注入、任意 URL 抓取和任意文件读取。
5. 附件使用服务端生成 ID；模型只能引用 ID，不能提交路径。
6. 发信必须确认后发送，确认 token 一次性且过期。
7. 通道二维码、Telegram pairing 和模型测试响应不得包含 token、API Key、密码。
8. 错误信息对用户可理解，对日志保留 request ID；内部堆栈只写受保护日志。
9. 记录配置变更、测试、启停、登录、删除和发信审计事件。
10. 对 IMAP/SMTP、Gateway、插件安装设置连接和响应超时，避免资源耗尽。

---

## 10. 新应用的文件级迁移建议

以下是功能索引，不是要求新应用照搬目录名：

| 当前文件/模块 | 迁移内容 | 新应用建议 |
|---|---|---|
| `assets/app.js` | 页面渲染、按钮、弹窗、轮询 | 拆成 model/channel/mail 三个 feature 模块 |
| `model_native_flow.go` | 模型保存、测试、默认模型 | 放入独立 ModelService + OpenClaw adapter |
| `main.go` | 通道路由和状态归一化 | 拆成 ChannelService、Connector adapters、HTTP handlers |
| `mail_agent.go` | 账号、聊天、工具、RAG | 拆成 MailAccountService、MailAgentService、ToolGateway |
| `email_delivery.go` | SMTP 测试和发送 | 与账号级 SMTP 明确边界，统一审计 |
| `attachments.go` | 上传、校验、生命周期 | 接入新应用文件存储抽象 |
| `app_store.go` | SQLite 表和设置 | 转换为新应用迁移框架，不直接复制数据库文件 |
| `openclaw-orchestrator/...` | Gateway/plugin/channel/model 操作 | 通过接口适配，不让页面依赖编排器内部结构 |

不能直接复制：绝对路径、旧应用 session key、旧应用 secret 文件、硬编码 localhost 信任、旧应用路由中间件和数据库文件。

---

## 11. 分阶段实施计划

### 阶段 A：契约和隔离

- 确认新应用认证、数据库、secret store、后台任务和 OpenClaw 连接方式。
- 创建 feature flag、路由前缀、迁移表和审计事件。
- 先编写 API schema、错误码和状态枚举测试。

### 阶段 B：模型

- 实现 catalog、保存、测试、默认模型自动选择和 Gateway 同步。
- 用 mock OpenClaw 验证并发、超时和失败回滚。
- 页面只接入快照 API，再接真实 Gateway。

### 阶段 C：通道

- 先接入列表/状态/启停，再接保存和安装卸载。
- 最后接登录、QR、Telegram pairing 和供应商特殊错误。
- 每种通道使用适配器，避免通道分支污染通用页面。

### 阶段 D：邮箱账号和 SMTP/IMAP

- 先完成凭据隔离、账号 CRUD 和测试。
- 再接 Mail Agent 工具和两阶段发信。
- 通过沙箱邮箱验证附件和目录解析。

### 阶段 E：聊天、RAG 和发布

- 接入历史、停止请求、快捷提问、RAG 状态。
- 开启审计、指标、错误告警和 feature flag 灰度。
- 验收通过后再移除旧入口或切换导航。

---

## 12. API 验收示例

### 12.1 模型首个默认模型

1. 新建一个没有默认模型的空环境。
2. 保存 `provider/model-a` 及凭据。
3. 点击测试，后端使用已保存凭据进行真实调用。
4. 断言测试成功、`defaultModelSet:true`、默认模型为 `provider/model-a`。
5. 再测试 `provider/model-b`，断言不会覆盖已有默认模型，除非用户显式点击“设为默认”。

### 12.2 模型临时测试

1. 表单输入未保存模型和临时 API Key。
2. 点击测试。
3. 断言测试成功但 `configuredModels`、默认模型和凭据配置均不改变。

### 12.3 通道 QR

1. 启动 QR session，得到 session ID。
2. 轮询直到 `qr_ready`，页面显示二维码。
3. 点击刷新或取消，断言旧 session 不再继续改变账号状态。
4. 登录成功后停止轮询并显示 connected。
5. 超时后显示 expired，可重新生成。

### 12.4 邮箱测试并保存

1. 填写账号和错误密码，点击“测试并保存”。
2. 断言账号已保存、`testPassed:false`，密码不会出现在响应和日志。
3. 修改凭据后点击测试，断言 IMAP/SMTP 成功。

### 12.5 邮箱发信确认

1. Chat 请求写邮件，工具返回 draft 和一次性 token。
2. 前端展示收件人、主题、正文预览和附件。
3. 修改收件人后使用旧 token，断言发送被拒绝。
4. 使用原始草稿确认发送，断言邮件发送成功且 token 失效。

---

## 13. 验收测试矩阵

### 模型

- [ ] provider/model 格式和 provider 前缀校验。
- [ ] API Key 不回显、不进日志。
- [ ] 添加/保存、测试、设为默认、删除及删除最后一个模型时的 provider 凭据清理；界面和 API 均无模型编辑动作。
- [ ] catalogVersion 与固定 Provider/model catalog 来源可追溯；运行时状态与固定目录分离。
- [ ] 不在固定目录的本地已配置模型仍展示，不被静默丢弃。
- [ ] 临时测试不改配置。
- [ ] 首个已保存模型测试成功自动设默认。
- [ ] 默认模型已存在时测试不覆盖。
- [ ] 测试失败记录状态和时间。
- [ ] Gateway 同步 pending/syncing/ready/error 均可显示。
- [ ] 并发写入不会覆盖新配置。

### 通道

- [ ] 默认列表严格只有 `feishu`、`openclaw-weixin`、`telegram`、`wecom`、`whatsapp`；未知通道不可搜索展示或执行写操作。
- [ ] 列表、搜索、刷新、状态归一化及当前 A100 的名称、状态、账号数、错误提示、能力按钮。
- [ ] 保存、启停、删除账号只影响目标账号。
- [ ] 安装、复核、卸载超时和错误可恢复。
- [ ] 飞书/Lark QR 区域与账号选择、轮询、过期和刷新行为。
- [ ] 微信 QR 登录、关闭弹窗取消和已有账号重新绑定保护。
- [ ] Telegram Token 保存后检查 long polling、多账号切换、pairing 查询与批准、重新连接。
- [ ] 企业微信 Bot ID/Secret 保存、长认证等待和 duplicate/kicked 诊断。
- [ ] WhatsApp 安装复核、已关联设备 QR、新账号/明确重新绑定、登录取消。
- [ ] Telegram pairing 在通道未连接时不误报。
- [ ] WeCom duplicate/kicked 错误可理解。
- [ ] 重复点击不会产生重复操作。

### 邮箱

- [ ] 账号 CRUD 和字段长度/端口校验。
- [ ] password/authorizationCode 与元数据分离。
- [ ] 测试、测试并保存、失败仍保存。
- [ ] IMAP special-use 目录和中文目录。
- [ ] 未读、搜索、读取、RAG 按账号隔离。
- [ ] 聊天无默认模型时被阻止；有默认模型时正常。
- [ ] 附件大小、数量、hash 和会话绑定。
- [ ] draft/send_confirmed 两阶段发信和 token 失效。
- [ ] 工具 action 白名单和本机认证。
- [ ] SMTP 测试不发送真实邮件。

### 回归

- [ ] 新应用其它模块路由和页面无变化。
- [ ] 数据库迁移可重复执行、可回滚或有备份恢复方案。
- [ ] feature flag 关闭后三个模块不影响主应用启动。
- [ ] 认证、权限、审计、监控和错误页面通过原有回归测试。

---

## 14. 给新应用 AI 的实施提示词

> 你正在把一个已有应用的模型、OpenClaw 通道和邮箱智能体能力迁移到新应用。请先阅读本文件，建立独立的 service、adapter、HTTP handler、数据库迁移和前端 feature 模块。不要直接覆盖新应用已有路由、组件、数据库表或配置。先输出影响分析和文件变更计划，等待人工确认后再写代码。
>
> 必须保持：
>
> 1. 模型真实测试语义：未保存模型的临时测试不改变配置；已保存模型使用已保存凭据、当前无默认模型且测试成功时自动设为默认。
> 2. 模型凭据、邮箱凭据和通道密钥永不回显或写入日志。
> 3. 通道必须覆盖状态、启停、保存、删除、安装卸载、登录、二维码、取消、Telegram pairing 和供应商错误诊断。
> 4. 邮箱必须覆盖账号 CRUD、测试并保存、IMAP/SMTP、Mail Agent 聊天、历史、停止、附件、RAG、固定工具白名单和两阶段发信确认。
> 5. 所有异步流程有 operation ID、超时、取消、轮询和可恢复错误。
> 6. 所有写操作遵守新应用的认证、维护门禁、并发锁和审计规则。
>
> 实施顺序：先 API schema 和契约测试，再后端 mock 测试，再页面接入，最后接真实 OpenClaw/邮箱服务。每次提交列出新增/修改文件、数据库迁移、风险、回滚方式和回归测试结果。

---

## 15. 当前源码索引（用于核对，不要求照搬路径）

- API 分发：`sta100-web/app_api.go`、`sta100-web/main.go`
- 前端：`sta100-web/assets/app.js`
- 模型：`sta100-web/model_native_flow.go`、`sta100-web/retained_api.go`
- 邮箱智能体：`sta100-web/mail_agent.go`
- SMTP/邮件投递：`sta100-web/email_delivery.go`
- 附件：`sta100-web/attachments.go`
- 数据存储：`sta100-web/app_store.go`
- OpenClaw 模型编排：`openclaw-orchestrator/orchestrator/model_config_native.go`
- OpenClaw 服务/操作锁：`openclaw-orchestrator/orchestrator/service.go`、`gateway_operation.go`
- 通道插件和运行时：`openclaw-orchestrator/orchestrator/plugins.go`、`channel_runtime.go`

源码索引仅用于定位行为和编写契约测试；新应用应按自己的模块边界实现，不应复制旧应用的绝对路径、文件名或内部耦合。

---

## 16. 待确认事项

在新应用开始写代码前，请确认：

1. 新应用使用何种认证和权限角色，哪些角色可以管理模型、通道和邮箱账号？
2. 新应用是否已有 OpenClaw Gateway/编排器客户端，还是需要新增 adapter？
3. 新应用的数据库和 secret store 方案是什么？
4. 邮件附件大小、RAG 保留周期和审计保留周期是否沿用本文默认值？
5. 模型、通道和邮箱是否需要 feature flag 分阶段上线？
6. 是否需要保留旧应用已有配置的导入功能？若需要，必须另写一次性导入方案，不能把旧数据库文件直接复制。

确认以上事项后，再按阶段计划实施。当前文档本身不会修改业务代码，也不会删除旧文档或历史配置。
