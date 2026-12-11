package orchestrator

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync/atomic"
	"syscall"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

func TestChannelGatewayResetRequiresLocalNetworkError(t *testing.T) {
	for _, host := range []string{"127.0.0.1", "::1", "192.0.2.1"} {
		err := fmt.Errorf("OpenClaw Gateway WebSocket connection failed: %w", &net.OpError{
			Op: "read", Net: "tcp", Addr: &net.TCPAddr{IP: net.ParseIP(host), Port: 18789},
			Err: os.NewSyscallError("read", syscall.ECONNRESET),
		})
		if got, want := channelGatewayRestarting(err), host != "192.0.2.1"; got != want {
			t.Fatalf("host %s: got %v want %v", host, got, want)
		}
	}
	for _, err := range []error{nil, errors.New("remote API: connection reset by peer"), errors.New("invalid credentials 127.0.0.1 connection reset by peer"), &net.OpError{Op: "read", Net: "tcp", Addr: &net.TCPAddr{IP: net.ParseIP("127.0.0.1")}, Err: syscall.EACCES}} {
		if channelGatewayRestarting(err) {
			t.Fatalf("ordinary failure treated as a local reset: %v", err)
		}
	}
}

// Exercise the production WebSocket handshake and error wrapping. The fake
// executable must never run: recovering a start request only reads readiness.
func TestChannelActivationConfirmsAfterLocalResetWithoutRepeatingStart(t *testing.T) {
	for _, channel := range []string{"feishu", "feishu-handshake", "openclaw-weixin", "whatsapp", "telegram", "wecom"} {
		t.Run(channel, func(t *testing.T) {
			var starts, reads, probes atomic.Int32
			mode := "reset"
			if channel == "feishu-handshake" {
				channel, mode = "feishu", "handshake-reset"
			}
			service := activationResetFixture(t, channel, mode, &starts, &probes)
			service.gatewayIdentity = func() string { return "stable-gateway" }
			service.channelStatusGatewayCall = func(context.Context, string) (map[string]any, error) {
				if reads.Add(1) == 1 {
					return nil, fmt.Errorf("status interrupted: %w", syscall.ECONNRESET)
				}
				return map[string]any{"channelAccounts": map[string]any{channel: []any{map[string]any{"accountId": "default", "configured": true, "connected": true, "running": true}}}}, nil
			}
			ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
			defer cancel()
			if err := service.activateChannelAccounts(ctx, channel, []string{"default"}); err != nil {
				t.Fatal(err)
			}
			if starts.Load() != 1 || probes.Load() != 1 || reads.Load() < 2 {
				t.Fatalf("starts=%d probes=%d reads=%d", starts.Load(), probes.Load(), reads.Load())
			}
		})
	}
}

func TestChannelActivationResetDoesNotInventReadiness(t *testing.T) {
	for _, mode := range []string{"reset", "auth"} {
		t.Run(mode, func(t *testing.T) {
			var starts, reads, probes atomic.Int32
			service := activationResetFixture(t, "feishu", mode, &starts, &probes)
			service.channelStatusGatewayCall = func(context.Context, string) (map[string]any, error) { reads.Add(1); return map[string]any{}, nil }
			ctx, cancel := context.WithTimeout(t.Context(), 100*time.Millisecond)
			defer cancel()
			err := service.activateChannelAccounts(ctx, "feishu", []string{"default"})
			if err == nil {
				t.Fatal("unconfirmed account reported success")
			}
			if mode == "reset" {
				if !isChannelAccountReadinessPending(err) || reads.Load() == 0 {
					t.Fatalf("reset should remain pending: %v", err)
				}
			} else if !strings.Contains(err.Error(), "invalid credentials") || reads.Load() != 0 || probes.Load() != 0 {
				t.Fatalf("auth failure must not enter recovery: %v", err)
			}
			if starts.Load() != 1 {
				t.Fatalf("start repeated %d times", starts.Load())
			}
		})
	}
}

func activationResetFixture(t *testing.T, channel, mode string, starts, probes *atomic.Int32) *Service {
	t.Helper()
	upgrader := websocket.Upgrader{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if mode == "handshake-reset" && starts.CompareAndSwap(0, 1) {
			tcp, _, err := w.(http.Hijacker).Hijack()
			if err != nil {
				t.Error(err)
				return
			}
			_ = tcp.(*net.TCPConn).SetLinger(0)
			_ = tcp.Close()
			return
		}
		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		defer conn.Close()
		_ = conn.SetReadDeadline(time.Now().Add(5 * time.Second))
		_ = conn.WriteJSON(map[string]any{"type": "event", "event": "connect.challenge"})
		var req struct {
			ID     string         `json:"id"`
			Method string         `json:"method"`
			Params map[string]any `json:"params"`
		}
		if conn.ReadJSON(&req) != nil {
			return
		}
		_ = conn.WriteJSON(map[string]any{"type": "res", "id": req.ID, "ok": true, "payload": map[string]any{"type": "hello-ok"}})
		if conn.ReadJSON(&req) != nil {
			return
		}
		switch req.Method {
		case "channels.start":
			starts.Add(1)
			if req.Params["channel"] != channel || req.Params["accountId"] != "default" {
				t.Errorf("wrong target: %v", req.Params)
			}
			if mode == "reset" {
				tcp := conn.UnderlyingConn().(*net.TCPConn)
				_ = tcp.SetLinger(0)
				_ = tcp.Close()
				return
			}
			message := "invalid credentials"
			if mode == "missing" {
				message = "invalid channels.start channel: " + channel
			}
			_ = conn.WriteJSON(map[string]any{"type": "res", "id": req.ID, "ok": false, "error": map[string]any{"code": "INVALID_REQUEST", "message": message}})
		case "config.get":
			probes.Add(1)
			_ = conn.WriteJSON(map[string]any{"type": "res", "id": req.ID, "ok": true, "payload": map[string]any{}})
		default:
			t.Errorf("unexpected RPC: %s", req.Method)
		}
	}))
	t.Cleanup(server.Close)
	_, portText, err := net.SplitHostPort(strings.TrimPrefix(server.URL, "http://"))
	if err != nil {
		t.Fatal(err)
	}
	port, _ := strconv.Atoi(portText)
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	raw, _ := json.Marshal(map[string]any{"gateway": map[string]any{"port": port}, "channels": map[string]any{"openclaw-weixin": map[string]any{"enabled": true}}, "plugins": map[string]any{"entries": map[string]any{"openclaw-weixin": map[string]any{"enabled": true}}}})
	if err := os.WriteFile(configPath, raw, 0600); err != nil {
		t.Fatal(err)
	}
	bin := filepath.Join(dir, "must-not-run")
	if err := os.WriteFile(bin, []byte("#!/bin/sh\nexit 97\n"), 0700); err != nil {
		t.Fatal(err)
	}
	service := New(Config{ConfigPath: configPath, StateDir: dir, BinaryPath: bin})
	service.startupProbe = func(context.Context) bool { return true }
	return service
}

func TestFeishuFollowupOnlyConfirmsExistingAccount(t *testing.T) {
	for _, ready := range []bool{true, false} {
		ready := ready
		t.Run(strconv.FormatBool(ready), func(t *testing.T) {
			service := New(Config{StateDir: t.TempDir()})
			timeout := 100 * time.Millisecond
			if ready {
				timeout = 3 * time.Second
			}
			ctx, cancel := context.WithTimeout(t.Context(), timeout)
			defer cancel()
			service.gatewayIdentity = func() string { return "current-gateway" }
			service.qrSessions["binding"] = &feishuQRSession{ID: "binding", Status: "connecting", Message: feishuAccountConnectingMessage, runtimeCtx: ctx, connection: newFeishuBindingConnection("default", "app", "feishu")}
			service.channelStatusGatewayCall = func(context.Context, string) (map[string]any, error) {
				if !ready {
					return nil, errors.New("Gateway unavailable")
				}
				return bindingConnectionStatus(true), nil
			}
			service.continueFeishuAccountReadiness("binding", "default")
			session := service.qrSessions["binding"]
			if ready && session.Status != "success" {
				t.Fatalf("ready account not confirmed: %+v", session)
			}
			if !ready && (session.Status != "error" || session.Message != feishuAccountUnconfirmedMessage) {
				t.Fatalf("unexpected pending result: %+v", session)
			}
		})
	}
}

func TestFeishuFollowupKeepsAuthenticationFailureSpecific(t *testing.T) {
	service := New(Config{})
	service.gatewayIdentity = func() string { return "current-gateway" }
	service.qrSessions["binding"] = &feishuQRSession{Status: "connecting", runtimeCtx: t.Context(), connection: newFeishuBindingConnection("default", "app", "feishu")}
	service.channelStatusGatewayCall = func(context.Context, string) (map[string]any, error) {
		status := bindingConnectionStatus(false)
		account := status["channelAccounts"].(map[string]any)["feishu"].([]any)[0].(map[string]any)
		account["a100RecoveryState"], account["a100RecoveryReason"] = "blocked", "credentials"
		return status, nil
	}
	service.continueFeishuAccountReadiness("binding", "default")
	session := service.qrSessions["binding"]
	if session.Status != "error" || session.Message != "飞书认证失败，请检查应用凭据后重新绑定" {
		t.Fatalf("authentication failure became a generic timeout: %+v", session)
	}
}

func TestChannelConfigResetRequiresPersistedMutation(t *testing.T) {
	for _, committed := range []bool{false, true} {
		committed := committed
		t.Run(strconv.FormatBool(committed), func(t *testing.T) {
			var calls atomic.Int32
			dir := t.TempDir()
			configPath := filepath.Join(dir, "openclaw.json")
			config := map[string]any{"channels": map[string]any{"feishu": map[string]any{"enabled": false}}, "models": map[string]any{"preserved": true}}
			save := func() {
				raw, err := json.Marshal(config)
				if err != nil {
					t.Error(err)
					return
				}
				if err := os.WriteFile(configPath, raw, 0600); err != nil {
					t.Error(err)
				}
			}
			upgrader := websocket.Upgrader{}
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				conn, err := upgrader.Upgrade(w, r, nil)
				if err != nil {
					return
				}
				defer conn.Close()
				_ = conn.SetReadDeadline(time.Now().Add(5 * time.Second))
				_ = conn.WriteJSON(map[string]any{"type": "event", "event": "connect.challenge"})
				var req struct {
					ID     string `json:"id"`
					Method string `json:"method"`
				}
				if conn.ReadJSON(&req) != nil {
					return
				}
				_ = conn.WriteJSON(map[string]any{"type": "res", "id": req.ID, "ok": true, "payload": map[string]any{"type": "hello-ok"}})
				if conn.ReadJSON(&req) != nil {
					return
				}
				switch req.Method {
				case "config.get":
					_ = conn.WriteJSON(map[string]any{"type": "res", "id": req.ID, "ok": true, "payload": map[string]any{"valid": true, "hash": "fixture", "config": config}})
				case "config.patch":
					calls.Add(1)
					if committed {
						ensureObject(ensureObject(config, "channels"), "feishu")["enabled"] = true
						save()
					}
					tcp := conn.UnderlyingConn().(*net.TCPConn)
					_ = tcp.SetLinger(0)
					_ = tcp.Close()
				default:
					t.Errorf("unexpected RPC %s", req.Method)
				}
			}))
			defer server.Close()
			_, portText, _ := net.SplitHostPort(strings.TrimPrefix(server.URL, "http://"))
			port, _ := strconv.Atoi(portText)
			config["gateway"] = map[string]any{"port": port}
			save()
			service := New(Config{ConfigPath: configPath, StateDir: dir})
			service.startupProbe = func(context.Context) bool { return true }
			ctx, cancel := context.WithTimeout(t.Context(), 3*time.Second)
			defer cancel()
			_, err := service.applyChannelConfigMutation(ctx, "test", func(root map[string]any) error {
				ensureObject(ensureObject(root, "channels"), "feishu")["enabled"] = true
				return nil
			})
			if (err == nil) != committed {
				t.Fatalf("committed=%v err=%v", committed, err)
			}
			if calls.Load() != 1 {
				t.Fatalf("config write repeated %d times", calls.Load())
			}
			raw, err := os.ReadFile(configPath)
			if err != nil {
				t.Fatal(err)
			}
			var got map[string]any
			if err := json.Unmarshal(raw, &got); err != nil {
				t.Fatal(err)
			}
			if ensureObject(got, "models")["preserved"] != true {
				t.Fatal("unrelated configuration lost")
			}
		})
	}
}

func TestWeixinReadinessRequiresConnectedTransport(t *testing.T) {
	account := map[string]any{"accountId": "wx", "configured": true, "running": true, "lastInboundAt": 12345}
	status := map[string]any{"channelAccounts": map[string]any{"openclaw-weixin": []any{account}, "feishu": []any{account}}}
	expected := map[string]bool{"wx": true}
	if channelAccountsReady(status, "openclaw-weixin", expected) {
		t.Fatal("running alone incorrectly confirmed WeChat connection")
	}
	if !channelAccountsReady(status, "feishu", expected) {
		t.Fatal("unrelated channel readiness changed")
	}
	account["connected"] = true
	if !channelAccountsReady(status, "openclaw-weixin", expected) {
		t.Fatal("confirmed transport rejected")
	}
	account["lastError"] = "expired"
	if channelAccountsReady(status, "openclaw-weixin", expected) {
		t.Fatal("explicit transport error ignored")
	}
}
