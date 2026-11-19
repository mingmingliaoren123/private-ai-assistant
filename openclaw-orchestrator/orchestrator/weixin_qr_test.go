package orchestrator

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestWeixinAccountIDsNeedingReloadDoesNotInterruptExistingAccountForNewLogin(t *testing.T) {
	got := weixinAccountIDsNeedingReload([]string{"existing", "new"}, []string{"existing"}, "new")
	if len(got) != 0 {
		t.Fatalf("reload accounts = %#v, want none for a new account", got)
	}
}

func TestWeixinAccountIDsNeedingReloadTargetsExistingCompletedAccount(t *testing.T) {
	got := weixinAccountIDsNeedingReload(
		[]string{"existing", "other"},
		[]string{"existing", "other"},
		"other",
	)
	if len(got) != 1 || got[0] != "other" {
		t.Fatalf("reload accounts = %#v, want [other]", got)
	}
}

func TestWeixinAccountIDsNeedingReloadFallsBackForAlreadyBoundReply(t *testing.T) {
	got := weixinAccountIDsNeedingReload(
		[]string{"existing", "existing", ""},
		[]string{"existing", "removed"},
		"",
	)
	if len(got) != 1 || got[0] != "existing" {
		t.Fatalf("reload accounts = %#v, want [existing]", got)
	}
}

func TestWeixinAccountBindingsConfiguredRequiresWildcardAndEveryExactAccount(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	service := New(Config{ConfigPath: configPath, StateDir: dir})
	writeConfig := func(bindings []any) {
		t.Helper()
		payload, err := json.Marshal(map[string]any{"bindings": bindings})
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(configPath, payload, 0o600); err != nil {
			t.Fatal(err)
		}
	}
	binding := func(accountID string) map[string]any {
		return map[string]any{"agentId": "main", "match": map[string]any{
			"channel": "openclaw-weixin", "accountId": accountID,
		}}
	}

	writeConfig([]any{binding("*"), binding("wx-one")})
	if service.weixinAccountBindingsConfigured([]string{"wx-one", "wx-two"}) {
		t.Fatal("missing exact account binding was accepted")
	}
	writeConfig([]any{binding("wx-one"), binding("wx-two")})
	if service.weixinAccountBindingsConfigured([]string{"wx-one", "wx-two"}) {
		t.Fatal("missing wildcard binding was accepted")
	}
	writeConfig([]any{binding("*"), binding("wx-one"), binding("wx-two")})
	if !service.weixinAccountBindingsConfigured([]string{"wx-one", "wx-two"}) {
		t.Fatal("complete Weixin routing bindings were rejected")
	}
}

func TestEnsureChannelBindingInConfigKeepsWeixinWildcardIdempotent(t *testing.T) {
	root := map[string]any{}
	ensureChannelBindingInConfig(root, "openclaw-weixin", "*", "main")
	ensureChannelBindingInConfig(root, "openclaw-weixin", "*", "main")
	bindings, _ := root["bindings"].([]any)
	if len(bindings) != 1 {
		t.Fatalf("bindings = %#v, want one wildcard binding", bindings)
	}
}

func TestStartWeixinQRPreparesWildcardBeforePluginLogin(t *testing.T) {
	service := newWeixinBridgeTestService(t, `
export const weixinPlugin = { gateway: {
  loginWithQrStart: async () => ({message:"network unavailable", sessionKey:"session-1"}),
  loginWithQrWait: async () => ({connected:false}),
}};
`)
	_, err := service.StartWeixinQR(t.Context(), "default")
	if err == nil || !strings.Contains(err.Error(), "network unavailable") {
		t.Fatalf("error = %v, want plugin failure", err)
	}
	raw, err := os.ReadFile(service.configPath)
	if err != nil {
		t.Fatal(err)
	}
	var root map[string]any
	if err := json.Unmarshal(raw, &root); err != nil {
		t.Fatal(err)
	}
	bindings, _ := root["bindings"].([]any)
	if len(bindings) != 1 {
		t.Fatalf("bindings = %#v, want prepared Weixin wildcard", bindings)
	}
	binding, _ := bindings[0].(map[string]any)
	match, _ := binding["match"].(map[string]any)
	if binding["agentId"] != "main" || match["channel"] != "openclaw-weixin" || match["accountId"] != "*" {
		t.Fatalf("prepared binding = %#v", binding)
	}
	plugins, _ := root["plugins"].(map[string]any)
	entries, _ := plugins["entries"].(map[string]any)
	plugin, _ := entries["openclaw-weixin"].(map[string]any)
	channels, _ := root["channels"].(map[string]any)
	channel, _ := channels["openclaw-weixin"].(map[string]any)
	if plugin["enabled"] != true || channel["enabled"] != true {
		t.Fatalf("Weixin activation signals = plugin %#v, channel %#v", plugin, channel)
	}
	updatedAt, _ := channel["channelConfigUpdatedAt"].(string)
	if _, err := time.Parse(time.RFC3339Nano, updatedAt); err != nil {
		t.Fatalf("channelConfigUpdatedAt = %q, want RFC3339 timestamp: %v", updatedAt, err)
	}
}

func TestStartWeixinQRDoesNotForceReloadWhenWeixinIsAlreadyEnabled(t *testing.T) {
	service := newWeixinBridgeTestService(t, `
export const weixinPlugin = { gateway: {
  loginWithQrStart: async () => ({message:"network unavailable", sessionKey:"session-1"}),
  loginWithQrWait: async () => ({connected:false}),
}};
`)
	if err := os.WriteFile(service.configPath, []byte(`{"plugins":{"entries":{"openclaw-weixin":{"enabled":true}}},"channels":{"openclaw-weixin":{"enabled":true}}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	_, err := service.StartWeixinQR(t.Context(), "default")
	if err == nil || !strings.Contains(err.Error(), "network unavailable") {
		t.Fatalf("error = %v, want plugin failure", err)
	}
	raw, err := os.ReadFile(service.configPath)
	if err != nil {
		t.Fatal(err)
	}
	var root map[string]any
	if err := json.Unmarshal(raw, &root); err != nil {
		t.Fatal(err)
	}
	channels, _ := root["channels"].(map[string]any)
	weixin, _ := channels["openclaw-weixin"].(map[string]any)
	if _, exists := weixin["channelConfigUpdatedAt"]; exists {
		t.Fatalf("already enabled Weixin channel received an unnecessary reload marker: %#v", weixin)
	}
}

func TestChannelAccountAlreadyRunning(t *testing.T) {
	for _, message := range []string{
		"OpenClaw Gateway: account is already running",
		"channel is already started",
	} {
		if !channelAccountAlreadyRunning(errors.New(message)) {
			t.Fatalf("message %q was not recognized as already running", message)
		}
	}
	if channelAccountAlreadyRunning(errors.New("account failed to start")) {
		t.Fatal("generic start failure was treated as already running")
	}
}

func TestCancelWeixinQRStopsPendingSessionWithoutTouchingOtherChannels(t *testing.T) {
	service := New(Config{})
	service.loginSessions["weixin"] = &channelLoginSession{
		ID: "weixin", Channel: "openclaw-weixin", Status: "pending", Finalizing: true,
	}
	service.loginSessions["other"] = &channelLoginSession{
		ID: "other", Channel: "feishu", Status: "pending",
	}
	response, err := service.CancelWeixinQR("weixin")
	if err != nil {
		t.Fatal(err)
	}
	if response["status"] != "cancelled" || service.weixinLoginSessionActive("weixin") {
		t.Fatalf("cancel response/session = %#v / %#v", response, service.loginSessions["weixin"])
	}
	if service.loginSessions["other"].Status != "pending" {
		t.Fatalf("unrelated login session changed: %#v", service.loginSessions["other"])
	}
	service.setLoginConnecting("weixin", "late bridge progress")
	service.setLoginPending("weixin", "late finalizer progress")
	service.finishLogin("weixin", "success", "late success")
	if service.loginSessions["weixin"].Status != "cancelled" {
		t.Fatalf("late QR callbacks revived cancelled session: %#v", service.loginSessions["weixin"])
	}
}

func TestChannelMissingEvidenceToleratesSlowOrRestartingARMGateway(t *testing.T) {
	var evidence channelMissingEvidence
	if evidence.observe(true, "gateway-a", false) {
		t.Fatal("missing plugin was confirmed during ARM grace period")
	}
	if evidence.observe(true, "gateway-a", true) {
		t.Fatal("one missing response was treated as terminal")
	}
	if evidence.observe(true, "gateway-a", true) {
		t.Fatal("two missing responses were treated as terminal")
	}
	if !evidence.observe(true, "gateway-a", true) {
		t.Fatal("three missing responses from one ready Gateway were not confirmed")
	}
	if evidence.observe(true, "gateway-b", true) {
		t.Fatal("new Gateway instance inherited stale missing evidence")
	}
	if evidence.observe(false, "gateway-b", true) {
		t.Fatal("starting Gateway was treated as terminal")
	}
}

func TestWeixinChannelEnabledRequiresBothConfigSignals(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	service := New(Config{ConfigPath: configPath, StateDir: dir})
	for _, test := range []struct {
		name    string
		config  string
		enabled bool
	}{
		{"both enabled", `{"plugins":{"entries":{"openclaw-weixin":{"enabled":true}}},"channels":{"openclaw-weixin":{"enabled":true}}}`, true},
		{"channel disabled", `{"plugins":{"entries":{"openclaw-weixin":{"enabled":true}}},"channels":{"openclaw-weixin":{"enabled":false}}}`, false},
		{"plugin disabled", `{"plugins":{"entries":{"openclaw-weixin":{"enabled":false}}},"channels":{"openclaw-weixin":{"enabled":true}}}`, false},
	} {
		t.Run(test.name, func(t *testing.T) {
			if err := os.WriteFile(configPath, []byte(test.config), 0o600); err != nil {
				t.Fatal(err)
			}
			enabled, err := service.weixinChannelEnabled()
			if err != nil {
				t.Fatal(err)
			}
			if enabled != test.enabled {
				t.Fatalf("enabled = %v, want %v", enabled, test.enabled)
			}
		})
	}
}

func TestWaitForWeixinGatewayRegistrationWaitsForReload(t *testing.T) {
	service := New(Config{})
	attempts := 0
	service.channelStatusGatewayCall = func(context.Context, string) (map[string]any, error) {
		attempts++
		if attempts == 1 {
			return nil, errors.New("OpenClaw Gateway INVALID_REQUEST: unknown channel: openclaw-weixin")
		}
		return map[string]any{}, nil
	}
	if err := service.waitForWeixinGatewayRegistration(t.Context(), 2*time.Second); err != nil {
		t.Fatalf("registration wait = %v", err)
	}
	if attempts != 2 {
		t.Fatalf("registration attempts = %d, want 2", attempts)
	}
}

func TestWaitForWeixinGatewayRegistrationWaitsForColdLocalGateway(t *testing.T) {
	service := New(Config{})
	attempts := 0
	service.channelStatusGatewayCall = func(context.Context, string) (map[string]any, error) {
		attempts++
		if attempts == 1 {
			return nil, errors.New("OpenClaw Gateway WebSocket connection failed: dial tcp 127.0.0.1:18789: connect: connection refused")
		}
		return map[string]any{}, nil
	}
	if err := service.waitForWeixinGatewayRegistration(t.Context(), 2*time.Second); err != nil {
		t.Fatalf("registration wait = %v", err)
	}
	if attempts != 2 {
		t.Fatalf("registration attempts = %d, want 2", attempts)
	}
}

func TestWaitForWeixinGatewayRegistrationWaitsForGatewayInternalStartup(t *testing.T) {
	service := New(Config{})
	attempts := 0
	service.channelStatusGatewayCall = func(context.Context, string) (map[string]any, error) {
		attempts++
		if attempts == 1 {
			return nil, errors.New("OpenClaw Gateway UNAVAILABLE: gateway starting; retry shortly")
		}
		return map[string]any{}, nil
	}
	if err := service.waitForWeixinGatewayRegistration(t.Context(), 2*time.Second); err != nil {
		t.Fatalf("registration wait = %v", err)
	}
	if attempts != 2 {
		t.Fatalf("registration attempts = %d, want 2", attempts)
	}
}

func TestWeixinGatewayRegistrationDoesNotRetryUnrelatedUnavailableError(t *testing.T) {
	if weixinGatewayRegistrationPending(errors.New("OpenClaw Gateway UNAVAILABLE: invalid plugin configuration")) {
		t.Fatal("unrelated Gateway unavailable response was treated as a startup retry")
	}
}

func TestConfirmWeixinGatewayPluginMissingDoesNotRestartAfterRegistration(t *testing.T) {
	service := New(Config{})
	attempts := 0
	service.channelStatusGatewayCall = func(context.Context, string) (map[string]any, error) {
		attempts++
		if attempts < weixinGatewayMissingChecks {
			return nil, errors.New("OpenClaw Gateway INVALID_REQUEST: unknown channel: openclaw-weixin")
		}
		return map[string]any{}, nil
	}
	missing, err := service.confirmWeixinGatewayPluginMissing(t.Context())
	if err != nil {
		t.Fatalf("missing confirmation = %v", err)
	}
	if missing {
		t.Fatal("plugin was treated as missing after registration recovered")
	}
	if attempts != weixinGatewayMissingChecks {
		t.Fatalf("registration attempts = %d, want %d", attempts, weixinGatewayMissingChecks)
	}
}

func TestWaitForWeixinGatewayRegistrationReturnsUnexpectedFailure(t *testing.T) {
	service := New(Config{})
	service.channelStatusGatewayCall = func(context.Context, string) (map[string]any, error) {
		return nil, errors.New("OpenClaw Gateway authentication failed")
	}
	err := service.waitForWeixinGatewayRegistration(t.Context(), time.Second)
	if err == nil || !strings.Contains(err.Error(), "authentication failed") {
		t.Fatalf("registration wait error = %v", err)
	}
}

func TestWeixinQRBridgeUsesStructuredPluginAPI(t *testing.T) {
	service := newWeixinBridgeTestService(t, `
export const weixinPlugin = { gateway: {
  loginWithQrStart: async () => ({qrDataUrl:"https://wx.example/first", message:"ready", sessionKey:"session-1"}),
  loginWithQrWait: async () => {
    process.stdout.write("https://wx.example/refreshed\n");
    return {connected:true, accountId:"wx-account", message:"connected"};
  },
}};
`)
	bridge, initial, err := service.startWeixinQRBridge(context.Background(), "test-session", "default", 3*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	defer bridge.close()
	if initial.Type != "qr" || initial.QRURL != "https://wx.example/first" {
		t.Fatalf("initial reply = %#v", initial)
	}
	refreshed, err := bridge.next()
	if err != nil {
		t.Fatal(err)
	}
	if refreshed.Type != "qr" || refreshed.QRURL != "https://wx.example/refreshed" {
		t.Fatalf("refresh reply = %#v", refreshed)
	}
	completed, err := bridge.next()
	if err != nil {
		t.Fatal(err)
	}
	if completed.Type != "complete" || !completed.Connected || completed.AccountID != "wx-account" {
		t.Fatalf("completion reply = %#v", completed)
	}
}

func TestWeixinQRBridgeReportsScanVerificationProgress(t *testing.T) {
	service := newWeixinBridgeTestService(t, `
export const weixinPlugin = { gateway: {
  loginWithQrStart: async () => ({qrDataUrl:"https://wx.example/first", message:"ready", sessionKey:"session-1"}),
  loginWithQrWait: async () => {
    process.stdout.write("\\n正在验证\\n");
    return {connected:true, accountId:"wx-account", message:"connected"};
  },
}};
`)
	bridge, _, err := service.startWeixinQRBridge(context.Background(), "test-session", "default", 3*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	defer bridge.close()
	progress, err := bridge.next()
	if err != nil {
		t.Fatal(err)
	}
	if progress.Type != "progress" || progress.Message != "微信扫码已确认，正在验证微信登录" {
		t.Fatalf("progress reply = %#v", progress)
	}
}

func TestWeixinQRBridgeAcceptsSuccessfulCompletionWithoutConnectedField(t *testing.T) {
	service := newWeixinBridgeTestService(t, `
export const weixinPlugin = { gateway: {
  loginWithQrStart: async () => ({qrDataUrl:"https://wx.example/first", sessionKey:"session-1"}),
  loginWithQrWait: async () => ({accountId:"wx-account", message:"authorized"}),
}};
`)
	bridge, _, err := service.startWeixinQRBridge(context.Background(), "test-session", "default", 3*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	defer bridge.close()
	completed, err := bridge.next()
	if err != nil {
		t.Fatal(err)
	}
	if completed.Type != "complete" || !completed.OK || completed.Connected || completed.AccountID != "wx-account" {
		t.Fatalf("completion reply = %#v", completed)
	}
}

func TestWeixinQRBridgeReturnsPluginError(t *testing.T) {
	service := newWeixinBridgeTestService(t, `
export const weixinPlugin = { gateway: {
  loginWithQrStart: async () => ({message:"network unavailable", sessionKey:"session-1"}),
  loginWithQrWait: async () => ({connected:false}),
}};
`)
	_, _, err := service.startWeixinQRBridge(context.Background(), "test-session", "default", 3*time.Second)
	if err == nil || !strings.Contains(err.Error(), "network unavailable") {
		t.Fatalf("error = %v, want plugin failure", err)
	}
}

func TestWeixinQRBridgeInitialTimeoutStopsProcess(t *testing.T) {
	service := newWeixinBridgeTestService(t, `
export const weixinPlugin = { gateway: {
  loginWithQrStart: async () => new Promise(() => {}),
  loginWithQrWait: async () => ({connected:false}),
}};
`)
	started := time.Now()
	_, _, err := service.startWeixinQRBridge(context.Background(), "test-session", "default", 100*time.Millisecond)
	if err == nil || !strings.Contains(err.Error(), "生成微信二维码超时") {
		t.Fatalf("error = %v, want timeout", err)
	}
	if elapsed := time.Since(started); elapsed > 2*time.Second {
		t.Fatalf("timeout took %s", elapsed)
	}
}

func newWeixinBridgeTestService(t *testing.T, channelModule string) *Service {
	t.Helper()
	releaseRoot := t.TempDir()
	openClawRoot := filepath.Join(releaseRoot, "openclaw")
	bin := filepath.Join(openClawRoot, "bin", "openclaw")
	if err := os.MkdirAll(filepath.Dir(bin), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(bin, []byte("#!/bin/sh\nexit 0\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	stateDir := filepath.Join(releaseRoot, "data", "openclaw-state")
	pluginRoot := filepath.Join(stateDir, "extensions", "openclaw-weixin")
	modulePath := filepath.Join(pluginRoot, "dist", "src", "channel.js")
	if err := os.MkdirAll(filepath.Dir(modulePath), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(pluginRoot, "package.json"), []byte(`{"type":"module"}`), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(modulePath, []byte(channelModule), 0o644); err != nil {
		t.Fatal(err)
	}
	configPath := filepath.Join(stateDir, "openclaw.json")
	if err := os.WriteFile(configPath, []byte(`{"gateway":{"port":1}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	service := New(Config{BinaryPath: bin, ConfigPath: configPath, StateDir: stateDir})
	// QR bridge tests exercise local plugin behavior. Gateway registration is
	// covered independently and does not need a live WebSocket server here.
	service.channelStatusGatewayCall = func(context.Context, string) (map[string]any, error) {
		return map[string]any{}, nil
	}
	return service
}
