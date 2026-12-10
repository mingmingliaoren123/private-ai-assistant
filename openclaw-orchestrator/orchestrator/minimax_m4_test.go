package orchestrator

import (
	"encoding/json"
	"reflect"
	"testing"
)

func TestMiniMaxM4ConfigurationIsolation(t *testing.T) {
	config := modelMutationTestConfig()
	selected := []string{"minimax/MiniMax-M3", "deepseek/deepseek-v4-pro"}
	ensureConfiguredProviderModels(config, selected)
	config["tools"] = map[string]any{"web": map[string]any{"search": map[string]any{"provider": "brave", "apiKey": "search-only"}}}
	config["channels"] = map[string]any{"feishu": map[string]any{"enabled": true}}
	defaults := nestedObject(t, nestedObject(t, config, "agents"), "defaults")
	defaults["memorySearch"] = map[string]any{"provider": "local"}
	defaults["contextTokens"] = 131072
	defaults["timeoutSeconds"] = 7200
	providers := nestedObject(t, nestedObject(t, config, "models"), "providers")
	legacy := findConfiguredProviderModelForTest(providers, "minimax", "MiniMax-M3")
	beforeLegacy, _ := json.Marshal(legacy)
	unrelated := func() []byte {
		v, _ := json.Marshal([]any{config["tools"], config["channels"], defaults["memorySearch"], defaults["contextTokens"], defaults["timeoutSeconds"], defaults["thinkingDefault"], providers["deepseek"]})
		return v
	}
	before := unrelated()
	selected = append(selected, "minimax/MiniMax-M4")
	mutation := ModelConfigMutation{Provider: "minimax", APIKey: "test-only", APIKeyProvided: true, DefaultModel: "minimax/MiniMax-M4", SelectedModels: selected}
	if err := validateModelConfigMutation(mutation); err != nil {
		t.Fatal(err)
	}
	applyModelMutationToConfig(config, mutation)
	if !modelMutationMatchesConfig(config, mutation) {
		t.Fatal("M4 save not recognized")
	}
	row := findConfiguredProviderModelForTest(providers, "minimax", "MiniMax-M4")
	if row["contextWindow"] != 1000000 || row["maxTokens"] != 131072 || row["reasoning"] != true || !reflect.DeepEqual(row["input"], []string{"text", "image"}) {
		t.Fatalf("M4 metadata: %v", row)
	}
	afterLegacy, _ := json.Marshal(findConfiguredProviderModelForTest(providers, "minimax", "MiniMax-M3"))
	if string(beforeLegacy) != string(afterLegacy) || string(before) != string(unrelated()) {
		t.Fatal("M4 modified unrelated model or feature configuration")
	}
	if nestedObject(t, providers, "minimax")["baseUrl"] != "https://api.minimaxi.com/anthropic" {
		t.Fatal("shared endpoint changed")
	}
	applyModelMutationToConfig(config, ModelConfigMutation{Provider: "minimax", DefaultModel: selected[0], SelectedModels: selected[:2]})
	if findConfiguredProviderModelForTest(providers, "minimax", "MiniMax-M4") != nil {
		t.Fatal("M4 not removed")
	}
}
