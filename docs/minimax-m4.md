# MiniMax M4 适配说明

核对日期：2026-12-07。基础运行时仍为 OpenClaw 2026.6.8。

## 使用行为

- A100 模型列表增加 `minimax/MiniMax-M4`，使用 MiniMax 的 API Key 和 Anthropic Messages 接口。保存、测试、设为默认、删除仍沿用现有流程。
- 思考强度使用官方默认 **max**。M4 必须开启思考，不能发送 `thinking.type=disabled`；运行时使用 `adaptive`。原生强度选项为 `low / medium / high / xhigh / max`。
- 模型能力登记为文字、图片输入，模型上下文为 1,000,000 Token，输出上限配置为官方建议值 131,072 Token。这个值是上限，不代表每次都会生成这么多内容。
- 不提高 Agent 已有的上下文限制，不修改其运行时限、心跳、资源门槛、任务队列或工具授权。
- MiniMax M3、M2.7、M2.7-highspeed 及其他提供商保持原有行为。添加 M4 不自动切换默认模型，不覆盖联网搜索或长期记忆配置。

## 国内、国际入口

保留现有区域选择和自动探测策略。仅 M4 在发出请求时，将旧官方国内基址 `https://api.minimaxi.com/anthropic` 映射为当前官方基址 `https://api.minimax.cn/anthropic`。国际基址继续为 `https://api.minimax.io/anthropic`。

共享的已保存提供商基址不被全局替换，因此旧 MiniMax 模型与搜索服务不被一并改动。自定义网关地址不改写。故障诊断可以识别新的官方国内地址。

## 思考、工具与连续对话

运行时补齐 M4 的默认强度、强度枚举、请求参数和思考块回传。原生 Anthropic 流式解析器继续处理正文、图片、工具调用、工具结果和取消信号；无签名的 M4 思考块仍以思考块回传，不转成普通正文。

M4 的工具选择只支持 `auto`。需要使用工具时按该协议发送；如果上层明确要求禁用工具，则移除本次可调用工具，避免把禁用意图变成自动调用。原有安装确认、邮件确认、资源确认等权限检查不变。

运行时 M4 价格元数据按核对时国际官方每百万 Token 的输入 0.80 美元、输出 3.10 美元、缓存读取 0.05 美元登记。它仅供估算，实际费用以账户地区、套餐和官方账单为准；旧模型价格不改动。

## 测试与异常

M4 的连通性测试使用独立参数：输出预算 4,096 Token，最长 90 秒，要求模型仅回答 `OK`，思考强度不降级。测试请求省略 effort，使用官方默认 max。

- 返回有效文字且正常结束，才标记测试通过。
- 只有思考内容、空正文或 `max_tokens` 截断，不标记通过，提供中英文提示。
- 401、403、429、服务端错误、网络超时继续按现有分类提示。
- 单个入口的 M4 测试不自动重试或增大预算；区域选择为自动时，仍保留现有另一个区域入口的探测行为。
- 测试属于真实模型请求，可能产生费用。未提供有效 M4 测试账号时，不能承诺具体 Key 的权限、额度和网络可用性。

## 构建与验证

`scripts/deploy-local-release.sh` 在复制运行时后执行 `scripts/patch-openclaw-minimax-m4.mjs`。补丁限定 OpenClaw 2026.6.8，在写入前检查目标代码，支持重复执行；通过临时文件重命名断开硬链接，不修改共享依赖缓存。ARM64 与 X86 使用同一套适配。

Deb 构建沿用该部署脚本，因此会包含运行时适配。不改变升级框架、数据目录或配置迁移规则。仅替换 Web 二进制、保留旧 OpenClaw 运行时的应用级离线更新，不会自行补齐 M4；启用 M4 需要包含本适配的完整运行时。

验证覆盖：

1. Go：M4 保存与删除、旧模型及搜索/记忆/通道配置隔离；真实本地 HTTP 探测的正文、截断、空响应、鉴权、权限、限流、服务错误、取消。
2. Node：分别复制 ARM64、X86 固定版运行时，验证模型目录、实际默认强度解析、原生流式请求、所有强度、思考与工具回传、图片、取消、旧模型参数、补丁重复执行与失败前检查。
3. 界面：模型操作状态与中英文；联网搜索和长期记忆界面回归。
4. 未使用真实 MiniMax Key 做 M4 在线验证。

运行专项测试：

```sh
node --test scripts/test-minimax-m4.mjs scripts/test-model-provider-flow.mjs
(cd a100-web && ../.tools/go-1.25.1/bin/go test ./...)
(cd openclaw-orchestrator && ../.tools/go/bin/go test ./...)
```

## 官方依据

- [Anthropic 兼容 API](https://platform.minimax.io/docs/api-reference/text-anthropic-api.md)
- [中文 Anthropic 兼容 API](https://platform.minimaxi.com/docs/api-reference/text-anthropic-api.md)
- [文本生成与默认思考强度](https://platform.minimax.io/docs/guides/text-generation.md)
- [输出预算定义](https://platform.minimax.io/docs/api-reference/text/api/openapi-chat-openai.json)
- [价格](https://platform.minimax.io/docs/pricing/overview.md)
