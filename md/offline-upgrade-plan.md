# A100 离线升级方案

## 1. 目标

升级模块支持导入 A100 官方离线升级包，由升级包中的签名策略决定是否替换 OpenClaw 程序。无论采用哪种策略，升级都必须保留现有模型、通道、邮箱、凭据、会话、记忆、工作空间和 A100 业务配置。

本方案区分两类内容：

- **程序**：A100 可执行文件、OpenClaw 程序、依赖和随包通道插件，可以按升级策略替换。
- **用户状态**：A100 SQLite、OpenClaw 配置、认证、通道绑定、会话、记忆、邮箱账户和工作空间，升级包永远不能直接覆盖。

“覆盖 OpenClaw”仅表示替换 OpenClaw 程序和配套运行文件，不表示清空或覆盖 OpenClaw 用户配置。

## 2. 当前项目约束

当前升级页面和 `/api/v1/system/upgrade/import` 路由已经存在，但后端仍是占位实现。现有打包与部署路径不能直接用于离线升级：

- `scripts/deploy-local-release.sh` 默认是全新部署，会清理发布目录。
- `scripts/package-zip.sh` 包含 A100、OpenClaw 和通道插件的完整发布内容，没有升级策略、签名、迁移和回滚协议。
- A100 前端、业务接口和 OpenClaw 编排逻辑均编译在 `bin/sta100-web` 中，应用升级可以先以替换该二进制为主。
- 当前 OpenClaw 实际随包版本为 `2026.6.8`；升级兼容判断必须读取安装目录中的 `openclaw/package.json`，不能依赖说明文档或页面文字。
- 当前 `scripts/sta100.sh stop` 在便携部署中还会停止 Gateway，应用单独升级不能直接调用该命令。

因此需要新增独立的离线升级打包器、校验器和事务执行流程，不能把“导入升级包”实现成解压覆盖发布目录。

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

`payload/openclaw/` 仅允许出现在 `replace-runtime` 包中。第一版应用载荷只包含 `sta100-web`，因为页面资源和编排逻辑已经嵌入该二进制；客户 Logo、品牌信息和桌面图标继续使用本机现有文件。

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

项目对外版本在没有特别说明时仍可显示 `1.0.0`，但升级包必须有单调递增且签名保护的 `releaseSequence`，用于识别新旧包、重复导入和降级操作。

## 5. 不能被升级包覆盖的内容

两种策略都必须保留：

| 路径或数据 | 内容 |
| --- | --- |
| `data/sta100.db*` | 邮箱账户、凭据、模型测试状态和 A100 设置 |
| `data/openclaw-state/` | OpenClaw 配置、认证、通道、Agent、会话和记忆状态 |
| `data/openclaw-home/` | OpenClaw 专用用户目录 |
| `openclaw/workspace/` | Agent 工作空间和上下文文件 |
| `logs/` | 应用和 Gateway 日志 |
| `.run/` 中非升级事务文件 | 当前进程与运行控制信息 |
| `assets/branding.json` 和客户 Logo | 安富华、华富等客户定制信息 |
| `/var/lib/a100-private-ai-assistant/` | 安装用户和服务归属信息 |

`replace-runtime` 包中的 OpenClaw 归档不得包含 `workspace/`。替换目录时应先保留现有工作空间，再挂回新程序目录；回滚时同样把当前工作空间交还给旧程序，不能用包内模板覆盖。

## 6. 导入与校验

导入阶段只校验和暂存，不停止服务：

1. 使用流式上传和流式 SHA-256，不把整个包读入内存。
2. 限制包总大小、文件数量、单文件大小和解压后总体积。
3. 拒绝绝对路径、`..`、设备文件、未声明软链接、重复文件和压缩炸弹。
4. 使用内置公钥校验 Ed25519 签名，再校验所有文件摘要和大小。
5. 校验 `packageType`、格式版本、升级引擎版本、架构和客户类型。
6. 校验 `releaseSequence`，默认拒绝降级；相同序号只允许显式执行修复重装。
7. 从本机 `openclaw/package.json` 读取真实版本，校验源版本和兼容范围。
8. `preserve` 包只允许应用载荷；发现任何 OpenClaw 文件立即拒绝。
9. `replace-runtime` 包必须包含完整匹配的 OpenClaw 载荷、布局清单和随包通道插件，不包含一键还原归档。
10. 校验可用空间。`preserve` 至少满足暂存、新旧应用和数据库快照；`replace-runtime` 还要满足展开后的新运行时、状态快照和回滚保留空间。
11. 在隔离环境运行新应用的只读预检，确认架构、清单、数据库兼容性和 OpenClaw API 兼容性，不执行配置修复和数据迁移。

升级包不能携带并执行任意 Shell 迁移脚本。数据库和状态迁移必须由已安装、受信任的升级引擎按清单版本执行预先编译的迁移代码。

## 7. 安装事务

### 7.1 公共步骤

1. 获取跨进程升级文件锁，禁止两个升级事务并发执行。
2. 检查是否正在执行 Gateway 重启、扫码绑定、模型保存、邮箱保存或其他冲突写操作。
3. 进入“等待任务结束”状态，拒绝新的写操作和智能体请求；已有请求在限定时间内排空，超时则提示用户稍后重试，不直接强杀业务任务。
4. 对 A100 SQLite 执行 checkpoint，并使用 SQLite Backup API 或 `VACUUM INTO` 创建一致性快照，不能直接复制正在写入的 WAL 文件。
5. 记录事务日志并执行 `fsync`，阶段至少包含 `verified`、`backed_up`、`installing`、`validating`、`committed` 和 `rolled_back`。
6. 启动当前已安装且受信任的升级助手。安装在 `/opt` 时通过 PolicyKit 请求管理员授权；用户拥有的便携目录不需要提权。

### 7.2 `preserve` 安装

1. 只停止 `sta100-web`，不调用会停止 Gateway 的通用 `stop` 命令。
2. 保存当前 A100 二进制，通过同一文件系统内的临时文件、权限校验、`fsync` 和原子重命名安装新二进制。
3. 使用原环境变量、数据库路径和端口启动新应用。
4. 验证 `/api/health`、数据库读取、版本、客户配置和 OpenClaw 兼容性。
5. 记录升级前后的 OpenClaw 版本，必须完全相同；不要求扫描和哈希整个 OpenClaw 目录，避免 ARM 上无意义的高开销。
6. 验收成功后提交事务；失败则恢复旧应用二进制和 A100 数据库快照。

此路径不重启 Gateway，通道连接不应中断。浏览器会短暂失去 A100 页面连接，恢复后自动刷新状态。

### 7.3 `replace-runtime` 安装

1. 完成公共备份后停止 `sta100-web`，停止 Gateway 监督进程和属于本次安装的 OpenClaw 子进程。
2. 确认进程退出、初始化锁释放且 Gateway 端口不再由本次安装占用。
3. 对 `data/openclaw-state/`、`data/openclaw-home/` 和工作空间创建一致性快照。优先使用文件系统 reflink，不能对可变状态使用硬链接；不支持 reflink 时串行复制。
4. 将新 OpenClaw 运行时解压到同一文件系统的暂存目录，校验内容、权限、链接目标和目标版本。
5. 通过目录重命名保留旧运行时并切换新运行时；把原工作空间移动到新程序目录，不使用升级包内容覆盖。
6. 替换与目标 OpenClaw 匹配的随包通道插件；不生成或安装 OpenClaw 一键还原归档。
7. 使用原 OpenClaw 状态启动目标版本，等待 `/readyz`；ARM 环境最多等待 300 秒，不因为启动慢而重复重启。
8. Gateway 就绪后启动新 A100 应用，验证数据库、模型目录、通道读取、邮箱账户读取和版本组合。
9. 验收失败时停止新 Gateway，恢复事务开始时保留的旧运行时、旧插件和升级前状态快照，然后启动原版本。
10. 验收成功后提交事务，并按保留策略清理旧运行时和状态快照。

该路径会暂时中断聊天和通道连接，但不会要求用户重新配置模型、重新录入邮箱或重新绑定通道。OpenClaw 自身若对状态做不可逆迁移，必须依靠升级前快照完成回滚。

## 8. 数据迁移与回滚

新增 `schema_migrations` 表管理 A100 数据库版本。迁移遵循以下规则：

- 优先使用新增表、字段和索引等向后兼容变更。
- 删除字段、重写凭据或大批量转换必须拆成独立版本，并具备明确回滚路径。
- 迁移只在所有文件校验、快照和停机步骤完成后执行。
- 新应用健康检查失败时，恢复旧二进制和升级前数据库快照。
- `replace-runtime` 失败时同时恢复 OpenClaw 程序和状态快照，不能用新状态强行启动旧版本。
- 回滚不读取升级包中的用户配置，也不把包内默认配置覆盖到本机。

升级历史保存到 `data/upgrades/history.jsonl` 或专用 SQLite 表，记录包摘要、应用版本、内部序号、OpenClaw 策略、源/目标版本、架构、客户类型、开始和结束时间、结果及是否回滚。日志不得记录 API Key、邮箱密码、授权码或完整配置内容。

断电恢复依赖持久化事务日志：原子切换前断电继续使用旧版本；切换后但尚未提交时，由稳定启动器恢复旧版本，不能反复尝试未确认的新版本。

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

页面状态依次显示“上传中、校验中、等待确认、等待任务结束、备份中、安装中、正在验证、升级成功”或“升级失败，已回滚”。安装按钮进入事务后禁用，浏览器断开时自动轮询 `/api/health` 和升级状态，不能再次提交同一个事务。

## 10. 并发、权限和 ARM 场景

- 校验可以在 Gateway 运行时执行；真正安装必须持有全局升级锁。
- 安装开始后所有应用写接口返回明确的“应用正在升级”状态，GET 查询在应用停机前仍可使用。
- `preserve` 不与 Gateway 操作争用，也不重启 Gateway。
- `replace-runtime` 必须与 OpenClaw 重启、扫码绑定和配置修改互斥。
- `memory-core` 由应用初始化策略保持启用，页面不提供关闭入口；两种升级策略验收时都必须确认该插件仍为启用状态。
- ARM 上所有摘要、解压、复制和快照都串行执行，限制批量和内存缓冲，不并行扫描数百 MB 的 OpenClaw 依赖树。
- 进度写入进行节流，避免频繁刷新 SQLite 或磁盘。
- 低空间、只读文件系统、权限不足、进程无法退出和端口被其他程序占用时，在改变当前程序前失败。
- `/opt/a100-private-ai-assistant` 使用 PolicyKit 获取管理员授权；升级助手只接受已经通过签名校验的暂存事务 ID，不接受任意源路径或目标路径。

## 11. 打包与发布规则

- 安富华和华富继续使用 `config/customer-profiles.json`；升级包必须绑定对应 `customerProfile`，不同客户之间默认禁止交叉安装。
- AMD64 和 ARM64 分别打包，禁止依赖安装时动态转换架构。
- `preserve` 包不携带 OpenClaw，可显著减小包体，作为常规发布方式。
- 只有确实需要升级或修复 OpenClaw 时才发布 `replace-runtime` 包，并完成状态迁移、通道、模型和回滚实机验证。
- 每个包均由发布私钥签名；私钥不得放入源码、构建产物或目标设备。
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

## 13. 建议实施顺序

1. 定义并固定升级包清单、签名、公钥轮换和路径白名单。
2. 实现 `preserve` 打包、后端校验、应用单独停止/启动、原子替换和自动回滚。
3. 增加数据库版本管理、升级历史、断电事务恢复和页面进度。
4. 完成 AMD64 与 ARM64 的 `preserve` 实机验证后投入常规使用。
5. 再实现 `replace-runtime` 的运行时暂存、状态快照、Gateway 切换和跨版本回滚。
6. 只有目标 OpenClaw 版本完成完整兼容验证后，才允许生成对应的 `replace-runtime` 正式包。

第一阶段先交付 `preserve` 能降低风险，但最终包格式从一开始就保留并强制校验 `openclawPolicy`，避免后续新增 OpenClaw 覆盖能力时破坏已发布升级流程。
