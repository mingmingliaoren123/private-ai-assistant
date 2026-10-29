package orchestrator

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

// Exercise the real RPC handshake and readiness loop, without another WeCom
// connection. A native lock fixture reproduces the ARM systemd installation.
func TestWeComReadinessWithNativeLockAndInterruptedSnapshots(t *testing.T) {
	for _, mode := range []string{"stable native lock", "RPC interrupted", "Gateway replaced during RPC", "authentication rejected", "connection conflict"} {
		mode := mode
		t.Run(mode, func(t *testing.T) {
			var samples atomic.Int32
			var generation atomic.Int32
			generation.Store(1)
			upgrader := websocket.Upgrader{}
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				conn, err := upgrader.Upgrade(w, r, nil)
				if err != nil {
					return
				}
				defer conn.Close()
				_ = conn.WriteJSON(map[string]any{"type": "event", "event": "connect.challenge"})
				var request struct {
					ID     string `json:"id"`
					Method string `json:"method"`
				}
				if conn.ReadJSON(&request) != nil {
					return
				}
				_ = conn.WriteJSON(map[string]any{"type": "res", "id": request.ID, "ok": true, "payload": map[string]any{"type": "hello-ok"}})
				if conn.ReadJSON(&request) != nil || request.Method != "channels.status" {
					return
				}
				n := samples.Add(1)
				if mode == "RPC interrupted" && n == 2 {
					return
				}
				if mode == "Gateway replaced during RPC" && n == 2 {
					generation.Store(2)
				}
				account := map[string]any{"accountId": "default", "configured": true, "running": true, "connected": true}
				if mode == "authentication rejected" {
					account["lastError"] = "invalid bot_id or secret"
				}
				if mode == "connection conflict" {
					account["lastError"] = "This WeCom Bot is connected by another instance, so the server closed the current connection."
				}
				_ = conn.WriteJSON(map[string]any{"type": "res", "id": request.ID, "ok": true, "payload": map[string]any{"channelAccounts": map[string]any{"wecom": []any{account}}}})
			}))
			defer server.Close()
			dir := t.TempDir()
			port, err := strconv.Atoi(strings.Split(server.URL, ":")[2])
			if err != nil {
				t.Fatal(err)
			}
			configPath := filepath.Join(dir, "openclaw.json")
			if err := os.WriteFile(configPath, []byte(fmt.Sprintf(`{"gateway":{"port":%d}}`, port)), 0o600); err != nil {
				t.Fatal(err)
			}
			service := New(Config{ConfigPath: configPath, StateDir: dir})
			if mode == "Gateway replaced during RPC" {
				service.gatewayIdentity = func() string { return fmt.Sprintf("gateway-%d", generation.Load()) }
			} else {
				tmpDir := t.TempDir()
				t.Setenv("TMPDIR", tmpDir)
				lockDir := filepath.Join(tmpDir, "openclaw-"+strconv.Itoa(os.Getuid()))
				if err := os.MkdirAll(lockDir, 0o700); err != nil {
					t.Fatal(err)
				}
				hash := fmt.Sprintf("%x", sha256.Sum256([]byte(configPath)))
				payload, _ := json.Marshal(map[string]any{"pid": os.Getpid(), "configPath": configPath, "startTime": json.Number(processStartTime(os.Getpid()))})
				if err := os.WriteFile(filepath.Join(lockDir, "gateway."+hash[:8]+".lock"), payload, 0o600); err != nil {
					t.Fatal(err)
				}
			}
			ctx, cancel := context.WithTimeout(t.Context(), 12*time.Second)
			defer cancel()
			err = service.waitForChannelAccountsReady(ctx, "wecom", []string{"default"})
			if mode == "authentication rejected" {
				if err == nil || !strings.Contains(err.Error(), "认证失败") {
					t.Fatalf("authentication error = %v", err)
				}
				return
			}
			if mode == "connection conflict" {
				if !errors.Is(err, ErrChannelConflict) || !strings.Contains(err.Error(), "另一实例") {
					t.Fatalf("connection conflict = %v", err)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			want := int32(2)
			if mode != "stable native lock" {
				want = 4
			}
			if samples.Load() != want {
				t.Fatalf("ready after %d snapshots, want %d (consecutive same-instance evidence)", samples.Load(), want)
			}
		})
	}
}

func TestWeComConnectionConflictDoesNotMasqueradeAsCredentialFailure(t *testing.T) {
	status := map[string]any{
		"channelAccounts": map[string]any{
			"wecom": []any{map[string]any{
				"accountId": "default", "configured": true,
				"lastError": "This WeCom Bot is connected by another instance, so the server closed the current connection.",
			}},
		},
	}
	expected := map[string]bool{"default": true}
	if got := channelAccountFatalFailure(status, "wecom", expected); got != "" {
		t.Fatalf("connection conflict was classified as invalid credentials: %q", got)
	}
	if got := channelAccountConnectionConflict(status, "wecom", expected); got != weComConnectionConflictMessage {
		t.Fatalf("connection conflict message = %q", got)
	}
}

func TestWeComConfigRestartUsesIsolatedLifecycleCommand(t *testing.T) {
	root := t.TempDir()
	stateDir := filepath.Join(root, "data", "openclaw-state")
	if err := os.MkdirAll(stateDir, 0o700); err != nil {
		t.Fatal(err)
	}
	configPath := filepath.Join(stateDir, "openclaw.json")
	if err := os.WriteFile(configPath, []byte(`{"gateway":{"port":18789}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	launcher := filepath.Join(root, "scripts", "sta100.sh")
	if err := os.MkdirAll(filepath.Dir(launcher), 0o700); err != nil {
		t.Fatal(err)
	}
	calls := filepath.Join(root, "launcher.calls")
	t.Setenv("WECOM_LAUNCHER_CALLS", calls)
	if err := os.WriteFile(launcher, []byte("#!/bin/sh\nprintf '%s\\n' \"$1\" >> \"$WECOM_LAUNCHER_CALLS\"\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	service := New(Config{ConfigPath: configPath, StateDir: stateDir})
	if err := service.restartGatewayAfterWeComConfig(t.Context()); err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile(calls)
	if err != nil {
		t.Fatal(err)
	}
	if strings.TrimSpace(string(raw)) != "restart-gateway-for-wecom-config" {
		t.Fatalf("WeCom restart command = %q", raw)
	}
}

func TestWeComReadinessRequiresAuthenticatedConnection(t *testing.T) {
	expected := map[string]bool{"default": true}
	status := map[string]any{
		"channelAccounts": map[string]any{
			"wecom": []any{map[string]any{
				"accountId": "default", "configured": true, "running": true,
			}},
		},
	}
	if channelAccountsReady(status, "wecom", expected) {
		t.Fatal("a running WeCom task without authentication was accepted")
	}
	account := status["channelAccounts"].(map[string]any)["wecom"].([]any)[0].(map[string]any)
	account["connected"] = true
	if !channelAccountsReady(status, "wecom", expected) {
		t.Fatal("an authenticated WeCom account was rejected")
	}
}
