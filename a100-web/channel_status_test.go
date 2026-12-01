package main

import (
	"strings"
	"testing"
)

func TestNormalizeChannelStatusResponsePreservesNotInstalledState(t *testing.T) {
	raw := map[string]any{
		"queryState":   "not_installed",
		"queryMessage": "OpenClaw 通道尚未安装，先安装后再查看连接状态。",
		"channels": map[string]any{
			"whatsapp": map[string]any{"configured": false, "running": false},
		},
	}

	result := normalizeChannelStatusResponse("whatsapp", raw)
	if got := result["label"]; got != "未安装" {
		t.Fatalf("label = %v, want 未安装", got)
	}
	if got := result["queryState"]; got != "not_installed" {
		t.Fatalf("queryState = %v, want not_installed", got)
	}
}

func TestNormalizeChannelStatusResponsePreservesNumericActivityAndMarksAccountConnected(t *testing.T) {
	raw := map[string]any{
		"channels": map[string]any{
			"openclaw-weixin": map[string]any{"configured": true, "running": true},
		},
		"channelAccounts": map[string]any{
			"openclaw-weixin": []any{
				map[string]any{
					"accountId": "wx-user", "configured": true, "lifecycle": "connecting",
					"lastInboundAt": float64(1789606800123),
				},
			},
		},
	}

	result := normalizeChannelStatusResponse("openclaw-weixin", raw)
	if got := result["connected"]; got != true {
		t.Fatalf("connected = %v, want true", got)
	}
	if got := result["lastInboundAt"]; got != "1789606800123" {
		t.Fatalf("lastInboundAt = %v, want numeric timestamp preserved", got)
	}
	accounts := result["accounts"].([]map[string]any)
	if got := accounts[0]["connected"]; got != true {
		t.Fatalf("account connected = %v, want true", got)
	}
}

func TestNormalizeChannelStatusResponseDoesNotHideExplicitAccountError(t *testing.T) {
	raw := map[string]any{
		"channels": map[string]any{"feishu": map[string]any{"configured": true, "running": true}},
		"channelAccounts": map[string]any{
			"feishu": []any{map[string]any{
				"accountId": "default", "configured": true, "running": true,
				"lastInboundAt": float64(1789606800123), "lastError": "authentication failed",
			}},
		},
	}

	result := normalizeChannelStatusResponse("feishu", raw)
	accounts := result["accounts"].([]map[string]any)
	if got := accounts[0]["connected"]; got != false {
		t.Fatalf("account connected = %v, want false for explicit error", got)
	}
	if got := result["label"]; got != "通道异常" {
		t.Fatalf("label = %v, want 通道异常", got)
	}
}

func TestNormalizeChannelStatusResponseExplainsWeComDuplicateConnection(t *testing.T) {
	raw := map[string]any{
		"channels": map[string]any{"wecom": map[string]any{"configured": true, "running": false}},
		"channelAccounts": map[string]any{
			"wecom": []any{map[string]any{
				"accountId": "default", "configured": true, "running": false,
				"lastError": "Kicked by server: a new connection was established elsewhere.",
			}},
		},
	}

	result := normalizeChannelStatusResponse("wecom", raw)
	message, _ := result["lastError"].(string)
	if !strings.Contains(message, "另一实例连接") || !strings.Contains(message, "同一 Bot ID") {
		t.Fatalf("WeCom duplicate connection message = %q", message)
	}
	if got := result["label"]; got != "通道异常" {
		t.Fatalf("label = %v, want 通道异常", got)
	}
	accounts := result["accounts"].([]map[string]any)
	if got, _ := accounts[0]["lastError"].(string); got != message {
		t.Fatalf("account error = %q, want %q", got, message)
	}
}

func TestChannelRecoveryOverridesHistoricalActivity(t *testing.T) {
	for _, channel := range []string{"whatsapp", "openclaw-weixin", "wecom", "feishu", "telegram"} {
		raw := map[string]any{
			"channels": map[string]any{channel: map[string]any{"configured": true, "connected": true}},
			"channelAccounts": map[string]any{channel: []any{map[string]any{
				"accountId": "default", "configured": true, "running": true, "connected": true,
				"lastInboundAt": float64(1789606800123), "a100RecoveryState": "blocked", "a100RecoveryReason": "relink",
			}}},
		}
		got := normalizeChannelStatusResponse(channel, raw)
		if got["connected"] != false || got["label"] != "需要处理" {
			t.Fatalf("%s: %#v", channel, got)
		}
	}
}

func TestChannelRecoveryKeepsOtherHealthyAccountVisible(t *testing.T) {
	raw := map[string]any{"channelAccounts": map[string]any{"whatsapp": []any{
		map[string]any{"accountId": "one", "configured": true, "a100RecoveryState": "cooldown", "a100RetryAt": float64(123)},
		map[string]any{"accountId": "two", "configured": true, "connected": true},
	}}}
	got := normalizeChannelStatusResponse("whatsapp", raw)
	if got["connected"] != true || got["recoveryState"] != "cooldown" {
		t.Fatal(got)
	}
}
