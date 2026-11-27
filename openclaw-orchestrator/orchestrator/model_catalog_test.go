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

var addedProviderExpectations = map[string]struct {
	plugin string
	count  int
}{
	"cerebras":         {plugin: "cerebras", count: 4},
	"chutes":           {plugin: "chutes", count: 47},
	"deepinfra":        {plugin: "deepinfra", count: 8},
	"fireworks":        {plugin: "fireworks", count: 2},
	"gmi":              {plugin: "gmi", count: 6},
	"groq":             {plugin: "groq", count: 9},
	"kilocode":         {plugin: "kilocode", count: 1},
	"qianfan":          {plugin: "qianfan", count: 2},
	"qwen-oauth":       {plugin: "qwen", count: 9},
	"stepfun":          {plugin: "stepfun", count: 1},
	"stepfun-plan":     {plugin: "stepfun", count: 2},
	"tencent-tokenhub": {plugin: "tencent", count: 1},
	"venice":           {plugin: "venice", count: 38},
	"zai":              {plugin: "zai", count: 14},
}

func TestAddedProviderNativeCatalogIntegration(t *testing.T) {
	bin := os.Getenv("A100_TEST_OPENCLAW_BIN")
	if bin == "" {
		t.Skip("set A100_TEST_OPENCLAW_BIN to verify the isolated native catalog")
	}
	stateDir := t.TempDir()
	config := map[string]any{}
	selected := []string{}
	for _, model := range fixedModels() {
		provider, _, _ := strings.Cut(model.Key, "/")
		if _, added := addedProviderExpectations[provider]; added {
			selected = append(selected, model.Key)
		}
	}
	ensureConfiguredProviderModels(config, selected)
	raw, err := json.Marshal(config)
	if err != nil {
		t.Fatal(err)
	}
	configPath := filepath.Join(stateDir, "openclaw.json")
	if err := os.WriteFile(configPath, raw, 0600); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	cmd := exec.CommandContext(ctx, bin, "models", "list", "--all", "--json")
	cmd.Env = append(os.Environ(), "OPENCLAW_STATE_DIR="+stateDir, "OPENCLAW_HOME="+filepath.Join(stateDir, "home"), "OPENCLAW_CONFIG_PATH="+configPath)
	output, err := cmd.Output()
	if err != nil {
		t.Fatalf("native catalog failed: %v", err)
	}
	var catalog struct{ Models []Model }
	if err := json.Unmarshal(output, &catalog); err != nil {
		t.Fatal(err)
	}
	known := map[string]Model{}
	for _, model := range catalog.Models {
		known[model.Key] = model
	}
	for _, key := range selected {
		want, _ := fixedCatalogModel(key)
		got, found := known[key]
		if !found || got.Input != want.Input || got.ContextWindow != want.ContextWindow {
			t.Errorf("native metadata mismatch %s: input=%s context=%d; want input=%s context=%d", key, got.Input, got.ContextWindow, want.Input, want.ContextWindow)
		}
	}
}

// Read the pinned package metadata only in tests; catalog display at runtime
// must never scan plugins or invoke the CLI on low-resource ARM hosts.
func TestAddedProviderCatalogMatchesPinnedManifests(t *testing.T) {
	for _, arch := range []string{"amd64", "arm64"} {
		t.Run(arch, func(t *testing.T) {
			root := filepath.Join("..", "..", ".deps", "openclaw", "package-linux-"+arch)
			if _, err := os.Stat(filepath.Join(root, "package.json")); os.IsNotExist(err) {
				t.Skip("pinned package not present")
			}
			for provider, want := range addedProviderExpectations {
				raw, err := os.ReadFile(filepath.Join(root, "dist", "extensions", want.plugin, "openclaw.plugin.json"))
				if err != nil {
					t.Fatal(err)
				}
				var manifest struct {
					ModelCatalog struct {
						Providers map[string]struct {
							BaseURL string `json:"baseUrl"`
							API     string `json:"api"`
							Models  []struct {
								ID, Name                 string
								Input                    []string
								ContextWindow, MaxTokens int
								Reasoning                bool
								Compat                   map[string]any
							}
						}
					}
				}
				if err := json.Unmarshal(raw, &manifest); err != nil {
					t.Fatal(err)
				}
				catalog := manifest.ModelCatalog.Providers[provider]
				baseURL, api, found := ModelProviderEndpoint(provider)
				if !found || baseURL != catalog.BaseURL || api != catalog.API {
					t.Fatalf("%s endpoint differs from pinned metadata", provider)
				}
				if len(catalog.Models) != want.count {
					t.Fatalf("%s pinned count = %d, want %d", provider, len(catalog.Models), want.count)
				}
				for _, native := range catalog.Models {
					key := configuredCatalogModelKey(provider, native.ID)
					model, found := fixedCatalogModel(key)
					if !found || model.Name != native.Name || model.Input != strings.Join(native.Input, "+") || model.ContextWindow != native.ContextWindow || model.MaxTokens != native.MaxTokens || ModelRequestID(key) != native.ID {
						t.Fatalf("%s does not match pinned metadata: %#v", key, model)
					}
					compat, _ := json.Marshal(model.Compat)
					nativeCompat, _ := json.Marshal(native.Compat)
					if model.Reasoning != native.Reasoning || string(compat) != string(nativeCompat) {
						t.Fatalf("%s reasoning/compat differs from pinned metadata", key)
					}
					row := configuredCatalogModel(key)
					if row["contextWindow"] != native.ContextWindow || row["reasoning"] != true || !reflect.DeepEqual(row["input"], native.Input) {
						t.Fatalf("%s saved native capabilities differ", key)
					}
					savedCompat, _ := json.Marshal(row["compat"])
					if string(savedCompat) != string(nativeCompat) {
						t.Fatalf("%s saved native compatibility differs", key)
					}
				}
			}
		})
	}
}

func TestAddedProvidersSaveRoundTripAndDeleteWithoutChangingExistingConfig(t *testing.T) {
	for provider, want := range addedProviderExpectations {
		t.Run(provider, func(t *testing.T) {
			config := modelMutationTestConfig()
			ensureConfiguredProviderModels(config, []string{"minimax/MiniMax-M3", "deepseek/deepseek-v4-pro"})
			config["channels"] = map[string]any{"telegram": map[string]any{"enabled": false}, "whatsapp": map[string]any{"enabled": true}}
			before := nestedObject(t, nestedObject(t, config, "models"), "providers")
			originalMiniMax, _ := json.Marshal(before["minimax"])
			originalChannels, _ := json.Marshal(config["channels"])
			selected := []string{"minimax/MiniMax-M3", "deepseek/deepseek-v4-pro"}
			count := 0
			for _, model := range fixedModels() {
				if strings.HasPrefix(model.Key, provider+"/") {
					selected = append(selected, model.Key)
					count++
				}
			}
			if count != want.count || !fixedAPIKeyProvider(provider) {
				t.Fatalf("%s catalog count=%d", provider, count)
			}
			mutation := ModelConfigMutation{Provider: provider, APIKey: "test-provider-token", APIKeyProvided: true, DefaultModel: "minimax/MiniMax-M3", SelectedModels: selected}
			if err := validateModelConfigMutation(mutation); err != nil {
				t.Fatal(err)
			}
			applyModelMutationToConfig(config, mutation)
			if !modelMutationMatchesConfig(config, mutation) {
				t.Fatal("saved mutation was not recognized")
			}
			providers := nestedObject(t, nestedObject(t, config, "models"), "providers")
			definition := nestedObject(t, providers, provider)
			if definition["apiKey"] != mutation.APIKey {
				t.Fatal("credential not saved")
			}
			rows := definition["models"].([]any)
			if len(rows) != count {
				t.Fatalf("saved %d rows, want %d", len(rows), count)
			}
			for _, key := range selected[2:] {
				row := findConfiguredProviderModelForTest(providers, provider, ModelRequestID(key))
				model, _ := fixedCatalogModel(key)
				if row == nil || positiveInt(row["maxTokens"]) != model.MaxTokens {
					t.Fatalf("native row missing or wrong: %s", key)
				}
			}
			raw, _ := json.Marshal(config)
			configPath := filepath.Join(t.TempDir(), "openclaw.json")
			if err := os.WriteFile(configPath, raw, 0600); err != nil {
				t.Fatal(err)
			}
			service := New(Config{ConfigPath: configPath})
			snapshot := service.ModelSnapshot()
			// The operator-owned DeepSeek custom model must remain in addition
			// to the fixed catalog, including newly supported providers.
			if len(snapshot.CatalogModels) != len(fixedModelCatalog)+1 || len(snapshot.ConfiguredModels) != len(selected) {
				t.Fatalf("unexpected catalog/configured counts: %d/%d", len(snapshot.CatalogModels), len(snapshot.ConfiguredModels))
			}
			seen := map[string]bool{}
			for _, model := range snapshot.CatalogModels {
				if seen[model.Key] {
					t.Fatalf("duplicate model %s", model.Key)
				}
				seen[model.Key] = true
			}
			changed, err := service.EnsureProviderPluginState(context.Background(), provider)
			if err != nil || changed {
				t.Fatalf("bundled provider requires installation/restart: changed=%v error=%v", changed, err)
			}
			// Deleting all added models must retain the existing default, credentials,
			// channels and any unrelated operator-owned provider rows.
			applyModelMutationToConfig(config, ModelConfigMutation{Provider: provider, ClearProviderCredentials: true, DefaultModel: selected[0], SelectedModels: selected[:2]})
			providers = nestedObject(t, nestedObject(t, config, "models"), "providers")
			afterMiniMax, _ := json.Marshal(providers["minimax"])
			afterChannels, _ := json.Marshal(config["channels"])
			if !reflect.DeepEqual(originalMiniMax, afterMiniMax) || !reflect.DeepEqual(originalChannels, afterChannels) {
				t.Fatal("unrelated configuration changed")
			}
			added := nestedObject(t, providers, provider)
			if _, exists := added["apiKey"]; exists || len(added["models"].([]any)) != 0 {
				t.Fatal("deleted provider credential/models remain")
			}
			defaults := nestedObject(t, nestedObject(t, config, "agents"), "defaults")
			if nestedObject(t, defaults, "model")["primary"] != selected[0] {
				t.Fatal("original default changed")
			}
		})
	}
}
