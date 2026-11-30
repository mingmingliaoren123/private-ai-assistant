package orchestrator

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestNativeModelProbeUsesIsolatedConfigAndChecksSelectedModel(t *testing.T) {
	for _, model := range []string{"openai/gpt-5.5", "openai/gpt-5.4-mini", "openai/gpt-6.1-terra"} {
		t.Run(model, func(t *testing.T) {
			root := t.TempDir()
			config := modelMutationTestConfig()
			config["channels"] = map[string]any{"telegram": map[string]any{"enabled": true}}
			ensureConfiguredProviderModels(config, []string{"minimax/MiniMax-M3"})
			raw, _ := json.Marshal(config)
			configPath := filepath.Join(root, "openclaw.json")
			os.WriteFile(configPath, raw, 0600)
			bin := filepath.Join(root, "mock-openclaw")
			// Inspect only a copied config. No real token or network is used.
			command := fmt.Sprintf("#!/bin/sh\ncp -- \"$OPENCLAW_CONFIG_PATH\" %s\nprintf '%%s' '{\"auth\":{\"probes\":{\"results\":[{\"provider\":\"openai\",\"model\":\"%s\",\"status\":\"ok\"}]}}}'\n", shellQuote(filepath.Join(root, "observed.json")), model)
			os.WriteFile(bin, []byte(command), 0700)
			t.Setenv("OPENCLAW_CONFIG_PATH", configPath)
			service := &Service{bin: bin, configPath: configPath, stateDirPath: root}
			if err := service.ProbeProviderAuth(context.Background(), "openai", model); err != nil {
				t.Fatal(err)
			}
			after, _ := os.ReadFile(configPath)
			if string(raw) != string(after) {
				t.Fatal("live configuration changed")
			}
			observedRaw, _ := os.ReadFile(filepath.Join(root, "observed.json"))
			var observed map[string]any
			if err := json.Unmarshal(observedRaw, &observed); err != nil {
				t.Fatal(err)
			}
			primary := nestedObject(t, nestedObject(t, nestedObject(t, observed, "agents"), "defaults"), "model")["primary"]
			if primary != model {
				t.Fatalf("probe selected %v, want %s", primary, model)
			}
			if !strings.Contains(string(observedRaw), `"telegram":{"enabled":true}`) {
				t.Fatal("channel configuration lost")
			}
			providersBefore, _ := json.Marshal(config["models"])
			providersAfter, _ := json.Marshal(observed["models"])
			if model == "openai/gpt-6.1-terra" {
				providers := nestedObject(t, nestedObject(t, observed, "models"), "providers")
				if findConfiguredProviderModelForTest(providers, "openai", "gpt-6.1-terra") == nil {
					t.Fatal("unsaved Terra probe lacks native model definition")
				}
				delete(providers, "openai")
				providersAfter, _ = json.Marshal(observed["models"])
			}
			if string(providersBefore) != string(providersAfter) {
				t.Fatal("probe changed provider settings or credentials")
			}
			files, _ := filepath.Glob(filepath.Join(root, ".a100-model-probe-*.json"))
			if len(files) != 0 {
				t.Fatal("private config snapshot was not removed")
			}
		})
	}
}

func TestNativeModelProbeRejectsDifferentModelOrProvider(t *testing.T) {
	for _, row := range []string{
		`{"provider":"openai","model":"openai/gpt-5.4-mini","status":"ok"}`,
		`{"provider":"other","model":"openai/gpt-5.5","status":"ok"}`,
		`{"provider":"openai","model":"openai/gpt-5.5","status":"auth"}`,
	} {
		if err := validateNativeModelAuthProbe([]byte(`{"auth":{"probes":{"results":[`+row+`]}}}`), "openai", "openai/gpt-5.5"); err == nil {
			t.Fatalf("incorrect success: %s", row)
		}
	}
}

func TestNewOAuthLoginCannotSucceedUsingAnOldProfile(t *testing.T) {
	for _, tc := range []struct {
		name, transcript string
		commandErr       error
		want             string
	}{
		{"region-failure", `{"code":"unsupported_country_region_territory"}`, nil, "failed"},
		{"no-current-login-evidence", "Existing profile already present", nil, "failed"},
		{"child-failure", "Auth profile: openai:codex (openai/oauth)\n", fmt.Errorf("exit status 1"), "failed"},
		{"saved-this-login", "Auth profile: openai:codex (openai/oauth)\r\n", nil, "succeeded"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			root := t.TempDir()
			bin := filepath.Join(root, "mock-openclaw")
			os.WriteFile(bin, []byte("#!/bin/sh\nprintf '%s' '{\"profiles\":[{\"provider\":\"openai\",\"type\":\"oauth\"}]}'\n"), 0700)
			transcript := filepath.Join(root, "transcript")
			os.WriteFile(transcript, []byte(tc.transcript), 0600)
			runtime := &openAIOAuthRuntime{OpenAIOAuthSession: OpenAIOAuthSession{State: "waiting", ExpiresAt: time.Now().Add(time.Minute)}, transcript: transcript, done: make(chan struct{})}
			service := &Service{bin: bin, openAIOAuth: runtime}
			service.finishOpenAIOAuth(runtime, tc.commandErr)
			if runtime.State != tc.want {
				t.Fatalf("state=%s, want %s", runtime.State, tc.want)
			}
		})
	}
}

func TestOAuthCancellationDuringProfileConfirmationStaysCancelled(t *testing.T) {
	root := t.TempDir()
	marker := filepath.Join(root, "confirming")
	bin := filepath.Join(root, "mock-openclaw")
	os.WriteFile(bin, []byte("#!/bin/sh\ntouch "+shellQuote(marker)+"\nsleep 0.1\nprintf '%s' '{\"profiles\":[{\"provider\":\"openai\",\"type\":\"oauth\"}]}'\n"), 0700)
	transcript := filepath.Join(root, "transcript")
	os.WriteFile(transcript, []byte("Auth profile: openai:codex (openai/oauth)\n"), 0600)
	runtime := &openAIOAuthRuntime{OpenAIOAuthSession: OpenAIOAuthSession{State: "waiting", ExpiresAt: time.Now().Add(time.Minute)}, transcript: transcript, done: make(chan struct{})}
	service := &Service{bin: bin, openAIOAuth: runtime}
	finished := make(chan struct{})
	go func() { defer close(finished); service.finishOpenAIOAuth(runtime, nil) }()
	deadline := time.Now().Add(2 * time.Second)
	for {
		if _, err := os.Stat(marker); err == nil {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("confirmation did not start")
		}
		time.Sleep(time.Millisecond)
	}
	service.CancelOpenAIOAuth()
	<-finished
	if got := service.OpenAIOAuthStatus().State; got != "cancelled" {
		t.Fatalf("cancelled login became %s", got)
	}
}

func TestOAuthPseudoTerminalPropagatesFailedChildExit(t *testing.T) {
	if _, err := exec.LookPath("script"); err != nil {
		t.Skip("util-linux script unavailable")
	}
	root := t.TempDir()
	bin := filepath.Join(root, "mock-openclaw")
	os.WriteFile(bin, []byte("#!/bin/sh\nif [ \"$3\" = 'list' ]; then\nprintf '%s' '{\"profiles\":[{\"provider\":\"openai\",\"type\":\"oauth\"}]}'\nexit 0\nfi\nprintf 'Auth profile: openai:codex (openai/oauth)\\n'\nexit 1\n"), 0700)
	service := &Service{bin: bin, stateDirPath: root}
	if _, err := service.StartOpenAIOAuth(); err != nil {
		t.Fatal(err)
	}
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		state := service.OpenAIOAuthStatus().State
		if state == "failed" {
			return
		}
		if state == "succeeded" {
			t.Fatal("failed child login was marked successful")
		}
		time.Sleep(5 * time.Millisecond)
	}
	service.CancelOpenAIOAuth()
	t.Fatal("login did not complete")
}

func TestEveryAPIKeyCatalogModelSaveKeepsOtherConfiguration(t *testing.T) {
	for _, model := range fixedModels() {
		provider, _, _ := strings.Cut(model.Key, "/")
		if !fixedAPIKeyProvider(provider) {
			continue
		}
		config := modelMutationTestConfig()
		config["channels"] = map[string]any{"telegram": map[string]any{"enabled": true}}
		channels, _ := json.Marshal(config["channels"])
		mutation := ModelConfigMutation{Provider: provider, APIKey: "test-credential", APIKeyProvided: true, SelectedModels: []string{model.Key}, DefaultModel: model.Key}
		if err := validateModelConfigMutation(mutation); err != nil {
			t.Fatalf("%s: %v", model.Key, err)
		}
		applyModelMutationToConfig(config, mutation)
		if !modelMutationMatchesConfig(config, mutation) {
			t.Fatalf("%s save mismatch", model.Key)
		}
		after, _ := json.Marshal(config["channels"])
		if string(after) != string(channels) {
			t.Fatalf("%s changed channels", model.Key)
		}
	}
}
