package orchestrator

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestActivateConfiguredModelsUsesHotReloadAndVerifiesLiveCatalog(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	if err := os.WriteFile(configPath, []byte(`{
  "agents":{"defaults":{"model":{"primary":"deepseek/deepseek-v4-pro"},"models":{"deepseek/deepseek-v4-pro":{}}}},
  "models":{"providers":{"deepseek":{"models":[{"id":"deepseek-v4-pro","name":"DeepSeek V4 Pro"}]}}}
}`), 0o600); err != nil {
		t.Fatal(err)
	}
	bin, callsPath := writeModelActivationCLI(t,
		`{"configRevisionHash":"revision-2","appliedConfigHash":"revision-2","config":{"agents":{"defaults":{"model":{"primary":"deepseek/deepseek-v4-pro"}}}}}`,
		`{"models":[{"provider":"deepseek","id":"deepseek-v4-pro","available":true}]}`,
	)
	service := New(Config{BinaryPath: bin, ConfigPath: configPath, StateDir: dir})
	stubModelActivationGateway(service,
		`{"configRevisionHash":"revision-2","appliedConfigHash":"revision-2","config":{"agents":{"defaults":{"model":{"primary":"deepseek/deepseek-v4-pro"}}}}}`,
		`{"models":[{"provider":"deepseek","id":"deepseek-v4-pro","available":true}]}`,
	)
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	if err := service.ActivateConfiguredModels(ctx); err != nil {
		t.Fatal(err)
	}
	calls, err := os.ReadFile(callsPath)
	if err != nil && !os.IsNotExist(err) {
		t.Fatal(err)
	}
	if strings.Contains(string(calls), "gateway restart") {
		t.Fatalf("ready hot reload unexpectedly restarted Gateway: %s", calls)
	}
}

func TestActivateConfiguredModelsRestartsAfterPluginChange(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	if err := os.WriteFile(configPath, []byte(`{
  "agents":{"defaults":{"model":{"primary":"deepseek/deepseek-v4-pro"},"models":{"deepseek/deepseek-v4-pro":{}}}},
  "models":{"providers":{"deepseek":{"models":[{"id":"deepseek-v4-pro","name":"DeepSeek V4 Pro"}]}}}
}`), 0o600); err != nil {
		t.Fatal(err)
	}
	bin, callsPath := writeModelActivationCLI(t,
		`{"configRevisionHash":"revision-2","appliedConfigHash":"revision-2","config":{"agents":{"defaults":{"model":{"primary":"deepseek/deepseek-v4-pro"}}}}}`,
		`{"models":[{"provider":"deepseek","id":"deepseek-v4-pro","available":true}]}`,
	)
	service := New(Config{BinaryPath: bin, ConfigPath: configPath, StateDir: dir})
	stubModelActivationGateway(service,
		`{"configRevisionHash":"revision-2","appliedConfigHash":"revision-2","config":{"agents":{"defaults":{"model":{"primary":"deepseek/deepseek-v4-pro"}}}}}`,
		`{"models":[{"provider":"deepseek","id":"deepseek-v4-pro","available":true}]}`,
	)
	restarted, err := service.ActivateConfiguredModelsForChange(t.Context(), true)
	if err != nil {
		t.Fatal(err)
	}
	if !restarted {
		t.Fatal("plugin change did not force a Gateway restart")
	}
	calls, err := os.ReadFile(callsPath)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(calls), "gateway restart") {
		t.Fatalf("missing Gateway restart after plugin change: %s", calls)
	}
}

func TestActivateConfiguredModelsFallsBackToRestartAfterStaleHotReload(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	if err := os.WriteFile(configPath, []byte(`{
  "agents":{"defaults":{"model":{"primary":"deepseek/deepseek-v4-pro"},"models":{"deepseek/deepseek-v4-pro":{}}}},
  "models":{"providers":{"deepseek":{"models":[{"id":"deepseek-v4-pro","name":"DeepSeek V4 Pro"}]}}}
}`), 0o600); err != nil {
		t.Fatal(err)
	}
	marker := filepath.Join(dir, "restarted")
	callsPath := filepath.Join(dir, "calls.log")
	bin := filepath.Join(dir, "openclaw")
	script := `#!/usr/bin/env bash
printf '%s\n' "$*" >>'` + callsPath + `'
case "$*" in
  *"config.get"*)
    if [[ -f '` + marker + `' ]]; then
      printf '%s' '{"configRevisionHash":"revision-2","appliedConfigHash":"revision-2","config":{"agents":{"defaults":{"model":{"primary":"deepseek/deepseek-v4-pro"}}}}}'
    else
      printf '%s' '{"configRevisionHash":"revision-2","appliedConfigHash":"revision-1","config":{"agents":{"defaults":{"model":{"primary":"deepseek/deepseek-v4-pro"}}}}}'
    fi ;;
  *"models.list"*) printf '%s' '{"models":[{"provider":"deepseek","id":"deepseek-v4-pro","available":true}]}' ;;
  *"gateway restart"*) touch '` + marker + `' ;;
  *) exit 2 ;;
esac
`
	if err := os.WriteFile(bin, []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	service := New(Config{BinaryPath: bin, ConfigPath: configPath, StateDir: dir})
	service.modelGatewayCall = func(_ context.Context, method string, _ any) (json.RawMessage, error) {
		if method == "models.list" {
			return json.RawMessage(`{"models":[{"provider":"deepseek","id":"deepseek-v4-pro","available":true}]}`), nil
		}
		if _, err := os.Stat(marker); err == nil {
			return json.RawMessage(`{"configRevisionHash":"revision-2","appliedConfigHash":"revision-2","config":{"agents":{"defaults":{"model":{"primary":"deepseek/deepseek-v4-pro"}}}}}`), nil
		}
		return json.RawMessage(`{"configRevisionHash":"revision-2","appliedConfigHash":"revision-1","config":{"agents":{"defaults":{"model":{"primary":"deepseek/deepseek-v4-pro"}}}}}`), nil
	}
	restarted, err := service.activateConfiguredModelsForChange(t.Context(), false, nil, 20*time.Millisecond)
	if err != nil {
		t.Fatal(err)
	}
	if !restarted {
		t.Fatal("stale hot reload did not fall back to a Gateway restart")
	}
	calls, err := os.ReadFile(callsPath)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(calls), "gateway restart") {
		t.Fatalf("fallback did not restart Gateway: %s", calls)
	}
}

func TestConfiguredModelsReadyRequiresAppliedConfigAndEverySelectedModel(t *testing.T) {
	bin, _ := writeModelActivationCLI(t,
		`{"configRevisionHash":"revision-2","appliedConfigHash":"revision-2","config":{"agents":{"defaults":{"model":{"primary":"minimax/MiniMax-M3"}}}}}`,
		`{"models":[{"provider":"minimax","id":"MiniMax-M3","available":true},{"provider":"deepseek","id":"deepseek-v4-pro","available":true}]}`,
	)
	service := New(Config{BinaryPath: bin, StateDir: t.TempDir()})
	stubModelActivationGateway(service,
		`{"configRevisionHash":"revision-2","appliedConfigHash":"revision-2","config":{"agents":{"defaults":{"model":{"primary":"minimax/MiniMax-M3"}}}}}`,
		`{"models":[{"provider":"minimax","id":"MiniMax-M3","available":true},{"provider":"deepseek","id":"deepseek-v4-pro","available":true}]}`,
	)
	ready, err := service.configuredModelsReady(t.Context(), "minimax/MiniMax-M3", map[string]bool{
		"minimax/MiniMax-M3":       true,
		"deepseek/deepseek-v4-pro": true,
	})
	if err != nil {
		t.Fatal(err)
	}
	if !ready {
		t.Fatal("live Gateway model state was not accepted")
	}
}

func TestConfiguredModelsReadyAcceptsOpenClawSixEightConfigHash(t *testing.T) {
	service := New(Config{StateDir: t.TempDir()})
	service.modelGatewayCall = func(_ context.Context, method string, _ any) (json.RawMessage, error) {
		if method == "config.get" {
			return json.RawMessage(`{"hash":"six-eight-hash","config":{"agents":{"defaults":{"model":{"primary":"minimax/MiniMax-M3"}}}}}`), nil
		}
		return json.RawMessage(`{"models":[{"provider":"minimax","id":"MiniMax-M3","available":true}]}`), nil
	}
	ready, err := service.configuredModelsReadyWithRefresh(t.Context(), "minimax/MiniMax-M3", map[string]bool{"minimax/MiniMax-M3": true}, nil, false)
	if err != nil || !ready {
		t.Fatalf("OpenClaw 6.8 hash-only config was rejected: ready=%v err=%v", ready, err)
	}
}

func TestConfiguredModelsReadyUsesOpenClawSixEightModelsListContract(t *testing.T) {
	service := New(Config{StateDir: t.TempDir()})
	var params any
	service.modelGatewayCall = func(_ context.Context, method string, got any) (json.RawMessage, error) {
		if method == "config.get" {
			return json.RawMessage(`{"configRevisionHash":"r","appliedConfigHash":"r","config":{"agents":{"defaults":{"model":{"primary":"minimax/MiniMax-M3"}}}}}`), nil
		}
		if method == "models.list" {
			params = got
			return json.RawMessage(`{"models":[{"provider":"minimax","id":"MiniMax-M3","available":true}]}`), nil
		}
		return nil, ErrInvalidResponse
	}
	ready, err := service.configuredModelsReadyWithRefresh(t.Context(), "minimax/MiniMax-M3", map[string]bool{"minimax/MiniMax-M3": true}, nil, true)
	if err != nil || !ready {
		t.Fatalf("models.list readiness = %v, %v", ready, err)
	}
	encoded, _ := json.Marshal(params)
	if string(encoded) != "{}" {
		t.Fatalf("OpenClaw 6.8 models.list params = %s, want {}", encoded)
	}
}

func TestConfiguredModelsReadyRejectsStaleGatewayModelList(t *testing.T) {
	bin, _ := writeModelActivationCLI(t,
		`{"configRevisionHash":"revision-2","appliedConfigHash":"revision-2","config":{"agents":{"defaults":{"model":{"primary":"minimax/MiniMax-M3"}}}}}`,
		`{"models":[{"provider":"minimax","id":"MiniMax-M3","available":true}]}`,
	)
	service := New(Config{BinaryPath: bin, StateDir: t.TempDir()})
	stubModelActivationGateway(service,
		`{"configRevisionHash":"revision-2","appliedConfigHash":"revision-2","config":{"agents":{"defaults":{"model":{"primary":"minimax/MiniMax-M3"}}}}}`,
		`{"models":[{"provider":"minimax","id":"MiniMax-M3","available":true}]}`,
	)
	ready, err := service.configuredModelsReady(t.Context(), "minimax/MiniMax-M3", map[string]bool{
		"minimax/MiniMax-M3":       true,
		"deepseek/deepseek-v4-pro": true,
	})
	if err != nil {
		t.Fatal(err)
	}
	if ready {
		t.Fatal("Gateway was reported ready while DeepSeek was absent")
	}
}

func TestConfiguredModelsReadyRejectsPendingConfigRevision(t *testing.T) {
	bin, _ := writeModelActivationCLI(t,
		`{"configRevisionHash":"revision-2","appliedConfigHash":"revision-1","config":{"agents":{"defaults":{"model":{"primary":"minimax/MiniMax-M3"}}}}}`,
		`{"models":[{"provider":"minimax","id":"MiniMax-M3","available":true}]}`,
	)
	service := New(Config{BinaryPath: bin, StateDir: t.TempDir()})
	stubModelActivationGateway(service,
		`{"configRevisionHash":"revision-2","appliedConfigHash":"revision-1","config":{"agents":{"defaults":{"model":{"primary":"minimax/MiniMax-M3"}}}}}`,
		`{"models":[{"provider":"minimax","id":"MiniMax-M3","available":true}]}`,
	)
	ready, err := service.configuredModelsReady(t.Context(), "minimax/MiniMax-M3", map[string]bool{"minimax/MiniMax-M3": true})
	if err != nil {
		t.Fatal(err)
	}
	if ready {
		t.Fatal("Gateway was reported ready before its config revision was applied")
	}
}

func TestConfiguredModelsReadySeparatesCatalogPresenceFromTestedAvailability(t *testing.T) {
	bin, _ := writeModelActivationCLI(t,
		`{"configRevisionHash":"revision-2","appliedConfigHash":"revision-2","config":{"agents":{"defaults":{"model":{"primary":"minimax/MiniMax-M3"}}}}}`,
		`{"models":[{"provider":"minimax","id":"MiniMax-M3","available":false},{"provider":"deepseek","id":"deepseek-v4-pro","available":true}]}`,
	)
	service := New(Config{BinaryPath: bin, StateDir: t.TempDir()})
	stubModelActivationGateway(service,
		`{"configRevisionHash":"revision-2","appliedConfigHash":"revision-2","config":{"agents":{"defaults":{"model":{"primary":"minimax/MiniMax-M3"}}}}}`,
		`{"models":[{"provider":"minimax","id":"MiniMax-M3","available":false},{"provider":"deepseek","id":"deepseek-v4-pro","available":true}]}`,
	)
	expected := map[string]bool{"minimax/MiniMax-M3": true, "deepseek/deepseek-v4-pro": true}
	ready, err := service.configuredModelsReadyWithRefresh(t.Context(), "minimax/MiniMax-M3", expected, nil, false)
	if err != nil {
		t.Fatal(err)
	}
	if !ready {
		t.Fatal("model CRUD was blocked by a different selected model's unavailable credential")
	}
	ready, err = service.configuredModelsReadyWithRefresh(t.Context(), "minimax/MiniMax-M3", expected, map[string]bool{"minimax/MiniMax-M3": true}, false)
	if err != nil {
		t.Fatal(err)
	}
	if ready {
		t.Fatal("tested model was accepted while its live availability was false")
	}
}

func TestBeginConfiguredModelSyncReportsVerifiedReadyState(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	if err := os.WriteFile(configPath, []byte(`{
  "agents":{"defaults":{"model":{"primary":"deepseek/deepseek-v4-pro"},"models":{"deepseek/deepseek-v4-pro":{}}}},
  "models":{"providers":{"deepseek":{"models":[{"id":"deepseek-v4-pro","name":"DeepSeek V4 Pro"}]}}}
}`), 0o600); err != nil {
		t.Fatal(err)
	}
	service := New(Config{ConfigPath: configPath, StateDir: dir})
	stubModelActivationGateway(service,
		`{"configRevisionHash":"revision-2","appliedConfigHash":"revision-2","config":{"agents":{"defaults":{"model":{"primary":"deepseek/deepseek-v4-pro"}}}}}`,
		`{"models":[{"provider":"deepseek","id":"deepseek-v4-pro","available":true}]}`,
	)
	status := service.BeginConfiguredModelSync("deepseek/deepseek-v4-pro")
	if status.State != "ready" || status.SyncedAt == "" || status.Error != "" {
		t.Fatalf("sync status = %#v, want verified ready", status)
	}
	snapshot := service.ModelSnapshot()
	if snapshot.GatewaySyncState != "ready" || snapshot.GatewaySyncedAt == "" {
		t.Fatalf("model snapshot did not expose sync state: %#v", snapshot)
	}
}

func TestWaitForModelSyncBlocksUntilPreviousActivationFinishes(t *testing.T) {
	service := New(Config{StateDir: t.TempDir()})
	service.modelSyncMu.Lock()
	service.modelSyncStatus = ModelSyncStatus{State: "syncing"}
	service.modelSyncMu.Unlock()
	go func() {
		time.Sleep(60 * time.Millisecond)
		service.modelSyncMu.Lock()
		service.modelSyncStatus = ModelSyncStatus{State: "ready"}
		service.modelSyncMu.Unlock()
	}()
	ctx, cancel := context.WithTimeout(t.Context(), time.Second)
	defer cancel()
	if err := service.WaitForModelSync(ctx); err != nil {
		t.Fatalf("WaitForModelSync returned error: %v", err)
	}
}

func TestDecorateModelSyncDoesNotClearPendingA100Target(t *testing.T) {
	service := New(Config{StateDir: t.TempDir()})
	service.modelSyncStatus = ModelSyncStatus{State: "syncing"}
	service.modelSyncTarget = "openai/gpt-5.5"
	models := Models{DefaultModel: "openai/gpt-5.5"}
	service.decorateModelSyncStatus(&models)
	if models.GatewaySyncState != "syncing" {
		t.Fatalf("pending A100 target was cleared: %#v", models)
	}
}

func TestDecorateModelSyncClearsStaleExternalTarget(t *testing.T) {
	service := New(Config{StateDir: t.TempDir()})
	service.modelSyncStatus = ModelSyncStatus{State: "failed", Error: "stale"}
	service.modelSyncTarget = "openai/gpt-5.5"
	models := Models{DefaultModel: "anthropic/claude-sonnet-4"}
	service.decorateModelSyncStatus(&models)
	if models.GatewaySyncState != "ready" || models.GatewaySyncError != "" {
		t.Fatalf("stale external target was not cleared: %#v", models)
	}
}

func writeModelActivationCLI(t *testing.T, configResponse, modelsResponse string) (string, string) {
	t.Helper()
	dir := t.TempDir()
	path := filepath.Join(dir, "openclaw")
	callsPath := filepath.Join(dir, "calls.log")
	script := `#!/usr/bin/env bash
printf '%s\n' "$*" >>'` + callsPath + `'
case "$*" in
  *"config.get"*) printf '%s' '` + configResponse + `' ;;
  *"models.list"*) printf '%s' '` + modelsResponse + `' ;;
  *"gateway restart"*) exit 0 ;;
  *) exit 2 ;;
esac
`
	if err := os.WriteFile(path, []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	return path, callsPath
}

func stubModelActivationGateway(service *Service, configResponse, modelsResponse string) {
	service.modelGatewayCall = func(_ context.Context, method string, _ any) (json.RawMessage, error) {
		switch method {
		case "config.get":
			return json.RawMessage(configResponse), nil
		case "models.list":
			return json.RawMessage(modelsResponse), nil
		default:
			return nil, ErrInvalidResponse
		}
	}
}
