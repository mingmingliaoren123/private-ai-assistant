package orchestrator

import (
	"net/url"
	"os"
	"path/filepath"
	"strings"
)

// Native search belongs to the active model transport. It is intentionally not
// registered as a managed web_search provider and has no separate credential.
type WebSearchNative struct {
	Model      string `json:"model"`
	AuthMode   string `json:"authMode"`
	Compatible bool   `json:"compatible"`
	Code       string `json:"code,omitempty"`
}

func nativeWebSearchMode(config map[string]any) bool {
	search := searchObject(config, "tools", "web", "search")
	provider := stringValue(search["provider"])
	return provider == "openai" || ((provider == "" || provider == "auto") && searchObject(search, "openaiCodex")["enabled"] == true)
}

func nativeOpenAIEndpoint(base string) bool {
	if strings.TrimSpace(base) == "" {
		return true
	}
	u, err := url.Parse(base)
	if err != nil || u.Scheme != "https" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || u.Port() != "" {
		return false
	}
	path := strings.TrimSuffix(u.Path, "/")
	return (u.Hostname() == "api.openai.com" && (path == "" || path == "/v1")) || (u.Hostname() == "chatgpt.com" && (path == "/backend-api" || path == "/backend-api/codex" || path == "/backend-api/codex/v1" || path == "/backend-api/v1"))
}

func nativeWebSearchStatus(config map[string]any) WebSearchNative {
	model := parseModelReferenceValue(searchObject(config, "agents", "defaults")["model"])
	provider, id, _ := strings.Cut(model, "/")
	status := WebSearchNative{Model: model, AuthMode: "unconfigured", Code: "SEARCH_NATIVE_MODEL_REQUIRED"}
	if provider != "openai" || id == "" {
		return status
	}
	p := searchObject(config, "models", "providers", "openai")
	api, base := stringValue(p["api"]), stringValue(p["baseUrl"])
	models, _ := p["models"].([]any)
	for _, raw := range models {
		m, _ := raw.(map[string]any)
		if stringValue(m["id"]) == id {
			if value := stringValue(m["api"]); value != "" {
				api = value
			}
			if value := stringValue(m["baseUrl"]); value != "" {
				base = value
			}
		}
	}
	if !nativeOpenAIEndpoint(base) || (api != "" && api != "openai-responses" && api != "openai-completions" && api != "openai-chatgpt-responses") {
		status.Code = "SEARCH_NATIVE_ROUTE_UNSUPPORTED"
		return status
	}
	hasKey := searchCredentialPresent(p["apiKey"])
	hasOAuth := false
	for _, raw := range searchObject(config, "auth", "profiles") {
		profile, _ := raw.(map[string]any)
		if stringValue(profile["provider"]) != "openai" {
			continue
		}
		switch stringValue(profile["mode"]) {
		case "oauth", "token":
			hasOAuth = true
		case "api_key":
			hasKey = true
		}
	}
	switch {
	case hasOAuth && hasKey:
		status.AuthMode = "automatic"
	case hasOAuth:
		status.AuthMode = "oauth"
	case hasKey:
		status.AuthMode = "api_key"
	}
	status.Compatible = true
	status.Code = ""
	// Native auth may also come from Gateway environment or its credential store.
	// Absence in config is not proof of missing authentication; never claim login
	// validity from this local check or read/copy credentials into search settings.
	if status.AuthMode == "unconfigured" {
		status.AuthMode = "runtime"
	}
	return status
}

func (s *Service) nativeWebSearchAvailable() bool {
	for _, relative := range []string{"openai/openclaw.plugin.json", "openai/index.js", "openai/native-web-search.js"} {
		info, err := os.Stat(filepath.Join(s.pluginDir, relative))
		if err != nil || !info.Mode().IsRegular() {
			return false
		}
	}
	return true
}

func nativeWebSearchPolicyCode(config map[string]any) string {
	plugins := searchObject(config, "plugins")
	if plugins["enabled"] == false || searchObject(plugins, "entries", "openai")["enabled"] == false {
		return "SEARCH_PROVIDER_DISABLED"
	}
	for _, id := range configStringSlice(plugins["deny"]) {
		if id == "openai" {
			return "SEARCH_PROVIDER_DISABLED"
		}
	}
	if allow, exists := plugins["allow"]; exists {
		for _, id := range configStringSlice(allow) {
			if id == "openai" {
				return ""
			}
		}
		return "SEARCH_PROVIDER_DISABLED"
	}
	return ""
}
