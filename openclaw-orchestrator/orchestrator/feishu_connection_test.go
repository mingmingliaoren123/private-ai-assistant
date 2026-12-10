package orchestrator

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func bindingConnectionStatus(connected bool) map[string]any {
	return map[string]any{"channelAccounts": map[string]any{"feishu": []any{map[string]any{
		"accountId": "default", "running": true, "configured": true,
		"a100ConnectionReady": connected, "a100ConnectionAppId": "app", "a100ConnectionDomain": "feishu",
	}}}}
}

func TestFeishuBindingConnectionScope(t *testing.T) {
	target := newFeishuBindingConnection("", "app", "")
	ctx := withFeishuBindingConnection(t.Context(), target)
	if target.accountID != "default" || target.domain != "feishu" || feishuConnectionTarget(ctx, "feishu") != target {
		t.Fatal("default account target not preserved")
	}
	if feishuConnectionTarget(ctx, "openclaw-weixin") != nil || feishuConnectionTarget(t.Context(), "feishu") != nil {
		t.Fatal("connection policy escaped the binding operation")
	}
	target.webhook = true
	if feishuConnectionTarget(ctx, "feishu") != nil {
		t.Fatal("Webhook readiness must retain its original behavior")
	}
}

func TestFeishuBindingRequiresActualTargetConnection(t *testing.T) {
	target := newFeishuBindingConnection("default", "app", "feishu")
	for _, mode := range []string{"ready", "process-only", "old-activity", "other-account", "other-app", "other-domain", "disconnected", "error"} {
		t.Run(mode, func(t *testing.T) {
			status := bindingConnectionStatus(true)
			account := status["channelAccounts"].(map[string]any)["feishu"].([]any)[0].(map[string]any)
			switch mode {
			case "process-only":
				delete(account, "a100ConnectionReady")
			case "old-activity":
				delete(account, "a100ConnectionReady")
				account["lastInboundAt"] = "2026-01-01"
			case "other-account":
				account["accountId"] = "other"
			case "other-app":
				account["a100ConnectionAppId"] = "old-app"
			case "other-domain":
				account["a100ConnectionDomain"] = "lark"
			case "disconnected":
				account["a100ConnectionReady"] = false
				account["connected"] = true // An older generic flag cannot override current transport evidence.
			case "error":
				account["lastError"] = "connection failed"
			}
			if target.ready(status) != (mode == "ready") {
				t.Fatalf("wrong readiness for %s", mode)
			}
		})
	}
}

func TestFeishuBindingConfirmationRejectsChangedGatewayAndDisconnectedSnapshot(t *testing.T) {
	for _, mode := range []string{"stable", "changed-gateway", "disconnect", "auth-error"} {
		mode := mode
		t.Run(mode, func(t *testing.T) {
			t.Parallel()
			service := New(Config{})
			var reads int
			service.gatewayIdentity = func() string {
				if mode == "changed-gateway" {
					return time.Now().String()
				}
				return "current-gateway"
			}
			service.channelStatusGatewayCall = func(context.Context, string) (map[string]any, error) {
				reads++
				status := bindingConnectionStatus(mode != "disconnect" || reads == 1)
				if mode == "auth-error" {
					account := status["channelAccounts"].(map[string]any)["feishu"].([]any)[0].(map[string]any)
					account["a100RecoveryState"], account["a100RecoveryReason"] = "blocked", "credentials"
				}
				return status, nil
			}
			ctx, cancel := context.WithTimeout(t.Context(), 1500*time.Millisecond)
			defer cancel()
			ctx = withFeishuBindingConnection(ctx, newFeishuBindingConnection("default", "app", "feishu"))
			err := service.waitForChannelAccountsReady(ctx, "feishu", []string{"default"})
			if mode == "stable" {
				if err != nil || reads != 2 {
					t.Fatalf("stable connection: reads=%d err=%v", reads, err)
				}
			} else if mode == "auth-error" {
				if !errors.Is(err, ErrChannelAuth) {
					t.Fatalf("authentication failure lost: %v", err)
				}
			} else if !errors.Is(err, context.DeadlineExceeded) {
				t.Fatalf("unconfirmed connection reported ready: %v", err)
			}
		})
	}
}

func TestFeishuBindingReconcilesOnlyRestartNotApplied(t *testing.T) {
	for _, mode := range []string{"ready", "pending", "auth-error", "other-restart-error"} {
		mode := mode
		t.Run(mode, func(t *testing.T) {
			t.Parallel()
			var starts, reads, probes atomic.Int32
			service := activationResetFixture(t, "feishu", "missing", &starts, &probes)
			before, err := os.ReadFile(service.configPath)
			if err != nil {
				t.Fatal(err)
			}
			root := t.TempDir()
			service.stateDirPath = filepath.Join(root, "data", "openclaw-state")
			service.configPath = filepath.Join(service.stateDirPath, "openclaw.json")
			if err := os.MkdirAll(service.stateDirPath, 0700); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(service.configPath, before, 0600); err != nil {
				t.Fatal(err)
			}
			launcher := filepath.Join(root, "scripts", "sta100.sh")
			if err := os.MkdirAll(filepath.Dir(launcher), 0700); err != nil {
				t.Fatal(err)
			}
			diagnostic := "A100_GATEWAY_RESTART_NOT_APPLIED: the previous Gateway instance is still running"
			if mode == "other-restart-error" {
				diagnostic = "restart permission denied"
			}
			script := "#!/bin/sh\nprintf '%s\\n' \"$1\" >> \"$(dirname \"$0\")/../restart.calls\"\necho '" + diagnostic + "' >&2\nexit 1\n"
			if err := os.WriteFile(launcher, []byte(script), 0700); err != nil {
				t.Fatal(err)
			}
			service.gatewayIdentity = func() string { return "same-gateway" }
			service.systemctlProbe = func(context.Context) ([]byte, error) { return []byte("LoadState=not-found\n"), nil }
			service.gatewayRPCProbe = func(context.Context) bool { return true }
			var afterRestart atomic.Int32
			service.channelStatusGatewayCall = func(context.Context, string) (map[string]any, error) {
				reads.Add(1)
				if _, err := os.Stat(filepath.Join(root, "restart.calls")); err != nil {
					return nil, errors.New("Feishu plugin is not loaded")
				}
				afterRestart.Add(1)
				status := bindingConnectionStatus(mode == "ready")
				if mode == "auth-error" {
					account := status["channelAccounts"].(map[string]any)["feishu"].([]any)[0].(map[string]any)
					account["a100RecoveryState"], account["a100RecoveryReason"] = "blocked", "credentials"
				}
				return status, nil
			}
			ctx, cancel := context.WithTimeout(t.Context(), 30*time.Second)
			defer cancel()
			ctx = withFeishuBindingConnection(ctx, newFeishuBindingConnection("default", "app", "feishu"))
			err = service.activateChannelAccounts(ctx, "feishu", []string{"default"})
			switch mode {
			case "ready":
				if err != nil {
					t.Fatal(err)
				}
			case "pending":
				if !isChannelAccountReadinessPending(err) {
					t.Fatalf("expected pending: %v", err)
				}
			case "auth-error":
				if !errors.Is(err, ErrChannelAuth) {
					t.Fatalf("expected authentication error: %v", err)
				}
			case "other-restart-error":
				if err == nil || !strings.Contains(err.Error(), diagnostic) || afterRestart.Load() != 0 {
					t.Fatalf("unrelated error changed: %v", err)
				}
			}
			commands, err := os.ReadFile(filepath.Join(root, "restart.calls"))
			if err != nil || string(commands) != "restart-gateway\n" || starts.Load() != 1 {
				t.Fatalf("operation repeated: commands=%q starts=%d err=%v", commands, starts.Load(), err)
			}
			after, err := os.ReadFile(service.configPath)
			if err != nil || string(before) != string(after) {
				t.Fatal("confirmation changed configuration")
			}
		})
	}
}
