package orchestrator

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

func searchFixture() map[string]any {
	c := modelMutationTestConfig()
	applyWebSearchUpdate(c, WebSearchUpdate{Enabled: true, Mode: "pinned", Provider: "minimax", Region: "cn", APIKey: "search-secret-separate"})
	ensureObject(ensureObject(c, "tools"), "web")["fetch"] = map[string]any{"enabled": true}
	return c
}
func searchWrite(t *testing.T, path string, c map[string]any) {
	t.Helper()
	b, _ := json.Marshal(c)
	if err := os.WriteFile(path, b, 0600); err != nil {
		t.Fatal(err)
	}
}
func TestModelMutationsPreserveIndependentSearch(t *testing.T) {
	for _, m := range []ModelConfigMutation{
		{Provider: "minimax", APIKey: "new-model-secret", APIKeyProvided: true, BaseURLProvided: true, BaseURL: "https://api.minimax.io/anthropic", DefaultModel: "minimax/MiniMax-M3", SelectedModels: []string{"minimax/MiniMax-M3"}},
		{Provider: "minimax", ClearProviderCredentials: true},
		{Provider: "google", APIKey: "new-google-secret", APIKeyProvided: true, DefaultModel: "google/gemini-2.5-flash", SelectedModels: []string{"google/gemini-2.5-flash"}},
		{Provider: "google", ClearProviderCredentials: true},
		{DefaultModel: "deepseek/deepseek-v4-pro", SelectedModels: []string{"deepseek/deepseek-v4-pro"}},
	} {
		c := searchFixture()
		before := searchRevision(c, false)
		applyModelMutationToConfig(c, m)
		if after := searchRevision(c, false); after != before {
			t.Fatal("model operation modified search")
		}
	}
}

func TestSearchCopiesCompatibleModelOnlyOnExplicitSave(t *testing.T) {
	for _, provider := range []string{"google", "minimax"} {
		c := map[string]any{"agents": map[string]any{"defaults": map[string]any{"model": map[string]any{"primary": provider + "/test-model"}}}, "models": map[string]any{"providers": map[string]any{provider: map[string]any{"apiKey": "original-model-secret"}}}}
		if provider == "minimax" {
			searchObject(c, "models", "providers", provider)["baseUrl"] = "https://api.minimaxi.com/anthropic"
		}
		initial := webSearchModelCredential(c, map[string]string{"google": "gemini", "minimax": "minimax"}[provider])
		if !initial.Reusable {
			t.Fatalf("missing default suggestion: %+v", initial)
		}
		update := WebSearchUpdate{Enabled: true, Mode: "pinned", Provider: map[string]string{"google": "gemini", "minimax": "minimax"}[provider], Region: initial.Region, UseModelCredentials: true, ModelRevision: initial.Revision, Revision: projectWebSearch(c).Revision}
		resolved, err := resolveWebSearchModelCredential(c, update)
		if err != nil {
			t.Fatal(err)
		}
		if err := validateWebSearchUpdate(c, resolved); err != nil {
			t.Fatal(err)
		}
		applyWebSearchUpdate(c, resolved)
		web := searchObject(c, "plugins", "entries", searchPlugin(update.Provider), "config", "webSearch")
		if web["apiKey"] != "original-model-secret" {
			t.Fatal("model key not copied")
		}
		if provider == "minimax" && web["region"] != "cn" {
			t.Fatal("model region not retained")
		}
		searchObject(c, "models", "providers", provider)["apiKey"] = "replacement-model-secret"
		if web["apiKey"] != "original-model-secret" || initialWebSearchModel(c).Eligible {
			t.Fatal("search followed model edit or offered to overwrite existing search")
		}
		if _, err := resolveWebSearchModelCredential(c, update); err == nil {
			t.Fatal("stale model credential revision was accepted")
		}
		update.ModelRevision = webSearchModelCredential(c, update.Provider).Revision
		refreshed, err := resolveWebSearchModelCredential(c, update)
		if err != nil {
			t.Fatal(err)
		}
		applyWebSearchUpdate(c, refreshed)
		if web["apiKey"] != "replacement-model-secret" {
			t.Fatal("explicit reuse did not update the independent search key")
		}
		projection, _ := json.Marshal(projectWebSearch(c))
		if strings.Contains(string(projection), "model-secret") {
			t.Fatal("credential exposed")
		}
	}
}

func TestSearchModelCredentialSelectionIndependentOfDefaultAndSavedSearch(t *testing.T) {
	c := searchFixture()
	providers := ensureObject(ensureObject(c, "models"), "providers")
	providers["google"] = map[string]any{"apiKey": "google-model-secret", "baseUrl": "https://generativelanguage.googleapis.com/v1beta"}
	providers["minimax"] = map[string]any{"apiKey": "minimax-model-secret", "baseUrl": "https://api.minimaxi.com/anthropic"}
	ensureObject(ensureObject(c, "agents"), "defaults")["model"] = "deepseek/deepseek-chat"
	before, _ := json.Marshal(c)
	settings := projectWebSearch(c)
	after, _ := json.Marshal(c)
	if string(before) != string(after) {
		t.Fatal("reading reusable credentials modified settings")
	}
	for service, provider := range map[string]string{"gemini": "google", "minimax": "minimax"} {
		credential := settings.ModelCredentials[service]
		if !credential.Reusable || credential.Provider != provider {
			t.Fatalf("non-default model unavailable for %s: %+v", service, credential)
		}
		update := WebSearchUpdate{Enabled: true, Mode: "pinned", Provider: service, UseModelCredentials: true, ModelRevision: credential.Revision}
		resolved, err := resolveWebSearchModelCredential(c, update)
		if err != nil || resolved.APIKey != stringValue(searchObject(c, "models", "providers", provider)["apiKey"]) {
			t.Fatalf("wrong credential for %s: %+v", service, err)
		}
		if service == "minimax" && resolved.Region != "cn" {
			t.Fatal("Chinese model endpoint did not select Chinese search endpoint")
		}
	}
	if searchObject(c, "plugins", "entries", "minimax", "config", "webSearch")["apiKey"] != "search-secret-separate" {
		t.Fatal("availability detection overwrote saved search key")
	}
	for _, service := range []string{"brave", "parallel-free", "openai", "deepseek", "anthropic"} {
		if webSearchModelCredential(c, service).Reusable {
			t.Fatalf("unrelated model key offered for %s", service)
		}
	}
	projection, _ := json.Marshal(settings)
	if strings.Contains(string(projection), "model-secret") || strings.Contains(string(projection), "search-secret") {
		t.Fatal("credential leaked in search settings")
	}
	// Reopening after a previous save must still offer matching model keys.
	dir := t.TempDir()
	s := &Service{configPath: filepath.Join(dir, "openclaw.json"), pluginDir: dir}
	searchWrite(t, s.configPath, c)
	if err := os.WriteFile(filepath.Join(dir, "a100-web-search-configured"), []byte("1\n"), 0600); err != nil {
		t.Fatal(err)
	}
	reopened, err := s.WebSearchSettings()
	if err != nil || !reopened.ModelCredentials["gemini"].Reusable || !reopened.ModelCredentials["minimax"].Reusable {
		t.Fatalf("saved marker hid reusable credentials: %v", err)
	}
}

func TestSearchModelCredentialRevisionAndRegion(t *testing.T) {
	c := searchFixture()
	providers := ensureObject(ensureObject(c, "models"), "providers")
	providers["minimax"] = map[string]any{"apiKey": "global-model-secret", "baseUrl": "https://api.minimax.io/anthropic"}
	providers["minimax-cn"] = map[string]any{"apiKey": "china-model-secret", "baseUrl": "https://api.minimaxi.com/anthropic"}
	defaults := ensureObject(ensureObject(c, "agents"), "defaults")
	defaults["model"] = "minimax-cn/example"
	china := webSearchModelCredential(c, "minimax")
	if china.Provider != "minimax-cn" || china.Region != "cn" {
		t.Fatalf("wrong alias: %+v", china)
	}
	defaults["model"] = "minimax/example"
	global := webSearchModelCredential(c, "minimax")
	if global.Provider != "minimax" || global.Region != "global" {
		t.Fatalf("wrong global region: %+v", global)
	}
	update := WebSearchUpdate{Enabled: true, Mode: "pinned", Provider: "minimax", UseModelCredentials: true, ModelRevision: global.Revision}
	searchObject(c, "models", "providers", "minimax")["baseUrl"] = "https://api.minimaxi.com/anthropic"
	if _, err := resolveWebSearchModelCredential(c, update); err == nil || err.Error() != "SEARCH_CONFIG_CONFLICT" {
		t.Fatal("changed key region was accepted using stale metadata")
	}
	update.ModelRevision = webSearchModelCredential(c, "minimax").Revision
	update.APIKey = "manual-key-must-not-be-mixed"
	if _, err := resolveWebSearchModelCredential(c, update); err == nil {
		t.Fatal("two credential sources accepted")
	}
	update.UseModelCredentials = false
	resolved, err := resolveWebSearchModelCredential(c, update)
	if err != nil || resolved.APIKey != update.APIKey {
		t.Fatal("explicit manual key was overridden")
	}
}

func TestInitialSearchRefusesUnsupportedOrChangedModelCredential(t *testing.T) {
	newConfig := func(provider string, key any, baseURL string) map[string]any {
		return map[string]any{"agents": map[string]any{"defaults": map[string]any{"model": provider + "/test"}}, "models": map[string]any{"providers": map[string]any{provider: map[string]any{"apiKey": key, "baseUrl": baseURL}}}}
	}
	for _, c := range []map[string]any{
		newConfig("deepseek", "model-secret", ""),
		newConfig("google", map[string]any{"source": "env", "id": "API_KEY"}, ""),
		newConfig("google", "model-secret", "https://proxy.example.test/v1"),
		newConfig("minimax", "", ""),
	} {
		for _, service := range []string{"gemini", "minimax"} {
			if webSearchModelCredential(c, service).Reusable {
				t.Fatal("unsupported credentials suggested")
			}
		}
	}
	c := newConfig("google", "original-model-secret", "")
	initial := webSearchModelCredential(c, "gemini")
	update := WebSearchUpdate{Enabled: true, Mode: "pinned", Provider: "gemini", UseModelCredentials: true, ModelRevision: initial.Revision}
	searchObject(c, "models", "providers", "google")["apiKey"] = "changed-model-secret"
	if _, err := resolveWebSearchModelCredential(c, update); err == nil || err.Error() != "SEARCH_CONFIG_CONFLICT" {
		t.Fatal("stale model credentials accepted")
	}
	update.ModelRevision = webSearchModelCredential(c, "gemini").Revision
	update.Provider = "brave"
	if _, err := resolveWebSearchModelCredential(c, update); err == nil {
		t.Fatal("model key copied to unrelated provider")
	}
}

func TestSaveInitialSearchCopiesCredentialInNativePatchWithoutReturningIt(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	c := map[string]any{"agents": map[string]any{"defaults": map[string]any{"model": "google/gemini-test"}}, "models": map[string]any{"providers": map[string]any{"google": map[string]any{"apiKey": "server-only-model-key"}}}}
	searchWrite(t, configPath, c)
	pluginDir := filepath.Join(dir, "extensions")
	os.MkdirAll(filepath.Join(pluginDir, "google"), 0700)
	os.WriteFile(filepath.Join(pluginDir, "google", "openclaw.plugin.json"), []byte(`{"contracts":{"webSearchProviders":["gemini"]}}`), 0600)
	s := &Service{configPath: configPath, pluginDir: pluginDir}
	s.searchGatewayCall = func(ctx context.Context, method string, params any) (json.RawMessage, error) {
		if method == "config.get" {
			raw, _ := os.ReadFile(configPath)
			hash := sha256.Sum256(raw)
			redacted, _ := cloneConfigMap(c)
			searchObject(redacted, "models", "providers", "google")["apiKey"] = "__OPENCLAW_REDACTED__"
			result, _ := json.Marshal(nativeConfigSnapshot{Valid: true, Hash: hex.EncodeToString(hash[:]), Config: redacted})
			return result, nil
		}
		if method != "config.patch" {
			t.Fatalf("unexpected method: %s", method)
		}
		var patch map[string]any
		json.Unmarshal([]byte(params.(map[string]any)["raw"].(string)), &patch)
		if _, exists := patch["models"]; exists {
			t.Fatal("copy rewrote model credentials")
		}
		key := searchObject(patch, "plugins", "entries", "google", "config", "webSearch")["apiKey"]
		if key != "server-only-model-key" {
			t.Fatal("native patch did not copy actual key")
		}
		applyWebSearchUpdate(c, WebSearchUpdate{Enabled: true, Mode: "pinned", Provider: "gemini", APIKey: key.(string)})
		searchWrite(t, configPath, c)
		return []byte(`{}`), nil
	}
	initial := webSearchModelCredential(c, "gemini")
	result, err := s.SaveWebSearch(context.Background(), WebSearchUpdate{Enabled: true, Mode: "pinned", Provider: "gemini", UseModelCredentials: true, ModelRevision: initial.Revision, Revision: projectWebSearch(c).Revision})
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := json.Marshal(result)
	if strings.Contains(string(raw), "server-only-model-key") || !result.Configured["gemini"] || result.InitialModel.Eligible {
		t.Fatal("incorrect saved search projection")
	}
}
func TestSearchMutationsPreserveModelsAndOtherTools(t *testing.T) {
	for _, m := range []WebSearchUpdate{
		{Enabled: true, Mode: "pinned", Provider: "gemini", APIKey: "different-google-key"},
		{Enabled: true, Mode: "pinned", Provider: "minimax", Region: "global"},
		{Enabled: true, Mode: "pinned", Provider: "parallel-free"},
		{Enabled: true, Mode: "pinned", Provider: "duckduckgo"},
		{Enabled: true, Mode: "auto"}, {Enabled: false},
	} {
		c, _ := cloneConfigMap(searchFixture())
		models, _ := cloneConfigMap(searchObject(c, "models"))
		agents, _ := cloneConfigMap(searchObject(c, "agents"))
		before, _ := cloneConfigMap(c)
		applyWebSearchUpdate(c, m)
		if !reflect.DeepEqual(models, searchObject(c, "models")) || !reflect.DeepEqual(agents, searchObject(c, "agents")) {
			t.Fatal("search modified model configuration")
		}
		if !reflect.DeepEqual(searchObject(c, "tools", "web", "fetch"), searchObject(before, "tools", "web", "fetch")) {
			t.Fatal("search modified fetch")
		}
		if !m.Enabled {
			ensureObject(ensureObject(ensureObject(before, "tools"), "web"), "search")["enabled"] = false
			if !reflect.DeepEqual(before, c) {
				t.Fatal("disable modified settings other than enabled")
			}
		}
		if m.Mode == "pinned" && searchObject(c, "tools", "web", "search", "openaiCodex")["enabled"] != false {
			t.Fatal("native Codex bypass retained")
		}
		if m.Mode == "auto" {
			if _, ok := searchObject(c, "tools", "web", "search")["provider"]; ok {
				t.Fatal("auto must omit provider")
			}
		}
	}
}
func TestSearchValidationAndSafeProjection(t *testing.T) {
	c := searchFixture()
	s := projectWebSearch(c)
	cases := []struct {
		m    WebSearchUpdate
		code string
	}{
		{WebSearchUpdate{Enabled: false, Revision: s.Revision}, "SEARCH_DISABLE_CONFIRM_REQUIRED"},
		{WebSearchUpdate{Enabled: false, Revision: "stale", ConfirmDisable: true}, "SEARCH_CONFIG_CONFLICT"},
		{WebSearchUpdate{Enabled: true, Mode: "pinned", Provider: "gemini", Revision: s.Revision}, "SEARCH_KEY_REQUIRED"},
		{WebSearchUpdate{Enabled: true, Mode: "pinned", Provider: "minimax", Region: "invalid", Revision: s.Revision}, "SEARCH_INVALID_CONFIG"},
		{WebSearchUpdate{Enabled: true, Mode: "pinned", Provider: "gemini", APIKey: "bad\nsecret", Revision: s.Revision}, "SEARCH_INVALID_KEY"},
		{WebSearchUpdate{Enabled: true, Mode: "auto", Revision: s.Revision}, "SEARCH_PROVIDER_REQUIRED"},
		{WebSearchUpdate{Enabled: true, Mode: "pinned", Revision: s.Revision}, "SEARCH_PROVIDER_REQUIRED"},
	}
	for _, tc := range cases {
		if err := validateWebSearchUpdate(c, tc.m); err == nil || err.Error() != tc.code {
			t.Fatalf("validation = %v, want %s", err, tc.code)
		}
	}
	b, _ := json.Marshal(s)
	if strings.Contains(string(b), "search-secret") {
		t.Fatal("secret in safe projection")
	}
	ensureObject(ensureObject(ensureObject(ensureObject(ensureObject(c, "plugins"), "entries"), "google"), "config"), "webSearch")["apiKey"] = map[string]any{"source": "env", "provider": "default", "id": "GOOGLE_SEARCH_KEY"}
	if !projectWebSearch(c).Configured["gemini"] {
		t.Fatal("secret reference should be recognized")
	}
}
func TestSearchNativeTransactionAndDisconnectConfirmation(t *testing.T) {
	for _, disconnect := range []bool{false, true} {
		t.Run(map[bool]string{false: "normal", true: "committed disconnect"}[disconnect], func(t *testing.T) {
			dir := t.TempDir()
			path := filepath.Join(dir, "config.json")
			c := searchFixture()
			searchWrite(t, path, c)
			pluginDir := filepath.Join(dir, "plugins")
			os.MkdirAll(filepath.Join(pluginDir, "minimax"), 0700)
			os.WriteFile(filepath.Join(pluginDir, "minimax", "openclaw.plugin.json"), []byte(`{"contracts":{"webSearchProviders":["minimax"]}}`), 0600)
			s := &Service{configPath: path, pluginDir: pluginDir}
			patches := 0
			s.searchGatewayCall = func(ctx context.Context, method string, params any) (json.RawMessage, error) {
				switch method {
				case "config.get":
					b, _ := os.ReadFile(path)
					hash := sha256.Sum256(b)
					copy, _ := cloneConfigMap(c)
					ensureObject(ensureObject(ensureObject(ensureObject(ensureObject(copy, "plugins"), "entries"), "minimax"), "config"), "webSearch")["apiKey"] = "__OPENCLAW_REDACTED__"
					raw, _ := json.Marshal(nativeConfigSnapshot{Valid: true, Hash: hex.EncodeToString(hash[:]), Config: copy})
					return raw, nil
				case "config.patch":
					patches++
					p := params.(map[string]any)
					var patch map[string]any
					json.Unmarshal([]byte(p["raw"].(string)), &patch)
					if strings.Contains(p["raw"].(string), "models") || strings.Contains(p["raw"].(string), "__OPENCLAW_REDACTED__") {
						t.Fatal("patch leaked or overwrote unrelated settings")
					}
					// Only our region is changing; reflect the native commit in fixture.
					ensureObject(ensureObject(ensureObject(ensureObject(ensureObject(c, "plugins"), "entries"), "minimax"), "config"), "webSearch")["region"] = "global"
					searchWrite(t, path, c)
					if disconnect {
						return nil, errors.New("connection reset")
					}
					return json.RawMessage(`{}`), nil
				default:
					t.Fatalf("unexpected RPC %s", method)
					return nil, nil
				}
			}
			before := projectWebSearch(c)
			result, err := s.SaveWebSearch(context.Background(), WebSearchUpdate{Enabled: true, Mode: "pinned", Provider: "minimax", Region: "global", Revision: before.Revision})
			if err != nil || result.Region != "global" || patches != 1 {
				t.Fatalf("save %v %+v patches=%d", err, result, patches)
			}
			if searchObject(c, "plugins", "entries", "minimax", "config", "webSearch")["apiKey"] != "search-secret-separate" {
				t.Fatal("blank key was not preserved")
			}
			_, err = s.SaveWebSearch(context.Background(), WebSearchUpdate{Enabled: false, ConfirmDisable: true, Revision: before.Revision})
			if err == nil || err.Error() != "SEARCH_CONFIG_CONFLICT" || patches != 1 {
				t.Fatal("stale client modified config")
			}
		})
	}
}
func TestSearchToolResultsAndStaleTests(t *testing.T) {
	for _, tc := range []struct{ raw, code, status string }{
		{`{"ok":true,"output":{"details":{"provider":"gemini","content":"answer"}}}`, "", "success"},
		{`{"ok":true,"output":{"content":[{"text":"{\"provider\":\"minimax\",\"results\":[]}"}]}}`, "", "success"},
		{`{"ok":true,"output":{"details":{"provider":"minimax","error":"missing_minimax_api_key"}}}`, "SEARCH_KEY_REQUIRED", "failed"},
		{`{"ok":true,"output":{"details":{"provider":"gemini","error":{"message":"secret"}}}}`, "SEARCH_TEST_FAILED", "failed"},
		{`{"ok":false,"error":{"code":"not_found"}}`, "SEARCH_TOOL_UNAVAILABLE", "failed"},
		{`{"ok":true,"output":{"isError":true}}`, "SEARCH_TEST_FAILED", "failed"},
		{`{"ok":false,"error":{"code":"internal_error","message":"secret"}}`, "SEARCH_TEST_FAILED", "failed"},
		{`{"ok":false,"error":{"code":"internal_error","message":"Error: DuckDuckGo returned a bot-detection challenge."}}`, "SEARCH_DUCKDUCKGO_CHALLENGE", "failed"},
		{`{"ok":true,"output":{"isError":true,"content":[{"text":"DuckDuckGo requires human verification"}]}}`, "SEARCH_DUCKDUCKGO_CHALLENGE", "failed"},
	} {
		r := parseWebSearchResult([]byte(tc.raw))
		if r.Status != tc.status || r.Code != tc.code {
			t.Fatalf("result %+v", r)
		}
	}
	path := filepath.Join(t.TempDir(), "config.json")
	c := searchFixture()
	searchWrite(t, path, c)
	s := &Service{configPath: path}
	calls := 0
	s.searchGatewayCall = func(ctx context.Context, m string, p any) (json.RawMessage, error) {
		calls++
		if m != "tools.invoke" || p.(map[string]any)["name"] != "web_search" {
			t.Fatal("test started model or CLI")
		}
		return []byte(`{"ok":true,"output":{"details":{"provider":"minimax","results":[]}}}`), nil
	}
	revision := projectWebSearch(c).Revision
	r, err := s.TestWebSearch(context.Background(), revision)
	if err != nil || r.Status != "success" || calls != 1 {
		t.Fatalf("test %+v %v", r, err)
	}
	applyModelMutationToConfig(c, ModelConfigMutation{Provider: "minimax", APIKeyProvided: true, APIKey: "changed-model-secret"})
	searchWrite(t, path, c)
	status, _ := s.WebSearchSettings()
	if status.Test.Status != "success" {
		t.Fatal("model edit invalidated independent search test")
	}
	s.searchGatewayCall = func(context.Context, string, any) (json.RawMessage, error) {
		applyWebSearchUpdate(c, WebSearchUpdate{Enabled: false})
		searchWrite(t, path, c)
		return []byte(`{"ok":true,"output":{"details":{"provider":"minimax"}}}`), nil
	}
	_, err = s.TestWebSearch(context.Background(), revision)
	if err == nil || err.Error() != "SEARCH_CONFIG_CONFLICT" {
		t.Fatal("stale test accepted")
	}
}

func TestDuckDuckGoChallengeDoesNotRetryOrChangeSavedProvider(t *testing.T) {
	c := searchFixture()
	applyWebSearchUpdate(c, WebSearchUpdate{Enabled: true, Mode: "pinned", Provider: "duckduckgo"})
	configPath := filepath.Join(t.TempDir(), "config.json")
	searchWrite(t, configPath, c)
	before, err := os.ReadFile(configPath)
	if err != nil {
		t.Fatal(err)
	}
	for _, transportError := range []bool{false, true} {
		s := &Service{configPath: configPath}
		calls := 0
		s.searchGatewayCall = func(ctx context.Context, method string, params any) (json.RawMessage, error) {
			calls++
			if method != "tools.invoke" || params.(map[string]any)["name"] != "web_search" {
				t.Fatal("search test must use the existing search tool")
			}
			if transportError {
				return nil, errors.New("DuckDuckGo returned a bot-detection challenge.")
			}
			return json.RawMessage(`{"ok":false,"error":{"code":"internal_error","message":"DuckDuckGo returned a bot-detection challenge."}}`), nil
		}
		r, err := s.TestWebSearch(context.Background(), projectWebSearch(c).Revision)
		if err != nil || r.Status != "failed" || r.Code != "SEARCH_DUCKDUCKGO_CHALLENGE" || calls != 1 {
			t.Fatalf("challenge result=%+v err=%v calls=%d", r, err, calls)
		}
		after, _ := os.ReadFile(configPath)
		if string(after) != string(before) {
			t.Fatal("failed search changed the saved configuration")
		}
		settings, err := s.WebSearchSettings()
		if err != nil || settings.Provider != "duckduckgo" || settings.Test.Code != r.Code {
			t.Fatalf("saved provider or test status changed: %+v %v", settings, err)
		}
	}
	for _, tc := range []struct{ message, code string }{
		{"DuckDuckGo request timed out", "SEARCH_TEST_TIMEOUT"},
		{"DuckDuckGo fetch failed", "SEARCH_NETWORK"},
		{"DuckDuckGo error (429): rate limit", "SEARCH_QUOTA"},
		{"Other provider requires human verification", "SEARCH_TEST_FAILED"},
	} {
		if code := classifySearchFailure(tc.message); code != tc.code {
			t.Fatalf("%q: got %s, want %s", tc.message, code, tc.code)
		}
	}
}

func TestFreeSearchPreservesCredentialsAndPluginOptions(t *testing.T) {
	for _, provider := range []string{"parallel-free", "duckduckgo"} {
		t.Run(provider, func(t *testing.T) {
			c := searchFixture()
			plugins := ensureObject(c, "plugins")
			plugins["allow"] = []string{"a100-mail", "minimax"}
			entry := ensureObject(ensureObject(plugins, "entries"), searchPlugin(provider))
			entry["enabled"] = false
			entry["config"] = map[string]any{"webSearch": map[string]any{"apiKey": "existing-paid-key", "region": "us-en", "safeSearch": "strict"}}
			before, _ := cloneConfigMap(c)
			update := WebSearchUpdate{Enabled: true, Mode: "pinned", Provider: provider, Revision: projectWebSearch(c).Revision}
			if err := validateWebSearchUpdate(c, update); err != nil {
				t.Fatal(err)
			}
			applyWebSearchUpdate(c, update)
			if !reflect.DeepEqual(searchObject(before, "plugins", "entries", searchPlugin(provider), "config"), searchObject(c, "plugins", "entries", searchPlugin(provider), "config")) {
				t.Fatal("free search overwrote paid credentials or plugin options")
			}
			if entry["enabled"] != true || searchObject(c, "tools", "web", "search")["provider"] != provider {
				t.Fatal("free search did not enable the intended provider")
			}
			allow := configStringSlice(plugins["allow"])
			if !reflect.DeepEqual(allow, []string{"a100-mail", "minimax", searchPlugin(provider)}) {
				t.Fatalf("allow = %v", allow)
			}
			update.Revision = projectWebSearch(c).Revision
			update.APIKey = "unexpected-secret"
			if err := validateWebSearchUpdate(c, update); err == nil {
				t.Fatal("free search accepted a key")
			}
			update.APIKey = ""
			plugins["deny"] = []string{searchPlugin(provider)}
			update.Revision = projectWebSearch(c).Revision
			if err := validateWebSearchUpdate(c, update); err == nil || err.Error() != "SEARCH_PROVIDER_DISABLED" {
				t.Fatalf("deny bypassed: %v", err)
			}
		})
	}
}

func TestFreeSearchWithoutPluginConfigAndTestParameters(t *testing.T) {
	for _, provider := range []string{"parallel-free", "duckduckgo"} {
		t.Run(provider, func(t *testing.T) {
			c := searchFixture()
			applyWebSearchUpdate(c, WebSearchUpdate{Enabled: true, Mode: "pinned", Provider: provider})
			if searchObject(c, "plugins", "entries", searchPlugin(provider), "config") != nil {
				t.Fatal("free search created credential configuration")
			}
			dir := t.TempDir()
			path := filepath.Join(dir, "openclaw.json")
			searchWrite(t, path, c)
			pluginDir := filepath.Join(dir, "plugins")
			if err := os.MkdirAll(filepath.Join(pluginDir, searchPlugin(provider)), 0700); err != nil {
				t.Fatal(err)
			}
			manifest, _ := json.Marshal(map[string]any{"contracts": map[string]any{"webSearchProviders": []string{provider}}})
			if err := os.WriteFile(filepath.Join(pluginDir, searchPlugin(provider), "openclaw.plugin.json"), manifest, 0600); err != nil {
				t.Fatal(err)
			}
			s := &Service{configPath: path, pluginDir: pluginDir}
			settings, err := s.WebSearchSettings()
			if err != nil || !settings.Available[provider] || !settings.Configured[provider] {
				t.Fatalf("free provider unavailable: %+v %v", settings, err)
			}
			calls := 0
			s.searchGatewayCall = func(ctx context.Context, method string, params any) (json.RawMessage, error) {
				calls++
				p := params.(map[string]any)
				if method != "tools.invoke" || p["name"] != "web_search" || p["sessionKey"] != "agent:main:a100-search-test" {
					t.Fatal("unexpected test call")
				}
				args := p["args"].(map[string]any)
				if provider == "parallel-free" {
					if len(args) != 3 || args["query"] != nil || args["objective"] == nil || len(args["search_queries"].([]string)) != 1 {
						t.Fatal("wrong Parallel schema")
					}
				} else if len(args) != 2 || args["query"] == nil {
					t.Fatal("wrong DuckDuckGo schema")
				}
				return json.Marshal(map[string]any{"ok": true, "output": map[string]any{"details": map[string]any{"provider": provider, "results": []any{}}}})
			}
			result, err := s.TestWebSearch(context.Background(), settings.Revision)
			if err != nil || result.Status != "success" || result.Provider != provider || calls != 1 {
				t.Fatalf("result %+v %v calls=%d", result, err, calls)
			}
			for _, code := range []string{"SEARCH_FREE_TEST_FAILED", "SEARCH_TEST_TIMEOUT", "SEARCH_TOOL_UNAVAILABLE", "SEARCH_PROVIDER_MISMATCH"} {
				s.searchGatewayCall = func(context.Context, string, any) (json.RawMessage, error) {
					switch code {
					case "SEARCH_TEST_TIMEOUT":
						return nil, context.DeadlineExceeded
					case "SEARCH_TOOL_UNAVAILABLE":
						return []byte(`{"ok":false,"error":{"code":"forbidden"}}`), nil
					case "SEARCH_PROVIDER_MISMATCH":
						return []byte(`{"ok":true,"output":{"details":{"provider":"parallel"}}}`), nil
					default:
						return []byte(`{"ok":false,"error":{"code":"internal_error","message":"private upstream error"}}`), nil
					}
				}
				r, err := s.TestWebSearch(context.Background(), settings.Revision)
				if err != nil || r.Code != code || r.Status != "failed" {
					t.Fatalf("expected %s, got %+v %v", code, r, err)
				}
			}
			beforeRevision := settings.Revision
			searchObject(c, "plugins", "entries", searchPlugin(provider))["enabled"] = false
			if beforeRevision == projectWebSearch(c).Revision {
				t.Fatal("plugin disable did not invalidate revision")
			}
		})
	}
}
