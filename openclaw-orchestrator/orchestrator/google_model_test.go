package orchestrator

import (
	"context"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestGoogleCatalogAndNativeConfigPreserveOtherProviders(t *testing.T) {
	if !fixedAPIKeyProvider("google") {
		t.Fatal("Google missing API key support")
	}
	models := googleModelsForTest()
	if len(models) != 6 {
		t.Fatalf("catalog count %d", len(models))
	}
	config := modelMutationTestConfig()
	providers := nestedObject(t, nestedObject(t, config, "models"), "providers")
	ensureFixedProviderConfig(nestedObject(t, providers, "deepseek"), "deepseek")
	before, _ := json.Marshal(providers["deepseek"])
	applyModelMutationToConfig(config, ModelConfigMutation{
		Provider: "google", APIKey: "test-google-key", APIKeyProvided: true,
		DefaultModel:   "deepseek/deepseek-v4-pro",
		SelectedModels: []string{"deepseek/deepseek-v4-pro", "google/gemini-2.5-flash", "google/gemini-3.1-pro-preview"},
	})
	providers = nestedObject(t, nestedObject(t, config, "models"), "providers")
	google := nestedObject(t, providers, "google")
	if google["api"] != "google-generative-ai" || google["baseUrl"] != "https://generativelanguage.googleapis.com/v1beta" || google["apiKey"] != "test-google-key" {
		t.Fatal("wrong Google native config")
	}
	for _, id := range []string{"gemini-2.5-flash", "gemini-3.1-pro-preview"} {
		model := findConfiguredProviderModelForTest(providers, "google", id)
		if model == nil || positiveInt(model["maxTokens"]) != 65536 || positiveInt(model["contextWindow"]) != 1048576 || !reflect.DeepEqual(model["input"], []string{"text", "image"}) {
			t.Fatalf("missing native metadata: %+v", model)
		}
	}
	after, _ := json.Marshal(providers["deepseek"])
	if string(before) != string(after) {
		t.Fatal("existing provider was changed")
	}
	defaults := nestedObject(t, nestedObject(t, config, "agents"), "defaults")
	if nestedObject(t, defaults, "model")["primary"] != "deepseek/deepseek-v4-pro" {
		t.Fatal("default changed")
	}
	// User-owned endpoint, selected model settings, and other provider keys
	// survive subsequent synchronizations and additions.
	google["baseUrl"] = "https://private.example/v1beta"
	row := findConfiguredProviderModelForTest(providers, "google", "gemini-2.5-flash")
	row["reasoning"] = false
	ensureConfiguredProviderModels(config, []string{"deepseek/deepseek-v4-pro", "google/gemini-2.5-flash"})
	if google["baseUrl"] != "https://private.example/v1beta" || google["apiKey"] != "test-google-key" || row["reasoning"] != false {
		t.Fatal("user settings overwritten")
	}
}

func TestGoogleConfigAcceptedByBundledRuntime(t *testing.T) {
	bin := os.Getenv("A100_TEST_OPENCLAW_BIN")
	if bin == "" {
		t.Skip("set A100_TEST_OPENCLAW_BIN to check native config")
	}
	dir := t.TempDir()
	selected := []string{}
	for _, model := range googleModelsForTest() {
		selected = append(selected, model.Key)
	}
	config := map[string]any{}
	applyModelMutationToConfig(config, ModelConfigMutation{Provider: "google", APIKey: "fake-google-test-key", APIKeyProvided: true, DefaultModel: selected[0], SelectedModels: selected, ConfigureWebSearch: true})
	data, _ := json.Marshal(config)
	path := filepath.Join(dir, "openclaw.json")
	if err := os.WriteFile(path, data, 0600); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	cmd := exec.CommandContext(ctx, bin, "config", "validate", "--json")
	cmd.Env = append(os.Environ(), "OPENCLAW_STATE_DIR="+dir, "OPENCLAW_CONFIG_PATH="+path, "OPENCLAW_HOME="+filepath.Join(dir, "home"))
	if output, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("native config rejected: %v %s", err, output)
	}
}

func googleModelsForTest() []Model {
	models := []Model{}
	for _, model := range fixedModels() {
		if strings.HasPrefix(model.Key, "google/") {
			models = append(models, model)
		}
	}
	return models
}
