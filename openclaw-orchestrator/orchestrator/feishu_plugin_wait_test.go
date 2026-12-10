package orchestrator

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func readyFeishuAccount(id string) map[string]any {
	return map[string]any{"channelAccounts": map[string]any{"feishu": []any{
		map[string]any{"accountId": id, "configured": true, "connected": true, "running": true},
	}}}
}

func TestFeishuPluginAppearsWithoutRestartOrRepeatedStart(t *testing.T) {
	var starts, reads, probes atomic.Int32
	service := activationResetFixture(t, "feishu", "missing", &starts, &probes)
	before, err := os.ReadFile(service.configPath)
	if err != nil {
		t.Fatal(err)
	}
	service.gatewayIdentity = func() string { return "stable-gateway" }
	service.systemctlProbe = func(context.Context) ([]byte, error) { return []byte("LoadState=not-found\n"), nil }
	service.gatewayRPCProbe = func(context.Context) bool { return true }
	service.channelStatusGatewayCall = func(context.Context, string) (map[string]any, error) {
		if reads.Add(1) == 1 {
			return nil, errors.New("Feishu plugin is not loaded")
		}
		return readyFeishuAccount("default"), nil
	}
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	if err := service.activateChannelAccounts(ctx, "feishu", []string{"default"}); err != nil {
		t.Fatal(err)
	}
	if starts.Load() != 1 || reads.Load() != 2 {
		t.Fatalf("start requests=%d status reads=%d; want one start and read-only confirmation", starts.Load(), reads.Load())
	}
	after, err := os.ReadFile(service.configPath)
	if err != nil || string(after) != string(before) {
		t.Fatalf("waiting rewrote channel configuration: %v", err)
	}
}

func TestFeishuPluginWaitCancellationDoesNotRestart(t *testing.T) {
	var starts, reads, probes atomic.Int32
	service := activationResetFixture(t, "feishu", "missing", &starts, &probes)
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	service.gatewayIdentity = func() string { return "stable-gateway" }
	service.channelStatusGatewayCall = func(context.Context, string) (map[string]any, error) {
		reads.Add(1)
		cancel()
		return nil, errors.New("Feishu plugin is not loaded")
	}
	if err := service.activateChannelAccounts(ctx, "feishu", []string{"default"}); !errors.Is(err, context.Canceled) {
		t.Fatalf("want cancellation instead of launching restart: %v", err)
	}
	if starts.Load() != 1 || reads.Load() != 1 {
		t.Fatalf("unexpected work after cancellation: starts=%d reads=%d", starts.Load(), reads.Load())
	}
}

func TestFeishuPluginWaitDoesNotChangeOtherChannelFallbacks(t *testing.T) {
	for _, channel := range []string{"telegram", "whatsapp", "wecom"} {
		t.Run(channel, func(t *testing.T) {
			var starts, reads, probes atomic.Int32
			service := activationResetFixture(t, channel, "missing", &starts, &probes)
			service.channelStatusGatewayCall = func(context.Context, string) (map[string]any, error) {
				reads.Add(1)
				return nil, errors.New("plugin is not loaded")
			}
			ctx, cancel := context.WithTimeout(t.Context(), 2*time.Second)
			defer cancel()
			// The fixture's existing restart command rejects execution. Reaching
			// that error without status polls proves this new wait is Feishu-only.
			if err := service.activateChannelAccounts(ctx, channel, []string{"default"}); err == nil {
				t.Fatal("fixture unexpectedly restarted")
			}
			if starts.Load() != 1 || reads.Load() != 0 {
				t.Fatalf("unrelated fallback changed: starts=%d reads=%d", starts.Load(), reads.Load())
			}
		})
	}
}

func TestFeishuConfirmedMissingRetainsSingleRestartFallback(t *testing.T) {
	t.Parallel()
	var starts, reads, probes atomic.Int32
	service := activationResetFixture(t, "feishu", "missing", &starts, &probes)
	root := t.TempDir()
	stateDir := filepath.Join(root, "data", "openclaw-state")
	if err := os.MkdirAll(stateDir, 0o700); err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile(service.configPath)
	if err != nil {
		t.Fatal(err)
	}
	service.stateDirPath, service.configPath = stateDir, filepath.Join(stateDir, "openclaw.json")
	if err := os.WriteFile(service.configPath, raw, 0o600); err != nil {
		t.Fatal(err)
	}
	launcher := filepath.Join(root, "scripts", "sta100.sh")
	if err := os.MkdirAll(filepath.Dir(launcher), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(launcher, []byte("#!/bin/sh\nprintf '%s\\n' \"$1\" >> \"$(dirname \"$0\")/../restart.calls\"\n"), 0o700); err != nil {
		t.Fatal(err)
	}
	marker := filepath.Join(root, "restart.calls")
	service.gatewayIdentity = func() string { return "stable-gateway" }
	service.systemctlProbe = func(context.Context) ([]byte, error) { return []byte("LoadState=not-found\n"), nil }
	service.gatewayRPCProbe = func(context.Context) bool { return true }
	service.channelStatusGatewayCall = func(context.Context, string) (map[string]any, error) {
		reads.Add(1)
		if _, err := os.Stat(marker); err == nil {
			return readyFeishuAccount("default"), nil
		}
		return nil, errors.New("Feishu plugin is not loaded")
	}
	ctx, cancel := context.WithTimeout(t.Context(), 35*time.Second)
	defer cancel()
	started := time.Now()
	if err := service.activateChannelAccounts(ctx, "feishu", []string{"default"}); err != nil {
		t.Fatal(err)
	}
	commands, err := os.ReadFile(marker)
	if err != nil || string(commands) != "restart-gateway\n" || starts.Load() != 1 || reads.Load() < 4 || time.Since(started) < 10*time.Second {
		t.Fatalf("wrong fallback: commands=%q err=%v starts=%d reads=%d elapsed=%v", commands, err, starts.Load(), reads.Load(), time.Since(started))
	}
	if after, err := os.ReadFile(service.configPath); err != nil || string(after) != string(raw) {
		t.Fatalf("fallback wait rewrote config: %v", err)
	}
}

func TestFeishuPluginMissingNeedsStableReadyEvidence(t *testing.T) {
	for _, mode := range []string{"stable", "not-ready", "identity-missing", "identity-changes", "interruptions", "unrelated-account", "network-error", "ordinary-wait"} {
		t.Run(mode, func(t *testing.T) {
			t.Parallel()
			service := newReadinessTestService("LoadState=not-found\n", mode != "not-ready")
			identity, reads := "instance-1", 0
			if mode == "identity-missing" {
				identity = ""
			}
			service.gatewayIdentity = func() string { return identity }
			service.channelStatusGatewayCall = func(context.Context, string) (map[string]any, error) {
				reads++
				switch mode {
				case "identity-changes":
					identity = fmt.Sprintf("instance-%d", reads+1)
				case "interruptions":
					if reads%2 == 0 {
						return nil, errors.New("temporary network interruption")
					}
				case "unrelated-account":
					return readyFeishuAccount("another-account"), nil
				case "network-error":
					return nil, errors.New("temporary network interruption")
				}
				return nil, errors.New("Feishu plugin is not loaded")
			}
			ctx, cancel := context.WithTimeout(t.Context(), 30*time.Second)
			defer cancel()
			started := time.Now()
			err := service.waitForChannelAccountsReadyWithPluginCheck(ctx, "feishu", []string{"default"}, mode != "ordinary-wait")
			if mode == "stable" {
				if err == nil || !channelPluginMissingFromGateway(err) || errors.Is(err, context.DeadlineExceeded) || !strings.Contains(err.Error(), "连续确认 3 次") {
					t.Fatalf("missing stable absence evidence: %v", err)
				}
				if time.Since(started) < 10*time.Second || time.Since(started) >= 30*time.Second || reads < 3 {
					t.Fatalf("absence was not confirmed within the grace/budget: reads=%d elapsed=%v", reads, time.Since(started))
				}
			} else if !errors.Is(err, context.DeadlineExceeded) || time.Since(started) < 30*time.Second {
				t.Fatalf("unconfirmed state must time out without permitting a restart: %v elapsed=%v", err, time.Since(started))
			}
		})
	}
}
