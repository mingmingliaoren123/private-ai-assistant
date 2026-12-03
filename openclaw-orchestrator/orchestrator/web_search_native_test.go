package orchestrator

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func nativeSearchFixture() map[string]any {
	c := searchFixture()
	ensureObject(ensureObject(c, "agents"), "defaults")["model"] = "openai/gpt-5.5"
	ensureObject(ensureObject(c, "models"), "providers")["openai"] = map[string]any{"api": "openai-responses", "apiKey": "fixture-key", "baseUrl": "https://api.openai.com/v1"}
	return c
}

func TestNativeSearchAuthAndRouteProjection(t *testing.T) {
	for _, tc := range []struct{ name, model, api, base, auth, wantAuth, code string }{
		{name: "api", wantAuth: "api_key"},
		{name: "oauth", auth: "oauth", wantAuth: "automatic"},
		{name: "non-openai", model: "deepseek/deepseek-chat", wantAuth: "unconfigured", code: "SEARCH_NATIVE_MODEL_REQUIRED"},
		{name: "proxy", base: "https://proxy.test/v1", wantAuth: "unconfigured", code: "SEARCH_NATIVE_ROUTE_UNSUPPORTED"},
		{name: "invalid-protocol", api: "anthropic-messages", wantAuth: "unconfigured", code: "SEARCH_NATIVE_ROUTE_UNSUPPORTED"},
		{name: "codex", api: "openai-chatgpt-responses", base: "https://chatgpt.com/backend-api/codex", auth: "oauth", wantAuth: "automatic"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			c := nativeSearchFixture()
			p := searchObject(c, "models", "providers", "openai")
			if tc.model != "" {
				searchObject(c, "agents", "defaults")["model"] = tc.model
			}
			if tc.api != "" {
				p["api"] = tc.api
			}
			if tc.base != "" {
				p["baseUrl"] = tc.base
			}
			if tc.auth != "" {
				ensureObject(ensureObject(c, "auth"), "profiles")["openai:test"] = map[string]any{"provider": "openai", "mode": tc.auth}
			}
			got := nativeWebSearchStatus(c)
			if got.AuthMode != tc.wantAuth || got.Code != tc.code || got.Compatible != (tc.code == "") {
				t.Fatalf("unexpected status: %+v", got)
			}
			data, _ := json.Marshal(got)
			if string(data) == "" {
				t.Fatal("empty status")
			}
		})
	}
	c := nativeSearchFixture()
	delete(searchObject(c, "models", "providers", "openai"), "apiKey")
	if got := nativeWebSearchStatus(c); got.AuthMode != "runtime" {
		t.Fatalf("missing config credential must not invent login: %+v", got)
	}
	ensureObject(ensureObject(c, "auth"), "profiles")["openai:test"] = map[string]any{"provider": "openai", "mode": "oauth"}
	if got := nativeWebSearchStatus(c); got.AuthMode != "oauth" {
		t.Fatalf("oauth not shown: %+v", got)
	}
	searchObject(c, "models", "providers", "openai")["models"] = []any{map[string]any{"id": "gpt-5.5", "api": "anthropic-messages"}}
	if nativeWebSearchStatus(c).Compatible {
		t.Fatal("per-model unsupported protocol accepted")
	}
}

func TestNativeSearchOnlyChangesSearchAndPreservesOtherProviders(t *testing.T) {
	c, _ := cloneConfigMap(nativeSearchFixture())
	before, _ := cloneConfigMap(c)
	update := WebSearchUpdate{Enabled: true, Mode: "native", Provider: "openai", Revision: projectWebSearch(c).Revision}
	if err := validateWebSearchUpdate(c, update); err != nil {
		t.Fatal(err)
	}
	applyWebSearchUpdate(c, update)
	search := searchObject(c, "tools", "web", "search")
	if _, exists := search["provider"]; exists {
		t.Fatal("native mode must not invent a managed OpenAI provider")
	}
	if searchObject(search, "openaiCodex")["enabled"] != true {
		t.Fatal("Codex native search not enabled")
	}
	for _, section := range []string{"models", "agents", "auth", "plugins", "channels", "bindings"} {
		if !reflect.DeepEqual(c[section], before[section]) {
			t.Fatalf("native search modified %s", section)
		}
	}
	settings := projectWebSearch(c)
	if settings.Mode != "native" || settings.Provider != "openai" || settings.InitialModel.Eligible {
		t.Fatalf("wrong projection: %+v", settings)
	}
	revision := settings.Revision
	searchObject(c, "agents", "defaults")["model"] = "anthropic/claude-sonnet-4-6"
	if projectWebSearch(c).Revision == revision {
		t.Fatal("native revision ignored default model changes")
	}
	if projectWebSearch(c).Native.Code != "SEARCH_NATIVE_MODEL_REQUIRED" {
		t.Fatal("unsupported model silently accepted")
	}
	applyWebSearchUpdate(c, WebSearchUpdate{Enabled: true, Mode: "auto"})
	if nativeWebSearchMode(c) || searchObject(search, "openaiCodex")["enabled"] != false {
		t.Fatal("leaving native mode did not disable its explicit switch")
	}
	applyWebSearchUpdate(c, update)
	applyWebSearchUpdate(c, WebSearchUpdate{Enabled: true, Mode: "pinned", Provider: "parallel-free"})
	if nativeWebSearchMode(c) || searchObject(search, "openaiCodex")["enabled"] != false || search["provider"] != "parallel-free" {
		t.Fatal("pinned provider did not win")
	}
}

func TestNativeSearchValidationDoesNotBypassControls(t *testing.T) {
	for _, change := range []func(map[string]any){
		func(c map[string]any) { searchObject(c, "agents", "defaults")["model"] = "anthropic/claude-sonnet-4-6" },
		func(c map[string]any) { ensureObject(c, "plugins")["enabled"] = false },
		func(c map[string]any) { ensureObject(c, "plugins")["deny"] = []string{"openai"} },
		func(c map[string]any) { ensureObject(c, "plugins")["allow"] = []string{"minimax"} },
		func(c map[string]any) {
			ensureObject(ensureObject(ensureObject(c, "plugins"), "entries"), "openai")["enabled"] = false
		},
	} {
		c := nativeSearchFixture()
		change(c)
		if err := validateWebSearchUpdate(c, WebSearchUpdate{Enabled: true, Mode: "native", Provider: "openai", Revision: projectWebSearch(c).Revision}); err == nil {
			t.Fatal("invalid native setup accepted")
		}
	}
	c := nativeSearchFixture()
	for _, u := range []WebSearchUpdate{
		{Enabled: true, Mode: "native", Provider: "openai", APIKey: "unexpected-key"},
		{Enabled: true, Mode: "native", Provider: "openai", UseModelCredentials: true},
		{Enabled: true, Mode: "native", Provider: "gemini"},
	} {
		u.Revision = projectWebSearch(c).Revision
		if validateWebSearchUpdate(c, u) == nil {
			t.Fatal("native mode accepted credential mutation")
		}
	}
}

func TestNativeSearchCheckNeverCallsModelAndInvalidatesOnModelChange(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "openclaw.json")
	c := nativeSearchFixture()
	applyWebSearchUpdate(c, WebSearchUpdate{Enabled: true, Mode: "native", Provider: "openai"})
	searchWrite(t, path, c)
	pluginDir := filepath.Join(dir, "plugins")
	for _, file := range []string{"openclaw.plugin.json", "index.js", "native-web-search.js"} {
		p := filepath.Join(pluginDir, "openai", file)
		os.MkdirAll(filepath.Dir(p), 0700)
		if err := os.WriteFile(p, []byte("test"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	s := &Service{configPath: path, pluginDir: pluginDir}
	s.searchGatewayCall = func(context.Context, string, any) (json.RawMessage, error) {
		t.Fatal("native local check invoked Gateway/model")
		return nil, nil
	}
	settings, err := s.WebSearchSettings()
	if err != nil || !settings.Available["openai"] {
		t.Fatal("native module not detected")
	}
	result, err := s.TestWebSearch(context.Background(), settings.Revision)
	if err != nil || result.Status != "configured" || result.Code != "SEARCH_NATIVE_CONFIGURED" {
		t.Fatalf("local check result: %+v %v", result, err)
	}
	searchObject(c, "agents", "defaults")["model"] = "deepseek/deepseek-chat"
	searchWrite(t, path, c)
	settings, err = s.WebSearchSettings()
	if err != nil || settings.Test.Status != "untested" {
		t.Fatalf("stale native check retained: %+v error=%v", settings, err)
	}
	result, err = s.TestWebSearch(context.Background(), settings.Revision)
	if err != nil || result.Status != "failed" || result.Code != "SEARCH_NATIVE_MODEL_REQUIRED" {
		t.Fatalf("model mismatch missing: %+v %v", result, err)
	}
	applyWebSearchUpdate(c, WebSearchUpdate{Enabled: false})
	searchWrite(t, path, c)
	if _, err = s.TestWebSearch(context.Background(), projectWebSearch(c).Revision); err == nil {
		t.Fatal("disabled native search checked")
	}
}
