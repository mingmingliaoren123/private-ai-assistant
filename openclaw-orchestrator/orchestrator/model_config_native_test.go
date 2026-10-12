package orchestrator

import (
	"errors"
	"reflect"
	"sort"
	"testing"
	"time"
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
	if _, exists := defaults["modelPolicy"]; exists {
		t.Fatal("OpenClaw 2026.6.8-incompatible modelPolicy was retained")
	}
	providers := nestedObject(t, nestedObject(t, config, "models"), "providers")
	deepseek := nestedObject(t, providers, "deepseek")
	if deepseek["apiKey"] != "sk-deepseek-test-value" {
		t.Fatalf("native provider API key was not stored")
	}
	deepseekModel := findConfiguredProviderModelForTest(providers, "deepseek", "deepseek-v4-pro")
	if deepseekModel == nil {
		t.Fatalf("provider model row missing: %#v", deepseek["models"])
	}
	if reasoning, ok := deepseekModel["reasoning"].(bool); !ok || !reasoning {
		t.Fatalf("new A100 model reasoning = %#v, want true", deepseekModel["reasoning"])
	}
	profiles := nestedObject(t, nestedObject(t, config, "auth"), "profiles")
	if _, exists := profiles["deepseek:default"]; exists {
		t.Fatal("legacy auth profile was retained")
	}
	for _, raw := range nestedObject(t, config, "agents")["list"].([]any) {
		agent := raw.(map[string]any)
		if agent["id"] == "main" {
			if _, exists := agent["model"]; exists {
				t.Fatal("main agent override was retained")
			}
		}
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
	providers := nestedObject(t, nestedObject(t, config, "models"), "providers")
	minimax := findConfiguredProviderModelForTest(providers, "minimax", "MiniMax-M3")
	if minimax == nil || positiveInt(minimax["maxTokens"]) != 131072 {
		t.Fatalf("MiniMax model must have its native maxTokens value: %#v", minimax)
	}
}

func TestModelSynchronizationDoesNotChangeExistingReasoningSetting(t *testing.T) {
	config := modelMutationTestConfig()
	providers := nestedObject(t, nestedObject(t, config, "models"), "providers")
	existing := findConfiguredProviderModelForTest(providers, "deepseek", "deepseek-v4-pro")
	if existing == nil {
		t.Fatal("test model row missing")
	}
	existing["reasoning"] = false
	ensureConfiguredProviderModels(config, []string{"deepseek/deepseek-v4-pro", "minimax/MiniMax-M3"})
	if got := findConfiguredProviderModelForTest(providers, "deepseek", "deepseek-v4-pro")["reasoning"]; got != false {
		t.Fatalf("existing reasoning = %#v, want false preserved", got)
	}
}

func TestLegacyModelMigrationPreservesMissingReasoningSetting(t *testing.T) {
	config := map[string]any{
		"models": map[string]any{"providers": map[string]any{
			"minimax": map[string]any{"models": []any{map[string]any{
				"api": "anthropic-messages", "id": "MiniMax-M3", "name": "MiniMax M3",
			}}},
		}},
	}
	ensureConfiguredProviderModels(config, []string{"minimax/MiniMax-M3"})
	providers := nestedObject(t, nestedObject(t, config, "models"), "providers")
	migrated := findConfiguredProviderModelForTest(providers, "minimax", "MiniMax-M3")
	if migrated == nil {
		t.Fatal("legacy MiniMax row was not migrated")
	}
	if _, exists := migrated["reasoning"]; exists {
		t.Fatalf("legacy missing reasoning was changed: %#v", migrated["reasoning"])
	}
}

func TestModelMutationMatchesConfigIgnoresRedactedAuthProfileAfterRestart(t *testing.T) {
	config := modelMutationTestConfig()
	mutation := ModelConfigMutation{
		Provider:           "minimax",
		APIKeyProvided:     true,
		APIKey:             "test-api-key-123456",
		DefaultModel:       "minimax/MiniMax-M3",
		SelectedModels:     []string{"minimax/MiniMax-M3"},
		ConfigureWebSearch: true,
	}
	applyModelMutationToConfig(config, mutation)
	// config.get may redact auth profiles and still be authoritative for the
	// model configuration fields that prove the patch was committed.
	delete(nestedObject(t, nestedObject(t, config, "auth"), "profiles"), "minimax:default")
	if !modelMutationMatchesConfig(config, mutation) {
		t.Fatal("committed model mutation was not recognized after Gateway restart")
	}
}

func TestGatewayRestartDisconnectRecognizesSlowARMDisconnects(t *testing.T) {
	for _, message := range []string{
		"OpenClaw Gateway response failed: websocket: close 1012 (service restart)",
		"OpenClaw Gateway response failed: websocket: close 1006 (abnormal closure): unexpected EOF",
		"OpenClaw Gateway response failed: read tcp: connection reset by peer",
	} {
		if !isGatewayRestartDisconnect(errors.New(message)) {
			t.Fatalf("restart disconnect was not recognized: %s", message)
		}
	}
	if isGatewayRestartDisconnect(errors.New("OpenClaw Gateway INVALID_REQUEST: unknown model")) {
		t.Fatal("ordinary config error was treated as a restart disconnect")
	}
}

func TestModelRestartProbeIntervalBacksOffAndCaps(t *testing.T) {
	if got := modelRestartProbeInterval(0); got != 300*time.Millisecond {
		t.Fatalf("initial probe interval = %s", got)
	}
	if got := modelRestartProbeInterval(2); got != 900*time.Millisecond {
		t.Fatalf("third probe interval = %s", got)
	}
	if got := modelRestartProbeInterval(20); got != 2*time.Second {
		t.Fatalf("probe interval cap = %s", got)
	}
}

func TestModelMutationMatchRequiresExactCommittedSelection(t *testing.T) {
	config := modelMutationTestConfig()
	mutation := ModelConfigMutation{
		DefaultModel:   "minimax/MiniMax-M3",
		SelectedModels: []string{"minimax/MiniMax-M3", "deepseek/deepseek-v4-pro"},
	}
	if !modelMutationMatchesConfig(config, mutation) {
		t.Fatal("matching model selection was rejected")
	}
	mutation.SelectedModels = []string{"minimax/MiniMax-M3", "deepseek/deepseek-v4-pro", "openai/gpt-5.6-sol"}
	if modelMutationMatchesConfig(config, mutation) {
		t.Fatal("missing newly added model was accepted as committed")
	}
	mutation.SelectedModels = []string{"minimax/MiniMax-M3"}
	if modelMutationMatchesConfig(config, mutation) {
		t.Fatal("stale extra model was accepted after a deletion")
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
	if _, exists := defaults["modelPolicy"]; exists {
		t.Fatal("OpenClaw 2026.6.8-incompatible modelPolicy was retained")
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
	want := []string{"agents.list", "models.providers.deepseek.models"}
	if !reflect.DeepEqual(paths, want) {
		t.Fatalf("replace paths = %v, want %v", paths, want)
	}
}

func modelMutationTestConfig() map[string]any {
	return map[string]any{
		"agents": map[string]any{
			"defaults": map[string]any{
				"model":  map[string]any{"primary": "minimax/MiniMax-M3"},
				"models": map[string]any{"minimax/MiniMax-M3": map[string]any{}, "deepseek/deepseek-v4-pro": map[string]any{}},
			},
			"list": []any{map[string]any{"id": "main", "model": "openai/gpt-5.6-sol"}},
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
