# 客户定制打包说明

客户差异集中维护在 `config/customer-profiles.json`。每个 profile 只描述发布资源和系统页联系信息，不参与业务逻辑、OpenClaw 配置或数据库初始化。

| Profile | 用途 | Logo | 系统页邮箱 | 网站 |
| --- | --- | --- | --- | --- |
| `anfu` | 默认安富华方式，Logo 与图标统一维护 | `info/anfu/安富华logo.png` | `support@avwainfo.com` | 显示 `https://www.avwainfo.com` |
| `huafu` | 华富电子方式 | `info/huafu/华富电子logo.png` | `wangxl@dg-huafu.cn` | 不显示 |

## 打包

统一入口为 `scripts/package-profile.sh`，默认等同于原有打包方式：

```bash
./scripts/package-profile.sh --profile anfu --format deb
```

华富 Debian 包：

```bash
./scripts/package-profile.sh --profile huafu --format deb
```

默认安富华包沿用 `a100-private-ai-assistant_<版本>_<架构>.deb` 文件名；其他客户会在文件名中加入 profile，例如 `a100-private-ai-assistant-huafu_1.0.0_arm64.deb`。Debian 包内的 package 名保持一致，方便在目标设备上正常升级。

Debian 架构默认沿用原脚本的 `arm64`；本机 x86 可显式指定：

```bash
A100_DEB_ARCH=amd64 ./scripts/package-profile.sh --profile huafu --format deb
```

归档格式可使用 `--format tar` 或 `--format zip`。底层仍调用现有 `package-deb.sh`、`package-release.sh` 和 `package-zip.sh`，因此架构校验、OpenClaw 固定版本、依赖和发布目录规则保持一致。

## 扩展新客户

在 `config/customer-profiles.json` 增加 profile，并提供 `logoSource`、`desktopIconSource`、`logoAsset`、`supportEmail` 和 `supportWebsite`。`supportWebsite` 为空时系统页不渲染网站行。完成资源和 profile 校验后，使用同一个打包入口即可构建，不需要修改业务页面或功能模块。
