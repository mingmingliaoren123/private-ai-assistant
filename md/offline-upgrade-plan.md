# A100 离线升级方案

## 1. 目标

升级模块支持导入 A100 官方离线升级包，由升级包中的签名策略决定是否替换 OpenClaw 程序。无论采用哪种策略，升级都必须保留现有模型、通道、邮箱、凭据、会话、记忆、工作空间和 A100 业务配置。

本方案区分两类内容：

- **程序**：A100 可执行文件、OpenClaw 程序、依赖和随包通道插件，可以按升级策略替换。
- **用户状态**：A100 SQLite、OpenClaw 配置、认证、通道绑定、会话、记忆、邮箱账户和工作空间，升级包永远不能直接覆盖。

“覆盖 OpenClaw”仅表示替换 OpenClaw 程序和配套运行文件，不表示清空或覆盖 OpenClaw 用户配置。

### 1.1 统一版本来源

项目根目录维护唯一版本文件 `version`，初始内容为 `1.0.0`。该文件是 A100 发布版本的唯一来源：

- `scripts/deploy-local-release.sh` 编译 `sta100-web` 时从该文件写入应用版本；不接受环境变量覆盖版本。
- `package-deb.sh`、`package-release.sh`、`package-zip.sh` 和客户打包入口生成的包名均从该文件读取版本。
- 离线升级包的 `manifest.appVersion` 必须等于构建时读取的 `version` 值；打包器发现两者不一致时必须失败。
- `releaseSequence` 仍与产品版本分离，负责单调递增、防重复导入和反降级；修改 `version` 不自动改变 `releaseSequence`。

版本文件只允许单行语义版本，例如 `1.0.0` 或 `1.0.1-rc.1`。发布前先更新 `version`，再执行构建与签名；不得手工修改生成包名或清单中的版本字段。

## 2. 当前项目约束

当前升级页面和 `/api/v1/system/upgrade/import` 路由已经存在，但后端仍是占位实现。现有打包与部署路径不能直接用于离线升级：

- `scripts/deploy-local-release.sh` 默认是全新部署，会清理发布目录。
- `scripts/package-zip.sh` 包含 A100、OpenClaw 和通道插件的完整发布内容，没有升级策略、签名、迁移和回滚协议。
- A100 前端、业务接口和 OpenClaw 编排逻辑均编译在 `bin/sta100-web` 中，应用升级可以先以替换该二进制为主。
- OpenClaw 兼容判断必须读取安装目录中的 `openclaw/package.json`，不能依赖说明文档或页面文字。
- 当前 `scripts/sta100.sh stop` 在便携部署中还会停止 Gateway，应用单独升级不能直接调用该命令。
- 当前 `sta100-web` 普通启动会执行模型配置修复并写入邮箱上下文；这不是只读操作，不能被用作升级验收进程。
- Gateway 既可能由便携发布目录中的监督进程管理，也可能由 `sta100-openclaw-gateway.service` 管理；升级助手必须先识别实际所有者，不能假设某一种启动方式。
- 当前实际主工作空间是 `data/openclaw-home/.openclaw/workspace-sta100/`。`openclaw/workspace/` 仅是发布目录的模板/兼容目录，不是唯一的用户工作空间。
- 随包通道插件的可运行副本会被启动初始化逻辑物化到 `data/openclaw-state/extensions/`；该目录同时包含受管插件、用户插件和插件运行数据，不能整体以“程序目录”覆盖。

因此需要新增独立的离线升级打包器、校验器和事务执行流程，不能把“导入升级包”实现成解压覆盖发布目录。

### 2.1 支持的安装边界

第一版只支持两类已识别安装：Debian 安装目录 `/opt/a100-private-ai-assistant`，以及由官方便携发布脚本生成、包含 `scripts/sta100.sh` 的发布目录。源码检出目录、任意复制目录、被软链接重定向的程序目录和状态目录不支持原地升级，必须拒绝并提示使用官方安装包重新安装。

升级开始前由 Helper 解析当前启动环境，得到唯一的“安装描述”：程序根目录、Web 地址、Gateway 端口、Gateway 所有者、服务用户、`STA100_DB_PATH`、`OPENCLAW_HOME`、`OPENCLAW_STATE_DIR`、`OPENCLAW_CONFIG_PATH`、品牌文件与邮箱密钥目录。所有可变路径必须位于受支持安装根目录或安装专用状态根目录内；发现未声明的外部绝对路径、路径逃逸或所有者不一致时，拒绝升级而非猜测保留范围。

## 3. OpenClaw 升级策略

升级包清单必须包含 `openclawPolicy.action`，只允许以下两个值：

| 策略 | 含义 | OpenClaw Gateway | 适用场景 |
| --- | --- | --- | --- |
| `preserve` | 只升级 A100 应用，不替换任何 OpenClaw 程序文件 | 保持运行 | 普通页面、业务接口、模型目录和交互优化 |
| `replace-runtime` | 升级 A100，同时替换经过验证的 OpenClaw 程序、依赖和通道插件 | 需要停止并重新启动 | OpenClaw 缺陷修复、版本升级、运行文件整体修复 |

不使用 `overwriteOpenClaw: true/false` 之类的布尔值，避免后续增加策略时产生歧义。策略字段必须存在并经过签名；字段缺失、值未知或被修改时直接拒绝升级，不能自行推断。

### 3.1 `preserve`

- 升级包中禁止出现 OpenClaw 运行载荷。
- 不修改 `openclaw/`、`preinstalled-channel-plugins/` 和 OpenClaw 相关启动脚本。
- 不停止、不重启 Gateway；微信、WhatsApp、Telegram、飞书等已建立的连接继续运行。
- 升级保护只拒绝经 A100 Web 发起的新写操作、扫码绑定、Gateway 控制和智能体任务；不会暂停 Gateway 已建立通道接收的外部消息。这样企业微信等通道持续收发不受应用二进制替换影响。
- 新 Web 的验收必须使用只读 `--upgrade-validate` 模式：禁止模型配置修复、邮箱上下文写入、插件注册表刷新、状态初始化和任何 OpenClaw 配置写入。普通启动路径中的启动期写入必须在实现前拆分并受此模式约束。
- `preserve` 投产的前置条件是：普通 Web 启动同样不得对已存在的 OpenClaw 配置、插件注册表或工作空间产生隐式修复写入。现有模型修复和邮箱上下文同步必须改为显式、可审计的维护操作，或证明为不改变既有状态的只读检查；否则不得发布 `preserve` 升级包。
- 清单必须声明新 A100 应用支持的 OpenClaw 版本。当前应精确要求 `2026.6.8`。
- 如果本机 OpenClaw 版本不在兼容范围内，则拒绝安装 A100 应用升级，避免新应用调用不兼容接口。

### 3.2 `replace-runtime`

- 升级包必须包含经过签名和完整性校验的 OpenClaw 运行载荷。
- 明确声明允许的源版本和目标版本；只允许经过测试的升级路径。
- 目标版本可以与当前版本相同，用于修复程序文件损坏；也可以是经过验证的新版本。
- 替换 OpenClaw 主程序、依赖和随包通道插件，保证这些组件版本匹配。
- 安装包和升级包都不再携带 OpenClaw 一键还原归档；故障修复通过签名的 `replace-runtime` 事务完成。
- 不从升级包写入任何 OpenClaw 用户配置、认证、会话、记忆或工作空间。
- 替换前停止 Gateway，并对可变状态做一致性快照；升级成功后使用原状态启动目标版本。
- 如果目标版本迁移状态后启动失败，恢复旧程序和升级前状态快照，再启动原版本。

## 4. 升级包格式

新增专用脚本，例如：

```bash
./scripts/package-offline-upgrade.sh \
  --profile anfu \
  --arch arm64 \
  --openclaw-action preserve
```

需要覆盖 OpenClaw 时：

```bash
./scripts/package-offline-upgrade.sh \
  --profile anfu \
  --arch arm64 \
  --openclaw-action replace-runtime \
  --openclaw-target 2026.6.8
```

建议使用以下结构：

```text
a100-offline-upgrade.zip
├── manifest.json
├── manifest.sig
├── checksums.sha256
└── payload/
    ├── app/
    │   └── sta100-web
    └── openclaw/
        ├── runtime.tar.zst
        ├── runtime-layout.json
        └── runtime.sha256
```

`payload/openclaw/` 仅允许出现在 `replace-runtime` 包中。第一版应用载荷只包含 `sta100-web`，因为页面资源和编排逻辑已经嵌入该二进制；客户 Logo、品牌信息、桌面图标、启动脚本和 Helper 继续使用本机现有文件。第一版离线升级不更新这些文件；它们的变更只能随新的完整安装包或已升级的 Helper/包格式一并交付，不能借由未声明文件覆盖。

清单示例：

```json
{
  "packageType": "a100-offline-upgrade",
  "formatVersion": 1,
  "appVersion": "1.0.0",
  "releaseSequence": 2026100901,
  "architecture": "arm64",
  "customerProfile": "anfu",
  "minimumUpgradeEngine": 1,
  "signingKeyId": "a100-release-2026-01",
  "runtimeRequirements": {
    "node": ">=22.19.0 <25",
    "platform": "linux"
  },
  "database": {
    "fromSchemas": [1],
    "targetSchema": 1
  },
  "openclawPolicy": {
    "action": "preserve",
    "compatibleCurrentVersions": ["2026.6.8"],
    "targetVersion": "2026.6.8",
    "preserveState": true
  },
  "files": [
    {
      "path": "payload/app/sta100-web",
      "sha256": "...",
      "size": 12345678,
      "mode": "0755"
    }
  ]
}
```

`preserveState` 必须为 `true`。该值用于明确包的安全契约，不允许通过打包参数设为 `false`。是否替换 OpenClaw 只由 `action` 决定。

`appVersion` 必须由项目根目录 `version` 文件读取，升级包必须另有单调递增且签名保护的 `releaseSequence`，用于识别新旧包、重复导入和降级操作。

### 4.1 签名、密钥与组件契约

- 打包器以规范 JSON 生成 `manifest.json`，`manifest.sig` 使用 Ed25519 对该文件原样存储的 UTF-8 字节签名；安装端不得重新序列化后验签。清单中的 `files` 必须完整列出包内每个普通文件，包含路径、大小、SHA-256 与权限。
- `signingKeyId` 必须命中 Helper 内置的受信任公钥集合。公钥轮换包必须由已受信任旧密钥签名，并只允许新增下一把公钥或撤销已过期密钥；未知、撤销或缺失密钥直接拒绝。
- Web 上传阶段与 Helper 安装阶段均须独立验签、校验归档结构与摘要。Web 的校验结果不能成为 Helper 信任上传文件的依据。
- `runtimeRequirements` 至少约束 Linux、Node.js 主次版本、架构以及 `replace-runtime` 所需的原生模块 ABI。系统 Node.js、文件系统或运行用户不满足要求时，在停机前失败。
- 包格式采用严格白名单。`preserve` 仅允许 `payload/app/sta100-web`；`replace-runtime` 仅允许声明的应用二进制和 OpenClaw 归档/布局/摘要。未知顶层文件、未声明文件、特殊文件、硬链接及不在布局清单中的符号链接全部拒绝。

## 5. 不能被升级包覆盖的内容

两种策略都必须保留：

| 路径或数据 | 内容 |
| --- | --- |
| `data/sta100.db*` | A100 设置、邮箱账户、模型测试状态及 WAL/SHM 文件 |
| `data/mail-agent/secrets.json` | 邮箱密码与授权码；必须以 `0600` 权限保留、备份和回滚，且不得写入状态接口或日志 |
| `data/openclaw-state/` | OpenClaw 配置、认证、通道、Agent、会话、记忆、状态数据库、插件配置和受管插件副本 |
| `data/openclaw-home/`，特别是 `data/openclaw-home/.openclaw/workspace-sta100/` | 实际主 Agent 工作空间、上下文和邮箱说明文件 |
| 用户显式配置且通过安装描述校验的其他 `workspace-*` | 其他 Agent 工作空间；未识别的外部工作空间拒绝升级 |
| `openclaw/workspace/` | 发布目录模板/兼容目录；不作为用户工作空间来源，也不能由升级包覆盖 |
| `logs/` | 应用和 Gateway 日志 |
| `.run/` 中非升级事务文件 | 当前进程与运行控制信息 |
| `assets/branding.json` 和客户 Logo | 安富华、华富等客户定制信息 |
| `/var/lib/a100-private-ai-assistant/` | 安装用户和服务归属信息 |

`replace-runtime` 包中的 OpenClaw 归档不得包含工作空间、`data/`、日志或任何用户状态。受管通道插件由发布目录 `preinstalled-channel-plugins/` 的签名载荷更新，启动时再按指纹物化到状态目录；用户自行安装的插件及其配置必须原样保留。回滚时恢复旧受管插件和完整状态快照，不能用包内模板或默认配置覆盖。

### 5.1 事务根目录与反降级状态

升级事务不能存入将被数据库快照或应用回滚恢复的 `data/`。Deb 安装使用 `/var/lib/a100-private-ai-assistant/upgrades/`；便携发布使用 `<release-root>/upgrade-state/`，两者均包含：受控暂存包、已展开的只读校验区、`transactions/<id>.json`、锁、不可回滚的 `accepted-sequences.json` 和脱敏历史记录。

事务状态文件采用临时文件写入、`fsync`、同目录原子重命名和目录 `fsync`。锁记录 Helper PID、进程启动时间和事务 ID；进程已不存在或启动时间不匹配时才能回收锁。`accepted-sequences.json` 只在事务成功提交后推进，回滚数据库或程序不得回退该序号，防止旧包在回滚后再次安装。

## 6. 导入与校验

导入阶段只校验和暂存，不停止服务：

1. 使用流式上传和流式 SHA-256，不把整个包读入内存。
2. 限制包总大小、文件数量、单文件大小和解压后总体积。
3. 拒绝绝对路径、`..`、设备文件、未声明软链接、重复文件和压缩炸弹。
4. 使用内置公钥按 `signingKeyId` 校验 Ed25519 签名，再校验所有文件摘要、大小、权限和白名单布局。
5. 校验 `packageType`、格式版本、升级引擎版本、架构和客户类型。
6. 校验 `releaseSequence`，默认拒绝降级；相同序号只允许显式执行修复重装。
7. 从本机 `openclaw/package.json` 读取真实版本，校验源版本和兼容范围。
8. `preserve` 包只允许应用载荷；发现任何 OpenClaw 文件立即拒绝。
9. `replace-runtime` 包必须包含完整匹配的 OpenClaw 载荷、布局清单和随包通道插件，不包含一键还原归档。
10. 校验可用空间。`preserve` 至少满足暂存、新旧应用、事务文件和 SQLite 快照；`replace-runtime` 还要满足展开后的新运行时、完整状态快照、旧运行时和回滚保留空间。空间计算必须按实际文件系统可用空间和保守展开大小进行。
11. 在隔离环境运行新应用的只读预检，确认架构、清单、数据库兼容性和 OpenClaw API 兼容性，不执行配置修复、邮箱上下文同步、状态初始化或数据迁移。
12. 对上传、确认、取消和查看详细事务记录施加独立管理员授权。当前通用写请求头不是升级授权机制；Deb 通过 PolicyKit，便携版只允许本机浏览器发起并在 Helper 再次确认安装目录所有者。
13. 对未确认包设置容量配额和过期时间；取消、失败或过期事务只清理其受控暂存区，保留脱敏结果摘要。清理不得删除已提交事务的反降级序号或审计记录。

升级包不能携带并执行任意 Shell 迁移脚本。数据库和状态迁移必须由已安装、受信任的升级引擎按清单版本执行预先编译的迁移代码。

## 7. 安装事务

### 7.1 公共步骤

1. 获取跨进程全局升级锁，禁止两个升级事务并发执行；锁、事务状态和进度必须写入持久目录，不能只保存在 Web 进程内存。
2. 检查 Gateway 重启、扫码绑定、模型保存、邮箱保存、Agent 请求和其他冲突操作。存在未完成操作时不开始安装，明确显示冲突项并要求用户稍后重试，不自动中断或强杀用户任务。
3. 锁获取成功后立即进入“正在升级”保护状态：A100 发起的聊天、模型、通道绑定/扫码、Gateway 重启、邮箱与业务数据写入、Agent 任务和任何 OpenClaw 配置写入统一返回 HTTP 409 / `UPGRADE_IN_PROGRESS`。保护必须位于业务 API、OpenClaw API 和静态页面之外层，不能只复用现有 Gateway 就绪门；只保留升级状态、健康检查和确认安全的只读查询。
4. 前端在收到升级保护状态后显示常驻升级横幅与当前阶段，禁用所有会写入 A100 或 OpenClaw 的按钮；不能只禁用升级页面的按钮。浏览器刷新、关闭或重新连接后，必须能从持久状态恢复同一事务的提示。
5. 等待已接受的请求在限定时间内排空。排空失败时在尚未变更程序或状态前退出保护状态并报告失败。
6. 对 A100 SQLite 执行 checkpoint，并使用 SQLite Backup API 或 `VACUUM INTO` 创建一致性快照，不能直接复制正在写入的 WAL 文件。
7. 启动当前已安装且受信任的升级助手。安装在 `/opt` 时通过 PolicyKit 请求管理员授权；用户拥有的便携目录不需要提权。

### 7.2 独立升级助手

升级不能由正在运行的 `sta100-web` 进程覆盖自身。必须由独立的 `a100-upgrade-helper` 执行停止、替换、启动、验证和回滚：

- Helper 作为稳定、受信任的本机组件安装在待替换应用目录之外：Deb 使用 `/usr/libexec/a100-private-ai-assistant/a100-upgrade-helper`，便携发布使用 `<release-parent>/.a100-upgrade-helper/a100-upgrade-helper`。它有独立版本和 ABI。普通离线包不能覆盖 Helper，`minimumUpgradeEngine` 高于当前 Helper 时必须拒绝，并使用完整安装包或由已受信任旧 Helper 签名的 Helper 升级流程处理。
- Web 进程只负责上传、预检、确认、创建事务请求和展示状态；它将已校验的事务 ID 交给 Helper 后停止自身。
- Helper 只能按事务 ID 从受控暂存目录读取已签名包，不能接受浏览器传入的任意源路径、目标路径或 Shell 参数。
- Helper 负责写入 `verified`、`quiescing`、`backed_up`、`installing`、`starting`、`validating`、`committed`、`rolling_back`、`rolled_back` 或 `failed` 等持久阶段；每次阶段变更后执行 `fsync`。
- Helper 启动新版本的只读验收模式，验证健康检查、数据库可读性、客户配置、应用版本、Node.js 和 OpenClaw 策略后才提交。任何失败均在其进程内恢复旧程序及快照，再解除升级保护。
- Web 服务停止期间，Helper 在原 Web 地址上临时仅提供 `/api/v1/system/upgrade/status/<transaction-id>` 和 `/api/health`，不提供业务接口或静态文件；状态中不得含密钥、路径或完整配置。新 Web 服务启动后继续读取同一持久事务，不允许重复提交。
- Helper 根据实际 Gateway 所有者执行停启：systemd 托管时仅通过匹配本安装根目录的 unit 控制；便携模式时仅终止与本安装根目录、PID 与启动时间匹配的监督进程及子进程。端口被无关进程占用时失败并保持原版本。
- `a100-upgrade-helper recover --installation-id <id>` 是唯一的断电恢复入口。桌面启动器和匹配本安装的 systemd `ExecStartPre` 都必须在拉起 Web/Gateway 前调用它；Helper 仅根据已 `fsync` 的事务状态恢复旧版本或放行启动，绝不执行升级包内脚本。

### 7.3 `preserve` 安装

1. 只停止 `sta100-web`，不调用会停止 Gateway 的通用 `stop` 命令。
2. 保存当前 A100 二进制，通过同一文件系统内的临时文件、权限校验、`fsync` 和原子重命名安装新二进制。
3. 使用原环境变量、数据库路径和端口启动新应用的只读验收模式；不得调用当前普通启动中的配置修复或邮箱上下文写入。
4. 验证 `/api/health`、数据库读取、版本、客户配置和 OpenClaw 兼容性；验收通过并提交后，启动满足前述无隐式 OpenClaw 写入约束的正常服务。
5. 记录升级前后的 OpenClaw 版本，必须完全相同；不要求扫描和哈希整个 OpenClaw 目录，避免 ARM 上无意义的高开销。
6. 验收成功后提交事务；失败则恢复旧应用二进制和 A100 数据库快照。

此路径不重启 Gateway，通道连接不应中断。浏览器会短暂失去 A100 页面连接，恢复后自动刷新状态。

### 7.4 `replace-runtime` 安装

1. 完成公共备份后停止 `sta100-web`，停止 Gateway 监督进程和属于本次安装的 OpenClaw 子进程。
2. 确认进程退出、初始化锁释放且 Gateway 端口不再由本次安装占用。
3. 对 A100 SQLite、`data/mail-agent/`、`data/openclaw-state/`、`data/openclaw-home/` 及安装描述中确认的工作空间创建一致性快照。SQLite 必须先 checkpoint 并使用 Backup API 或 `VACUUM INTO`；其他可变状态优先使用 reflink，不能使用硬链接；不支持 reflink 时串行复制。
4. 将新 OpenClaw 运行时解压到同一文件系统的暂存目录，校验内容、权限、链接目标和目标版本。
5. 通过目录重命名保留旧运行时并切换新运行时；不移动或覆盖 `data/openclaw-home` 下的真实工作空间。
6. 替换与目标 OpenClaw 匹配的受管通道插件；不生成或安装 OpenClaw 一键还原归档，不删除用户自行安装的插件。
7. 使用原 OpenClaw 状态启动目标版本，等待 `/readyz`；ARM 环境最多等待 300 秒，不因为启动慢而重复重启。
8. Gateway 就绪后启动新 A100 应用，验证数据库、模型目录、通道读取、邮箱账户读取和版本组合。
9. 验收失败时停止新 Gateway，恢复事务开始时保留的旧运行时、旧插件和升级前状态快照，然后启动原版本。
10. 验收成功后提交事务，并按保留策略清理旧运行时和状态快照。

该路径会暂时中断聊天和通道连接，但不会要求用户重新配置模型、重新录入邮箱或重新绑定通道。OpenClaw 自身若对状态做不可逆迁移，必须依靠升级前快照完成回滚。

## 8. 数据迁移与回滚

新增 `schema_migrations` 表管理 A100 数据库版本。当前数据库仅在启动时创建固定表，因此在任何会改变 A100 表结构的包发布前，必须先交付此迁移框架、旧版本读取检查和回滚测试。迁移遵循以下规则：

- 优先使用新增表、字段和索引等向后兼容变更。
- 删除字段、重写凭据或大批量转换必须拆成独立版本，并具备明确回滚路径。
- 迁移只在所有文件校验、快照和停机步骤完成后执行。
- 新应用健康检查失败时，恢复旧二进制和升级前数据库快照。
- `replace-runtime` 失败时同时恢复 OpenClaw 程序和状态快照，不能用新状态强行启动旧版本。
- 回滚不读取升级包中的用户配置，也不把包内默认配置覆盖到本机。

升级历史保存到事务根目录的 `history.jsonl` 或独立 SQLite 表，记录包摘要、应用版本、内部序号、OpenClaw 策略、源/目标版本、架构、客户类型、开始和结束时间、结果及是否回滚。日志不得记录 API Key、邮箱密码、授权码、外部路径或完整配置内容。

断电恢复依赖持久化事务日志：原子切换前断电继续使用旧版本；切换后但尚未提交时，稳定 Helper 或启动器恢复旧版本，不能反复尝试未确认的新版本。启动器只读取事务根目录中的已 `fsync` 状态；它不运行升级包内脚本，也不根据猜测重试。

## 9. 页面流程和升级说明

用户选择升级包后，页面显示：

- A100 版本和内部发布序号。
- 架构和客户类型。
- OpenClaw 处理方式。
- 当前 OpenClaw 版本和包要求的目标版本。
- 是否需要停止 Gateway 及预计影响。
- 完整性、签名、兼容性和磁盘空间校验结果。

`preserve` 的确认文案建议为：

> 本次只升级 A100 应用，不替换或重启 OpenClaw。现有模型、通道、邮箱、凭据、会话和工作空间保持不变。升级期间 A100 页面会短暂断开。

`replace-runtime` 的确认文案建议为：

> 本次将把 OpenClaw 程序从 {currentVersion} 替换为 {targetVersion}，并同步替换匹配的通道插件。现有配置、凭据、会话、邮箱和工作空间将保留。聊天及通道连接会暂时中断，ARM 设备恢复可能需要数分钟；失败时由升级事务自动回滚。

页面必须显示持久、可恢复的进度，而非单一加载动画。每个事务至少展示阶段、阶段说明、开始时间、最近更新时间、是否允许取消、是否会中断 Gateway 和最终结果：

| 阶段 | 面向用户的提示 | 允许动作 |
| --- | --- | --- |
| `uploading` / `verifying` | 正在上传或校验升级包，尚未改变本机程序 | 取消上传 |
| `awaiting_confirmation` | 校验通过，等待确认；展示版本、架构、策略和影响 | 确认或取消 |
| `quiescing` | 系统正在升级，正在等待现有任务结束；新操作已暂停 | 仅查看状态 |
| `backed_up` / `installing` | 已完成备份，正在替换受控程序文件 | 仅查看状态 |
| `starting` / `validating` | 正在启动并验证新版本 | 仅查看状态 |
| `committed` | 升级成功，已恢复正常操作 | 返回页面 |
| `rolling_back` / `rolled_back` / `failed` | 升级未完成，正在或已恢复原版本；展示可操作错误摘要 | 查看详情、重试 |

状态接口必须在 Web 服务重启前后保持可查询；浏览器断开时自动轮询升级状态，不能再次提交同一个事务。升级页面只能显示本机实际检测到的架构，不能把 ARM64 写死。进度更新须节流，且不得在状态或日志中包含 API Key、邮箱密码、授权码、外部路径和完整 OpenClaw 配置。

## 10. 并发、权限和 ARM 场景

- 校验可以在 Gateway 运行时执行；确认安装后必须持有全局升级锁，直至提交或回滚完成。
- 升级保护不仅覆盖应用写接口，也覆盖所有由 A100 发起的 OpenClaw 操作和智能体请求；统一返回 HTTP 409 / `UPGRADE_IN_PROGRESS`，页面显示“系统正在升级”。GET 查询仅在不会触发 OpenClaw 写入、任务派发或状态修复时可用。
- `preserve` 不重启 Gateway；已建立的外部通道继续由 Gateway 处理，但本地 A100 写入入口保持互斥。`replace-runtime` 停止 Gateway 后才允许替换运行时。
- `replace-runtime` 必须与 OpenClaw 重启、扫码绑定和配置修改互斥。
- `memory-core` 由应用初始化策略保持启用，页面不提供关闭入口；两种升级策略验收时都必须确认该插件仍为启用状态。
- ARM 上所有摘要、解压、复制和快照都串行执行，限制批量和内存缓冲，不并行扫描数百 MB 的 OpenClaw 依赖树。
- 进度写入进行节流，避免频繁刷新 SQLite 或磁盘。
- 低空间、只读文件系统、权限不足、进程无法退出和端口被其他程序占用时，在改变当前程序前失败。
- `/opt/a100-private-ai-assistant` 使用 PolicyKit 获取管理员授权；升级助手只接受已经通过签名校验的暂存事务 ID，不接受任意源路径或目标路径。
- 便携发布仅支持安装目录所有者从本机浏览器升级；以 root、不同用户或网络远程浏览器请求的升级操作必须拒绝。普通只读访问策略不因此改变。

## 11. 打包与发布规则

- 安富华和华富继续使用 `config/customer-profiles.json`；升级包必须绑定对应 `customerProfile`，不同客户之间默认禁止交叉安装。
- AMD64 和 ARM64 分别打包，禁止依赖安装时动态转换架构。
- `preserve` 包不携带 OpenClaw，可显著减小包体，作为常规发布方式。
- 只有确实需要升级或修复 OpenClaw 时才发布 `replace-runtime` 包，并完成状态迁移、通道、模型和回滚实机验证。
- 每个包均由发布私钥签名；私钥不得放入源码、构建产物或目标设备。
- 发布流水线必须为每个架构验证目标系统 Node.js 版本、OpenClaw 版本、通道插件版本及原生模块 ABI；`replace-runtime` 不能只因 `openclaw/package.json` 版本一致就视为兼容。
- 所有打包脚本必须从项目根目录 `version` 读取版本：Deb 文件名、tar/zip 文件名、应用二进制版本和离线升级清单的 `appVersion` 必须一致。打包命令不得通过环境变量覆盖该版本。
- OpenClaw 官方在线升级仍保持禁用；`replace-runtime` 是唯一允许改变随包 OpenClaw 版本的受控路径。

## 12. 测试与验收

自动化和实机测试至少覆盖：

1. 两种策略在 AMD64、ARM64、安富华和华富组合下的正确识别。
2. 签名错误、摘要错误、路径穿越、软链接逃逸、压缩炸弹和额外未声明文件。
3. 架构、客户类型、应用序号、升级引擎和 OpenClaw 源版本不匹配。
4. `preserve` 包夹带 OpenClaw 文件时必须拒绝。
5. `replace-runtime` 缺少依赖或随包通道插件时必须拒绝；包内出现旧式一键还原归档时也必须拒绝。
6. 升级前后 A100 SQLite 中邮箱账户、模型状态和设置保持一致。
7. 升级前后 OpenClaw 模型、通道、凭据、会话、记忆和工作空间保持一致。
8. `preserve` 升级前后 Gateway PID、OpenClaw 版本和通道连接不变。
9. `replace-runtime` 正常升级、同版本修复、目标版本启动超时和状态迁移失败回滚。
10. 上传、备份、原子切换、数据库迁移、Gateway 启动和应用验收各阶段断电恢复。
11. 磁盘不足、文件权限错误、管理员取消授权和残留进程处理。
12. 重复点击、两个浏览器同时安装、与重启/扫码/模型保存并发时只能有一个事务生效。
13. 升级前后 `memory-core` 保持启用，且设置页面不重新出现还原或记忆开关。
14. ARM 弱资源设备上校验、备份、启动时间、峰值内存和磁盘空间满足要求，不出现超时后反复重启。
15. `version` 缺失、格式非法、二进制版本、包名和升级清单版本不一致时，构建或打包必须失败。
16. 升级保护期间，模型、通道、扫码绑定、Gateway 重启、邮箱、Agent 请求和业务写入均返回 `UPGRADE_IN_PROGRESS`；提交或回滚后自动恢复。
17. Web 服务停止、浏览器刷新、Helper 重启和断电恢复后，升级阶段、进度和最终结果仍可读取，且不能重复执行同一事务。
18. `preserve` 期间企业微信、飞书、微信、Telegram、WhatsApp 等已连接通道的 Gateway PID、版本和收发能力保持不变；A100 侧新写请求被拒绝。
19. 升级前后邮箱密钥文件、真实 `workspace-sta100`、OpenClaw 状态数据库、受管插件与用户插件均按各自策略保留；任何未识别的外部状态路径必须失败而非忽略。
20. 验收模式不得修改 OpenClaw 配置、邮箱上下文、插件注册表、SQLite 或工作空间；普通启动副作用与验收模式严格隔离。
21. Helper 公钥轮换、未知/撤销密钥、二次验签、包暂存篡改、序号持久化与包过期清理均须测试。
22. systemd 托管、便携监督进程、端口被无关进程占用、服务用户不匹配、Node.js 或原生模块 ABI 不兼容时，均在切换前安全失败。

## 13. 建议实施顺序

1. 固定根目录 `version`、统一构建/包名版本读取，并在 CI 校验版本一致性。
2. 将启动期的模型修复、邮箱上下文同步和其他 OpenClaw 写入与 Web 启动解耦；先交付只读验收模式和无隐式写入的正常启动约束。
3. 在完整安装包中安装稳定 Helper、PolicyKit 操作、事务根目录和启动前 `recover` 入口；先验证 Deb 与便携目录的所有者/权限模型。
4. 定义并固定升级包清单、签名、公钥轮换、组件白名单、运行环境要求和持久事务状态格式。
5. 实现独立 `a100-upgrade-helper`、全局升级保护、临时状态端点和 `preserve` 包的双重校验。
6. 实现应用单独停止/启动、原子替换、数据库快照、自动回滚和断电恢复。
7. 完成前端全局提示、持久进度、AMD64 与 ARM64 的 `preserve` 实机验证后投入常规使用。
8. 再实现 `replace-runtime` 的运行时暂存、状态快照、Gateway 切换和跨版本回滚。
9. 只有目标 OpenClaw 版本完成完整兼容验证后，才允许生成对应的 `replace-runtime` 正式包。

第一阶段先交付 `preserve` 能降低风险，但最终包格式从一开始就保留并强制校验 `openclawPolicy`，避免后续新增 OpenClaw 覆盖能力时破坏已发布升级流程。
