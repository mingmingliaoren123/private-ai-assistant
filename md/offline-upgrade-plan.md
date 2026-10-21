# A100 离线升级方案

## 1. 目标

升级模块支持导入 A100 官方离线升级包，由升级包中的签名策略决定是否替换 OpenClaw 程序。无论采用哪种策略，升级都必须保留现有模型、通道、邮箱、凭据、会话、记忆、工作空间和 A100 业务配置。

本方案区分两类内容：

- **程序**：A100 可执行文件、OpenClaw 程序、依赖和随包通道插件，可以按升级策略替换。
- **用户状态**：A100 SQLite、OpenClaw 配置、认证、通道绑定、会话、记忆、邮箱账户和工作空间，升级包永远不能直接覆盖。

“覆盖 OpenClaw”仅表示替换 OpenClaw 程序和配套运行文件，不表示清空或覆盖 OpenClaw 用户配置。

### 1.1 实施范围与就绪结论

本方案的架构决策已经确定，并已实现首期 `preserve` 基础代码：独立 Helper、签名包校验、上传确认、事务状态、同文件系统暂存、Web 二进制原子替换、回滚和启动围栏。`preserve` 可选更新受管 Agent 插件清单中的插件源与运行副本，但不更新 OpenClaw 本体、Node 依赖或通道插件。`replace-runtime` 仍明确拒绝。代码完成与对客户开放升级仍是两个不同门槛：

| 阶段 | 可做的事 | 放行条件 |
| --- | --- | --- |
| 基础编码 | 版本读取、Helper、事务存储、签名校验、升级保护、只读验收和页面状态 | 已实现首期代码；持续按第 13 节完成自动化与实机验证。 |
| `preserve` 内部验证 | 替换 `bin/a100-web`，可选替换受管 Agent 插件 | 启动围栏、Web/Gateway 所有者恢复、插件双目录回滚、`planId: none` 约束、Gateway/API 契约和 AMD64/ARM64 断电/回滚测试均通过。 |
| `preserve` 正式发布 | 常规 A100 应用升级 | 内部验证通过，且目标安装已完成稳定组件迁移。 |
| `replace-runtime` | 替换 OpenClaw 与受管插件 | 除 `preserve` 条件外，必须完成程序目录无写入改造、受管插件迁移、状态快照和跨版本回滚验证。 |

因此，当前文档可作为后续实施依据；在第 13 节的相应放行条件未达成前，不能向客户发布升级包。首期打包器和 Helper 仅接受 `preserve`；`replace-runtime` 必须拒绝生成和安装。

### 1.2 统一版本来源

项目根目录维护唯一版本文件 `version`，初始内容为 `1.0.0`。该文件是 A100 发布版本的唯一来源：

- `scripts/deploy-local-release.sh` 编译 `sta100-web` 时从该文件写入应用版本；不接受环境变量覆盖版本。
- `package-deb.sh`、`package-release.sh`、`package-zip.sh` 和客户打包入口生成的包名均从该文件读取版本。
- 离线升级包的 `manifest.appVersion` 必须等于构建时读取的 `version` 值；打包器发现两者不一致时必须失败。
- `releaseSequence` 由稳定的 `major.minor.patch` 版本自动推导（`major*1000000 + minor*1000 + patch`，每段不超过 999），负责单调递增、防重复导入和反降级；打包配置不得手工填写该字段。

版本文件只允许单行语义版本，例如 `1.0.0` 或 `1.0.1-rc.1`。发布前先更新 `version`，再执行构建与签名；不得手工修改生成包名或清单中的版本字段。

## 2. 当前项目约束

当前升级页面和 `/api/v1/system/upgrade/import` 路由已经存在，但后端仍是占位实现。现有打包与部署路径不能直接用于离线升级：

- `scripts/deploy-local-release.sh` 默认是全新部署，会清理发布目录。
- `scripts/package-zip.sh` 包含 A100、OpenClaw 和通道插件的完整发布内容，没有升级策略、签名、迁移和回滚协议。
- A100 前端、业务接口和 OpenClaw 编排逻辑均编译在 `bin/a100-web` 中，应用升级可以先以替换该二进制为主。
- OpenClaw 兼容判断必须读取安装目录中的 `openclaw/package.json`，不能依赖说明文档或页面文字。
- 当前 `scripts/sta100.sh stop` 在便携部署中还会停止 Gateway，应用单独升级不能直接调用该命令。
- 当前 `a100-web` 普通启动会执行模型配置修复并写入邮箱上下文；这不是只读操作，不能被用作升级验收进程。
- Gateway 既可能由便携发布目录中的监督进程管理，也可能由 `a100-openclaw-gateway.service` 管理；升级助手必须先识别实际所有者，不能假设某一种启动方式。
- 当前实际主工作空间是 `data/openclaw-home/.openclaw/workspace/`。`openclaw/workspace/` 仅是发布目录的模板/兼容目录，不是唯一的用户工作空间。
- 随包通道插件的可运行副本会被启动初始化逻辑物化到 `data/openclaw-state/extensions/`；该目录同时包含受管插件、用户插件和插件运行数据，不能整体以“程序目录”覆盖。

因此需要新增独立的离线升级打包器、校验器和事务执行流程，不能把“导入升级包”实现成解压覆盖发布目录。

### 2.1 支持的安装边界

第一版只支持两类已识别安装：Debian 安装目录 `/opt/a100-private-ai-assistant`，以及由官方便携发布脚本生成、包含 `scripts/sta100.sh` 的发布目录。源码检出目录、任意复制目录、被软链接重定向的程序目录和状态目录不支持原地升级，必须拒绝并提示使用官方安装包重新安装。

升级开始前由 Helper 解析当前启动环境，得到唯一的“安装描述”：程序根目录、Web 地址与监听端口、Web 的 PID/启动时间/执行文件摘要/运行用户/监督者、Gateway 端口与所有者、`STA100_DB_PATH`、`OPENCLAW_HOME`、`OPENCLAW_STATE_DIR`、`OPENCLAW_CONFIG_PATH`、品牌文件与邮箱密钥目录。所有可变路径必须位于受支持安装根目录或安装专用状态根目录内；发现未声明的外部绝对路径、路径逃逸、Web/Gateway 所有者不一致或进程身份无法验证时，拒绝升级而非猜测保留范围。

Web 只有由稳定启动器、受管 Web 监督器或官方桌面启动器创建，且其 PID、启动时间、二进制路径和运行用户均与安装描述匹配时，才属于可升级进程。手工启动、来源不明、已失去监督关系或由其他用户启动的 Web 必须拒绝升级；Helper 不得停止或替换无法确认归属的监听进程。事务完成或回滚后，Helper 必须使用升级前记录的启动方式、运行用户、受控环境变量和监听地址恢复 Web，不能改以 root 或其他账户启动，避免数据目录权限漂移或页面无法恢复。

### 2.2 已确认的原目录覆盖架构

离线升级保持当前安装目录为唯一运行目录：Deb 使用 `/opt/a100-private-ai-assistant`，便携版使用官方发布根目录。升级不引入版本运行槽或 `current` 指针；Helper 在受控暂存区准备、校验新内容后，按本节白名单覆盖原目录中的对应程序组件。

为避免 `dpkg` 数据库与原目录实际内容不一致，Deb 完整安装包必须调整文件所有权模型：`dpkg` 只管理 `/usr/libexec/a100-private-ai-assistant/` 下的 `a100-upgrade-helper`、systemd/桌面入口、PolicyKit 规则及只读引导资源；首次安装由受控安装流程把已签名运行时写入 `/opt/a100-private-ai-assistant`，该运行时文件不再属于 Deb 的持续文件清单。Deb 内的首次运行时必须是独立的签名种子归档和签名清单，而非由 `postinst` 直接复制普通目录；稳定 Helper 以与离线包相同的签名、摘要、白名单和事务规则验证后，才可将其解包到原目录。后续普通 Deb 安装不得静默覆盖该目录中的运行时；需要更新稳定 Helper 或引导资源时，仍通过 Deb 完整安装包完成。

Helper 与 Web 在 Deb 、便携版中都使用完全相同的应用内布局，不再使用应用根目录外的升级状态目录：

```text
<release-root>/.upgrade/
  incoming/                 # Web 上传的已校验 ZIP，服务用户 0700
  state/                    # Helper 控制面，root 0711（便携版为安装用户所有）
    installation.json       # 0600，安装身份
    current.json            # 0600，私有事务状态
    installed-release.json  # 0600，已提交的发布序号
    upgrade.lock            # 0600，全局事务锁
    upgrade-helper.log      # 0600，脱敏 Helper 日志
    public-status.json      # 0644，仅供 Web 读取的实时进度
  <transaction-id>/
    stage/bin/a100-web      # 符合只读验收布局的已验证新二进制
    backup/a100-web         # 原二进制的回滚备份
```

`.upgrade/` 与运行时目录处于同一个应用根目录，因此 `stage` 、`backup` 和 `bin/a100-web` 可以使用同文件系统的原子重命名完成替换。`.upgrade/` 不是运行目录，事务提交且超过保留期后才可清理。

覆盖规则如下。清单中出现白名单外的任意路径必须拒绝，不能以“顺带修复”为由覆盖：

| 原目录内容 | `preserve` | `replace-runtime` | 处理规则 |
| --- | --- | --- | --- |
| `bin/a100-web` | 允许 | 允许 | 停止 Web 后，以同目录临时文件、`fsync` 和原子重命名覆盖；旧二进制保存在 `backup/`。 |
| `openclaw/` | 禁止 | 允许 | 停止 Web 与 Gateway 后，先将原目录重命名到 `backup/`，再将已校验暂存目录重命名回原路径。 |
| `preinstalled-channel-plugins/` | 禁止 | 允许 | 与 `openclaw/` 一起按目录级事务替换；不得覆盖 `data/openclaw-state/extensions/` 内的用户状态。 |
| `bin/a100-log`、`bin/himalaya`、`scripts/`、`runtime/`、`assets/` | 禁止 | 禁止 | 第一版离线升级不覆盖；需要这些组件变更时使用兼容的完整 Deb 安装包。 |
| `data/`、`logs/`、`.run/`、品牌文件、安装身份记录、Helper、systemd/桌面文件 | 禁止 | 禁止 | 永远不是离线升级载荷，也不能由覆盖流程删除或重建。 |

单文件覆盖可由一次原子重命名完成。多目录运行时替换无法作为一个文件系统操作整体原子完成，因此必须在所有相关服务停止后按固定顺序执行“旧目录重命名到备份 -> 暂存目录重命名到原路径”，每一步写入并 `fsync` 事务状态；任一步失败或断电，`recover` 根据记录恢复所有已移动组件。恢复完成前，启动器和 systemd 不得启动 Web/Gateway。

用户状态始终位于允许覆盖范围外的受控数据目录，缓存使用独立的、带运行时指纹的目录，规则见第 5.1 节。普通 `preserve` 仅覆盖 `bin/a100-web`，Gateway 可以继续运行；若签名包明确声明受管 Agent 插件，则只允许覆盖清单列出的插件源和运行副本，并短暂重启 Gateway。两种情况都不得写入 OpenClaw 程序、Node 依赖、通道插件、插件配置或用户状态；其对本地 A100 工具的调用边界、失败语义和重试规则必须遵循第 3.1 与第 7.1.1 节，不能据此承诺所有外部对话在 Web 短暂停机内均可完成。

完整安装时必须创建安装身份记录 `<release-root>/.upgrade/state/installation.json`。记录至少包含 `installationId`、`customerProfile`、`architecture`、初始完整安装包摘要、受信任签名密钥 ID、原程序根目录和创建时间。Deb 记录由 root 持有且不可由服务用户写入；便携版由安装目录所有者持有。Helper 只信任该记录，不得把可变的 `assets/branding.json` 作为客户类型或安装身份依据。

### 2.3 原目录覆盖的前置兼容条件

原目录覆盖不等于允许替换所有当前发布文件。现有 systemd unit、桌面入口和顶层 `scripts/sta100.sh` 会调用运行目录中的启动、日志和初始化脚本；新 OpenClaw 运行时若依赖新的启动参数、初始化顺序或日志行为，直接替换 `openclaw/` 会造成“程序已升级、启动器仍旧”的不兼容。因此首次支持离线升级的完整安装包必须交付位于稳定位置的 `a100-runtime-launcher`，由 Deb 或便携引导目录管理，而不是由离线包覆盖。它负责启动 Web/Gateway、执行 `recover`、传入受控环境变量，并具有独立的接口版本。

- 离线包清单必须声明 `runtimeContract.minimumLauncherInterface` 和 `runtimeContract.runtimeLayoutVersion`。Helper 在停机前校验稳定启动器与目标运行时均支持该契约；任一不满足时拒绝离线升级，并提示使用兼容的完整 Deb 安装包。
- 稳定启动器、官方桌面启动器和 Web systemd 入口在启动 Web/Gateway 前必须检查持久升级事务。只要存在未终态事务，它们只能调用 `recover` 或显示“系统正在升级”，不得自行执行普通 `start`、重启 Gateway 或清理事务目录；只有 Helper 的提交、回滚或恢复流程可以解除该启动围栏。该检查必须使用事务 ID、Helper PID/启动时间和持久阶段识别有效锁，不能只根据单个 PID 文件判断。
- 完整 Deb 首次迁移必须先停止已有服务、校验其安装身份和受管文件，再安装稳定启动器与 Helper；它只能在原目录为空、首次安装或管理员明确确认的迁移事务中写入运行时。常规 `apt/dpkg` 升级不得重新解压、删除或覆盖原目录运行时、`data/`、日志和事务备份。
- 每个完整安装或成功离线升级均记录签名的“受管运行时清单”，至少列出允许覆盖组件的路径、类型、权限、摘要、布局版本和包摘要。`replace-runtime` 前若发现 `bin/a100-web`、`openclaw/` 或 `preinstalled-channel-plugins/` 中存在不属于清单的文件或摘要不一致，必须拒绝并保留现场；不能在提交后以清理备份的方式静默删除人工修改。
- 暂存时必须先构建完整的 `stage/` 根视图，再验证 `openclaw/` 与 `preinstalled-channel-plugins/` 间所有相对符号链接和 Node 解析路径。不得在独立子目录验证后再假设移动到原目录仍然可用。
- 程序运行目录在验收完成后必须视为只读。当前 `bootstrap-state.sh` 会把 WhatsApp 插件复制到 `openclaw/dist/extensions/whatsapp`，该行为与已签名运行时不可变原则冲突。首次 `replace-runtime` 上线前必须改为：将该内容作为签名的 `openclaw/` 载荷交付，或物化到 `data/openclaw-state/` 中的受管状态目录；普通启动、Gateway 启动和插件注册刷新不得再写入 `openclaw/` 或 `preinstalled-channel-plugins/`。在该改造完成并经过 AMD64、ARM64 实机验证前，打包器必须拒绝生成任何 `replace-runtime` 包，Helper 也必须拒绝安装该类包；此项是发布阻断条件，不是上线后的建议。
- 受管插件必须有签名的插件所有权清单，记录插件 ID、来源指纹和可更新的状态目录。迁移只能替换清单列出的 `data/openclaw-state/extensions/<plugin-id>` 受管副本，保留用户插件、用户配置及用户显式禁用状态；包删除某个受管插件时必须有显式迁移计划，不能靠目录整体覆盖或删除推断。

## 3. OpenClaw 升级策略

升级包清单必须包含 `openclawPolicy.action`，只允许以下两个值：

| 策略 | 含义 | OpenClaw Gateway | 适用场景 |
| --- | --- | --- | --- |
| `preserve` | 升级 A100 应用；可选替换清单中的受管 Agent 插件，不替换 OpenClaw 程序文件 | 普通包保持运行；插件包短暂重启 | 普通页面、业务接口、模型目录、交互优化及受管 Agent 插件修复 |
| `replace-runtime` | 升级 A100，同时替换经过验证的 OpenClaw 程序、依赖和通道插件 | 需要停止并重新启动 | OpenClaw 缺陷修复、版本升级、运行文件整体修复 |

不使用 `overwriteOpenClaw: true/false` 之类的布尔值，避免后续增加策略时产生歧义。策略字段必须存在并经过签名；字段缺失、值未知或被修改时直接拒绝升级，不能自行推断。

### 3.1 `preserve`

- 升级包中禁止出现 OpenClaw 运行载荷。
- 不修改 `openclaw/`、`preinstalled-channel-plugins/` 和 OpenClaw 相关启动脚本。
- 不停止、不重启 Gateway；微信、WhatsApp、Telegram、飞书等已建立的连接继续运行。Gateway 继续运行不等于每个外部消息都可在 Web 停机窗口内完整处理。
- 升级保护只拒绝经 A100 Web 发起的新写操作、扫码绑定、Gateway 控制和智能体任务；不会主动暂停 Gateway 已建立通道接收的外部消息。外部消息若不依赖 A100 Web 本地工具，可由 Gateway 正常处理；若依赖本地工具（例如邮件工具），Web 停止期间可能得到可识别的暂不可用结果，按第 7.1.1 节的可恢复和幂等规则处理，不能把连接持续表述为“收发完全不受影响”。
- `preserve` 必须声明 `stateMigrations.planId: "none"`，且 `database.fromSchemas` 与 `database.targetSchema` 必须为相同版本；新 Web 的验收模式和正常启动对已有 A100/OpenClaw 状态均不得写入。任何 A100 数据库、OpenClaw 状态或工作空间迁移均不允许伪装为 `preserve`，必须使用经过完整快照和回滚验证的 `replace-runtime`，否则拒绝打包和安装。
- 新 Web 的验收必须使用只读 `--upgrade-validate` 模式：禁止模型配置修复、邮箱上下文写入、插件注册表刷新、状态初始化和任何 OpenClaw 配置写入。普通启动路径中的启动期写入必须在实现前拆分并受此模式约束。
- `preserve` 投产的前置条件是：普通 Web 启动同样不得对已存在的 OpenClaw 配置、插件注册表或工作空间产生隐式修复写入。现有模型修复和邮箱上下文同步必须改为显式、可审计的维护操作，或证明为不改变既有状态的只读检查；否则不得发布 `preserve` 升级包。
- 清单必须声明新 A100 应用支持的 OpenClaw 版本。当前应精确要求 `2026.6.8`。
- 清单还必须声明 `preserveCompatibility`，包括 Gateway API 契约和 A100 本地工具协议的最小/最大兼容版本。Helper 从当前运行 Gateway 的只读状态读取实际契约版本，确认新 Web 同时兼容当前 Gateway 与本机状态后才允许 `preserve`；不得只凭 OpenClaw 的 `package.json` 版本推断兼容性。
- 如果本机 OpenClaw 版本或 Gateway/API 契约不在兼容范围内，则拒绝安装 A100 应用升级，避免新应用调用不兼容接口。无法证明兼容时必须改用经过完整验证的 `replace-runtime` 包，或拒绝升级。

#### 3.1.1 健康端口存在但 Gateway 所有权不一致

典型现场如下：

1. 全新安装 Deb 1.0.0。
2. 导入并安装 `preserve` 1.0.1；清单同时声明更新受管 `a100-mail` 插件，因此该事务需要短暂重启 Gateway。
3. 页面先显示升级成功，随后显示“OpenClaw 启动失败；本地功能仍可使用，模型、通道和聊天操作需要恢复 Gateway”。
4. 后台日志出现：

   ```text
   gateway already running under systemd; existing gateway is healthy, exiting with code 78 to prevent a systemd Restart=always loop
   another gateway instance is already listening on ws://127.0.0.1:18789
   listen EADDRINUSE: address already in use 127.0.0.1:18789
   EADDRINUSE
   ```

5. 直接访问 `127.0.0.1:18789` 仍能正常使用。

该现象不能仅按“端口可访问”或“`/readyz` 返回成功”判定升级成功。响应可能来自旧 Gateway、旧 Gateway 派生的残留子进程、用户级服务或其它监督器启动的实例；新 `a100-openclaw-gateway.service` 可能实际以状态 78 退出，或者未能取得端口。因此端口健康与本次升级启动的 Gateway 所有权必须分开验证。

`preserve` 的提交条件必须同时满足：

- `a100-openclaw-gateway.service` 处于预期的 `active` 状态，且没有最近一次启动失败或状态 78 退出；
- 实际监听 `18789` 的 PID 属于该 systemd unit 的 cgroup，而不是只匹配端口或 `/readyz`；
- 监听进程的执行路径、运行用户、OpenClaw 配置路径、启动描述/事务标识和启动时间与本次启动一致；
- systemd `MainPID`、cgroup 内子进程、端口监听 PID 及其它 Gateway/监督器进程之间不存在第二个实例或残留占用；
- Gateway API、本地工具协议和受管插件状态检查通过，并经过稳定观察窗口后仍健康。

只要出现 systemd 启动状态 78、`EADDRINUSE`、监听 PID 无法归属于本次 Gateway，或稳定观察窗口内归属发生变化，事务不得进入 `committed`。页面必须保持“Gateway 恢复中/未恢复”的真实状态，不能先显示升级成功再被后台状态覆盖。Helper 和审计日志应记录脱敏后的实际监听 PID、systemd `MainPID`、cgroup、端口占用进程、运行用户、配置路径和对应错误日志。

纯 Web-only `preserve` 不应因为 Gateway 已经健康运行而重启 Gateway；只有清单明确包含受管插件更新时才允许重启，并且必须执行完整的停止、端口释放、启动、实例归属和稳定性验收。回滚或恢复同样必须验证 Gateway 实例归属，不能因任意健康监听器可访问就提前提交成功。

### 3.2 `replace-runtime`

- 升级包必须包含经过签名和完整性校验的 OpenClaw 运行载荷。
- 明确声明允许的源版本和目标版本；只允许经过测试的升级路径。
- 目标版本可以与当前版本相同，用于修复程序文件损坏；也可以是经过验证的新版本。
- 替换 OpenClaw 主程序、依赖和随包通道插件，保证这些组件版本匹配。
- 安装包和升级包都不再携带 OpenClaw 一键还原归档；故障修复通过签名的 `replace-runtime` 事务完成。
- 不从升级包写入任何 OpenClaw 用户配置、认证、会话、记忆或工作空间。
- 替换前停止 Gateway，并对可变状态做一致性快照；升级成功后使用原状态启动目标版本。
- 如果目标版本迁移状态后启动失败，恢复旧程序和升级前状态快照，再启动原版本。

### 3.3 `factory-reset`（已实现的独立恢复路径）

当现场 OpenClaw 配置、通道状态或运行文件已无法定位故障时，可使用独立的 `factory-reset` 离线包恢复到全新初始化状态。它不是 `preserve` 的参数，也不接受“只清理部分配置”的变体：清空范围、运行时归档和发布序号都在签名清单中声明。

- 包只允许包含一个 `payload/factory-runtime.tar.gz`。归档仅含 `bin/`、`assets/`、`apps/`、`openclaw/`、`preinstalled-channel-plugins/`、`runtime/`、`scripts/` 这七个固定受管目录；`data/`、`logs/`、`.run/`、`.upgrade/` 不得出现在载荷中。
- Helper 在服务仍运行时完成 ZIP 签名、摘要、gzip/tar 路径、软链接、文件类型、架构和新 Web 的只读验收。归档中的绝对路径、路径穿越、硬链接、设备文件、FIFO、白名单外目录及解析后逃出暂存根目录的软链接一律拒绝。
- 通过验收后才停止 Web 和 Gateway。旧的七个运行时目录及整个 `data/` 被同文件系统重命名到事务备份；新目录重命名到原位置，再重新创建由原 Web 用户拥有的空 `data/` 与 `.run/`。
- 新 Gateway 首次启动会沿用既有初始化脚本创建干净的 OpenClaw 配置、工作空间和随包插件副本；随后启动新 Web 并检查健康接口。成功后删除上传包和事务备份，只保留 `.upgrade/state/` 的安装身份、序号、状态和审计日志。
- 任一步启动、健康检查或文件替换失败，Helper 停止新服务，逆序恢复旧运行时和旧 `data/`，然后恢复旧 Gateway/Web。断电恢复同样根据事务备份目录判断已移动组件，不能把半替换状态当作成功。
- Web 在导入后会明确显示清空 A100 数据、模型/API Key、邮箱账户和凭据、通道绑定、OpenClaw 配置、会话及工作空间的范围；操作人必须输入 `RESET` 才能提交安装。普通 `preserve` 包的交互和行为不变。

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
    │   └── a100-web
    └── openclaw/
        ├── runtime.tar.zst
        ├── runtime-layout.json
        └── runtime.sha256
```

`payload/openclaw/` 仅允许出现在 `replace-runtime` 包中。第一版应用载荷只包含 `a100-web`，因为页面资源和编排逻辑已经嵌入该二进制；客户 Logo、品牌信息、桌面图标、启动脚本和 Helper 继续使用本机现有文件。第一版离线升级不更新这些文件；它们的变更只能随新的完整安装包或已升级的 Helper/包格式一并交付，不能借由未声明文件覆盖。源码目录仍称为 `sta100-web/`，仅部署运行文件统一为 `bin/a100-web`。

清单示例：

```json
{
  "packageType": "a100-offline-upgrade",
  "formatVersion": 1,
  "appVersion": "1.0.0",
  "releaseSequence": 2026100901,
  "architecture": "arm64",
  "customerProfile": "anfu",
  "minimumUpgradeEngine": 2,
  "localToolProtocol": 2,
  "runtimeContract": {
    "minimumLauncherInterface": 1,
    "runtimeLayoutVersion": 1
  },
  "signingKeyId": "a100-release-2026-01",
  "runtimeRequirements": {
    "node": ">=22.19.0 <25",
    "platform": "linux"
  },
  "database": {
    "fromSchemas": [1],
    "targetSchema": 1
  },
  "stateMigrations": {
    "planId": "none",
    "fromStateVersion": 1,
    "targetStateVersion": 1
  },
  "openclawPolicy": {
    "action": "preserve",
    "compatibleCurrentVersions": ["2026.6.8"],
    "targetVersion": "2026.6.8",
    "preserveState": true
  },
  "preserveCompatibility": {
    "gatewayApiContract": {"minimum": 1, "maximum": 1},
    "localToolProtocol": {"minimum": 1, "maximum": 1}
  },
  "files": [
    {
      "path": "payload/app/a100-web",
      "sha256": "...",
      "size": 12345678,
      "mode": "0755"
    }
  ]
}
```

`preserveState` 必须为 `true`。该值用于明确包的安全契约，不允许通过打包参数设为 `false`。是否替换 OpenClaw 只由 `action` 决定。

`appVersion` 必须由项目根目录 `version` 文件读取，升级包的 `releaseSequence` 必须由该稳定版本自动推导并签名，用于识别新旧包、重复导入和降级操作。

`stateMigrations` 是升级包对状态影响的显式声明。无状态变更时 `planId` 必须为 `none`；存在变更时必须指定受支持的来源和目标状态版本。该字段与包内容一起签名，Helper 必须在停机前确认本机已安装的升级引擎支持该 `planId`，否则拒绝升级。

`runtimeContract` 约束原目录覆盖时由稳定启动器提供的接口和目标运行时布局。它不能由包内脚本绕过；稳定启动器版本不足、目标布局未知或新运行时需要更新顶层 `scripts/`、`runtime/`、`assets/` 时，必须拒绝离线升级并使用完整 Deb 安装包更新稳定组件。

`preserveCompatibility` 是新 Web 与**仍在运行的旧 Gateway**之间的独立兼容契约，不以 OpenClaw 程序版本替代。`gatewayApiContract` 约束 A100 与 Gateway 的本地编排 API，`localToolProtocol` 约束 Gateway 调用 A100 本地工具的请求、响应、可重试错误和幂等语义。Gateway 必须通过只读状态暴露其实际协议版本；`preserve` 安装前，Helper 同时校验该版本、清单兼容范围和新 Web 的目标协议。`replace-runtime` 也必须声明目标 Gateway 契约，但由目标 Gateway 与目标 Web 一并验收。当前首期实现将邮件工具协议以签名顶层字段 `localToolProtocol` 固定为精确版本匹配，作为完整协议范围校验接入前的保守保护。

### 4.1 签名、密钥与组件契约

- 打包器以规范 JSON 生成 `manifest.json`，`manifest.sig` 使用 Ed25519 对该文件原样存储的 UTF-8 字节签名；安装端不得重新序列化后验签。清单中的 `files` 必须完整列出包内每个普通文件，包含路径、大小、SHA-256 与权限。
- `signingKeyId` 必须命中 Helper 内置的受信任公钥集合。公钥轮换包必须由已受信任旧密钥签名，并只允许新增下一把公钥或撤销已过期密钥；未知、撤销或缺失密钥直接拒绝。
- Web 上传阶段与 Helper 安装阶段均须独立验签、校验归档结构与摘要。Web 的校验结果不能成为 Helper 信任上传文件的依据。
- `runtimeRequirements` 至少约束 Linux、Node.js 主次版本、架构以及 `replace-runtime` 所需的原生模块 ABI。系统 Node.js、文件系统或运行用户不满足要求时，在停机前失败。
- 包格式采用严格白名单。`preserve` 仅允许 `payload/app/a100-web`；`replace-runtime` 仅允许声明的应用二进制和 OpenClaw 归档/布局/摘要。未知顶层文件、未声明文件、特殊文件、硬链接及不在布局清单中的符号链接全部拒绝。
- `releaseSequence` 由 `appVersion` 确定性推导并对应唯一的包 SHA-256。已接受相同序号时，只有包摘要完全一致才可作为幂等重试；相同序号但摘要不同必须拒绝。修复同一版本的包不能伪造新序号，必须先发布新的应用版本。
- `replace-runtime` 必须在签名布局中同时列出 `openclaw/`、`preinstalled-channel-plugins/`、受管插件所有权清单及其相互引用的符号链接；Helper 在暂存根视图和覆盖后的原目录均执行解析校验。任何运行时文件需要在启动后由脚本改写时，包必须拒绝生成。
- 仅当 `openclawPolicy.action` 为 `preserve` 时才允许出现 `preserveCompatibility`；其两个契约范围均须明确且可由当前 Gateway 读取验证。当前 Gateway 不支持版本暴露、目标 Web 不支持该协议，或本地工具含有未定义幂等语义的副作用操作时，打包器和 Helper 均必须拒绝 `preserve`。
- `preserve` 必须同时校验 `stateMigrations.planId == "none"`、来源/目标数据库 schema 相同；任一不满足即拒绝。`replace-runtime` 才允许声明受支持的状态迁移计划和不同的目标 schema。
- 当前已实现的 `preserve` 引擎还会校验 `localToolProtocol`：Web-only 包要求离线包和当前 `data/openclaw-state/extensions/a100-mail/package.json` 中的 `a100.mailToolProtocol` 完全一致；声明 `a100-mail` 的受管插件包则要求包内插件协议与新 Web 完全一致。插件包在停机前校验签名、摘要、受管清单、双目录完整性和协议，随后依次替换 `preinstalled-channel-plugins/a100-mail` 与 `data/openclaw-state/extensions/a100-mail`，重启 Gateway 验收失败时恢复两处旧目录和旧 Gateway。其他插件、插件配置、邮箱账户与凭据保持不变。

- 受管插件包的 `minimumUpgradeEngine` 为 3。首次使用此能力前必须安装包含引擎 3 的完整 Deb，因为旧 Helper 只认识 Web 单文件包，不能安全解析或回滚插件目录；旧 Helper 会在停机前明确拒绝该包。完成这次完整 Deb 安装后，后续受管插件包不需要更新 OpenClaw 本体。

## 5. 不能被升级包覆盖的内容

两种策略都必须保留：

| 路径或数据 | 内容 |
| --- | --- |
| `data/sta100.db*` | A100 设置、邮箱账户、模型测试状态及 WAL/SHM 文件 |
| `data/mail-agent/secrets.json` | 邮箱密码与授权码；必须以 `0600` 权限保留、备份和回滚，且不得写入状态接口或日志 |
| `data/openclaw-state/` | OpenClaw 配置、认证、通道、Agent、会话、记忆、状态数据库、插件配置和受管插件副本 |
| `data/openclaw-home/`，特别是 `data/openclaw-home/.openclaw/workspace/` | 实际主 Agent 工作空间、上下文和邮箱说明文件 |
| 用户显式配置且通过安装描述校验的其他 `workspace-*` | 其他 Agent 工作空间；未识别的外部工作空间拒绝升级 |
| `openclaw/workspace/` | 发布目录模板/兼容目录；不作为用户工作空间来源，也不能由升级包覆盖 |
| `logs/` | 应用和 Gateway 日志 |
| `.run/` 中非升级事务文件 | 当前进程与运行控制信息 |
| `assets/branding.json` 和客户 Logo | 安富华、华富等客户定制信息 |
| `.upgrade/state/` | Helper 私有安装身份、事务、序号和日志；不是离线包可覆盖范围 |

`replace-runtime` 包中的 OpenClaw 归档不得包含工作空间、`data/`、日志或任何用户状态。受管通道插件由发布目录 `preinstalled-channel-plugins/` 的签名载荷更新，启动时再按指纹物化到状态目录；用户自行安装的插件及其配置必须原样保留。回滚时恢复旧受管插件和完整状态快照，不能用包内模板或默认配置覆盖。

### 5.1 可重建缓存与日志

`data/openclaw-compile-cache/`、`data/cache/` 及其他明确标记为可重建的派生缓存不属于用户状态快照。覆盖新运行时后必须按 Node、OpenClaw、平台和 ABI 指纹创建新缓存目录，不得复用不匹配的旧缓存；事务提交后可异步清理超过保留期的旧缓存。回滚恢复旧程序后继续使用其匹配缓存，缺失时安全重建。

`logs/` 需要长期保留以便诊断，但不纳入事务快照、回滚源或升级包。升级历史只记录脱敏摘要、阶段与结果；日志轮转和容量限制不得删除正在执行事务所需的状态文件。

### 5.2 事务根目录与反降级状态

升级事务不能存入将被数据库快照或应用回滚恢复的 `data/`。所有安装使用 `<release-root>/.upgrade/`：`incoming/` 保存 Web 上传的已校验 ZIP，`state/` 保存安装身份、锁、私有事务、已提交序号、脱敏日志和公开进度，`<transaction-id>/` 保存已展开的只读校验区与回滚备份。

事务状态文件采用临时文件写入、`fsync`、同目录原子重命名和目录 `fsync`。锁记录 Helper PID、进程启动时间和事务 ID；进程已不存在或启动时间不匹配时才能回收锁。`installed-release.json` 只在事务成功提交后推进已安装发布序号；回滚数据库或程序不得回退该序号，防止旧包在回滚后再次安装。

事务目录、暂存包、展开区和事务请求必须由 Helper 创建并以受控所有者、权限保存；打开文件时拒绝符号链接、硬链接、组写和所有者不匹配的对象。Web 向 Helper 只能传递随机生成的事务 ID，不能传递源路径、目标路径、命令行或环境变量。Helper 通过受限 Unix socket 或 root/服务用户专属的请求目录接收该 ID，并再次验证事务记录的所有者、路径、包摘要、签名结果和安装身份后才执行。

Deb 场景中，Helper 的私有事务记录、备份路径、包路径、签名结果和恢复指令必须由 root 持有，Web 服务用户只对 `.upgrade/incoming/` 有写入权限；便携版也必须将 `state/` 与 Web 可写的 `incoming/` 隔离。为恢复页面进度，Helper 每次阶段变更后以临时文件、`fsync` 和原子重命名生成不含敏感字段的只读 `public-status.json`。该公共状态只包含第 7.3 节规定的展示字段，供新旧 Web 读取；Web、浏览器和 Gateway 均不得写入、替换或通过该文件影响私有事务阶段。任何公共状态缺失、摘要不一致或所有者不正确时，页面只显示“升级状态暂不可读”，Helper 仍以私有记录继续恢复或回滚，不能信任页面传回的状态。

## 6. 导入与校验

导入阶段只校验和暂存，不停止服务：

1. 使用流式上传和流式 SHA-256，不把整个包读入内存。
2. 限制包总大小、文件数量、单文件大小和解压后总体积。
3. 拒绝绝对路径、`..`、设备文件、未声明软链接、重复文件和压缩炸弹。
4. 使用内置公钥按 `signingKeyId` 校验 Ed25519 签名，再校验所有文件摘要、大小、权限和白名单布局。
5. 校验 `packageType`、格式版本、升级引擎版本、架构和客户类型。
6. 校验 `releaseSequence`，默认拒绝降级；相同序号仅在已记录的包 SHA-256 完全相同时允许幂等重试，不同摘要必须拒绝。
7. 从本机 `openclaw/package.json` 读取真实版本，校验源版本和兼容范围；`preserve` 还必须从当前 Gateway 的只读状态读取 API 契约和本地工具协议版本，校验 `preserveCompatibility`。
8. `preserve` 包只允许应用载荷；发现任何 OpenClaw 文件立即拒绝。
9. `replace-runtime` 包必须包含完整匹配的 OpenClaw 载荷、布局清单和随包通道插件，不包含一键还原归档。
10. 校验可用空间。`preserve` 至少满足暂存、新旧应用、事务文件和备份保留空间；`replace-runtime` 还要满足展开后的新运行时、完整状态快照、旧运行时和回滚保留空间。空间计算必须按实际文件系统可用空间和保守展开大小进行。
11. 在隔离环境运行新应用的只读预检，确认架构、清单、数据库兼容性、Gateway/API 契约和本地工具协议兼容性，不执行配置修复、邮箱上下文同步、状态初始化或数据迁移。
12. 对上传、确认、取消和查看详细事务记录施加独立管理员授权。当前通用写请求头不是升级授权机制。Web 只可创建待授权事务；Deb 由本机 PolicyKit 对“事务 ID、包 SHA-256、`releaseSequence`、升级策略、影响摘要和短有效期”签发一次性授权票据，Helper 必须重新核对全部绑定字段后才执行。浏览器请求、请求头或前端页面均不能直接代表管理员授权，授权超时、浏览器关闭或网络断开不等于确认。便携版只允许安装目录所有者从本机浏览器发起，并由 Helper 再次确认本机用户、安装目录所有者及同一绑定字段；不满足时保持 `awaiting_confirmation` 或拒绝执行。
13. 对未确认包设置容量配额和过期时间；取消、失败或过期事务只清理其受控暂存区，保留脱敏结果摘要。清理不得删除已提交事务的反降级序号或审计记录。

签名和兼容性检查通过后，Helper 可以在服务仍运行时构建只读 `stage/` 根视图、展开运行时、校验布局和完成耗时的摘要计算；该阶段不得触碰原目录受管组件、用户状态或 Gateway。用户确认后只做一次最终摘要复核，再进入排空、停止与覆盖流程。这样 ARM 设备上的大体积解压和校验不会无谓延长通道中断时间。空间检查必须同时覆盖 `stage/`、原运行时、`backup/`、状态快照、事务记录和最小可用余量，并确认它们位于允许原子重命名的同一文件系统。

升级包不能携带并执行任意 Shell 迁移脚本。数据库和状态迁移必须由已安装、受信任的升级引擎按清单版本执行预先编译的迁移代码。

## 7. 安装事务

### 7.1 公共步骤

1. 获取跨进程全局升级锁，禁止两个升级事务并发执行；锁、事务状态和进度必须写入持久目录，不能只保存在 Web 进程内存。
2. 检查 Gateway 重启、扫码绑定、模型保存、邮箱保存、Agent 请求和其他冲突操作。存在未完成操作时不开始安装，明确显示冲突项并要求用户稍后重试，不自动中断或强杀用户任务。
3. 锁获取成功后立即进入“正在升级”保护状态：A100 发起的聊天、模型、通道绑定/扫码、Gateway 重启、邮箱与业务数据写入、Agent 任务和任何 OpenClaw 配置写入统一返回 HTTP 409 / `UPGRADE_IN_PROGRESS`。保护必须位于业务 API、OpenClaw API 和静态页面之外层，不能只复用现有 Gateway 就绪门；只保留升级状态、健康检查和确认安全的只读查询。
4. 前端在收到升级保护状态后显示常驻升级横幅与当前阶段，禁用所有会写入 A100 或 OpenClaw 的按钮；不能只禁用升级页面的按钮。浏览器刷新、关闭或重新连接后，必须能从持久状态恢复同一事务的提示。
5. 升级保护生效后，Web 必须停止受理新写请求，并通过活动请求注册表等待已接受请求排空。排空存在明确的超时和进度：超时前不得停止 Web、覆盖程序组件或修改用户状态；超时后解除保护并返回冲突请求类型/数量的脱敏摘要，提示用户稍后重试。Web 需使用可优雅关闭的 HTTP Server，Helper 只能在排空成功后请求其停止，禁止直接强杀。
6. 启动当前已安装且受信任的升级助手。安装在 `/opt` 时通过 PolicyKit 请求管理员授权；用户拥有的便携目录不需要提权。
7. Helper 在停止任何服务前重新计算可用空间，并为 `stage/`、旧组件 `backup/`、完整状态快照、事务记录和最小余量实际预留容量；预留必须通过同文件系统的预分配文件或等价机制实现，不能只读取一次 `statfs`。不能满足时解除保护、保持旧服务运行并失败。服务停止后、创建快照和移动任一原目录组件前必须再次检查预留仍有效；若此时空间不足或快照创建失败，尚未移动组件时必须立即按原所有者启动旧 Web/Gateway、解除保护并失败，绝不进入覆盖步骤。
8. `replace-runtime` 才对 A100 SQLite 执行 checkpoint，并使用 SQLite Backup API 或 `VACUUM INTO` 创建一致性快照，不能直接复制正在写入的 WAL 文件。`preserve` 已强制 `planId: none`，禁止创建用于回滚的数据快照，更不得在失败时回写数据：Gateway 仍在运行，回写快照可能覆盖升级期间新产生的合法状态。

#### 7.1.1 升级保护的 API、任务与副作用分类

升级保护不得只依赖现有 Gateway 就绪门。实现前必须维护下表所述的路由和后台任务清单；新增 API、插件回调或定时任务默认归入“拒绝”，在补充分类、排空和幂等规则前不得绕过升级保护。

| 类别 | 典型范围 | `quiescing` 后的行为 | 必须满足的约束 |
| --- | --- | --- | --- |
| 严格只读 | 健康、升级公共状态、已完成升级历史 | 允许 | 不得触发配置修复、任务派发、缓存重建或 OpenClaw 写入。 |
| A100 与 OpenClaw 写入 | 模型/通道/扫码绑定、邮箱和业务数据保存、Gateway 控制、插件配置 | 在接收前返回 `409 / UPGRADE_IN_PROGRESS` | 不创建部分状态；客户端可在终态后由用户或受控逻辑重新提交。 |
| 可排空任务 | 已受理且尚未产生外部副作用的 Agent 任务、后台写任务 | 登记活动请求并在期限内完成；超时则取消整个升级 | 排空失败时不停止 Web、不覆盖文件、不创建快照。 |
| Gateway 到 A100 的本地工具调用 | 邮件查询、草稿、发送确认及后续本地工具 | Web 可用时按协议返回可识别的“升级中”；Web 停止后连接失败也必须被调用方识别为暂不可用 | 只读调用可在 Web 恢复后重试；产生外部副作用的调用必须携带持久幂等键并先查询结果，未定义幂等语义时不得在 `preserve` 中自动重试。 |
| 外部副作用 | 邮件发送、对外消息发送、不可逆第三方写入 | 不在升级窗口内新发起；已执行请求必须记录结果 | 禁止以网络超时或连接失败为依据盲目重试，避免重复发送。 |
| 升级控制 | 上传、确认、取消、状态、恢复 | 仅允许本事务规定的动作 | 上传/确认/取消使用独立管理员授权；状态接口只读且不能触发第二次安装。 |

Gateway 在 `preserve` 期间若意外崩溃并被 systemd 或便携监督器拉起，启动器必须识别持久升级标记：不得启动第二个 Gateway、不得执行会写入用户状态或程序目录的初始化。只有在启动路径满足 `planId: none` 的无写入约束时才允许自动恢复 Gateway；否则保持受控失败并在公共状态标记 `gatewayImpact: degraded`，由 Helper 在事务终态后按既有所有者规则恢复。该行为必须可审计，不能通过关闭 systemd 自动重启或静默改写状态来掩盖。

#### 7.1.2 取消状态机

取消是事务状态转换，不是终止 Helper 进程。`canCancel` 必须由 Helper 的持久阶段决定，Web 只能展示和请求取消，不能自行修改阶段：

| 阶段 | `canCancel` | 取消后的结果 |
| --- | --- | --- |
| `uploading` / `verifying` | 是 | 停止上传或预检，删除该事务受控暂存区，保留脱敏失败/取消摘要；当前服务不变。 |
| `awaiting_confirmation` | 是 | 使本事务授权票据失效，删除暂存包和 `stage/`，保留序号校验结果；不改变运行中的服务。 |
| `quiescing` | 仅在尚未停止 Web、创建快照或移动任何组件前为是 | 解除升级保护并恢复新请求受理；一旦越过该边界立即持久化为不可取消。 |
| `backed_up` / `installing` / `starting` / `validating` / `rolling_back` | 否 | Helper 必须继续完成验收、回滚或断电恢复，不能因浏览器关闭、网络断开、PolicyKit 超时或再次点击取消而中断。 |
| `committed` / `rolled_back` / `failed` | 否 | 已是终态；如需恢复已提交版本，只能新建管理员确认的恢复事务。 |

取消请求必须携带事务 ID 与当前公共状态版本，Helper 在私有记录中以原子方式检查阶段后决定是否接受，避免两个浏览器同时取消或确认。取消与确认竞争时，以 Helper 首个成功持久化的转换为准；另一个请求返回当前阶段，绝不重新开始事务或删除正在使用的暂存、备份和快照。

### 7.2 独立升级助手

升级不能由正在运行的 `a100-web` 进程覆盖自身。必须由独立的 `a100-upgrade-helper` 执行停止、替换、启动、验证和回滚：

- Helper 作为稳定、受信任的本机组件安装在待替换应用目录之外：Deb 使用 `/usr/libexec/a100-private-ai-assistant/a100-upgrade-helper`，便携发布使用 `<release-parent>/.a100-upgrade-helper/a100-upgrade-helper`。它有独立版本和 ABI。普通离线包不能覆盖 Helper，`minimumUpgradeEngine` 高于当前 Helper 时必须拒绝，并使用完整安装包或由已受信任旧 Helper 签名的 Helper 升级流程处理。
- Helper 必须是静态 Go 二进制或等价的独立可执行文件，不得依赖将被替换的系统 Node.js、OpenClaw、原程序目录内的脚本或其模块。任何环境不满足时，Helper 必须仍能执行回滚和断电恢复。
- Web 进程只负责上传、预检、请求管理员确认、创建事务请求和展示状态；它将已校验的事务 ID 交给 Helper 后停止自身。确认不等于授权，Helper 仅接受第 6 节绑定校验通过的一次性本机授权票据。
- Helper 只能按事务 ID 从受控暂存目录读取已签名包，不能接受浏览器传入的任意源路径、目标路径或 Shell 参数。
- Helper 负责写入 `verified`、`quiescing`、`backed_up`、`installing`、`starting`、`validating`、`committed`、`rolling_back`、`rolled_back` 或 `failed` 等持久阶段；每次阶段变更后执行 `fsync`。
- Helper 启动新版本的只读验收模式，完成第 7.6 节定义的分层验收，验证客户配置、应用版本、Node.js、OpenClaw 策略及 Gateway/API 契约后才提交。任何失败均在其进程内恢复旧程序及快照，再解除升级保护。
- Web 服务停止期间，Helper 不提供 HTTP 服务、不绑定 Web 端口，也不接管静态页面；它只将脱敏进度持久化到事务记录。浏览器保留最后一次收到的阶段和“系统正在升级”提示，连接中断时不得误报升级失败或重新提交事务。新 Web 或回滚后的旧 Web 启动后，从同一持久事务记录恢复 `/api/v1/system/upgrade/status/<transaction-id>`，浏览器重连后继续轮询并展示最新阶段。
- Helper 根据实际 Gateway 所有者执行停启：systemd 托管时仅通过匹配本安装根目录的 unit 控制；便携模式时仅终止与本安装根目录、PID 与启动时间匹配的监督进程及子进程。端口被无关进程占用时失败并保持原版本。
- Helper 必须以安装描述中的 Web 所有者执行停启：受管 Web 仅通过记录的监督器控制；桌面 Web 仅终止 PID、启动时间、执行文件摘要和进程组均匹配的进程，并使用同一受控启动器和原运行用户恢复。Web 的 PID 文件丢失、监听端口被不匹配进程占用、启动器不可用或恢复后的运行用户不匹配时，停止替换并保留原版本；不得以 root 直接启动 `a100-web` 作为兜底。
- `a100-upgrade-helper recover --installation-id <id>` 是唯一的断电恢复入口。桌面启动器和匹配本安装的 systemd `ExecStartPre` 都必须在拉起 Web/Gateway 前调用它；Helper 仅根据已 `fsync` 的事务状态恢复旧版本或放行启动，绝不执行升级包内脚本。

### 7.3 状态协议与 Web 恢复展示

升级状态接口是跨 Web 版本的稳定协议，必须包含 `statusSchemaVersion`、`transactionId`、`phase`、`phaseStartedAt`、`updatedAt`、`gatewayImpact`、`canCancel`、`retryAfterSeconds`、脱敏 `errorCode`、`message` 与终态保留截止时间。未知协议版本或阶段不得被页面解释为升级失败；页面应显示“系统正在升级”，按 `retryAfterSeconds` 轮询，并保留可刷新/重连能力。

当旧 Web 停止后，浏览器会暂时无法访问页面接口，这是预期状态：页面保留最后持久化阶段，使用退避重试连接原 Web 地址，不将网络错误转换为失败结果。新 Web 或回滚后的旧 Web 启动后必须读取同一持久事务状态并兼容当前及前一个 `statusSchemaVersion`，再恢复状态接口；不允许浏览器通过刷新或重新提交确认请求触发第二次安装。终态状态至少保留到下一次成功升级或达到审计保留期。

### 7.4 `preserve` 安装

1. 只停止 `a100-web`，不调用会停止 Gateway 的通用 `stop` 命令。
2. 将已校验的 `a100-web` 及可选受管 Agent 插件解包至原程序目录同文件系统的 `.upgrade/<transaction-id>/stage/`，完成权限、摘要、架构、清单和只读预检；`preserve` 不得将 OpenClaw、Node 依赖、通道插件或其他文件写入原目录。
3. Helper 使用“旧 `bin/a100-web` 重命名到 `backup/` -> 暂存新二进制重命名到原路径”的单文件原子替换，并在两个重命名之间持久化事务状态。
4. 使用原环境变量、数据库路径和端口启动新应用的只读验收模式；不得调用当前普通启动中的配置修复或邮箱上下文写入。
5. 按第 7.6 节完成 Web 存活、数据库读取、版本、客户配置、Gateway/API 契约与本地工具受控探针验收，并记录升级前后的 OpenClaw 版本必须完全相同；不要求扫描和哈希整个 OpenClaw 目录，避免 ARM 上无意义的高开销。
6. 验收进程退出后，Helper 必须仍在升级保护下，以原 Web 所有者、启动方式、环境变量和监听地址启动新二进制的**正常服务**；确认其连续至少 30 秒保持健康，且未产生任何已有状态写入后才提交事务。正常服务启动或稳定检查失败则恢复备份二进制并以原方式启动旧服务。
7. 提交事务并解除升级保护。此策略没有状态迁移，不得创建或回写 A100/OpenClaw 数据快照。

此路径不重启 Gateway，通道连接不应中断。浏览器会短暂失去 A100 页面连接，恢复后自动刷新状态。

### 7.5 `replace-runtime` 安装

1. 完成公共备份后停止 `a100-web`，停止 Gateway 监督进程和属于本次安装的 OpenClaw 子进程。
2. 确认进程退出、初始化锁释放且 Gateway 端口不再由本次安装占用。
3. 对 A100 SQLite、`data/mail-agent/`、`data/openclaw-state/`、`data/openclaw-home/` 及安装描述中确认的工作空间创建一致性快照。SQLite 必须先 checkpoint 并使用 Backup API 或 `VACUUM INTO`；其他可变状态优先使用 reflink，不能使用硬链接；不支持 reflink 时串行复制。
4. 将新的 `a100-web`、`openclaw/` 与 `preinstalled-channel-plugins/` 解压到原程序目录同文件系统的暂存目录，校验内容、权限、链接目标、A100 与 OpenClaw 目标版本；不移动或覆盖 `data/openclaw-home` 下的真实工作空间。
5. 按固定顺序覆盖原目录：先备份并替换 `bin/a100-web`，再备份并替换 `openclaw/`，最后备份并替换 `preinstalled-channel-plugins/`。每一次目录重命名都必须持久化事务阶段；旧组件仅存在 `backup/` 中，直至事务提交后的保留期结束。
6. 按签名迁移计划更新与目标 OpenClaw 匹配的受管插件副本；不生成或安装 OpenClaw 一键还原归档，不删除 `data/openclaw-state/extensions/` 中的用户插件及其配置。普通启动不得再次复制插件到程序目录。
7. 使用原 OpenClaw 状态启动目标版本，等待 `/readyz`；ARM 环境最多等待 300 秒，不因为启动慢而重复重启。
8. Gateway 就绪后启动新 A100 应用的只读验收模式，按第 7.6 节验证数据库、模型目录、通道读取、邮箱账户读取、受管插件和版本组合。
9. 验收进程退出后，以原 Web 所有者和启动方式启动正常 Web；在升级保护仍生效时等待 Web 与 Gateway 均连续至少 30 秒通过稳定检查，再提交事务。
10. 验收或正常服务启动失败时停止新 Gateway，按事务逆序恢复原目录组件并恢复升级前状态快照，然后启动原版本。
11. 验收成功后提交事务，并按保留策略清理 `backup/` 中的旧组件和状态快照。

该路径会暂时中断聊天和通道连接，但不会要求用户重新配置模型、重新录入邮箱或重新绑定通道。OpenClaw 自身若对状态做不可逆迁移，必须依靠升级前快照完成回滚。

### 7.6 分层验收与提交条件

普通 `/api/health` 仅能证明 Web 监听器可响应，不能单独作为升级验收或提交依据。Helper 的只读验收必须按固定顺序执行并记录每一层的脱敏结果；任何一层失败均不得提交：

1. **进程与绑定**：目标 Web 以 `--upgrade-validate` 启动并确认预期 PID、服务用户、监听地址和安装根目录；不得由无关进程占用端口。
2. **A100 数据库**：使用只读连接打开 SQLite，确认已声明的 schema 版本和关键配置可读取；不得执行迁移、checkpoint、修复或写入。
3. **Gateway 运行态**：`preserve` 校验原 Gateway PID 未变化、协议契约匹配且 `/readyz` 可读；`replace-runtime` 校验目标 Gateway 的 `/readyz`、服务用户、目标版本和协议契约。
4. **受管状态可读性**：只读取模型目录、通道绑定、邮箱账户、工作空间清单和受管插件所有权清单，确认其格式与目标版本兼容；不得重新绑定、扫描二维码、刷新插件注册表或重建工作空间。
5. **本地工具协议**：仅使用不产生外部副作用的 loopback `capabilities` 或等价只读探针，确认 Gateway 与新 Web 的本地工具协议、鉴权和错误码兼容。不得在验收中发送企业微信消息、发送邮件、调用第三方写接口或生成草稿。

验收 API 必须与用户页面健康 API 区分，且只接受 Helper 传入的一次性受限令牌；它不能被浏览器或 Gateway 用来绕过升级保护。验收完成后，Helper 保存每层结果摘要、版本与协议值，不保存邮箱内容、凭据、完整配置或外部路径。

### 7.7 关键升级流程图

#### `preserve`：Web-only 包保持 Gateway 运行；受管插件包短暂重启 Gateway

```mermaid
sequenceDiagram
    autonumber
    actor U as 管理员
    participant W as A100 Web
    participant H as 稳定 Helper / 启动器
    participant F as 原目录与 .upgrade
    participant G as OpenClaw Gateway

    U->>W: 上传并确认 preserve 包
    W->>W: 校验签名、摘要、安装身份、序号、兼容性和空间
    alt 预检失败或用户取消
        W-->>U: 返回失败原因；服务保持原状
    else 预检通过
        W->>H: 创建 stage 并预检新 a100-web
        H->>F: 在服务运行时完成暂存、权限和摘要校验
        W->>W: 获取升级锁，拒绝新写入并排空在途请求
        alt 排空超时
            W-->>U: 解除保护并显示冲突摘要
        else 排空完成
            W->>H: 经受限 IPC 提交事务 ID
            Note over G: Gateway 持续运行；本地工具调用按协议处理
            H->>W: 请求 Web 优雅停止
            Note over U,H: 页面保留最后阶段；暂时无法查询进度
            Note over G: 只读本地工具可在恢复后重试；外部副作用不得盲目重试
            H->>F: 最终复核 stage 摘要
            H->>F: 备份旧二进制，原子替换 bin/a100-web
            H->>W: 启动新 Web 的只读验收模式
            alt 验收通过
                H->>W: 以原用户启动正常 Web 并稳定检查
                H->>F: 提交事务，保留备份至保留期结束
                W-->>U: 恢复服务并展示最终结果
            else 验收失败
                H->>F: 恢复旧 bin/a100-web
                H->>W: 启动旧 Web
                W-->>U: 已回滚；用户状态未写入、未回退
            end
        end
    end
```

#### `replace-runtime`：A100 与 OpenClaw 一起升级

```mermaid
sequenceDiagram
    autonumber
    actor U as 管理员
    participant W as A100 Web
    participant H as 稳定 Helper / 启动器
    participant F as 原目录与 .upgrade
    participant S as 用户状态快照
    participant G as OpenClaw Gateway

    U->>W: 上传并确认 replace-runtime 包
    W->>W: 完成双重校验、契约检查和空间计算
    W->>H: 创建完整 stage 根视图并预检运行时
    H->>F: 服务运行时完成解包、布局、链接和摘要校验
    W->>W: 获取升级锁，拒绝新写入并排空请求
    W->>H: 提交事务 ID
    H->>W: 优雅停止 Web
    Note over U,H: 页面保留最后阶段；暂时无法查询进度
    H->>G: 停止本安装的 Gateway 监督进程及子进程
    H->>S: 创建数据库、密钥、OpenClaw 状态和工作空间快照
    H->>F: 最终复核 stage 根视图和目标运行时
    H->>F: 按顺序备份并覆盖 Web、openclaw、受管插件
    H->>S: 执行签名声明的状态迁移
    H->>G: 启动目标 Gateway 并等待 readyz
    H->>W: 启动目标 Web 的只读验收模式
    alt Gateway 与 Web 均验收通过
        H->>W: 以原用户启动正常 Web 并稳定检查
        H->>F: 提交事务，延后清理备份
        W-->>U: 升级成功，恢复正常操作
    else 任一步失败或超时
        H->>G: 停止目标 Gateway
        H->>F: 按逆序恢复原目录组件
        H->>S: 恢复升级前状态快照
        H->>G: 启动原 Gateway
        H->>W: 启动原 Web
        W-->>U: 已回滚并展示脱敏诊断
    end
```

#### 断电或 Helper 异常后的恢复

```mermaid
sequenceDiagram
    autonumber
    participant B as systemd / 稳定启动器
    participant H as a100-upgrade-helper
    participant T as 持久事务记录
    participant F as 原目录与 backup
    participant S as 用户状态快照

    B->>H: 启动前执行 recover(installationId)
    H->>T: 读取并校验 fsync 阶段和组件移动记录
    alt 事务已 committed
        H-->>B: 放行，启动原目录中的已提交版本
    else 尚未覆盖任何组件
        H->>F: 清理受控 stage，保留审计记录
        H-->>B: 放行，启动旧版本
    else 已覆盖组件或已开始状态迁移
        H->>H: 停止残留的新 Web/Gateway 进程
        H->>F: 按记录逆序恢复 backup 组件
        H->>S: 恢复状态快照（仅 replace-runtime）
        H->>T: 写入 rolled_back 并 fsync
        H-->>B: 放行，启动已恢复的旧版本
    end
```

## 8. 数据迁移与回滚

### 8.1 显式、可审计的状态迁移

运行时初始化产生的配置变更必须视为状态迁移，不能再由普通启动脚本隐式执行。包括 OpenClaw 配置补全、受管插件物化/注册、插件启用状态调整、工作空间身份文件写入和插件注册表刷新。

- 每个变更必须属于签名的 `stateMigrations.planId`，并在发布资料中定义迁移 ID、目的、适用来源版本、精确读写范围、幂等条件、前置检查、完成标记与回滚方式。
- 迁移实现只能位于已安装且受信任的升级引擎中；升级包可声明迁移 ID，但不得携带或执行任意 Shell、JavaScript 或其他动态脚本。目标设备不支持该 ID 时必须在停止服务前拒绝。
- Helper 在快照完成、原目录组件覆盖后执行迁移；每个步骤都写入事务审计记录。启动新 Gateway/Web 时只允许验证迁移结果，普通启动不得再次根据猜测修复用户状态。
- 迁移必须可重复执行且不会重新启用用户手动禁用的通道或覆盖用户插件配置。无法逆转的 OpenClaw 状态迁移只能在完整快照已验证可恢复时执行。
- `planId: none` 时，升级后启动路径对已有用户状态必须无写入。任何需要新增初始化逻辑的版本，必须先定义新的迁移计划并完成回滚测试。

新增 `schema_migrations` 表管理 A100 数据库版本。当前数据库仅在启动时创建固定表，因此在任何会改变 A100 表结构的包发布前，必须先交付此迁移框架、旧版本读取检查和回滚测试。迁移遵循以下规则：

- 优先使用新增表、字段和索引等向后兼容变更。
- 删除字段、重写凭据或大批量转换必须拆成独立版本，并具备明确回滚路径。
- 迁移只在所有文件校验、快照和停机步骤完成后执行。
- 新应用健康检查失败时，`preserve` 仅恢复旧二进制；包含数据库或状态迁移的 `replace-runtime` 才恢复旧二进制和升级前数据库快照。
- `replace-runtime` 失败时同时恢复 OpenClaw 程序和状态快照，不能用新状态强行启动旧版本。
- 回滚不读取升级包中的用户配置，也不把包内默认配置覆盖到本机。

升级历史保存到事务根目录的 `history.jsonl` 或独立 SQLite 表，记录包摘要、应用版本、内部序号、OpenClaw 策略、源/目标版本、架构、客户类型、开始和结束时间、结果及是否回滚。日志不得记录 API Key、邮箱密码、授权码、外部路径或完整配置内容。

断电恢复依赖持久化事务日志：原目录组件覆盖前断电继续使用旧版本；任一组件已覆盖但尚未提交时，稳定 Helper 或启动器恢复备份组件。仅 `replace-runtime` 恢复已创建的状态快照；`preserve` 不得回写用户状态，不能反复尝试未确认的新版本。启动器只读取事务根目录中的已 `fsync` 状态；它不运行升级包内脚本，也不根据猜测重试。

自动回滚仅适用于 `committed` 之前的事务。提交后的新业务数据、会话或 OpenClaw 状态可能已经由新版本写入，系统不得因延迟健康告警自动切回旧版本。提交后出现故障时，系统保留诊断、告警和管理员可发起的“恢复事务”；该事务必须重新评估兼容性、创建新快照并显示可能的数据影响，不能复用旧事务直接回滚。

## 9. 页面流程和升级说明

用户选择升级包后，页面显示：

- A100 版本和内部发布序号。
- 架构和客户类型。
- OpenClaw 处理方式。
- 当前 OpenClaw 版本和包要求的目标版本。
- 是否需要停止 Gateway 及预计影响。
- 完整性、签名、兼容性和磁盘空间校验结果。

`preserve` 的确认文案建议为：

> 本次升级 A100 应用。若包包含受管 Agent 插件，将短暂重启 OpenClaw Gateway 以加载该插件；不会替换 OpenClaw 本体、Node 依赖、通道插件、模型、通道、邮箱账户、凭据、会话或工作空间。升级期间 A100 页面会短暂断开。

`replace-runtime` 的确认文案建议为：

> 本次将把 OpenClaw 程序从 {currentVersion} 替换为 {targetVersion}，并同步替换匹配的通道插件。现有配置、凭据、会话、邮箱和工作空间将保留。聊天及通道连接会暂时中断，ARM 设备恢复可能需要数分钟；失败时由升级事务自动回滚。

页面必须显示持久、可恢复的进度，而非单一加载动画。每个事务至少展示阶段、阶段说明、开始时间、最近更新时间、是否允许取消、是否会中断 Gateway 和最终结果：

| 阶段 | 面向用户的提示 | 允许动作 |
| --- | --- | --- |
| `uploading` / `verifying` | 正在上传或校验升级包，尚未改变本机程序 | 取消上传 |
| `awaiting_confirmation` | 校验通过，等待确认；展示版本、架构、策略和影响 | 确认或取消 |
| `quiescing` | 系统正在升级，正在等待现有任务结束；新操作已暂停 | 仅在第 7.1.2 节规定的可取消边界前取消，否则仅查看状态 |
| `backed_up` / `installing` | 已完成备份，正在替换受控程序文件 | 仅查看状态 |
| `starting` / `validating` | 正在启动并验证新版本 | 仅查看状态 |
| `committed` | 升级成功，已恢复正常操作 | 返回页面 |
| `rolling_back` / `rolled_back` / `failed` | 升级未完成，正在或已恢复原版本；展示可操作错误摘要 | 查看详情、重试 |

状态接口在 Web 服务停止期间会暂时不可查询；页面必须保留最近一次持久化阶段并显示“系统正在升级”，以退避方式重试原 Web 地址。新 Web 或回滚后的旧 Web 恢复后，状态接口继续提供同一事务的最新阶段；浏览器不能再次提交同一个事务。升级页面只能显示本机实际检测到的架构，不能把 ARM64 写死。进度更新须节流，且不得在状态或日志中包含 API Key、邮箱密码、授权码、外部路径和完整 OpenClaw 配置。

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
- 便携发布仅支持安装目录所有者从本机浏览器升级；以 root、不同用户或网络远程浏览器请求的升级操作必须拒绝。该判断只能使用实际对端连接信息或本机受限 IPC，不能信任 `X-Forwarded-For` 等可伪造请求头；一旦部署在反向代理后，必须使用独立管理员认证和受信任代理配置，未满足时拒绝升级操作。普通只读访问策略不因此改变。

## 11. 打包与发布规则

- 安富华和华富继续使用 `config/customer-profiles.json`；升级包必须绑定对应 `customerProfile`，不同客户之间默认禁止交叉安装。
- AMD64 和 ARM64 分别打包，禁止依赖安装时动态转换架构。
- 完整 Deb 安装包负责首次写入原程序目录、创建安装身份记录和安装稳定 Helper；Deb 的文件清单不得持续管理可由离线升级覆盖的 `bin/a100-web`、`openclaw/` 和 `preinstalled-channel-plugins/`。离线升级包仅由 Helper 覆盖这三类白名单组件，绝不覆盖 `dpkg` 管理的稳定文件。
- 完整 Deb 的 `postinst`、桌面入口和 systemd unit 只能调用稳定启动器，不得再调用原目录中的 `scripts/sta100.sh`、`run-with-logs.sh` 或运行时初始化脚本。首次迁移包必须验证旧 Deb 所有权、停止原服务并显式迁移后再改变该调用关系；迁移失败时恢复旧入口和旧运行目录。
- `preserve` 包不携带 OpenClaw，可显著减小包体，作为常规发布方式。
- 只有确实需要升级或修复 OpenClaw 时才发布 `replace-runtime` 包，并完成状态迁移、通道、模型和回滚实机验证。
- 每个包均由发布私钥签名；私钥不得放入源码、构建产物或目标设备。
- 发布流水线必须为每个架构验证目标系统 Node.js 版本、OpenClaw 版本、通道插件版本及原生模块 ABI；`replace-runtime` 不能只因 `openclaw/package.json` 版本一致就视为兼容。
- 所有打包脚本必须从项目根目录 `version` 读取版本：Deb 文件名、tar/zip 文件名、应用二进制版本和离线升级清单的 `appVersion` 必须一致。打包命令不得通过环境变量覆盖该版本。
- OpenClaw 官方在线升级仍保持禁用；`replace-runtime` 是唯一允许改变随包 OpenClaw 版本的受控路径。

### 11.1 完整 Deb 的迁移、再安装与卸载

首次完整 Deb 安装必须以 Deb 内的签名运行时种子归档、签名清单和稳定 Helper 建立初始运行时。Helper 校验客户类型、架构、清单、签名、摘要、白名单和目标空目录后，以与离线升级一致的受控暂存/原子移动流程写入 `/opt/a100-private-ai-assistant`，并创建安装身份、受管运行时清单及启动描述；验证失败时不得留下半写入运行时。种子归档仅用于首次安装、原目录为空的受控重建或管理员明确确认的迁移，常规 `postinst` 不得直接解压普通目录。

首次将旧版完整 Deb 迁移到“稳定 Helper + 原目录受控运行时”布局时，安装器必须创建独立迁移事务：识别旧 Deb 文件所有权和服务用户、停止本安装的 Web/Gateway、校验安装身份与现有受管文件、备份旧启动入口，再安装稳定 Helper、启动器、PolicyKit 规则和新的运行时清单。迁移运行时同样只能由 Helper 验签种子归档后写入；任何一步失败都必须恢复旧启动入口、旧运行目录和原服务；不得把迁移当作普通 `postinst` 的无条件覆盖操作。

常规 `apt/dpkg` 再安装或升级只允许更新 dpkg 所有的稳定组件，例如 Helper、启动器、systemd/桌面入口、PolicyKit 规则和只读引导资源。它不得解压、删除、修复或重置 `/opt/a100-private-ai-assistant` 下由离线事务管理的运行时、`data/`、`logs/`、`.upgrade/` 备份、升级审计、安装身份或用户密钥；若稳定启动器接口与现有运行时不兼容，安装必须失败并保留旧入口，而不是以新入口强行启动旧运行时。

`apt remove` 必须停止并禁用本安装的 Web/Gateway 和相关 timer，移除 Deb 所有的稳定文件，但保留运行时、用户状态、日志、升级备份、审计、安装身份和密钥，以便重新安装后恢复。`apt purge` 也不得在 maintainer script 中静默删除客户数据或密钥；它只能清理 Deb 自身的配置记录和已停止的服务定义。需要不可逆删除全部 A100 数据时，另行提供本机管理员执行的显式数据清除命令，要求输入 `installationId`、展示将删除的目录并产生审计记录；该命令不属于升级流程。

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
10. 上传、备份、原目录组件原子覆盖、数据库迁移、Gateway 启动和应用验收各阶段断电恢复。
11. 磁盘不足、文件权限错误、管理员取消授权和残留进程处理。
12. 重复点击、两个浏览器同时安装、与重启/扫码/模型保存并发时只能有一个事务生效。
13. 升级前后 `memory-core` 保持启用，且设置页面不重新出现还原或记忆开关。
14. ARM 弱资源设备上校验、备份、启动时间、峰值内存和磁盘空间满足要求，不出现超时后反复重启。
15. `version` 缺失、格式非法、二进制版本、包名和升级清单版本不一致时，构建或打包必须失败。
16. 升级保护期间，模型、通道、扫码绑定、Gateway 重启、邮箱、Agent 请求和业务写入均返回 `UPGRADE_IN_PROGRESS`；提交或回滚后自动恢复。
17. Web 服务停止、浏览器刷新、Helper 重启和断电恢复后，升级阶段、进度和最终结果仍可读取，且不能重复执行同一事务。
18. `preserve` 期间企业微信、飞书、微信、Telegram、WhatsApp 等已连接通道的 Gateway PID、版本和连接状态保持不变；不依赖 A100 本地工具的消息可正常处理。依赖本地工具的只读请求按协议恢复后重试，外部副作用请求不重复执行；A100 侧新写请求被拒绝。
19. 升级前后邮箱密钥文件、真实 `workspace`、OpenClaw 状态数据库、受管插件与用户插件均按各自策略保留；任何未识别的外部状态路径必须失败而非忽略。
20. 验收模式不得修改 OpenClaw 配置、邮箱上下文、插件注册表、SQLite 或工作空间；普通启动副作用与验收模式严格隔离。
21. Helper 公钥轮换、未知/撤销密钥、二次验签、包暂存篡改、序号持久化与包过期清理均须测试。
22. systemd 托管、便携监督进程、端口被无关进程占用、服务用户不匹配、Node.js 或原生模块 ABI 不兼容时，均在切换前安全失败。
23. 完整 Deb 安装、离线升级、Deb 再安装/卸载和回滚后，`dpkg` 管理的稳定文件与原目录中允许离线覆盖的运行时组件互不覆盖；完整 Deb 不得静默重置用户状态。
24. Web-only `preserve` 仅原子替换 `bin/a100-web`；受管插件 `preserve` 仅可额外替换签名清单列出的 `preinstalled-channel-plugins/<plugin-id>` 与 `data/openclaw-state/extensions/<plugin-id>` 双目录，并重启 Gateway。两者均不替换 OpenClaw、Node 依赖、通道插件或用户插件；`replace-runtime` 才可按白名单完整替换 `bin/a100-web`、`openclaw/` 和 `preinstalled-channel-plugins/`。
25. 同一 `releaseSequence` 的相同摘要可以幂等重试，不同摘要必定拒绝；旧序号和未记录序号的恢复场景均符合反降级规则。
26. 安装身份记录损坏、客户类型/架构不匹配、路径逃逸、错误所有者和可变品牌文件被修改时，Helper 均安全拒绝，且不影响已运行版本。
27. 每个状态迁移计划都覆盖正常执行、重复执行、用户禁用通道、迁移中断、迁移失败回滚和审计记录；`planId: none` 的正常启动不得写入已有用户状态。
28. 新旧运行时缓存按指纹隔离，缓存损坏可重建；日志不进入事务快照且升级期间的诊断日志可保留。
29. 升级保护拒绝新写入并正确排空已受理请求；排空超时不停止服务、不覆盖原目录组件，并展示脱敏冲突信息。
30. Helper 在没有 Node.js、OpenClaw 或新暂存组件可用的条件下仍能完成状态查询、回滚和断电恢复；IPC 目录/Socket 的符号链接、所有者和摘要篡改均被拒绝。
31. 新 Web 与回滚后的旧 Web 均能读取当前及前一个状态协议版本；断线重连不会重复确认或重复安装。
32. `committed` 前自动回滚，`committed` 后故障只能进入管理员确认的恢复事务，不能自动覆盖后续产生的状态。
33. 稳定启动器接口版本不足、运行时布局未知、顶层脚本需要更新、受管运行时清单不匹配或发现原目录人工修改时，离线升级必须在停机前拒绝；完整 Deb 迁移不得覆盖数据和日志。
34. `replace-runtime` 的暂存根视图与覆盖后的原目录均验证 OpenClaw/插件相对链接和 Node 模块解析；当前或未来的启动脚本不得在验收后写入 `openclaw/`、`preinstalled-channel-plugins/`。
35. `preserve` 在 Gateway 持续运行时失败，仅恢复旧 Web 二进制，不创建或回写数据库、OpenClaw 状态、邮箱密钥和工作空间快照；已处理外部消息不会被回退。
36. Web 停止期间浏览器保留最近阶段、不会将连接失败显示为升级失败或重复提交；新 Web 与回滚后的旧 Web 均能从持久事务记录恢复状态接口和最终结果。
37. 大体积 `replace-runtime` 包在服务运行时完成暂存和摘要计算；确认后的停机窗口只包含最终复核、快照、组件覆盖、迁移和验收。
38. `preserve` 在运行中 Gateway 与新 Web 的 Gateway API、本地工具协议兼容时才允许提交；协议未知、不兼容或含未定义幂等副作用时必须拒绝，不能只凭 OpenClaw 版本放行。
39. Web 停机窗口内 Gateway 调用本地工具的只读重试、外部副作用去重、网络断开与恢复后的结果查询均符合协议，不会重复发邮件或重复执行第三方写入。
40. Gateway 在 `preserve` 期间崩溃、systemd `Restart=always` 或便携监督器重启时，不产生第二个进程、不执行隐式状态/程序目录写入；无法安全自动恢复时公共状态准确标记 `gatewayImpact: degraded`。
41. Helper 私有事务记录、包路径、签名结果和备份元数据不能由 Web 服务用户读取或修改；`public-status.json` 只含脱敏字段，篡改、缺失或所有者异常时不会影响 Helper 的恢复决策。
42. 分层验收分别覆盖 Web 监听、数据库只读、Gateway `/readyz`、受管状态可读性和无副作用本地工具探针；验收不得发送企业微信消息、邮件或其他外部写请求。
43. 旧 Deb 到新布局的首次迁移、普通 Deb 再安装、`apt remove`、`apt purge`、稳定启动器更新失败和显式数据清除均符合第 11.1 节的数据保留、回退和审计规则。
44. Deb 的首次安装和空目录受控重建仅通过 Helper 验签的运行时种子归档完成；签名、摘要、架构、客户类型、目标目录或首次启动验证失败时，不得留下可启动的半成品运行时。
45. 升级授权票据严格绑定事务 ID、包摘要、序号、策略、影响摘要和有效期；浏览器请求、伪造写请求头、过期票据、不同包或不同事务均不能复用授权。
46. `uploading`、`verifying`、`awaiting_confirmation` 和可取消的 `quiescing` 能安全取消；进入备份、覆盖、启动、验收或回滚后，浏览器关闭、断线和取消请求均不能中断 Helper。
47. Web 为受管监督器或官方桌面启动器所启动时，升级后以同一运行用户、受控环境、监听地址和启动方式恢复；手工/未知 Web、PID 重用、端口被不匹配进程占用或恢复用户不一致时拒绝替换且保留原服务。
48. `preserve` 声明任何状态迁移、不同数据库 schema 或非 `none` 的 `planId` 时，打包器和 Helper 均拒绝；同类变更仅能在通过完整快照/回滚测试的 `replace-runtime` 路径执行。
49. `quiescing` 到 `committed` 或回滚终态之间点击桌面入口、执行普通启动命令、systemd 自动拉起和 Gateway 自动重启时，启动围栏不得产生第二个 Web/Gateway，也不得与 Helper 竞争端口或清理事务。
50. 暂存完成后人为耗尽磁盘空间、预分配失败、服务停止后快照失败等场景均在移动原目录组件前恢复旧 Web/Gateway；不得留下“服务已停止且无法继续”的升级事务。
51. 新二进制的只读验收成功但正常服务启动失败、监听失败、运行用户错误或 30 秒稳定检查失败时，事务必须在 `committed` 前恢复旧二进制及旧服务。
52. `preserve` 受管插件升级期间，旧 Gateway、残留派生进程或其它监督器仍能访问 `127.0.0.1:18789`，但新的 `a100-openclaw-gateway.service` 因重复实例或 `EADDRINUSE` 启动失败时，必须识别实际监听 PID 与 systemd cgroup 的归属；端口健康不能伪造提交成功，页面状态、审计日志和最终事务状态必须与 Gateway 实际恢复结果一致。

## 13. 编码实施顺序与放行

1. 固定根目录 `version`、统一构建/包名版本读取，并在 CI 校验版本一致性。
2. 先交付稳定启动器、启动围栏、受保护安装身份记录、签名运行时种子归档和独立 Helper；改造 Deb 的 `postinst`、桌面入口与 systemd unit，并调整文件所有权，使原程序目录中允许覆盖的组件不再由 `dpkg` 持续管理。
3. 定义并固定升级包清单、签名、公钥轮换、运行时种子/启动器契约、Gateway API/本地工具契约、受管运行时与插件所有权清单、安装身份校验、迁移计划、IPC 权限、绑定授权票据、Web 启动描述和版本化状态协议。
4. 将启动期的模型修复、邮箱上下文同步和其他 OpenClaw 写入改为显式状态迁移；先消除 `bootstrap-state.sh` 对程序目录的写入，交付只读验收模式和 `planId: none` 时正常启动无隐式写入的约束。在此之前由打包器和 Helper 禁止生成或安装 `replace-runtime` 包。
5. 实现升级保护、路由/任务副作用分类、活动请求排空、幂等外部调用、私有事务与公共状态隔离、持久进度恢复展示、取消状态机、实际磁盘预留、预停机暂存和 `preserve` 包的双重校验；验证 Deb 与便携目录的所有者/权限模型。
6. 实现同文件系统暂存、单文件原子覆盖、验收模式到正常服务的 30 秒稳定检查、`preserve` 无状态回滚、自动恢复和断电恢复；完成 AMD64 与 ARM64 的 `preserve` 实机验证后投入常规使用。
7. 再实现 `replace-runtime` 的多目录事务覆盖、状态快照、显式状态迁移、Gateway 切换和跨版本回滚。
8. 只有目标 OpenClaw 版本、缓存重建、插件所有权迁移和通道状态迁移完成完整兼容验证后，才允许生成对应的 `replace-runtime` 正式包。

第一阶段先交付 `preserve` 能降低风险，但最终包格式从一开始就保留并强制校验 `openclawPolicy`，避免后续新增 OpenClaw 覆盖能力时破坏已发布升级流程。第 1 至第 6 项完成并通过第 12 节中 `preserve` 相关验收项后，才允许生成首个 `preserve` 内部验证包；`replace-runtime` 必须继续等待第 7、8 项及其专属阻断条件全部通过。

## 14. 授权启动诊断与当前 preserve 链路验收

Web 的升级请求没有交互式终端，也不依赖 PolicyKit 图形认证代理。Deb 安装时仅为已识别的 A100 服务用户生成 `/etc/sudoers.d/a100-private-ai-assistant-offline-upgrade`：该用户只能免密执行 root 所有的 `/usr/libexec/a100-private-ai-assistant/a100-upgrade-authorize`，不能直接执行 Helper 或其他 root 命令。Web 使用 `sudo -n` 调用授权程序；授权程序只接受固定的 `install --background` 与 `recover` 参数组合，并强制校验事务 ID、导入包路径、应用根目录、状态目录和启动器后才执行独立 Helper。`sudoers` 缺失或当前服务用户不匹配时明确返回 `UPGRADE_SUDO_NOT_AUTHORIZED`，提示重新安装完整 Deb；不得回退到交互式 `pkexec`，也不得把通用 root 权限授予 Web 或普通用户。

Helper 的短期授权入口通过固定 JSON 协议返回启动失败码、阶段和系统错误号；Web 仅接受白名单中的诊断字段，不向日志或页面复制任意命令输出。失败阶段区分进程归属、安装身份、导入包读取、状态目录、全局锁、现有事务、受理状态写入和后台进程启动。A100 Web 日志记录事务 ID、固定错误码、阶段、退出码和系统错误号；Helper 有权限写入时同时记录 `.upgrade/state/upgrade-helper.log`。未进入 Helper 的认证失败只能出现在 Web/系统认证日志中，不能要求不存在的 Helper 事务日志承担诊断。

暂存新 Web 使用 `.upgrade/<transaction-id>/stage/bin/a100-web`，与 `--upgrade-validate` 的 `bin/a100-web` 布局契约一致。验收失败必须非零退出，并受执行超时限制；进入覆盖前完成该只读验收。`public-status.json` 写入后显式设置 `0644`，不依赖 root/PolicyKit 的 `umask`；私有状态与日志仍为 `0600`。

停止 Web 后的空间、备份和替换错误必须恢复旧 Web，不能只记录 `failed` 后离开。重启沿用被验证 Web 的监听地址、运行用户和应用根目录，禁止使用请求 Host 头决定恢复端口。健康检查使用 Helper 自身的 HTTP 客户端，验证 A100 的健康响应，不依赖额外安装 curl，也不把无关进程返回的 HTTP 200 当作成功。

Web 停机可能发生在安装受理响应到达浏览器之前；网络断开时页面继续查询持久状态，不能据此直接报告“升级未启动”。状态展示必须核对本次事务 ID，不能将上次升级成功当作本次结果。终态展示成功、失败或回滚结果，恢复关闭按钮；成功后刷新页面读取新版本。进度显示当前百分比，阶段和诊断提供中英文提示。

回滚前停止属于本安装的 Web 进程，再原子恢复旧二进制和旧发布序号；恢复启动和健康检查失败时必须报告失败，不能无条件声明已回滚成功。`recover` 与安装使用同一个全局锁，禁止恢复命令与有效升级任务并发；在旧程序尚未移入备份前中断时恢复旧服务，而非盲目寻找尚未产生的备份。旧服务恢复或回滚失败的事务允许再次执行 `recover`，保留备份直至恢复成功，不能因事务已标记 `failed` 而跳过恢复。

当前自动化使用真实 Web/Helper 二进制和隔离的 Linux 进程覆盖：正常替换、后台受理/执行、严格 umask、验收失败、启动失败回滚、新进程已启动但启动器失败的回滚、停机后备份错误恢复、回滚失败后再次恢复、无关健康监听器拒绝及恢复锁冲突。测试校验原监听地址可用、程序及备份摘要、发布序号和用户配置保留。实际 ARM 桌面的 PolicyKit 认证及 root 到服务用户的权限切换仍须在目标主机验证。

此修复同时涉及 Web、独立 Helper 与启动器。只导入原有 Web-only ZIP 不会更新系统 Helper；目标机器需更新包含对应 Helper/启动器的完整安装包或经维护确认的这几个程序文件。旧测试产物不自动获得这些修复。
