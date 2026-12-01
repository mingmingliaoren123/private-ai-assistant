package orchestrator

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestSetDefaultModelChecksGatewayHotReloadWithoutCLI(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	if err := os.WriteFile(configPath, []byte(`{
  "agents":{"defaults":{"model":{"primary":"deepseek/deepseek-v4-pro"},"models":{"deepseek/deepseek-v4-pro":{}}}},
  "models":{"providers":{"deepseek":{"models":[{"id":"deepseek-v4-pro","name":"DeepSeek V4 Pro"}]}}}
}`), 0o600); err != nil {
		t.Fatal(err)
	}
	callLog := filepath.Join(dir, "calls.log")
	bin := filepath.Join(dir, "openclaw")
	script := `#!/usr/bin/env bash
printf '%s\n' "$*" >>"` + callLog + `"
case "$*" in
  *"config.get"*) printf '%s' '{"configRevisionHash":"revision-2","appliedConfigHash":"revision-2","config":{"agents":{"defaults":{"model":{"primary":"deepseek/deepseek-v4-pro"}}}}}' ;;
  *"models.list"*) printf '%s' '{"models":[{"provider":"deepseek","id":"deepseek-v4-pro","available":true}]}' ;;
  *"gateway restart"*) exit 0 ;;
  *) exit 2 ;;
esac
`
	if err := os.WriteFile(bin, []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}

	service := New(Config{BinaryPath: bin, ConfigPath: configPath, StateDir: dir})
	var gatewayCalls []string
	service.modelGatewayCall = func(_ context.Context, method string, _ any) (json.RawMessage, error) {
		gatewayCalls = append(gatewayCalls, method)
		if method == "config.get" {
			return json.RawMessage(`{"configRevisionHash":"revision-2","appliedConfigHash":"revision-2","config":{"agents":{"defaults":{"model":{"primary":"deepseek/deepseek-v4-pro"}}}}}`), nil
		}
		return json.RawMessage(`{"models":[{"provider":"deepseek","id":"deepseek-v4-pro","available":true}]}`), nil
	}
	handler := NewHTTPHandler(service, HTTPOptions{})
	request := httptest.NewRequest(http.MethodPut, "/v1/models/default", bytes.NewBufferString(`{"model":"deepseek/deepseek-v4-pro"}`))
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("X-OpenClaw-Operator-Request", "1")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusOK {
		t.Fatalf("unexpected status %d: %s", response.Code, response.Body.String())
	}

	for _, expected := range []string{"config.get", "models.list"} {
		if !strings.Contains(strings.Join(gatewayCalls, ","), expected) {
			t.Fatalf("missing %q RPC in %v", expected, gatewayCalls)
		}
	}
	if calls, err := os.ReadFile(callLog); err == nil && strings.Contains(string(calls), "gateway restart") {
		t.Fatalf("default model hot reload unexpectedly restarted Gateway: %s", calls)
	}
}

func TestChannelEnabledEndpointUpdatesChannelWithoutCLI(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	if err := os.WriteFile(configPath, []byte(`{"gateway":{"port":1},"channels":{"feishu":{"accounts":{"sales":{"appId":"id"}}}}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	service := New(Config{ConfigPath: configPath, StateDir: dir})
	service.systemctlProbe = func(context.Context) ([]byte, error) { return []byte("LoadState=not-found\n"), nil }
	// Keep this endpoint test on the atomic file-mutation path.
	// The last successful readiness check is still cached; a subsequent local
	// startup check goes down, exercising the existing file fallback.
	service.readinessCached = GatewayReadiness{State: "ready", Ready: true}
	service.readinessAt = time.Now()
	service.startupProbe = func(context.Context) bool { return false }
	service.readyProbe = func(context.Context) bool { return true }
	service.gatewayRPCProbe = func(context.Context) bool { return true }
	handler := NewHTTPHandler(service, HTTPOptions{})
	request := httptest.NewRequest(http.MethodPost, "/v1/channels/feishu/enabled", bytes.NewBufferString(`{"enabled":true}`))
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("X-OpenClaw-Operator-Request", "1")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusOK {
		t.Fatalf("unexpected status %d: %s", response.Code, response.Body.String())
	}
	raw, err := os.ReadFile(configPath)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(raw), `"feishu": {`) || !strings.Contains(string(raw), `"enabled": true`) || !strings.Contains(string(raw), `"sales"`) {
		t.Fatalf("updated config did not preserve Feishu state: %s", raw)
	}
}

func TestChannelEnabledEndpointRejectsUnknownChannel(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	if err := os.WriteFile(configPath, []byte(`{"gateway":{"port":1}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	handler := NewHTTPHandler(New(Config{ConfigPath: configPath, StateDir: dir}), HTTPOptions{})
	request := httptest.NewRequest(http.MethodPost, "/v1/channels/discord/enabled", bytes.NewBufferString(`{"enabled":true}`))
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("X-OpenClaw-Operator-Request", "1")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusBadRequest || !strings.Contains(response.Body.String(), "INVALID_CHANNEL") {
		t.Fatalf("unexpected response %d: %s", response.Code, response.Body.String())
	}
}
