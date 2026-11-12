# 客户定制打包说明

客户差异集中维护在 `config/customer-profiles.json`。每个 profile 只描述发布资源和系统页联系信息，不参与业务逻辑、OpenClaw 配置或数据库初始化。

| Profile | 用途 | Logo | 系统页邮箱 | 网站 |
| --- | --- | --- | --- | --- |
| `anfu` | 默认安富华方式，Logo 与图标统一维护 | `info/anfu/安富华logo.png` | `support@avwainfo.com` | 显示 `https://www.avwainfo.com` |
| `huafu` | 华富电子方式 | `info/huafu/华富电子logo.png` | `wangxl@dg-huafu.cn` | 不显示 |
| `dingtu` | 丁图 / Stratronix 方式 | `info/dingtu/red_logo.png` | `info@stratronix.ai` | 显示 `https://www.stratronix.ai` |

## 打包

统一入口为 `scripts/package-profile.sh`，默认等同于原有打包方式：

```bash
./scripts/package-profile.sh --profile anfu --format deb
```

华富 Debian 包：

```bash
./scripts/package-profile.sh --profile huafu --format deb
```

丁图 / Stratronix Debian 包：

```bash
./scripts/package-profile.sh --profile dingtu --format deb
```

默认安富华包沿用 `a100-private-ai-assistant_<版本>_<架构>.deb` 文件名；其他客户会在文件名中加入 profile，例如 `a100-private-ai-assistant-huafu_1.0.0_arm64.deb`。Debian 包内的 package 名保持一致，方便在目标设备上正常升级。

Debian 架构默认沿用原脚本的 `arm64`；本机 x86 可显式指定：

```bash
A100_DEB_ARCH=amd64 ./scripts/package-profile.sh --profile huafu --format deb
```

归档格式可使用 `--format tar` 或 `--format zip`。底层仍调用现有 `package-deb.sh`、`package-release.sh` 和 `package-zip.sh`，因此架构校验、OpenClaw 固定版本、依赖和发布目录规则保持一致。

## 配置驱动发布

正式交付可使用 `config/release-package.json` 和统一入口：

```bash
./scripts/package-from-config.sh --config config/release-package.json
```

配置集中定义 Deb 版本、目标架构、客户 profile，以及是否构建离线升级 ZIP、升级包版本和签名密钥。`releaseSequence` 不再配置，入口根据每个升级包版本自动计算，文件名、签名清单和校验结果使用同一个推导值。Deb 与离线升级包允许使用不同版本：入口会在临时源码副本中分别写入对应 `version`，不会修改当前工作区的根目录 `version`，也不会改变原有 `package-deb.sh`、`package-offline-upgrade.sh` 或 `package-profile.sh` 的行为。

`offlineUpgrade.pluginUpdates` 是受管智能体插件的显式升级开关。例如当前配置中的 `"a100-mail": true` 表示离线 ZIP 同时更新 A100 Web、随包 `a100-mail` 源和运行副本；设置为 `false` 或移除该项时，ZIP 只更新 A100 Web，目标设备上的该插件完全保留。新增其它应用插件时，先在 `config/managed-agent-plugins.json` 登记其固定源目录和运行副本目录，再在 `pluginUpdates` 中单独设为 `true`。这样发布人只为本次确有改动的插件开关更新，未改动插件不会被覆盖或触发 Gateway 重启。

旧字段 `offlineUpgrade.managedAgentPlugins` 仍可读取，便于已有自动化配置平滑迁移；同一配置中不能同时使用它和 `pluginUpdates`。

发布前可只做配置、客户 profile、受信任密钥和私钥匹配检查：

```bash
./scripts/package-from-config.sh --config config/release-package.json --check
```

`signingKeyPath` 必须指向发布机上的 Ed25519 私钥，不得提交到仓库。入口会确认该私钥导出的公钥与 `config/upgrade-trusted-keys.json` 中的 `signingKeyId` 一致；不一致或不可读时不会开始构建。

离线升级 ZIP 仅支持当前已实现的 `preserve` 策略，即只替换 `a100-web` 并保留 OpenClaw、插件和用户状态。构建完成后，入口会使用升级 Helper 校验 ZIP 的签名、摘要、架构、客户 profile 和邮件工具协议，再发布最终文件。

`cleanPreviousOutputs: true` 的范围被严格限定为配置推导出的同一客户、同一架构、同一版本文件名。例如它仅会替换 `a100-private-ai-assistant_1.0.0_arm64.deb` 与 `a100-private-ai-assistant-1.0.1-anfu-linux-arm64-upgrade.zip` 这样的精确目标；不会扫描、递归删除或清空 `release/`。设为 `false` 时，若目标文件已存在，发布会失败并保留该文件。包内仍保留 `releaseSequence`，用于升级顺序和重复包校验。

## 扩展新客户

在 `config/customer-profiles.json` 增加 profile，并提供 `logoSource`、`desktopIconSource`、`logoAsset`、`supportEmail` 和 `supportWebsite`。`supportWebsite` 为空时系统页不渲染网站行。完成资源和 profile 校验后，使用同一个打包入口即可构建，不需要修改业务页面或功能模块。
