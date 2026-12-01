package orchestrator

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"sort"
	"strings"
	"testing"
	"time"
)

func TestConfiguredChannelAccountsIncludesDefaultAndNamedFeishuAccounts(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	config := `{
  "channels": {
    "feishu": {
      "enabled": true,
      "appId": "default-app",
      "appSecret": "default-secret",
      "accounts": {
        "sales": {"enabled": true, "appId": "sales-app", "appSecret": "sales-secret"},
        "support": {"enabled": true, "appId": "support-app", "appSecret": "support-secret"}
      }
    }
  }
}`
	if err := os.WriteFile(configPath, []byte(config), 0o600); err != nil {
		t.Fatal(err)
	}

	service := New(Config{ConfigPath: configPath, StateDir: dir})
	if got, want := service.configuredChannelAccounts("feishu"), []string{"default", "sales", "support"}; !reflect.DeepEqual(got, want) {
		t.Fatalf("configured Feishu accounts = %v, want %v", got, want)
	}
	if configured, count := service.configuredChannelState("feishu"); !configured || count != 3 {
		t.Fatalf("configured Feishu state = (%v, %d), want (true, 3)", configured, count)
	}
	channels, err := service.Channels(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	for _, channel := range channels {
		if channel.ID != "feishu" {
			continue
		}
		if channel.AccountCount != 3 || !reflect.DeepEqual(channel.Accounts, []string{"default", "sales", "support"}) {
			t.Fatalf("Feishu catalog accounts = (%d, %v), want (3, [default sales support])", channel.AccountCount, channel.Accounts)
		}
		return
	}
	t.Fatal("Feishu channel is missing from catalog")
}

func TestConfiguredWhatsAppAccountsComeFromValidCredentials(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	if err := os.WriteFile(configPath, []byte(`{"channels":{"whatsapp":{"enabled":true,"accounts":{"stale":{"enabled":true}}}}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	for account, credentials := range map[string]string{
		"default": `{"me":{"id":"10001@s.whatsapp.net"}}`,
		"sales":   `{"me":{"id":"10002@s.whatsapp.net"}}`,
		"broken":  `partial`,
	} {
		authDir := filepath.Join(dir, "credentials", "whatsapp", account)
		if err := os.MkdirAll(authDir, 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(authDir, "creds.json"), []byte(credentials), 0o600); err != nil {
			t.Fatal(err)
		}
	}

	service := New(Config{ConfigPath: configPath, StateDir: dir})
	want := []string{"default", "sales"}
	if got := service.configuredChannelAccounts("whatsapp"); !reflect.DeepEqual(got, want) {
		t.Fatalf("configured WhatsApp accounts = %v, want %v", got, want)
	}
	if configured, count := service.configuredChannelState("whatsapp"); !configured || count != 2 {
		t.Fatalf("configured WhatsApp state = (%v, %d), want (true, 2)", configured, count)
	}
	channels, err := service.Channels(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	for _, channel := range channels {
		if channel.ID == "whatsapp" {
			if channel.AccountCount != 2 || !reflect.DeepEqual(channel.Accounts, want) {
				t.Fatalf("WhatsApp catalog accounts = (%d, %v), want (2, %v)", channel.AccountCount, channel.Accounts, want)
			}
			return
		}
	}
	t.Fatal("WhatsApp channel is missing from catalog")
}

func TestWhatsAppEnabledConfigWithoutCredentialsIsNotBound(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	if err := os.WriteFile(configPath, []byte(`{"channels":{"whatsapp":{"enabled":true,"selfChatMode":true}}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	service := New(Config{ConfigPath: configPath, StateDir: dir})
	if configured, count := service.configuredChannelState("whatsapp"); configured || count != 0 {
		t.Fatalf("credential-free WhatsApp state = (%v, %d), want (false, 0)", configured, count)
	}
}

func TestAddWeComAccountUsesOfficialBotCredentialShape(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	if err := os.WriteFile(configPath, []byte(`{"plugins":{"entries":{}},"channels":{},"bindings":[]}`), 0o600); err != nil {
		t.Fatal(err)
	}
	service := New(Config{ConfigPath: configPath, StateDir: dir})
	result, err := service.AddChannelAccount(t.Context(), ChannelAccountRequest{
		Channel: "wecom", Account: "default", Token: "bot-id", Secret: "bot-secret",
	})
	if err != nil {
		t.Fatal(err)
	}
	if result["ready"] != true {
		t.Fatalf("WeCom result = %#v, want ready", result)
	}
	raw, err := os.ReadFile(configPath)
	if err != nil {
		t.Fatal(err)
	}
	var config map[string]any
	if err := json.Unmarshal(raw, &config); err != nil {
		t.Fatal(err)
	}
	plugins := config["plugins"].(map[string]any)["entries"].(map[string]any)
	if plugins["wecom-openclaw-plugin"].(map[string]any)["enabled"] != true {
		t.Fatal("WeCom plugin was not enabled")
	}
	wecom := config["channels"].(map[string]any)["wecom"].(map[string]any)
	if wecom["botId"] != "bot-id" || wecom["secret"] != "bot-secret" || wecom["enabled"] != true {
		t.Fatalf("WeCom config = %#v", wecom)
	}
	if _, exists := wecom["token"]; exists {
		t.Fatal("generic token key must not be written for WeCom")
	}
	bindings := config["bindings"].([]any)
	if len(bindings) != 1 {
		t.Fatalf("WeCom bindings = %#v", bindings)
	}
}

func TestAddWeComAccountRequiresBothCredentials(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	if err := os.WriteFile(configPath, []byte(`{"channels":{}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	service := New(Config{ConfigPath: configPath, StateDir: dir})
	if _, err := service.AddChannelAccount(t.Context(), ChannelAccountRequest{Channel: "wecom", Token: "bot-id"}); err == nil {
		t.Fatal("WeCom account without Secret must be rejected")
	}
}

func TestRestoreWeComConfigRemovesFailedCredentialsAndRestoresBindings(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	const original = `{"plugins":{"entries":{"wecom-openclaw-plugin":{"enabled":false}}},"channels":{"wecom":{"enabled":false}},"bindings":[{"agentId":"main","match":{"channel":"feishu","accountId":"default"}}]}`
	if err := os.WriteFile(configPath, []byte(original), 0o600); err != nil {
		t.Fatal(err)
	}
	service := New(Config{ConfigPath: configPath, StateDir: dir})
	snapshot, err := service.weComConfigSnapshot()
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(configPath, []byte(`{"plugins":{"entries":{"wecom-openclaw-plugin":{"enabled":true}}},"channels":{"wecom":{"enabled":true,"botId":"bad","secret":"bad"}},"bindings":[{"agentId":"main","match":{"channel":"wecom","accountId":"default"}}]}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := service.restoreWeComConfig(snapshot); err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile(configPath)
	if err != nil {
		t.Fatal(err)
	}
	var restored map[string]any
	if err := json.Unmarshal(raw, &restored); err != nil {
		t.Fatal(err)
	}
	wecom := restored["channels"].(map[string]any)["wecom"].(map[string]any)
	if wecom["enabled"] != false || wecom["botId"] != nil || wecom["secret"] != nil {
		t.Fatalf("restored WeCom config = %#v", wecom)
	}
	bindings := restored["bindings"].([]any)
	match := bindings[0].(map[string]any)["match"].(map[string]any)
	if len(bindings) != 1 || match["channel"] != "feishu" {
		t.Fatalf("restored bindings = %#v", bindings)
	}
}

func TestSetChannelEnabledUsesConfigMutationAndPreservesAccountState(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	config := `{
  "gateway":{"port":1},
  "plugins":{"entries":{"openclaw-weixin":{"enabled":true,"config":{"keep":"value"}}}},
  "channels":{"openclaw-weixin":{"enabled":true,"accounts":{"wx-account":{"enabled":true}}}},
  "bindings":[{"agentId":"main","match":{"channel":"openclaw-weixin","accountId":"wx-account"}}]
}`
	if err := os.WriteFile(configPath, []byte(config), 0o600); err != nil {
		t.Fatal(err)
	}
	service := New(Config{ConfigPath: configPath, StateDir: dir})
	service.loginSessions["pending-weixin"] = &channelLoginSession{
		ID: "pending-weixin", Channel: "openclaw-weixin", Status: "pending",
	}
	if err := service.SetChannelEnabled(context.Background(), "openclaw-weixin", false); err != nil {
		t.Fatal(err)
	}
	if service.loginSessions["pending-weixin"].Status != "cancelled" {
		t.Fatalf("pending Weixin login was not cancelled on disable: %#v", service.loginSessions["pending-weixin"])
	}
	raw, err := os.ReadFile(configPath)
	if err != nil {
		t.Fatal(err)
	}
	var root map[string]any
	if err := json.Unmarshal(raw, &root); err != nil {
		t.Fatal(err)
	}
	plugins := root["plugins"].(map[string]any)["entries"].(map[string]any)
	entry := plugins["openclaw-weixin"].(map[string]any)
	if entry["enabled"] != false || entry["config"].(map[string]any)["keep"] != "value" {
		t.Fatalf("plugin entry changed unexpectedly: %#v", entry)
	}
	channel := root["channels"].(map[string]any)["openclaw-weixin"].(map[string]any)
	if channel["enabled"] != false || channel["accounts"] == nil {
		t.Fatalf("channel state changed unexpectedly: %#v", channel)
	}
	if bindings, _ := root["bindings"].([]any); len(bindings) != 1 {
		t.Fatalf("bindings = %#v, want preserved", root["bindings"])
	}
	if err := service.SetChannelEnabled(context.Background(), "openclaw-weixin", true); err != nil {
		t.Fatal(err)
	}
	if !service.pluginEnabledState()["openclaw-weixin"] {
		t.Fatal("plugin did not return to enabled state")
	}
}

func TestSetChannelEnabledRejectsUnsupportedChannel(t *testing.T) {
	service := New(Config{ConfigPath: filepath.Join(t.TempDir(), "openclaw.json")})
	if err := service.SetChannelEnabled(context.Background(), "discord", true); !errors.Is(err, ErrInvalidChannel) {
		t.Fatalf("error = %v, want ErrInvalidChannel", err)
	}
}

func TestAddTelegramAccountUsesNativeBotTokenFieldsAndBindings(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	if err := os.WriteFile(configPath, []byte(`{"channels":{},"bindings":[]}`), 0o600); err != nil {
		t.Fatal(err)
	}
	service := New(Config{ConfigPath: configPath, StateDir: dir})
	if _, err := service.AddChannelAccount(t.Context(), ChannelAccountRequest{
		Channel: "telegram", Account: "default", Token: "default-token",
	}); err != nil {
		t.Fatal(err)
	}
	if _, err := service.AddChannelAccount(t.Context(), ChannelAccountRequest{
		Channel: "telegram", Account: "work", Name: "Work Bot", Token: "work-token",
	}); err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile(configPath)
	if err != nil {
		t.Fatal(err)
	}
	var config map[string]any
	if err := json.Unmarshal(raw, &config); err != nil {
		t.Fatal(err)
	}
	telegram := config["channels"].(map[string]any)["telegram"].(map[string]any)
	if got := telegram["botToken"]; got != "default-token" {
		t.Fatalf("default Telegram botToken = %#v, want native botToken", got)
	}
	if _, found := telegram["token"]; found {
		t.Fatal("generic token field was written instead of Telegram botToken")
	}
	network := telegram["network"].(map[string]any)
	if got := network["autoSelectFamily"]; got != false {
		t.Fatalf("Telegram autoSelectFamily = %#v, want false", got)
	}
	if got := network["dnsResultOrder"]; got != "ipv4first" {
		t.Fatalf("Telegram dnsResultOrder = %#v, want ipv4first", got)
	}
	work := telegram["accounts"].(map[string]any)["work"].(map[string]any)
	if got := work["botToken"]; got != "work-token" {
		t.Fatalf("named Telegram botToken = %#v, want native account botToken", got)
	}
	if got := work["name"]; got != "Work Bot" {
		t.Fatalf("named Telegram name = %#v", got)
	}
	bindings := config["bindings"].([]any)
	found := map[string]bool{}
	for _, rawBinding := range bindings {
		binding := rawBinding.(map[string]any)
		match := binding["match"].(map[string]any)
		if binding["agentId"] == "main" && match["channel"] == "telegram" {
			found[match["accountId"].(string)] = true
		}
	}
	if !found["default"] || !found["work"] {
		t.Fatalf("Telegram account bindings = %#v, want default and work", found)
	}
}

func TestReconnectTelegramUsesPersistedAccountWithoutToken(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	if err := os.WriteFile(configPath, []byte(`{"channels":{"telegram":{"enabled":true,"botToken":"saved-token"}},"bindings":[]}`), 0o600); err != nil {
		t.Fatal(err)
	}
	service := New(Config{ConfigPath: configPath, StateDir: dir})
	result, err := service.ReconnectTelegram(t.Context(), "default")
	if err != nil {
		t.Fatal(err)
	}
	if result["ready"] != true || result["account"] != "default" {
		t.Fatalf("unexpected reconnect result: %#v", result)
	}
	raw, err := os.ReadFile(configPath)
	if err != nil {
		t.Fatal(err)
	}
	var config map[string]any
	if err := json.Unmarshal(raw, &config); err != nil {
		t.Fatal(err)
	}
	network := config["channels"].(map[string]any)["telegram"].(map[string]any)["network"].(map[string]any)
	if network["autoSelectFamily"] != false || network["dnsResultOrder"] != "ipv4first" {
		t.Fatalf("reconnect did not persist Telegram network compatibility: %#v", network)
	}
}

func TestAddTelegramAccountRejectsWebhookSecretWithoutWebhookConfiguration(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	if err := os.WriteFile(configPath, []byte(`{"channels":{}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	service := New(Config{ConfigPath: configPath, StateDir: dir})
	_, err := service.AddChannelAccount(t.Context(), ChannelAccountRequest{
		Channel: "telegram", Token: "token", Secret: "not-allowed-here",
	})
	if err == nil {
		t.Fatal("Telegram accepted a webhook secret without a webhook URL")
	}
}

func TestEnsureWhatsAppAccountConfigUsesNamedAccountShape(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	if err := os.WriteFile(configPath, []byte(`{"channels":{}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	service := New(Config{ConfigPath: configPath, StateDir: dir})
	if err := service.ensureWhatsAppAccountConfig("work"); err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile(configPath)
	if err != nil {
		t.Fatal(err)
	}
	var config map[string]any
	if err := json.Unmarshal(raw, &config); err != nil {
		t.Fatal(err)
	}
	whatsapp := config["channels"].(map[string]any)["whatsapp"].(map[string]any)
	if whatsapp["enabled"] != true {
		t.Fatal("WhatsApp channel is not enabled")
	}
	work := whatsapp["accounts"].(map[string]any)["work"].(map[string]any)
	if work["enabled"] != true {
		t.Fatal("named WhatsApp account is not enabled")
	}
}

func TestEnsureFeishuAccountBindingsAddsEachAccountOnce(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	config := `{
  "channels": {
    "feishu": {
      "enabled": true,
      "appId": "default-app",
      "appSecret": "default-secret",
      "accounts": {
        "sales": {"enabled": true, "appId": "sales-app", "appSecret": "sales-secret"},
        "support": {"enabled": true, "appId": "support-app", "appSecret": "support-secret"}
      }
    }
  },
  "bindings": [
    {"agentId": "main", "match": {"channel": "feishu", "accountId": "default"}}
  ]
}`
	if err := os.WriteFile(configPath, []byte(config), 0o600); err != nil {
		t.Fatal(err)
	}

	service := New(Config{ConfigPath: configPath, StateDir: dir})
	service.ensureFeishuAccountBindings()
	service.ensureFeishuAccountBindings()

	raw, err := os.ReadFile(configPath)
	if err != nil {
		t.Fatal(err)
	}
	var after struct {
		Bindings []struct {
			AgentID string `json:"agentId"`
			Match   struct {
				Channel   string `json:"channel"`
				AccountID string `json:"accountId"`
			} `json:"match"`
		} `json:"bindings"`
	}
	if err := json.Unmarshal(raw, &after); err != nil {
		t.Fatal(err)
	}
	got := make(map[string]int)
	for _, binding := range after.Bindings {
		if binding.AgentID == "main" && binding.Match.Channel == "feishu" {
			got[binding.Match.AccountID]++
		}
	}
	for _, account := range []string{"default", "sales", "support"} {
		if got[account] != 1 {
			t.Fatalf("Feishu account %q bindings = %d, want exactly one: %#v", account, got[account], after.Bindings)
		}
	}
}

func TestConfiguredFeishuAccountsExcludeWeixinQRIdentities(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	config := `{
  "channels": {
    "feishu": {"enabled": true, "appId": "feishu-app", "appSecret": "feishu-secret"}
  },
  "bindings": [
    {"agentId":"main","match":{"channel":"feishu","accountId":"default"}}
  ]
}`
	if err := os.WriteFile(configPath, []byte(config), 0o600); err != nil {
		t.Fatal(err)
	}
	weixinDir := filepath.Join(dir, "openclaw-weixin")
	if err := os.MkdirAll(weixinDir, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(weixinDir, "accounts.json"), []byte(`["a0a5fc391bba-im-bot"]`), 0o600); err != nil {
		t.Fatal(err)
	}

	service := New(Config{ConfigPath: configPath, StateDir: dir})
	if got := service.configuredChannelAccounts("feishu"); !reflect.DeepEqual(got, []string{"default"}) {
		t.Fatalf("Feishu accounts = %v, want [default]", got)
	}
	if got := service.configuredChannelAccounts("openclaw-weixin"); !reflect.DeepEqual(got, []string{"a0a5fc391bba-im-bot"}) {
		t.Fatalf("WeChat accounts = %v, want [a0a5fc391bba-im-bot]", got)
	}
}

func TestChannelCatalogReadDoesNotRepairFeishuBindings(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	config := []byte(`{
  "plugins":{"entries":{"feishu":{"enabled":true}}},
  "channels":{"feishu":{"enabled":true,"accounts":{"sales":{"appId":"sales-app","appSecret":"sales-secret"}}}},
  "bindings":[]
}`)
	if err := os.WriteFile(configPath, config, 0o600); err != nil {
		t.Fatal(err)
	}
	service := New(Config{ConfigPath: configPath, StateDir: dir})
	baseline, err := os.ReadFile(configPath)
	if err != nil {
		t.Fatal(err)
	}
	service.pluginCache = []pluginInventoryEntry{{
		ID: "feishu", Origin: "bundled", Status: "loaded", Enabled: true, ChannelIDs: []string{"feishu"},
	}}
	service.pluginAt = time.Now()

	if _, err := service.Channels(t.Context()); err != nil {
		t.Fatal(err)
	}
	after, err := os.ReadFile(configPath)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(after, baseline) {
		t.Fatalf("channel catalog read changed OpenClaw config:\n%s", after)
	}
}

func TestApplyFeishuRegistrationBindsNewAccountToMainAgent(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	if err := os.WriteFile(configPath, []byte(`{"channels":{},"bindings":[]}`), 0o600); err != nil {
		t.Fatal(err)
	}

	service := New(Config{ConfigPath: configPath, StateDir: dir})
	if err := service.applyFeishuRegistration(t.Context(), "sales", "feishu", "test-app", "test-secret", ""); err != nil {
		t.Fatal(err)
	}

	raw, err := os.ReadFile(configPath)
	if err != nil {
		t.Fatal(err)
	}
	var after struct {
		Bindings []struct {
			AgentID string `json:"agentId"`
			Match   struct {
				Channel   string `json:"channel"`
				AccountID string `json:"accountId"`
			} `json:"match"`
		} `json:"bindings"`
	}
	if err := json.Unmarshal(raw, &after); err != nil {
		t.Fatal(err)
	}
	for _, binding := range after.Bindings {
		if binding.AgentID == "main" && binding.Match.Channel == "feishu" && binding.Match.AccountID == "sales" {
			return
		}
	}
	t.Fatalf("new Feishu account is missing the main Agent binding: %#v", after.Bindings)
}

func TestApplyFeishuRegistrationPreservesDefaultAndAddsSecondAccount(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	if err := os.WriteFile(configPath, []byte(`{"channels":{},"bindings":[]}`), 0o600); err != nil {
		t.Fatal(err)
	}

	service := New(Config{ConfigPath: configPath, StateDir: dir})
	if err := service.applyFeishuRegistration(t.Context(), "default", "feishu", "default-app", "default-secret", ""); err != nil {
		t.Fatal(err)
	}
	if err := service.applyFeishuRegistration(t.Context(), "feishu-2", "feishu", "second-app", "second-secret", ""); err != nil {
		t.Fatal(err)
	}
	if got := service.configuredChannelAccounts("feishu"); !reflect.DeepEqual(got, []string{"default", "feishu-2"}) {
		t.Fatalf("Feishu accounts = %v, want [default feishu-2]", got)
	}

	raw, err := os.ReadFile(configPath)
	if err != nil {
		t.Fatal(err)
	}
	var root map[string]any
	if err := json.Unmarshal(raw, &root); err != nil {
		t.Fatal(err)
	}
	bindings, _ := root["bindings"].([]any)
	seen := map[string]bool{}
	for _, rawBinding := range bindings {
		binding, _ := rawBinding.(map[string]any)
		match, _ := binding["match"].(map[string]any)
		if match["channel"] == "feishu" && binding["agentId"] == "main" {
			seen[toString(match["accountId"])] = true
		}
	}
	if !seen["default"] || !seen["feishu-2"] {
		t.Fatalf("Feishu bindings = %#v, want default and feishu-2", bindings)
	}
}

func TestRestartGatewayAfterChannelConfigUsesPortableReleaseLauncher(t *testing.T) {
	releaseRoot := t.TempDir()
	stateDir := filepath.Join(releaseRoot, "data", "openclaw-state")
	configPath := filepath.Join(stateDir, "openclaw.json")
	launcherPath := filepath.Join(releaseRoot, "scripts", "sta100.sh")
	if err := os.MkdirAll(filepath.Dir(launcherPath), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Dir(configPath), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(configPath, []byte(`{}`), 0o600); err != nil {
		t.Fatal(err)
	}
	markerPath := filepath.Join(releaseRoot, "launcher-argument")
	launcher := "#!/usr/bin/env bash\nprintf '%s' \"$1\" > " + markerPath + "\n"
	if err := os.WriteFile(launcherPath, []byte(launcher), 0o755); err != nil {
		t.Fatal(err)
	}

	service := New(Config{
		// A wrapped or relocated OpenClaw executable must not make a portable
		// release fall back to OpenClaw's unsupported service manager.
		BinaryPath: filepath.Join(t.TempDir(), "wrapped-openclaw"),
		ConfigPath: configPath,
		StateDir:   stateDir,
	})
	if err := service.restartGatewayAfterChannelConfig(t.Context()); err != nil {
		t.Fatal(err)
	}
	argument, err := os.ReadFile(markerPath)
	if err != nil {
		t.Fatal(err)
	}
	if got := string(argument); got != "restart-gateway" {
		t.Fatalf("portable launcher argument = %q, want restart-gateway", got)
	}
}

func TestRunGatewayRestartUsesPortableReleaseLauncher(t *testing.T) {
	releaseRoot := t.TempDir()
	stateDir := filepath.Join(releaseRoot, "data", "openclaw-state")
	configPath := filepath.Join(stateDir, "openclaw.json")
	launcherPath := filepath.Join(releaseRoot, "scripts", "sta100.sh")
	markerPath := filepath.Join(releaseRoot, "restart-argument")
	if err := os.MkdirAll(filepath.Dir(launcherPath), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Dir(configPath), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(configPath, []byte(`{}`), 0o600); err != nil {
		t.Fatal(err)
	}
	script := "#!/usr/bin/env bash\nprintf '%s' \"$1\" > " + markerPath + "\n"
	if err := os.WriteFile(launcherPath, []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}

	service := New(Config{ConfigPath: configPath, StateDir: stateDir})
	service.systemctlProbe = func(context.Context) ([]byte, error) { return []byte("LoadState=not-found\n"), nil }
	service.startupProbe = func(context.Context) bool { return true }
	service.readyProbe = func(context.Context) bool { return true }
	service.gatewayRPCProbe = func(context.Context) bool { return true }
	if _, err := service.RunGatewayRestart(t.Context()); err != nil {
		t.Fatal(err)
	}
	argument, err := os.ReadFile(markerPath)
	if err != nil {
		t.Fatal(err)
	}
	if got := string(argument); got != "restart-gateway-full" {
		t.Fatalf("settings launcher argument = %q, want restart-gateway-full", got)
	}
}

func TestStartGatewayAfterChannelConfigUsesPortableReleaseLauncher(t *testing.T) {
	releaseRoot := t.TempDir()
	stateDir := filepath.Join(releaseRoot, "data", "openclaw-state")
	configPath := filepath.Join(stateDir, "openclaw.json")
	launcherPath := filepath.Join(releaseRoot, "scripts", "sta100.sh")
	if err := os.MkdirAll(filepath.Dir(launcherPath), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Dir(configPath), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(configPath, []byte(`{}`), 0o600); err != nil {
		t.Fatal(err)
	}
	markerPath := filepath.Join(releaseRoot, "launcher-argument")
	launcher := "#!/usr/bin/env bash\nprintf '%s' \"$1\" > " + markerPath + "\n"
	if err := os.WriteFile(launcherPath, []byte(launcher), 0o755); err != nil {
		t.Fatal(err)
	}

	service := New(Config{
		BinaryPath: filepath.Join(t.TempDir(), "wrapped-openclaw"),
		ConfigPath: configPath,
		StateDir:   stateDir,
	})
	if err := service.startGatewayAfterChannelConfig(t.Context()); err != nil {
		t.Fatal(err)
	}
	argument, err := os.ReadFile(markerPath)
	if err != nil {
		t.Fatal(err)
	}
	if got := string(argument); got != "start-gateway" {
		t.Fatalf("portable launcher argument = %q, want start-gateway", got)
	}
}

func TestChannelPluginMissingFromGatewayOnlyMatchesRegistrationErrors(t *testing.T) {
	for _, message := range []string{
		"invalid channels.start channel: feishu",
		"unknown channel openclaw-weixin",
		"plugin is not loaded",
	} {
		if !channelPluginMissingFromGateway(errors.New(message)) {
			t.Fatalf("registration error %q was not recognized", message)
		}
	}
	for _, message := range []string{
		"authentication failed",
		"account is still connecting",
		"connection timeout",
	} {
		if channelPluginMissingFromGateway(errors.New(message)) {
			t.Fatalf("ordinary channel error %q requested a Gateway restart", message)
		}
	}
}

func TestFilterManagedChannelInventoryTreatsPreinstalledTencentPluginsAsBundled(t *testing.T) {
	service := New(Config{})
	inventory := service.filterManagedChannelInventory([]pluginInventoryEntry{
		{ID: "openclaw-weixin", Origin: "global"},
		{ID: "wecom-openclaw-plugin", Origin: "global"},
		{ID: "whatsapp", Origin: "global"},
		{ID: "third-party", Origin: "global"},
	})
	if inventory[0].Origin != "bundled" || inventory[1].Origin != "bundled" || inventory[2].Origin != "bundled" {
		t.Fatalf("preinstalled plugin origins = %q, %q, %q; want bundled", inventory[0].Origin, inventory[1].Origin, inventory[2].Origin)
	}
	if inventory[3].Origin != "global" {
		t.Fatalf("unmanaged plugin origin = %q, want global", inventory[3].Origin)
	}
}

func TestPackagedChannelInventoryFindsBundledPluginWithoutCLI(t *testing.T) {
	releaseRoot := t.TempDir()
	binPath := filepath.Join(releaseRoot, "openclaw", "bin", "openclaw")
	telegramDir := filepath.Join(releaseRoot, "openclaw", "dist", "extensions", "telegram")
	if err := os.MkdirAll(filepath.Dir(binPath), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(telegramDir, 0o755); err != nil {
		t.Fatal(err)
	}
	service := New(Config{BinaryPath: binPath})
	inventory := service.packagedChannelInventory()
	plugin, ok := findChannelPlugin(inventory, "telegram", "telegram")
	if !ok {
		t.Fatalf("packaged inventory = %#v, want Telegram", inventory)
	}
	if plugin.Origin != "bundled" {
		t.Fatalf("Telegram origin = %q, want bundled", plugin.Origin)
	}
}

func TestChannelPluginInventoryFastUsesReleaseInventoryForOpenClawSixEight(t *testing.T) {
	releaseRoot := t.TempDir()
	binPath := filepath.Join(releaseRoot, "openclaw", "bin", "openclaw")
	feishuDir := filepath.Join(releaseRoot, "openclaw", "dist", "extensions", "feishu")
	if err := os.MkdirAll(filepath.Dir(binPath), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(feishuDir, 0o755); err != nil {
		t.Fatal(err)
	}
	service := New(Config{BinaryPath: binPath})
	inventory, err := service.channelPluginInventoryFast(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	plugin, ok := findChannelPlugin(inventory, "feishu", "feishu")
	if !ok || plugin.Origin != "bundled" {
		t.Fatalf("fast OpenClaw 6.8 inventory = %#v, want bundled Feishu", inventory)
	}
}

func TestNewDerivesOpenClawSixEightPluginDirectory(t *testing.T) {
	releaseRoot := t.TempDir()
	binPath := filepath.Join(releaseRoot, "openclaw", "bin", "openclaw")
	service := New(Config{BinaryPath: binPath})
	want := filepath.Join(releaseRoot, "openclaw", "dist", "extensions")
	if service.pluginDir != want {
		t.Fatalf("pluginDir = %q, want %q", service.pluginDir, want)
	}
}

func TestMergeChannelInventoryKeepsDisabledBundledPlugin(t *testing.T) {
	gateway := []pluginInventoryEntry{{ID: "feishu", ChannelIDs: []string{"feishu"}, Enabled: true}}
	packaged := []pluginInventoryEntry{{ID: "telegram", ChannelIDs: []string{"telegram"}, Origin: "bundled", Status: "installed"}}
	merged := mergeChannelInventory(gateway, packaged)
	telegram, ok := findChannelPlugin(merged, "telegram", "telegram")
	if !ok || telegram.Origin != "bundled" {
		t.Fatalf("merged inventory = %#v, want bundled Telegram", merged)
	}
}

func TestExternalizedFeishuMigrationIgnoresStaleBundledEnablement(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	config := `{
  "plugins": {
    "entries": {
      "feishu": {"enabled": true},
      "deepseek": {"enabled": true}
    }
  },
  "channels": {
    "feishu": {"enabled": true, "appId": "kept", "appSecret": "kept"}
  },
  "bindings": [
    {"agentId": "main", "match": {"channel": "feishu", "accountId": "default"}}
  ]
}`
	if err := os.WriteFile(configPath, []byte(config), 0o600); err != nil {
		t.Fatal(err)
	}

	service := New(Config{ConfigPath: configPath, StateDir: dir})
	if service.feishuExplicitlyInstalled() {
		t.Fatal("stale Feishu enablement was treated as an external installation")
	}
	if _, ok := findChannelPlugin(service.packagedChannelInventory(), "feishu", "feishu"); ok {
		t.Fatal("configured Feishu account was reported as an installed plugin")
	}

	raw, err := os.ReadFile(configPath)
	if err != nil {
		t.Fatal(err)
	}
	var after struct {
		Plugins struct {
			Entries map[string]json.RawMessage `json:"entries"`
		} `json:"plugins"`
		Channels map[string]json.RawMessage `json:"channels"`
		Bindings []json.RawMessage          `json:"bindings"`
	}
	if err := json.Unmarshal(raw, &after); err != nil {
		t.Fatal(err)
	}
	if _, exists := after.Plugins.Entries["feishu"]; exists {
		t.Fatal("obsolete Feishu plugin enablement was not removed")
	}
	if _, exists := after.Plugins.Entries["deepseek"]; !exists {
		t.Fatal("unrelated plugin enablement was removed")
	}
	if _, exists := after.Channels["feishu"]; !exists || len(after.Bindings) != 1 {
		t.Fatalf("Feishu account state was not preserved: channels=%v bindings=%d", exists, len(after.Bindings))
	}
}

func TestExternalizedFeishuMigrationPreservesRealArchiveInstall(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	if err := os.WriteFile(configPath, []byte(`{"plugins":{"entries":{"feishu":{"enabled":true}}}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	manifestPath := filepath.Join(dir, "extensions", "feishu", "openclaw.plugin.json")
	if err := os.MkdirAll(filepath.Dir(manifestPath), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(manifestPath, []byte(`{"id":"feishu"}`), 0o600); err != nil {
		t.Fatal(err)
	}

	service := New(Config{ConfigPath: configPath, StateDir: dir})
	if !service.feishuExplicitlyInstalled() {
		t.Fatal("real Feishu archive installation was not detected")
	}
	raw, err := os.ReadFile(configPath)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(raw), `"feishu"`) {
		t.Fatal("Feishu enablement was removed from a real external installation")
	}
}

func TestFeishuExplicitInstallRequiresManagedNpmPackage(t *testing.T) {
	dir := t.TempDir()
	projectDir := filepath.Join(dir, "npm", "projects", "openclaw-feishu-stale")
	if err := os.MkdirAll(projectDir, 0o700); err != nil {
		t.Fatal(err)
	}
	service := New(Config{StateDir: dir})
	if service.feishuExplicitlyInstalled() {
		t.Fatal("empty managed npm project was treated as an installation")
	}
	manifestPath := filepath.Join(projectDir, "node_modules", "@openclaw", "feishu", "openclaw.plugin.json")
	if err := os.MkdirAll(filepath.Dir(manifestPath), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(manifestPath, []byte(`{"id":"feishu"}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if !service.feishuExplicitlyInstalled() {
		t.Fatal("managed npm Feishu package was not detected")
	}
}

func TestChannelConfigNoOpDoesNotRewriteFile(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	config := []byte("{\n  \"bindings\": [\n    {\n      \"agentId\": \"main\",\n      \"match\": {\n        \"accountId\": \"default\",\n        \"channel\": \"feishu\"\n      }\n    }\n  ]\n}\n")
	if err := os.WriteFile(configPath, config, 0o600); err != nil {
		t.Fatal(err)
	}
	oldTime := time.Unix(1_700_000_000, 0)
	if err := os.Chtimes(configPath, oldTime, oldTime); err != nil {
		t.Fatal(err)
	}
	service := New(Config{ConfigPath: configPath, StateDir: dir})
	if err := service.ensureChannelBinding("feishu", "default", "main"); err != nil {
		t.Fatal(err)
	}
	info, err := os.Stat(configPath)
	if err != nil {
		t.Fatal(err)
	}
	if !info.ModTime().Equal(oldTime) {
		t.Fatalf("no-op binding changed config mtime from %v to %v", oldTime, info.ModTime())
	}
}

func TestChannelAccountsReadyRequiresEveryRequestedAccountToBeLive(t *testing.T) {
	expected := map[string]bool{"sales": true, "support": true}
	status := map[string]any{
		"channelAccounts": map[string]any{
			"feishu": []any{
				map[string]any{"accountId": "sales", "running": true},
				map[string]any{"accountId": "support", "lifecycle": "starting"},
			},
		},
	}
	if channelAccountsReady(status, "feishu", expected) {
		t.Fatal("channel readiness accepted a non-ready account")
	}
	accounts := status["channelAccounts"].(map[string]any)["feishu"].([]any)
	accounts[1].(map[string]any)["lifecycle"] = "ready"
	if !channelAccountsReady(status, "feishu", expected) {
		t.Fatal("channel readiness rejected running and lifecycle-ready accounts")
	}
}

func TestChannelAccountsProvisionedAcceptsSlowGatewayStateAfterGracePeriod(t *testing.T) {
	expected := map[string]bool{"default": true}
	status := map[string]any{
		"channels": map[string]any{
			"openclaw-weixin": map[string]any{"configured": true, "running": true},
		},
		"channelAccounts": map[string]any{
			"openclaw-weixin": []any{
				map[string]any{"accountId": "wechat-user", "configured": true},
			},
		},
	}
	if !channelAccountsProvisioned(status, "openclaw-weixin", expected) {
		t.Fatal("configured running account should be accepted when the plugin omits the requested alias")
	}
	status["channelAccounts"].(map[string]any)["openclaw-weixin"].([]any)[0].(map[string]any)["lifecycle"] = "connecting"
	if channelAccountsProvisioned(status, "openclaw-weixin", expected) {
		t.Fatal("explicit connecting lifecycle must not be treated as ready")
	}
	status["channelAccounts"].(map[string]any)["openclaw-weixin"].([]any)[0].(map[string]any)["lastInboundAt"] = "2026-09-16T10:00:00Z"
	if !channelAccountsProvisioned(status, "openclaw-weixin", expected) {
		t.Fatal("real inbound activity should override a stale connecting lifecycle")
	}
}

func TestChannelAccountsProvisionedAcceptsStaleChannelRunningBit(t *testing.T) {
	expected := map[string]bool{"default": true}
	status := map[string]any{
		"channels": map[string]any{
			"feishu": map[string]any{"configured": true, "running": false},
		},
		"channelAccounts": map[string]any{
			"feishu": []any{map[string]any{
				"accountId": "default", "configured": true,
			}},
		},
	}
	if !channelAccountsProvisioned(status, "feishu", expected) {
		t.Fatal("configured account should survive a stale channel-level running=false snapshot")
	}
	status["channelAccounts"].(map[string]any)["feishu"].([]any)[0].(map[string]any)["lastError"] = "authentication failed"
	if channelAccountsProvisioned(status, "feishu", expected) {
		t.Fatal("explicit account failure must never be accepted as provisioned")
	}
}

func TestMergeConfiguredChannelStatePromotesLiveAccount(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	if err := os.WriteFile(configPath, []byte(`{"channels":{"feishu":{"accounts":{"default":{"appId":"app-id"}}}}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	service := New(Config{ConfigPath: configPath, StateDir: dir})
	result := map[string]any{
		"channels": map[string]any{
			"feishu": map[string]any{"configured": true, "running": false},
		},
		"channelAccounts": map[string]any{
			"feishu": []any{map[string]any{
				"accountId": "default", "configured": true, "running": true,
			}},
		},
	}
	service.mergeConfiguredChannelState(result, "feishu")
	channel := result["channels"].(map[string]any)["feishu"].(map[string]any)
	if running, _ := channel["running"].(bool); !running {
		t.Fatal("live account should promote the channel running state")
	}
}

func TestChannelGatewayRestartingOnlyMatchesServiceRestart(t *testing.T) {
	for _, message := range []string{
		"OpenClaw Gateway response failed: websocket: close 1012: service restart",
		"websocket: close 1012: restart",
		"OpenClaw Gateway WebSocket connection failed: dial tcp 127.0.0.1:18789: connect: connection refused",
		"dial tcp [::1]:18789: connect: connection refused",
	} {
		if !channelGatewayRestarting(errors.New(message)) {
			t.Fatalf("restart error %q was not classified as transient", message)
		}
	}
	for _, message := range []string{"EOF", "connection timeout", "authentication failed", "dial tcp 10.0.0.2:18789: connect: connection refused"} {
		if channelGatewayRestarting(errors.New(message)) {
			t.Fatalf("ordinary error %q was classified as a restart", message)
		}
	}
}

func TestChannelAccountsReadyAcceptsNumericActivityAndRejectsExplicitFailure(t *testing.T) {
	expected := map[string]bool{"default": true}
	account := map[string]any{
		"accountId": "default", "configured": true, "lifecycle": "connecting",
		"lastOutboundAt": float64(1789606800123),
	}
	status := map[string]any{
		"channelAccounts": map[string]any{"feishu": []any{account}},
	}
	if !channelAccountsReady(status, "feishu", expected) {
		t.Fatal("real outbound activity should make the expected account ready")
	}
	account["lastError"] = "authentication failed"
	if channelAccountsReady(status, "feishu", expected) {
		t.Fatal("an explicit account error must not be treated as ready")
	}
}

func TestWeComFatalAuthenticationFailureIsActionable(t *testing.T) {
	status := map[string]any{
		"channelAccounts": map[string]any{
			"wecom": []any{map[string]any{
				"accountId": "default", "configured": true,
				"lastError": "Auth failure attempts exhausted (5 attempts). Please check botId/secret configuration.",
			}},
		},
	}
	message := channelAccountFatalFailure(status, "wecom", map[string]bool{"default": true})
	if !strings.Contains(message, "Bot ID 或 Secret 无效") {
		t.Fatalf("WeCom authentication failure = %q", message)
	}
	if got := channelAccountFatalFailure(status, "feishu", map[string]bool{"default": true}); got != "" {
		t.Fatalf("non-WeCom failure was classified as a WeCom credential error: %q", got)
	}
}

func TestChannelAuthErrorWrapsDedicatedSentinel(t *testing.T) {
	err := fmt.Errorf("%w: invalid credentials", ErrChannelAuth)
	if !errors.Is(err, ErrChannelAuth) {
		t.Fatal("channel authentication sentinel was not preserved")
	}
}

func TestChannelAccountReadinessTimeoutPreservesDeadline(t *testing.T) {
	dir := t.TempDir()
	binPath := filepath.Join(dir, "openclaw")
	if err := os.WriteFile(binPath, []byte("#!/bin/sh\nprintf '%s\\n' '{\"channelAccounts\":{\"feishu\":[]}}'\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	service := New(Config{BinaryPath: binPath, StateDir: dir})
	ctx, cancel := context.WithTimeout(t.Context(), 25*time.Millisecond)
	defer cancel()
	err := service.waitForChannelAccountsReady(ctx, "feishu", []string{"default"})
	if !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("readiness timeout = %v, want an error wrapping context deadline exceeded", err)
	}
	if !isChannelAccountReadinessPending(err) {
		t.Fatalf("readiness timeout was not classified as a connecting state: %v", err)
	}
}

func TestWeComPendingReadinessDoesNotReturnSuccess(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	if err := os.WriteFile(configPath, []byte(`{"channels":{},"bindings":[]}`), 0o600); err != nil {
		t.Fatal(err)
	}
	binPath := filepath.Join(dir, "openclaw")
	if err := os.WriteFile(binPath, []byte("#!/bin/sh\nexit 0\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	service := New(Config{BinaryPath: binPath, ConfigPath: configPath, StateDir: dir})
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	result, err := service.finalizeConfiguredChannelAccount(ctx, ChannelAccountRequest{
		Channel: "wecom",
		Account: "default",
	}, map[string]any{"updated": true})
	if err != nil {
		t.Fatalf("pending readiness must retain saved configuration: %v", err)
	}
	if result["connecting"] != true || result["ready"] == true {
		t.Fatalf("pending readiness must not claim a successful binding: %#v", result)
	}
}

func TestAddWeComAccountTimeoutRetainsCredentialsWithoutRestart(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	const original = `{"plugins":{"entries":{}},"channels":{"feishu":{"enabled":false},"telegram":{"botToken":"existing-token"}},"bindings":[{"agentId":"main","match":{"channel":"telegram","accountId":"default"}}],"models":{"providers":{}}}`
	if err := os.WriteFile(configPath, []byte(original), 0o600); err != nil {
		t.Fatal(err)
	}
	binPath := filepath.Join(dir, "openclaw")
	callsPath := filepath.Join(dir, "calls")
	t.Setenv("WECOM_TEST_CALLS", callsPath)
	if err := os.WriteFile(binPath, []byte("#!/bin/sh\nprintf '%s\\n' \"$*\" >> \"$WECOM_TEST_CALLS\"\nexit 0\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	service := New(Config{BinaryPath: binPath, ConfigPath: configPath, StateDir: dir})
	service.startupProbe = func(context.Context) bool { return false }
	ctx, cancel := context.WithTimeout(t.Context(), 200*time.Millisecond)
	defer cancel()
	result, err := service.AddChannelAccount(ctx, ChannelAccountRequest{Channel: "wecom", Account: "default", Token: "fixture-bot", Secret: "fixture-secret"})
	if err != nil {
		t.Fatal(err)
	}
	if result["connecting"] != true || result["ready"] == true {
		t.Fatalf("result = %#v", result)
	}
	raw, err := os.ReadFile(configPath)
	if err != nil {
		t.Fatal(err)
	}
	var root map[string]any
	if err := json.Unmarshal(raw, &root); err != nil {
		t.Fatal(err)
	}
	channels := root["channels"].(map[string]any)
	wecom := channels["wecom"].(map[string]any)
	if wecom["botId"] != "fixture-bot" || wecom["secret"] != "fixture-secret" {
		t.Fatal("timeout discarded persisted credentials")
	}
	if channels["feishu"].(map[string]any)["enabled"] != false || channels["telegram"].(map[string]any)["botToken"] != "existing-token" || root["models"] == nil {
		t.Fatal("unrelated configuration changed")
	}
	bindings := root["bindings"].([]any)
	if len(bindings) != 2 || bindings[0].(map[string]any)["match"].(map[string]any)["channel"] != "telegram" {
		t.Fatal("existing routing was overwritten")
	}
	calls, err := os.ReadFile(callsPath)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(calls), "restart") {
		t.Fatalf("timeout restarted the Gateway: %s", calls)
	}
}

func TestChannelCatalogAndMessageAPIRejectUnsupportedChannel(t *testing.T) {
	service := New(Config{StateDir: t.TempDir()})
	channels, err := service.Channels(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	got := make([]string, 0, len(channels))
	for _, channel := range channels {
		got = append(got, channel.ID)
	}
	want := []string{"feishu", "openclaw-weixin", "telegram", "wecom", "whatsapp"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("STA-100 channels = %v, want %v", got, want)
	}
	if _, err := service.SendChannelMessage(t.Context(), ChannelMessageInput{
		Channel: "discord", Target: "test", Message: "hello",
	}); !errors.Is(err, ErrInvalidChannel) {
		t.Fatalf("unsupported channel send error = %v, want ErrInvalidChannel", err)
	}
}

func TestRequiredTencentChannelsAreBundledAndNotInstallable(t *testing.T) {
	want := map[string]string{
		"feishu":          "feishu",
		"openclaw-weixin": "openclaw-weixin",
		"wecom":           "wecom-openclaw-plugin",
	}
	for _, channel := range fixedChannels() {
		pluginID, installSpec, _ := channelIntegrationMetadata(channel.ID)
		expectedPluginID, required := want[channel.ID]
		if !required {
			continue
		}
		if channel.Origin != "bundled" || installSpec != "" || pluginID != expectedPluginID {
			t.Fatalf("channel %s = origin %q, plugin %q, install spec %q; want bundled plugin %q without install spec", channel.ID, channel.Origin, pluginID, installSpec, expectedPluginID)
		}
		delete(want, channel.ID)
	}
	if len(want) != 0 {
		t.Fatalf("required bundled channels missing from catalog: %v", want)
	}
}

func TestChannelsPreferPersistedEnabledStateOverStaleGatewayInventory(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	service := New(Config{ConfigPath: configPath, StateDir: dir})
	if err := os.WriteFile(configPath, []byte(`{"plugins":{"entries":{"feishu":{"enabled":true}}}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	service.pluginCache = []pluginInventoryEntry{{
		ID: "feishu", Origin: "bundled", Status: "installed", Enabled: false, ChannelIDs: []string{"feishu"},
	}}
	service.pluginAt = time.Now()

	channels, err := service.Channels(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	for _, channel := range channels {
		if channel.ID == "feishu" {
			if !channel.Enabled {
				t.Fatal("persisted Feishu enablement was overwritten by stale Gateway inventory")
			}
			return
		}
	}
	t.Fatal("Feishu channel is missing from catalog")
}

func TestTelegramDefaultsEnabledAndPreservesExplicitDisable(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	if err := os.WriteFile(configPath, []byte(`{"plugins":{"entries":{}}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	service := New(Config{ConfigPath: configPath, StateDir: dir})
	if !service.pluginEnabledState()["telegram"] {
		t.Fatal("Telegram should be enabled by default on a fresh installation")
	}

	if err := os.WriteFile(configPath, []byte(`{"plugins":{"entries":{"telegram":{"enabled":false}}}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if service.pluginEnabledState()["telegram"] {
		t.Fatal("an explicit Telegram disable must survive restart")
	}

	if err := os.WriteFile(configPath, []byte(`{"plugins":{"entries":{}},"channels":{"telegram":{"enabled":false}}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if service.pluginEnabledState()["telegram"] {
		t.Fatal("a legacy channel-level Telegram disable must survive upgrade")
	}
}

func TestFeishuNeverExposesUninstallWhenInventorySaysInstallable(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	if err := os.WriteFile(configPath, []byte(`{"plugins":{"entries":{"feishu":{"enabled":true}}},"channels":{"feishu":{"enabled":true}}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	service := New(Config{ConfigPath: configPath, StateDir: dir})
	service.pluginCache = []pluginInventoryEntry{{ID: "feishu", Origin: "installable", Status: "loaded", Enabled: true, ChannelIDs: []string{"feishu"}}}
	service.pluginAt = time.Now()
	channels, err := service.Channels(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	for _, channel := range channels {
		if channel.ID == "feishu" {
			if channel.CanUninstall || channel.Origin != "bundled" {
				t.Fatalf("Feishu lifecycle = canUninstall=%v origin=%q", channel.CanUninstall, channel.Origin)
			}
			return
		}
	}
	t.Fatal("Feishu channel is missing from catalog")
}

func TestReconcilePreservesBundledWeixinChannelState(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	config := `{
  "channels": {
    "openclaw-weixin": {"enabled": true, "accounts": {"old": {"enabled": true}}},
    "feishu": {"appId": "kept"}
  },
  "bindings": [
    {"agentId": "main", "match": {"channel": "openclaw-weixin", "accountId": "old"}},
    {"agentId": "main", "match": {"channel": "openclaw-weixin", "accountId": "new"}},
    {"agentId": "main", "match": {"channel": "feishu", "accountId": "default"}}
  ]
}`
	if err := os.WriteFile(configPath, []byte(config), 0o600); err != nil {
		t.Fatal(err)
	}
	weixinDir := filepath.Join(dir, "openclaw-weixin")
	if err := os.MkdirAll(weixinDir, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(weixinDir, "accounts.json"), []byte(`["old", "new"]`), 0o600); err != nil {
		t.Fatal(err)
	}

	service := New(Config{ConfigPath: configPath, StateDir: dir})
	if err := service.reconcileUninstalledChannelStates([]pluginInventoryEntry{{ID: "feishu"}}); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(weixinDir); err != nil {
		t.Fatalf("bundled Weixin state directory was removed: %v", err)
	}
	if configured, count := service.configuredChannelState("openclaw-weixin"); !configured || count != 2 {
		t.Fatalf("bundled Weixin state = (%v, %d), want (true, 2)", configured, count)
	}

	raw, err := os.ReadFile(configPath)
	if err != nil {
		t.Fatal(err)
	}
	var after struct {
		Channels map[string]json.RawMessage `json:"channels"`
		Bindings []struct {
			Match struct {
				Channel string `json:"channel"`
			} `json:"match"`
		} `json:"bindings"`
	}
	if err := json.Unmarshal(raw, &after); err != nil {
		t.Fatal(err)
	}
	if _, exists := after.Channels["openclaw-weixin"]; !exists {
		t.Fatal("bundled Weixin channel configuration was removed")
	}
	if _, exists := after.Channels["feishu"]; !exists {
		t.Fatal("unrelated Feishu configuration was removed")
	}
	if len(after.Bindings) != 3 {
		t.Fatalf("bindings = %#v, want all bundled channel bindings preserved", after.Bindings)
	}
}

func TestConfiguredModelSelectionClearsStaleMainOverride(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	config := `{
  "agents": {
    "defaults": {"model": {"primary": "openai/gpt-5.6-sol"}},
    "list": [
      {"id": "main", "model": {"primary": "openai/gpt-5.6-sol"}},
      {"id": "mail_reader", "model": {"primary": "deepseek/deepseek-chat"}}
    ]
  }
}`
	if err := os.WriteFile(configPath, []byte(config), 0o600); err != nil {
		t.Fatal(err)
	}

	service := New(Config{ConfigPath: configPath, StateDir: dir})
	if err := service.applyModelSelectionConfig("minimax/MiniMax-M3", []string{"minimax/MiniMax-M3"}); err != nil {
		t.Fatal(err)
	}
	assertMainAgentModelState(t, configPath, "minimax/MiniMax-M3", false)

	if err := service.ClearConfiguredModelSelection(); err != nil {
		t.Fatal(err)
	}
	assertMainAgentModelState(t, configPath, "", false)
}

func TestConfiguredModelSelectionRegistersEveryCatalogProvider(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	config := `{
  "models": {"providers": {
    "deepseek": {"models": [{"id":"custom-model","name":"Custom model"}]},
    "minimax": {"models": [{"api":"anthropic-messages","id":"MiniMax-M3","name":"MiniMax M3","reasoning":true}]}
  }},
  "agents": {"defaults": {}}
}`
	if err := os.WriteFile(configPath, []byte(config), 0o600); err != nil {
		t.Fatal(err)
	}

	service := New(Config{ConfigPath: configPath, StateDir: dir})
	selected := []string{"deepseek/deepseek-v4-pro", "mistral/mistral-large-latest", "minimax/MiniMax-M3"}
	if err := service.applyModelSelectionConfig(selected[0], selected); err != nil {
		t.Fatal(err)
	}
	assertConfiguredModelSelections(t, configPath, selected)

	providers := configuredProvidersForTest(t, configPath)
	for _, modelID := range selected {
		provider, modelName, _ := strings.Cut(modelID, "/")
		entry := configuredProviderModelForTest(t, providers, provider, modelName)
		if entry["metadataSource"] != "models-add" {
			t.Fatalf("%s is not marked as A100-managed: %#v", modelID, entry)
		}
		providerObject := providers[provider].(map[string]any)
		if providerObject["baseUrl"] == "" || providerObject["api"] == "" {
			t.Fatalf("%s provider transport is incomplete: %#v", provider, providerObject)
		}
	}
	custom := configuredProviderModelForTest(t, providers, "deepseek", "custom-model")
	if custom["name"] != "Custom model" {
		t.Fatalf("custom model was changed: %#v", custom)
	}
}

func TestConfiguredModelSelectionPreservesProviderEndpointOverride(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	config := `{"agents":{"defaults":{}},"models":{"providers":{"deepseek":{"baseUrl":"https://proxy.example/v1","api":"openai-responses","models":[]}}}}`
	if err := os.WriteFile(configPath, []byte(config), 0o600); err != nil {
		t.Fatal(err)
	}
	service := New(Config{ConfigPath: configPath, StateDir: dir})
	if err := service.applyModelSelectionConfig("deepseek/deepseek-v4-pro", []string{"deepseek/deepseek-v4-pro"}); err != nil {
		t.Fatal(err)
	}
	provider := configuredProvidersForTest(t, configPath)["deepseek"].(map[string]any)
	if provider["baseUrl"] != "https://proxy.example/v1" || provider["api"] != "openai-responses" {
		t.Fatalf("provider override was changed: %#v", provider)
	}
}

func TestConfiguredModelSelectionRegistersAllAPIKeyProviders(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	if err := os.WriteFile(configPath, []byte(`{"agents":{"defaults":{}}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	selected := make([]string, 0, len(fixedProviderConfigs))
	seen := map[string]bool{}
	for _, model := range fixedModelCatalog {
		provider, _, _ := strings.Cut(model.Key, "/")
		if !fixedAPIKeyProvider(provider) || seen[provider] {
			continue
		}
		seen[provider] = true
		selected = append(selected, model.Key)
	}
	if len(seen) != len(fixedProviderConfigs) {
		t.Fatalf("provider config/catalog mismatch: selected=%v configs=%v", seen, fixedProviderConfigs)
	}
	service := New(Config{ConfigPath: configPath, StateDir: dir})
	if err := service.applyModelSelectionConfig(selected[0], selected); err != nil {
		t.Fatal(err)
	}
	assertConfiguredModelSelections(t, configPath, selected)
	providers := configuredProvidersForTest(t, configPath)
	for provider := range seen {
		providerObject, ok := providers[provider].(map[string]any)
		if !ok || providerObject["baseUrl"] == "" || providerObject["api"] == "" {
			t.Fatalf("provider %s is incomplete: %#v", provider, providers[provider])
		}
	}
}

func TestConfiguredModelSelectionPrunesOnlyManagedCatalogRows(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	config := `{
  "models": {"providers": {"deepseek": {"models": [
    {"id":"deepseek-v4-pro","name":"DeepSeek V4 Pro","metadataSource":"models-add"},
    {"id":"manually-added","name":"Manual"}
  ]}}},
  "agents": {"defaults": {}}
}`
	if err := os.WriteFile(configPath, []byte(config), 0o600); err != nil {
		t.Fatal(err)
	}

	service := New(Config{ConfigPath: configPath, StateDir: dir})
	if err := service.applyModelSelectionConfig("mistral/mistral-large-latest", []string{"mistral/mistral-large-latest"}); err != nil {
		t.Fatal(err)
	}
	providers := configuredProvidersForTest(t, configPath)
	configuredProviderModelForTest(t, providers, "deepseek", "manually-added")
	if model := findConfiguredProviderModelForTest(providers, "deepseek", "deepseek-v4-pro"); model != nil {
		t.Fatalf("removed managed model remains: %#v", model)
	}
}

func TestRepairConfiguredProviderModelsUpgradesExistingDeepSeekSelection(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	config := `{
  "agents": {"defaults": {
    "model": {"primary":"deepseek/deepseek-v4-pro"},
    "models": {"deepseek/deepseek-v4-pro":{},"minimax/MiniMax-M3":{}}
  }},
  "meta": {"migrations":{"modelPolicyAllowlist":true}},
  "models": {"providers": {}}
}`
	if err := os.WriteFile(configPath, []byte(config), 0o600); err != nil {
		t.Fatal(err)
	}
	service := New(Config{ConfigPath: configPath, StateDir: dir})
	if err := service.RepairConfiguredProviderModels(); err != nil {
		t.Fatal(err)
	}
	providers := configuredProvidersForTest(t, configPath)
	configuredProviderModelForTest(t, providers, "deepseek", "deepseek-v4-pro")
	configuredProviderModelForTest(t, providers, "minimax", "MiniMax-M3")
	assertConfiguredModelSelections(t, configPath, []string{"deepseek/deepseek-v4-pro", "minimax/MiniMax-M3"})
}

func TestConfiguredModelSelectionSynchronizesMigratedAllowlist(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	config := `{
  "agents": {"defaults": {
    "model": {"primary":"minimax/MiniMax-M3"},
    "models": {"minimax/MiniMax-M3":{}}
  }},
  "meta": {"migrations":{"modelPolicyAllowlist":true}},
  "models": {"providers": {}}
}`
	if err := os.WriteFile(configPath, []byte(config), 0o600); err != nil {
		t.Fatal(err)
	}

	service := New(Config{ConfigPath: configPath, StateDir: dir})
	selected := []string{"minimax/MiniMax-M3", "deepseek/deepseek-v4-pro"}
	if err := service.applyModelSelectionConfig(selected[0], selected); err != nil {
		t.Fatal(err)
	}
	assertConfiguredModelSelections(t, configPath, selected)
	providers := configuredProvidersForTest(t, configPath)
	configuredProviderModelForTest(t, providers, "minimax", "MiniMax-M3")
	configuredProviderModelForTest(t, providers, "deepseek", "deepseek-v4-pro")
}

func configuredProvidersForTest(t *testing.T, configPath string) map[string]any {
	t.Helper()
	raw, err := os.ReadFile(configPath)
	if err != nil {
		t.Fatal(err)
	}
	var config map[string]any
	if err := json.Unmarshal(raw, &config); err != nil {
		t.Fatal(err)
	}
	return config["models"].(map[string]any)["providers"].(map[string]any)
}

func configuredProviderModelForTest(t *testing.T, providers map[string]any, provider, modelID string) map[string]any {
	t.Helper()
	entry := findConfiguredProviderModelForTest(providers, provider, modelID)
	if entry == nil {
		t.Fatalf("missing provider model %s/%s in %#v", provider, modelID, providers[provider])
	}
	return entry
}

func findConfiguredProviderModelForTest(providers map[string]any, provider, modelID string) map[string]any {
	providerObject, _ := providers[provider].(map[string]any)
	models, _ := providerObject["models"].([]any)
	for _, raw := range models {
		entry, _ := raw.(map[string]any)
		if entry["id"] == modelID {
			return entry
		}
	}
	return nil
}

func assertConfiguredModelSelections(t *testing.T, configPath string, expected []string) {
	t.Helper()
	raw, err := os.ReadFile(configPath)
	if err != nil {
		t.Fatal(err)
	}
	var config map[string]any
	if err := json.Unmarshal(raw, &config); err != nil {
		t.Fatal(err)
	}
	agents := config["agents"].(map[string]any)
	defaults := agents["defaults"].(map[string]any)
	configured := defaults["models"].(map[string]any)
	allow := make([]string, 0, len(configured))
	for modelID := range configured {
		allow = append(allow, modelID)
	}
	want := append([]string(nil), expected...)
	sort.Strings(allow)
	sort.Strings(want)
	if !reflect.DeepEqual(allow, want) {
		t.Fatalf("agents.defaults.models = %v, want %v", allow, want)
	}
	if _, exists := defaults["modelPolicy"]; exists {
		t.Fatal("OpenClaw 2026.6.8-incompatible modelPolicy was retained")
	}
	if meta, ok := config["meta"].(map[string]any); ok {
		if _, exists := meta["migrations"]; exists {
			t.Fatal("OpenClaw 2026.6.8-incompatible migration metadata was retained")
		}
	}
}

func TestModelsFromConfigDoesNotTreatAllowListAsDefaultModel(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	config := `{
  "agents": {"defaults": {"models": {"openai/gpt-5.6-sol": {}}}},
  "auth": {"profiles": {"openai:default": {"provider": "openai", "mode": "api_key"}}}
}`
	if err := os.WriteFile(configPath, []byte(config), 0o600); err != nil {
		t.Fatal(err)
	}

	models, ok := New(Config{ConfigPath: configPath, StateDir: dir}).modelsFromConfig()
	if !ok {
		t.Fatal("modelsFromConfig returned unavailable")
	}
	if models.DefaultModel != "" || models.ResolvedDefault != "" {
		t.Fatalf("allow-list became default: default=%q resolved=%q", models.DefaultModel, models.ResolvedDefault)
	}
}

func assertMainAgentModelState(t *testing.T, configPath, wantDefault string, mainHasModel bool) {
	t.Helper()
	raw, err := os.ReadFile(configPath)
	if err != nil {
		t.Fatal(err)
	}
	var config map[string]any
	if err := json.Unmarshal(raw, &config); err != nil {
		t.Fatal(err)
	}
	agents := config["agents"].(map[string]any)
	defaults := agents["defaults"].(map[string]any)
	model, _ := defaults["model"].(map[string]any)
	if got, _ := model["primary"].(string); got != wantDefault {
		t.Fatalf("default model = %q, want %q", got, wantDefault)
	}
	var main map[string]any
	for _, raw := range agents["list"].([]any) {
		agent := raw.(map[string]any)
		if agent["id"] == "main" {
			main = agent
			break
		}
	}
	if main == nil {
		t.Fatal("main agent is missing from agents.list")
	}
	_, hasModel := main["model"]
	if hasModel != mainHasModel {
		t.Fatalf("main model override exists = %v, want %v", hasModel, mainHasModel)
	}
}
