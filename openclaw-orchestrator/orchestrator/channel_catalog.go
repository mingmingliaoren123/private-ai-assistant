package orchestrator

const ChannelCatalogVersion = "openclaw-2026.6.8"

// fixedChannelCatalog is the intentionally small STA-100 channel surface.
// Keeping this policy at the catalog owner ensures the UI and all channel API
// operations expose exactly the same supported integrations.
var fixedChannelCatalog = []Channel{
	{ID: "feishu", Name: "飞书 / Lark", Installed: false, Origin: "bundled", Description: "Feishu/Lark enterprise messaging channel."},
	{ID: "openclaw-weixin", Name: "微信", Installed: false, Origin: "bundled", Description: "Tencent Weixin QR-login channel."},
	{ID: "telegram", Name: "Telegram", Installed: false, Origin: "bundled", Description: "Bundled OpenClaw Telegram Bot channel."},
	{ID: "wecom", Name: "企业微信", Installed: false, Origin: "bundled", Description: "Tencent WeCom enterprise channel."},
	{ID: "whatsapp", Name: "WhatsApp", Installed: false, Origin: "installable", Description: "Official OpenClaw WhatsApp Web channel."},
}

func fixedChannels() []Channel {
	return append([]Channel(nil), fixedChannelCatalog...)
}
