package orchestrator

import (
	"os"
	"path/filepath"
	"testing"
)

func TestOpenAIOAuthCommandEnvUsesBundledLauncherOnly(t *testing.T) {
	root := t.TempDir()
	bin := filepath.Join(root, "openclaw", "bin", "openclaw")
	launcher := filepath.Join(root, "scripts", "openai-oauth-browser.sh")
	if err := os.MkdirAll(filepath.Dir(bin), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Dir(launcher), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(launcher, []byte("#!/bin/sh\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("A100_OPENAI_OAUTH_BROWSER", "/untrusted/global-browser")
	service := &Service{bin: bin}
	env := service.openAIOAuthCommandEnv()
	want := "A100_OPENAI_OAUTH_BROWSER=" + launcher
	if !hasEnvironmentEntry(env, want) {
		t.Fatalf("OAuth command environment missing %q: %v", want, env)
	}
	if hasEnvironmentPrefix(env, "A100_OPENAI_OAUTH_BROWSER=/untrusted/") {
		t.Fatalf("OAuth command environment retained inherited browser: %v", env)
	}
}

func TestOpenAIOAuthCommandEnvDoesNotSelectFallbackBrowser(t *testing.T) {
	service := &Service{bin: filepath.Join(t.TempDir(), "openclaw", "bin", "openclaw")}
	if hasEnvironmentPrefix(service.openAIOAuthCommandEnv(), "A100_OPENAI_OAUTH_BROWSER=") {
		t.Fatal("OAuth command environment selected a browser without the bundled launcher")
	}
}

func hasEnvironmentEntry(env []string, want string) bool {
	for _, entry := range env {
		if entry == want {
			return true
		}
	}
	return false
}

func hasEnvironmentPrefix(env []string, prefix string) bool {
	for _, entry := range env {
		if len(entry) >= len(prefix) && entry[:len(prefix)] == prefix {
			return true
		}
	}
	return false
}

func TestOpenAIDeviceCodeTranscriptParsing(t *testing.T) {
	raw := "\x1b[1mOpenAI Codex device code\x1b[0m\n│  URL: https://auth.openai.com/codex/device │\n│  Code: A1B2-C3D4 │\n"
	clean := ansiEscapePattern.ReplaceAllString(raw, "")
	if !openAIDeviceURLPattern.MatchString(clean) {
		t.Fatal("device verification URL was not recognized")
	}
	match := openAIDeviceCodePattern.FindStringSubmatch(clean)
	if len(match) != 2 || match[1] != "A1B2-C3D4" {
		t.Fatalf("device code = %#v", match)
	}
}

func TestOpenAIOAuthFailureMessageUnsupportedRegion(t *testing.T) {
	transcript := filepath.Join(t.TempDir(), "oauth.log")
	raw := `OpenAI device code request failed: HTTP 403 {"error":{"code":"unsupported_country_region_territory","message":"Country, region, or territory not supported"}}`
	if err := os.WriteFile(transcript, []byte(raw), 0o600); err != nil {
		t.Fatal(err)
	}
	if got := openAIOAuthFailureMessage(transcript); got != openAIOAuthUnsupportedRegionMessage {
		t.Fatalf("failure message = %q, want %q", got, openAIOAuthUnsupportedRegionMessage)
	}
}

func TestOpenAIOAuthFailureMessageDoesNotExposeUnknownOutput(t *testing.T) {
	transcript := filepath.Join(t.TempDir(), "oauth.log")
	if err := os.WriteFile(transcript, []byte("unknown failure with secret-value"), 0o600); err != nil {
		t.Fatal(err)
	}
	const fallback = "ChatGPT/Codex 登录未完成或未被 OpenClaw 确认"
	if got := openAIOAuthFailureMessage(transcript); got != fallback {
		t.Fatalf("failure message = %q, want safe fallback", got)
	}
}

func TestOpenAIOAuthFailureMessageCoversSuccessfulOuterScriptExit(t *testing.T) {
	// util-linux script may return zero while its interactive child exits one.
	// The transcript must therefore be inspected independently of cmd.Wait().
	transcript := filepath.Join(t.TempDir(), "oauth.log")
	if err := os.WriteFile(transcript, []byte(`{"code":"unsupported_country_region_territory"}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if got := openAIOAuthFailureMessage(transcript); got != openAIOAuthUnsupportedRegionMessage {
		t.Fatalf("outer script success must not hide region failure: got %q", got)
	}
}

func TestContainsOpenAIOAuthProfile(t *testing.T) {
	if !containsOpenAIOAuthProfile(map[string]any{
		"profiles": []any{map[string]any{"provider": "openai", "mode": "oauth"}},
	}) {
		t.Fatal("OpenAI OAuth profile was not recognized")
	}
	if containsOpenAIOAuthProfile(map[string]any{
		"profiles": []any{map[string]any{"provider": "openai", "mode": "api_key"}},
	}) {
		t.Fatal("API key profile was incorrectly recognized as OAuth")
	}
	// OpenClaw's `models auth list --json` exposes this field as `type`.
	if !containsOpenAIOAuthProfile(map[string]any{
		"profiles": []any{map[string]any{"provider": "openai", "type": "oauth"}},
	}) {
		t.Fatal("OAuth profile returned by models auth list was not recognized")
	}
}

func TestValidateOpenAIAuthProbe(t *testing.T) {
	if err := validateOpenAIAuthProbe([]byte(`{"auth":{"probes":{"results":[{"provider":"openai","status":"ok"}]}}}`)); err != nil {
		t.Fatalf("successful OAuth probe = %v", err)
	}
	if err := validateOpenAIAuthProbe([]byte(`{"auth":{"probes":{"results":[{"provider":"openai","status":"auth"}]}}}`)); err == nil {
		t.Fatal("failed OAuth probe was accepted")
	}
	if err := validateOpenAIAuthProbe([]byte(`{"auth":{"probes":{"results":[]}}}`)); err == nil {
		t.Fatal("missing OAuth probe result was accepted")
	}
}

func TestOpenAIModelMutationPreservesOAuthProfilesAndOrder(t *testing.T) {
	config := modelMutationTestConfig()
	auth := ensureObject(config, "auth")
	profiles := ensureObject(auth, "profiles")
	profiles["openai:codex"] = map[string]any{"provider": "openai", "mode": "oauth"}
	profiles["openai:default"] = map[string]any{"provider": "openai", "mode": "api_key"}

	applyModelMutationToConfig(config, ModelConfigMutation{
		Provider:                 "openai",
		APIKey:                   "sk-openai-test-value",
		APIKeyProvided:           true,
		DefaultModel:             "openai/gpt-5.5",
		SelectedModels:           []string{"openai/gpt-5.5"},
		ClearProviderCredentials: false,
	})
	if _, ok := profiles["openai:codex"]; !ok {
		t.Fatal("OAuth metadata was removed by API-key save")
	}
	order := ensureObject(auth, "order")["openai"].([]string)
	if len(order) != 2 || order[0] != "openai:codex" || order[1] != "openai:default" {
		t.Fatalf("OpenAI auth order = %#v, want OAuth before API key", order)
	}

	applyModelMutationToConfig(config, ModelConfigMutation{
		Provider:                 "openai",
		ClearProviderCredentials: true,
		DefaultModel:             "",
		SelectedModels:           nil,
	})
	if _, ok := profiles["openai:codex"]; !ok {
		t.Fatal("OAuth metadata was removed by API-key clear")
	}
}
