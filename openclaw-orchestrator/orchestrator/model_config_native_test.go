package orchestrator

import (
	"reflect"
	"sort"
	"testing"
)

func TestApplyModelMutationAddsFirstModelAndNativeCredential(t *testing.T) {
	config := modelMutationTestConfig()
	applyModelMutationToConfig(config, ModelConfigMutation{
		Provider:           "deepseek",
		APIKey:             "sk-deepseek-test-value",
		APIKeyProvided:     true,
		DefaultModel:       "deepseek/deepseek-v4-pro",
		SelectedModels:     []string{"deepseek/deepseek-v4-pro"},
		ConfigureWebSearch: true,
	})

	defaults := nestedObject(t, nestedObject(t, config, "agents"), "defaults")
	primary := nestedObject(t, defaults, "model")["primary"]
	if primary != "deepseek/deepseek-v4-pro" {
		t.Fatalf("primary = %#v", primary)
	}
	if got := mapKeys(nestedObject(t, defaults, "models")); !reflect.DeepEqual(got, []string{"deepseek/deepseek-v4-pro"}) {
		t.Fatalf("allow-list = %v", got)
	}
	policy := nestedObject(t, defaults, "modelPolicy")
	if got := stringSlice(policy["allow"]); !reflect.DeepEqual(got, []string{"deepseek/deepseek-v4-pro"}) {
		t.Fatalf("modelPolicy.allow = %v", got)
	}
	providers := nestedObject(t, nestedObject(t, config, "models"), "providers")
	deepseek := nestedObject(t, providers, "deepseek")
	if deepseek["apiKey"] != "sk-deepseek-test-value" {
		t.Fatalf("native provider API key was not stored")
	}
	if findConfiguredProviderModelForTest(providers, "deepseek", "deepseek-v4-pro") == nil {
		t.Fatalf("provider model row missing: %#v", deepseek["models"])
	}
	profiles := nestedObject(t, nestedObject(t, config, "auth"), "profiles")
	if _, exists := profiles["deepseek:default"]; exists {
		t.Fatal("legacy auth profile was retained")
	}
	main := nestedObject(t, nestedObject(t, nestedObject(t, config, "agents"), "entries"), "main")
	if _, exists := main["model"]; exists {
		t.Fatal("main agent override was retained")
	}
}

func TestApplyModelMutationAddsSecondModelWithoutChangingDefault(t *testing.T) {
	config := modelMutationTestConfig()
	applyModelMutationToConfig(config, ModelConfigMutation{
		Provider:       "minimax",
		DefaultModel:   "minimax/MiniMax-M3",
		SelectedModels: []string{"minimax/MiniMax-M3", "deepseek/deepseek-v4-pro"},
	})

	defaults := nestedObject(t, nestedObject(t, config, "agents"), "defaults")
	if got := nestedObject(t, defaults, "model")["primary"]; got != "minimax/MiniMax-M3" {
		t.Fatalf("primary changed to %#v", got)
	}
	if got := mapKeys(nestedObject(t, defaults, "models")); !reflect.DeepEqual(got, []string{"deepseek/deepseek-v4-pro", "minimax/MiniMax-M3"}) {
		t.Fatalf("configured models = %v", got)
	}
}

func TestApplyModelMutationDeletesProviderFinalModelAndCredential(t *testing.T) {
	config := modelMutationTestConfig()
	applyModelMutationToConfig(config, ModelConfigMutation{
		Provider:                 "deepseek",
		ClearProviderCredentials: true,
		DefaultModel:             "minimax/MiniMax-M3",
		SelectedModels:           []string{"minimax/MiniMax-M3"},
	})

	defaults := nestedObject(t, nestedObject(t, config, "agents"), "defaults")
	if got := mapKeys(nestedObject(t, defaults, "models")); !reflect.DeepEqual(got, []string{"minimax/MiniMax-M3"}) {
		t.Fatalf("configured models = %v", got)
	}
	providers := nestedObject(t, nestedObject(t, config, "models"), "providers")
	deepseek := nestedObject(t, providers, "deepseek")
	if _, exists := deepseek["apiKey"]; exists {
		t.Fatal("provider API key was retained")
	}
	if findConfiguredProviderModelForTest(providers, "deepseek", "deepseek-v4-pro") != nil {
		t.Fatal("deleted managed model row was retained")
	}
	if findConfiguredProviderModelForTest(providers, "deepseek", "custom-model") == nil {
		t.Fatal("non-A100 custom model row was removed")
	}
}

func TestApplyModelMutationDeletesLastModelAndDefault(t *testing.T) {
	config := modelMutationTestConfig()
	applyModelMutationToConfig(config, ModelConfigMutation{
		Provider:                 "minimax",
		ClearProviderCredentials: true,
		SelectedModels:           []string{},
	})

	defaults := nestedObject(t, nestedObject(t, config, "agents"), "defaults")
	if _, exists := defaults["model"]; exists {
		t.Fatal("default model was retained")
	}
	if len(nestedObject(t, defaults, "models")) != 0 {
		t.Fatalf("configured model allow-list was retained: %#v", defaults["models"])
	}
	if got := stringSlice(nestedObject(t, defaults, "modelPolicy")["allow"]); len(got) != 0 {
		t.Fatalf("model policy was retained: %v", got)
	}
}

func TestCreateJSONMergePatchReportsChangedModelArrays(t *testing.T) {
	before := modelMutationTestConfig()
	after, err := cloneConfigMap(before)
	if err != nil {
		t.Fatal(err)
	}
	applyModelMutationToConfig(after, ModelConfigMutation{
		Provider:       "deepseek",
		DefaultModel:   "minimax/MiniMax-M3",
		SelectedModels: []string{"minimax/MiniMax-M3"},
	})
	patch, changed := createJSONMergePatch(before, after)
	if !changed {
		t.Fatal("mutation produced no merge patch")
	}
	if _, ok := patch.(map[string]any); !ok {
		t.Fatalf("patch type = %T", patch)
	}
	paths := changedArrayPaths(before, after, "")
	want := []string{"agents.defaults.modelPolicy.allow", "models.providers.deepseek.models"}
	if !reflect.DeepEqual(paths, want) {
		t.Fatalf("replace paths = %v, want %v", paths, want)
	}
}

func modelMutationTestConfig() map[string]any {
	return map[string]any{
		"agents": map[string]any{
			"defaults": map[string]any{
				"model":       map[string]any{"primary": "minimax/MiniMax-M3"},
				"models":      map[string]any{"minimax/MiniMax-M3": map[string]any{}, "deepseek/deepseek-v4-pro": map[string]any{}},
				"modelPolicy": map[string]any{"allow": []any{"minimax/MiniMax-M3", "deepseek/deepseek-v4-pro"}},
			},
			"entries": map[string]any{"main": map[string]any{"model": "openai/gpt-5.6-sol"}},
		},
		"models": map[string]any{"providers": map[string]any{
			"minimax": map[string]any{
				"apiKey": "sk-minimax-test-value",
				"models": []any{configuredCatalogModel("minimax/MiniMax-M3")},
			},
			"deepseek": map[string]any{
				"apiKey": "sk-old-deepseek-value",
				"models": []any{
					configuredCatalogModel("deepseek/deepseek-v4-pro"),
					map[string]any{"id": "custom-model", "name": "Custom"},
				},
			},
		}},
		"auth": map[string]any{"profiles": map[string]any{
			"deepseek:default": map[string]any{"provider": "deepseek", "mode": "api_key"},
		}},
	}
}

func nestedObject(t *testing.T, parent map[string]any, key string) map[string]any {
	t.Helper()
	value, ok := parent[key].(map[string]any)
	if !ok {
		t.Fatalf("%s is %T", key, parent[key])
	}
	return value
}

func stringSlice(value any) []string {
	values, _ := value.([]string)
	return values
}

func mapKeys(values map[string]any) []string {
	keys := make([]string, 0, len(values))
	for key := range values {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	return keys
}
