package orchestrator

import (
	"context"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"testing"
	"time"
)

func TestOpenAITerraSaveAndDeletePreserveExistingConfiguration(t *testing.T) {
	config := modelMutationTestConfig()
	config["channels"] = map[string]any{"feishu": map[string]any{"enabled": true}}
	config["session"] = map[string]any{"dmScope": "per-account-channel-peer"}
	ensureConfiguredProviderModels(config, []string{"minimax/MiniMax-M3", "openai/gpt-5.5"})
	providers := nestedObject(t, nestedObject(t, config, "models"), "providers")
	oldOpenAI := findConfiguredProviderModelForTest(providers, "openai", "gpt-5.5")
	oldOpenAI["reasoning"] = false
	beforeModel, _ := json.Marshal(oldOpenAI)
	beforeChannels, _ := json.Marshal(config["channels"])
	beforeSession, _ := json.Marshal(config["session"])
	selected := []string{"minimax/MiniMax-M3", "openai/gpt-5.5", "openai/gpt-6.1-terra"}
	mutation := ModelConfigMutation{Provider: "openai", APIKey: "test-placeholder", APIKeyProvided: true, DefaultModel: selected[0], SelectedModels: selected}
	if err := validateModelConfigMutation(mutation); err != nil {
		t.Fatal(err)
	}
	applyModelMutationToConfig(config, mutation)
	if !modelMutationMatchesConfig(config, mutation) {
		t.Fatal("new selection was not saved")
	}
	row := findConfiguredProviderModelForTest(providers, "openai", "gpt-6.1-terra")
	if row == nil || row["contextWindow"] != 1050000 || row["maxTokens"] != 128000 || !reflect.DeepEqual(row["input"], []string{"text", "image"}) {
		t.Fatalf("incorrect Terra metadata: %#v", row)
	}
	if row["thinkingLevelMap"].(map[string]any)["minimal"] != "low" {
		t.Fatal("unsupported minimal effort was not mapped")
	}
	afterModel, _ := json.Marshal(oldOpenAI)
	afterChannels, _ := json.Marshal(config["channels"])
	afterSession, _ := json.Marshal(config["session"])
	if string(beforeModel) != string(afterModel) || string(beforeChannels) != string(afterChannels) || string(beforeSession) != string(afterSession) {
		t.Fatal("existing model, channel or session settings changed")
	}
	applyModelMutationToConfig(config, ModelConfigMutation{Provider: "openai", DefaultModel: selected[0], SelectedModels: selected[:2]})
	if findConfiguredProviderModelForTest(providers, "openai", "gpt-6.1-terra") != nil || nestedObject(t, providers, "openai")["apiKey"] != "test-placeholder" {
		t.Fatal("deleting Terra removed other credentials or retained the model")
	}
}

func TestOpenAITerraPinnedRuntime(t *testing.T) {
	root := os.Getenv("A100_TEST_OPENCLAW_ROOT")
	if root == "" {
		t.Skip("set A100_TEST_OPENCLAW_ROOT to validate the pinned runtime")
	}
	dir := t.TempDir()
	config := map[string]any{}
	applyModelMutationToConfig(config, ModelConfigMutation{Provider: "openai", APIKey: "test-placeholder", APIKeyProvided: true, DefaultModel: "openai/gpt-6.1-terra", SelectedModels: []string{"openai/gpt-6.1-terra"}})
	raw, err := json.Marshal(config)
	if err != nil {
		t.Fatal(err)
	}
	file := filepath.Join(dir, "openclaw.json")
	if err := os.WriteFile(file, raw, 0600); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	cmd := exec.CommandContext(ctx, "node", "../../scripts/openai-terra-runtime-fixture.mjs", root, file)
	cmd.Env = append(os.Environ(), "OPENCLAW_CONFIG_PATH="+file, "OPENCLAW_STATE_DIR="+dir, "OPENCLAW_HOME="+filepath.Join(dir, "home"))
	if output, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("pinned runtime compatibility: %v\n%s", err, output)
	} else {
		t.Log(string(output))
	}
}
