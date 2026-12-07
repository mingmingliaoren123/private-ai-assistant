package orchestrator

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

// WebSearchSettings contains no credentials. Reads never start a CLI or make
// an external request. Search credentials belong to provider plugins, not to
// the model provider store.
type WebSearchSettings struct {
	Enabled          bool                                `json:"enabled"`
	Mode             string                              `json:"mode"`
	Provider         string                              `json:"provider"`
	Region           string                              `json:"region"`
	Configured       map[string]bool                     `json:"configured"`
	Available        map[string]bool                     `json:"available"`
	Revision         string                              `json:"revision"`
	Test             WebSearchTest                       `json:"test"`
	InitialModel     WebSearchInitialModel               `json:"initialModel"`
	ModelCredentials map[string]WebSearchModelCredential `json:"modelCredentials"`
	Native           WebSearchNative                     `json:"native"`
}

// Only credential availability is exposed. Keys stay on the server and are
// copied into search settings only by an explicit, revision-checked save.
type WebSearchModelCredential struct {
	Provider string `json:"provider"`
	Region   string `json:"region"`
	Reusable bool   `json:"reusable"`
	Revision string `json:"revision"`
}

type WebSearchInitialModel struct {
	Eligible bool   `json:"eligible"`
	Model    string `json:"model"`
	Provider string `json:"provider"`
	Region   string `json:"region"`
	Reusable bool   `json:"reusable"`
	Revision string `json:"revision"`
}

type WebSearchTest struct {
	Status     string `json:"status"`
	Code       string `json:"code,omitempty"`
	Provider   string `json:"provider,omitempty"`
	CheckedAt  string `json:"checkedAt,omitempty"`
	DurationMS int64  `json:"durationMs,omitempty"`
}

type WebSearchUpdate struct {
	Enabled             bool   `json:"enabled"`
	Mode                string `json:"mode"`
	Provider            string `json:"provider"`
	Region              string `json:"region"`
	APIKey              string `json:"apiKey"`
	Revision            string `json:"revision"`
	ConfirmDisable      bool   `json:"confirmDisable"`
	UseModelCredentials bool   `json:"useModelCredentials"`
	ModelRevision       string `json:"modelRevision"`
}

// Initial setup takes a credential snapshot only on an explicit save. Never
// use a secret reference here: that would continue following future key edits.
func initialWebSearchModel(config map[string]any) WebSearchInitialModel {
	s := searchObject(config, "tools", "web", "search")
	eligible := !nativeWebSearchMode(config) && stringValue(s["provider"]) == "" && !searchCredentialPresent(s["apiKey"])
	for _, value := range searchObject(config, "plugins", "entries") {
		entry, _ := value.(map[string]any)
		if len(searchObject(entry, "config", "webSearch")) > 0 {
			eligible = false
		}
	}
	model := parseModelReferenceValue(searchObject(config, "agents", "defaults")["model"])
	provider, _, _ := strings.Cut(model, "/")
	result := WebSearchInitialModel{Eligible: eligible, Model: model, Region: "global"}
	switch provider {
	case "google":
		result.Provider = "gemini"
	case "minimax", "minimax-cn":
		result.Provider = "minimax"
	default:
		return result
	}
	p := searchObject(config, "models", "providers", provider)
	base := strings.TrimSpace(stringValue(p["baseUrl"]))
	endpointOK := base == ""
	if parsed, err := url.Parse(base); err == nil && parsed.Scheme == "https" {
		host := strings.ToLower(parsed.Hostname())
		if provider == "google" {
			endpointOK = host == "generativelanguage.googleapis.com"
		} else {
			endpointOK = host == "api.minimax.io" || host == "api.minimaxi.com"
			if host == "api.minimaxi.com" {
				result.Region = "cn"
			}
		}
	}
	if provider == "minimax-cn" && base == "" {
		result.Region = "cn"
	}
	key, _ := p["apiKey"].(string)
	result.Reusable = eligible && endpointOK && strings.TrimSpace(key) != "" && key != "__OPENCLAW_REDACTED__"
	raw, _ := json.Marshal(map[string]any{"model": model, "models": config["models"]})
	hash := sha256.Sum256(raw)
	result.Revision = hex.EncodeToString(hash[:])
	return result
}

func webSearchModelCredential(config map[string]any, searchProvider string) WebSearchModelCredential {
	providers := []string{}
	switch searchProvider {
	case "gemini":
		providers = []string{"google"}
	case "minimax":
		providers = []string{"minimax", "minimax-cn"}
	default:
		return WebSearchModelCredential{}
	}
	// Prefer the active provider alias when more than one MiniMax entry exists.
	current, _, _ := strings.Cut(parseModelReferenceValue(searchObject(config, "agents", "defaults")["model"]), "/")
	if len(providers) == 2 && current == providers[1] {
		providers[0], providers[1] = providers[1], providers[0]
	}
	for _, provider := range providers {
		p := searchObject(config, "models", "providers", provider)
		key, _ := p["apiKey"].(string)
		if strings.TrimSpace(key) == "" || key == "__OPENCLAW_REDACTED__" {
			continue
		}
		region := "global"
		if provider == "minimax-cn" {
			region = "cn"
		}
		base := strings.TrimSpace(stringValue(p["baseUrl"]))
		if base != "" {
			u, err := url.Parse(base)
			if err != nil || u.Scheme != "https" || u.User != nil {
				continue
			}
			host := strings.ToLower(u.Hostname())
			if searchProvider == "gemini" {
				if host != "generativelanguage.googleapis.com" {
					continue
				}
			} else if host == "api.minimaxi.com" {
				region = "cn"
			} else if host != "api.minimax.io" {
				continue
			}
		}
		raw, _ := json.Marshal(map[string]any{"provider": provider, "config": p})
		hash := sha256.Sum256(raw)
		return WebSearchModelCredential{Provider: provider, Region: region, Reusable: true, Revision: hex.EncodeToString(hash[:])}
	}
	return WebSearchModelCredential{}
}

func resolveWebSearchModelCredential(config map[string]any, update WebSearchUpdate) (WebSearchUpdate, error) {
	if !update.UseModelCredentials {
		return update, nil
	}
	model := webSearchModelCredential(config, update.Provider)
	if !model.Reusable || !update.Enabled || update.Mode != "pinned" || strings.TrimSpace(update.APIKey) != "" {
		return update, searchError("SEARCH_MODEL_CREDENTIAL_UNAVAILABLE")
	}
	if update.ModelRevision == "" || update.ModelRevision != model.Revision {
		return update, searchError("SEARCH_CONFIG_CONFLICT")
	}
	update.APIKey = stringValue(searchObject(config, "models", "providers", model.Provider)["apiKey"])
	update.Region = model.Region
	return update, nil
}

type WebSearchError struct{ Code string }

func (e *WebSearchError) Error() string { return e.Code }
func searchError(code string) error     { return &WebSearchError{Code: code} }

func searchObject(root map[string]any, path ...string) map[string]any {
	for _, part := range path {
		root, _ = root[part].(map[string]any)
	}
	return root
}

var managedSearchProviders = []string{"brave", "gemini", "minimax", "parallel-free", "duckduckgo"}

func searchPlugin(provider string) string {
	switch provider {
	case "gemini":
		return "google"
	case "parallel-free":
		return "parallel"
	default:
		return provider
	}
}

func freeSearchProvider(provider string) bool {
	return provider == "parallel-free" || provider == "duckduckgo"
}

func managedSearchProvider(provider string) bool {
	for _, id := range managedSearchProviders {
		if provider == id {
			return true
		}
	}
	return false
}

func (s *Service) webSearchProviderAvailable(provider string) bool {
	// The fixed runtime contains only some providers as loadable plugins.
	// Runtime implementation chunks alone do not make a provider available.
	if !managedSearchProvider(provider) {
		return false
	}
	raw, err := os.ReadFile(filepath.Join(s.pluginDir, searchPlugin(provider), "openclaw.plugin.json"))
	if err != nil {
		return false
	}
	var manifest struct {
		Contracts struct {
			WebSearchProviders []string `json:"webSearchProviders"`
		} `json:"contracts"`
	}
	if json.Unmarshal(raw, &manifest) != nil {
		return false
	}
	for _, id := range manifest.Contracts.WebSearchProviders {
		if id == provider {
			return true
		}
	}
	return false
}

func (s *Service) readWebSearchConfig() (map[string]any, error) {
	raw, err := os.ReadFile(s.configPath)
	if err != nil {
		return nil, searchError("SEARCH_CONFIG_UNAVAILABLE")
	}
	var config map[string]any
	if json.Unmarshal(raw, &config) != nil || config == nil {
		return nil, searchError("SEARCH_CONFIG_UNAVAILABLE")
	}
	return config, nil
}

// Include all search plugin options (also for providers not exposed in this
// editor). Hashes are opaque revisions; neither keys nor their hashes are
// returned individually. Auto tests also depend on model credential fallback.
func searchRevision(config map[string]any, autoDependencies bool) string {
	plugins := map[string]any{}
	for id, value := range searchObject(config, "plugins", "entries") {
		entry, _ := value.(map[string]any)
		web := searchObject(entry, "config", "webSearch")
		if web != nil || id == "parallel" || id == "duckduckgo" || (nativeWebSearchMode(config) && id == "openai") {
			plugins[id] = map[string]any{"enabled": entry["enabled"], "search": web}
		}
	}
	value := map[string]any{"search": searchObject(config, "tools", "web", "search"), "plugins": plugins,
		"allow": searchObject(config, "plugins")["allow"], "deny": searchObject(config, "plugins")["deny"], "pluginsEnabled": searchObject(config, "plugins")["enabled"]}
	if autoDependencies || nativeWebSearchMode(config) {
		value["models"] = config["models"]
		value["auth"] = config["auth"]
		if nativeWebSearchMode(config) {
			value["agents"] = config["agents"]
		}
	}
	raw, _ := json.Marshal(value)
	hash := sha256.Sum256(raw)
	return hex.EncodeToString(hash[:])
}

func projectWebSearch(config map[string]any) WebSearchSettings {
	search := searchObject(config, "tools", "web", "search")
	provider := strings.TrimSpace(stringValue(search["provider"]))
	mode := "pinned"
	if provider == "" || provider == "auto" {
		mode = "auto"
		provider = ""
	}
	if nativeWebSearchMode(config) {
		mode = "native"
		provider = "openai"
	}
	configured := map[string]bool{}
	for _, id := range managedSearchProviders {
		key := searchObject(config, "plugins", "entries", searchPlugin(id), "config", "webSearch")["apiKey"]
		configured[id] = freeSearchProvider(id) || searchCredentialPresent(key)
	}
	region := stringValue(searchObject(config, "plugins", "entries", "minimax", "config", "webSearch")["region"])
	if region == "" {
		region = "global"
	}
	return WebSearchSettings{Enabled: search["enabled"] != false, Mode: mode, Provider: provider,
		Region: region, Configured: configured, Revision: searchRevision(config, false), Test: WebSearchTest{Status: "untested"}, InitialModel: initialWebSearchModel(config),
		ModelCredentials: map[string]WebSearchModelCredential{"gemini": webSearchModelCredential(config, "gemini"), "minimax": webSearchModelCredential(config, "minimax")}, Native: nativeWebSearchStatus(config)}
}

func searchCredentialPresent(value any) bool {
	switch key := value.(type) {
	case string:
		return strings.TrimSpace(key) != ""
	case map[string]any:
		return len(key) > 0
	default:
		return false
	}
}

func (s *Service) WebSearchSettings() (WebSearchSettings, error) {
	config, err := s.readWebSearchConfig()
	if err != nil {
		return WebSearchSettings{}, err
	}
	settings := projectWebSearch(config)
	// This is A100 UI state, kept outside OpenClaw's native config schema.
	if _, err := os.Stat(filepath.Join(filepath.Dir(s.configPath), "a100-web-search-configured")); err == nil {
		settings.InitialModel.Eligible = false
		settings.InitialModel.Reusable = false
	}
	settings.Available = map[string]bool{}
	for _, id := range managedSearchProviders {
		settings.Available[id] = s.webSearchProviderAvailable(id)
	}
	settings.Available["openai"] = s.nativeWebSearchAvailable()
	if nativeWebSearchMode(config) {
		if code := nativeWebSearchPolicyCode(config); code != "" {
			settings.Native.Code, settings.Native.Compatible = code, false
		}
	}
	s.searchMu.Lock()
	if s.searchTestRevision == searchRevision(config, settings.Mode == "auto") {
		settings.Test = s.searchTest
	}
	s.searchMu.Unlock()
	return settings, nil
}

func validateWebSearchUpdate(config map[string]any, update WebSearchUpdate) error {
	current := projectWebSearch(config)
	if update.Revision == "" || current.Revision != update.Revision {
		return searchError("SEARCH_CONFIG_CONFLICT")
	}
	if !update.Enabled {
		if current.Enabled && !update.ConfirmDisable {
			return searchError("SEARCH_DISABLE_CONFIRM_REQUIRED")
		}
		return nil
	}
	if update.Mode == "native" {
		if update.Provider != "openai" || strings.TrimSpace(update.APIKey) != "" || update.UseModelCredentials {
			return searchError("SEARCH_INVALID_CONFIG")
		}
		if code := nativeWebSearchPolicyCode(config); code != "" {
			return searchError(code)
		}
		if status := nativeWebSearchStatus(config); !status.Compatible {
			return searchError(status.Code)
		}
		return nil
	}
	if update.Mode == "auto" || (update.Mode == "pinned" && strings.TrimSpace(update.Provider) == "") {
		return searchError("SEARCH_PROVIDER_REQUIRED")
	}
	if update.Mode != "pinned" {
		return searchError("SEARCH_INVALID_CONFIG")
	}
	plugins := searchObject(config, "plugins")
	if plugins["enabled"] == false {
		return searchError("SEARCH_PROVIDER_DISABLED")
	}
	for _, id := range configStringSlice(plugins["deny"]) {
		if id == searchPlugin(update.Provider) {
			return searchError("SEARCH_PROVIDER_DISABLED")
		}
	}
	if !managedSearchProvider(update.Provider) {
		// Preserve provider-specific configuration made in native OpenClaw.
		if update.Provider != "" && update.Provider == current.Provider && update.APIKey == "" {
			return nil
		}
		return searchError("SEARCH_INVALID_CONFIG")
	}
	if update.Provider == "minimax" && update.Region != "cn" && update.Region != "global" {
		return searchError("SEARCH_INVALID_CONFIG")
	}
	if freeSearchProvider(update.Provider) {
		if strings.TrimSpace(update.APIKey) != "" {
			return searchError("SEARCH_INVALID_CONFIG")
		}
		return nil
	}
	key := strings.TrimSpace(update.APIKey)
	if key != "" && (len(key) < 8 || len(key) > 8192 || strings.ContainsAny(key, "\r\n\x00") || key == "__OPENCLAW_REDACTED__") {
		return searchError("SEARCH_INVALID_KEY")
	}
	if key == "" && !current.Configured[update.Provider] {
		return searchError("SEARCH_KEY_REQUIRED")
	}
	return nil
}

func applyWebSearchUpdate(config map[string]any, update WebSearchUpdate) {
	search := ensureObject(ensureObject(ensureObject(config, "tools"), "web"), "search")
	search["enabled"] = update.Enabled
	if !update.Enabled {
		return
	} // Disabling must not erase or rewrite any credentials/options.
	if update.Mode == "native" {
		// The native OpenAI transport is not a registered managed search provider.
		// Omit provider, enable its native capability, and keep managed automatic
		// search available for non-OpenAI models. Never write model credentials.
		delete(search, "provider")
		ensureObject(search, "openaiCodex")["enabled"] = true
		return
	}
	if update.Mode == "auto" {
		if nativeWebSearchMode(config) {
			ensureObject(search, "openaiCodex")["enabled"] = false
		}
		delete(search, "provider")
		return
	}
	search["provider"] = update.Provider
	if !managedSearchProvider(update.Provider) {
		return
	}
	ensureObject(search, "openaiCodex")["enabled"] = false
	id := searchPlugin(update.Provider)
	plugins := ensureObject(config, "plugins")
	entry := ensureObject(ensureObject(plugins, "entries"), id)
	entry["enabled"] = true
	if allow, exists := plugins["allow"]; exists {
		ids := configStringSlice(allow)
		found := false
		for _, v := range ids {
			if v == id {
				found = true
			}
		}
		if !found {
			plugins["allow"] = append(ids, id)
		}
	}
	// Parallel's paid provider shares this plugin. Selecting the free provider
	// must neither read nor overwrite its key or any existing plugin options.
	if freeSearchProvider(update.Provider) {
		return
	}
	web := ensureObject(ensureObject(entry, "config"), "webSearch")
	if key := strings.TrimSpace(update.APIKey); key != "" {
		web["apiKey"] = key
	}
	switch update.Provider {
	case "minimax":
		web["region"] = update.Region
	case "gemini":
		// Native Gemini otherwise falls back to the model endpoint.
		if stringValue(web["baseUrl"]) == "" {
			web["baseUrl"] = "https://generativelanguage.googleapis.com/v1beta"
		}
	}
}

func (s *Service) searchCall(ctx context.Context, method string, params any) (json.RawMessage, error) {
	if s.searchGatewayCall != nil {
		return s.searchGatewayCall(ctx, method, params)
	}
	return s.gatewayCall(ctx, method, params)
}

func (s *Service) SaveWebSearch(ctx context.Context, update WebSearchUpdate) (WebSearchSettings, error) {
	s.configMu.Lock()
	defer s.configMu.Unlock()
	raw, err := s.searchCall(ctx, "config.get", map[string]any{})
	if err != nil {
		return WebSearchSettings{}, err
	}
	var snapshot nativeConfigSnapshot
	if json.Unmarshal(raw, &snapshot) != nil || !snapshot.Valid || snapshot.Hash == "" || snapshot.Config == nil {
		return WebSearchSettings{}, searchError("SEARCH_CONFIG_UNAVAILABLE")
	}
	config, err := s.readWebSearchConfig()
	if err != nil {
		return WebSearchSettings{}, err
	}
	update, err = resolveWebSearchModelCredential(config, update)
	if err != nil {
		return WebSearchSettings{}, err
	}
	if err = validateWebSearchUpdate(config, update); err != nil {
		return WebSearchSettings{}, err
	}
	if update.Enabled && update.Mode == "pinned" && managedSearchProvider(update.Provider) && !s.webSearchProviderAvailable(update.Provider) {
		return WebSearchSettings{}, searchError("SEARCH_PROVIDER_UNAVAILABLE")
	}
	if update.Enabled && update.Mode == "native" && !s.nativeWebSearchAvailable() {
		return WebSearchSettings{}, searchError("SEARCH_PROVIDER_UNAVAILABLE")
	}
	// Ensure the unredacted local credential checks refer to the exact native
	// snapshot being patched; external edits must never be silently overwritten.
	file, err := os.ReadFile(s.configPath)
	if err != nil {
		return WebSearchSettings{}, searchError("SEARCH_CONFIG_UNAVAILABLE")
	}
	hash := sha256.Sum256(file)
	if hex.EncodeToString(hash[:]) != snapshot.Hash {
		return WebSearchSettings{}, searchError("SEARCH_CONFIG_CONFLICT")
	}
	desired, err := cloneConfigMap(snapshot.Config)
	if err != nil {
		return WebSearchSettings{}, err
	}
	applyWebSearchUpdate(desired, update)
	patch, changed := createJSONMergePatch(snapshot.Config, desired)
	if changed {
		body, _ := json.Marshal(patch)
		params := map[string]any{"baseHash": snapshot.Hash, "raw": string(body), "note": "A100 web search settings"}
		if paths := changedArrayPaths(snapshot.Config, desired, ""); len(paths) > 0 {
			params["replacePaths"] = paths
		}
		_, err = s.searchCall(ctx, "config.patch", params)
		if err != nil {
			if strings.Contains(strings.ToLower(err.Error()), "config changed") || strings.Contains(strings.ToLower(err.Error()), "re-run config.get") {
				return WebSearchSettings{}, searchError("SEARCH_CONFIG_CONFLICT")
			}
			// Native config.patch can commit and lose its reply while hot reloading.
			// Confirm only this exact mutation; never blindly repeat a write.
			if !s.channelConfigMutationPersisted(func(c map[string]any) error { applyWebSearchUpdate(c, update); return nil }) {
				return WebSearchSettings{}, searchError("SEARCH_SAVE_UNCONFIRMED")
			}
		}
	}
	if err := writeFileAtomic(filepath.Join(filepath.Dir(s.configPath), "a100-web-search-configured"), []byte("1\n"), 0600); err != nil {
		return WebSearchSettings{}, searchError("SEARCH_SAVE_UNCONFIRMED")
	}
	return s.WebSearchSettings()
}

// Classify locally; raw upstream responses never leave this boundary.
var searchHTTPStatus = regexp.MustCompile(`(?i)(?:http(?:_code)?|status(?:code)?|response|error)["' :()=]*([45][0-9]{2})\b|\b([45][0-9]{2})\b`)

func classifySearchFailure(value any) string {
	raw, _ := json.Marshal(value)
	message := strings.ToLower(string(raw))
	if len(message) > 32768 {
		message = message[:32768]
	}
	has := func(parts ...string) bool {
		for _, p := range parts {
			if strings.Contains(message, p) {
				return true
			}
		}
		return false
	}
	if has("duckduckgo") && has("bot-detection challenge", "human verification") {
		return "SEARCH_DUCKDUCKGO_CHALLENGE"
	}
	if has("missing_") && has("api_key", "api key") {
		return "SEARCH_KEY_REQUIRED"
	}
	if has("unsupported_country", "unsupported region", "region is not supported", "location is not supported", "country is not supported", "地域", "地区不支持") {
		return "SEARCH_REGION"
	}
	if has("quota", "insufficient_quota", "billing", "credit", "rate limit", "rate_limit", "resource_exhausted", "too many requests", "额度", "限流") {
		return "SEARCH_QUOTA"
	}
	if has("invalid api key", "invalid_api_key", "unauthorized", "unauthenticated", "authentication", "permission_denied", "permission denied", "forbidden", "鉴权") {
		return "SEARCH_AUTH"
	}
	if has("timed out", "timeout", "deadline exceeded", "超时") {
		return "SEARCH_TEST_TIMEOUT"
	}
	if has("fetch failed", "econn", "enotfound", "eai_again", "network", "tls", "certificate", "socket hang up", "connection reset") {
		return "SEARCH_NETWORK"
	}
	if has("invalid argument", "invalid_argument", "invalid parameter", "validation", "search_queries", "objective is required") {
		return "SEARCH_PARAMETERS"
	}
	match := searchHTTPStatus.FindStringSubmatch(message)
	if len(match) > 0 {
		code := match[1]
		if code == "" {
			code = match[2]
		}
		switch code {
		case "401", "403":
			return "SEARCH_AUTH"
		case "402", "429":
			return "SEARCH_QUOTA"
		case "400", "422":
			return "SEARCH_PARAMETERS"
		case "408", "504":
			return "SEARCH_TEST_TIMEOUT"
		}
	}
	return "SEARCH_TEST_FAILED"
}

func searchEmptyError(value any) bool {
	message, ok := value.(string)
	return ok && strings.TrimSpace(message) == ""
}
func parseWebSearchResult(raw json.RawMessage) WebSearchTest {
	var envelope struct {
		OK    bool `json:"ok"`
		Error struct {
			Code    string `json:"code"`
			Message string `json:"message"`
		} `json:"error"`
		Output struct {
			IsError bool           `json:"isError"`
			Details map[string]any `json:"details"`
			Content []struct {
				Text string `json:"text"`
			} `json:"content"`
		} `json:"output"`
	}
	failed := WebSearchTest{Status: "failed", Code: "SEARCH_TEST_FAILED"}
	if json.Unmarshal(raw, &envelope) != nil {
		return failed
	}
	if !envelope.OK {
		if envelope.Error.Code == "not_found" || envelope.Error.Code == "forbidden" {
			failed.Code = "SEARCH_TOOL_UNAVAILABLE"
		} else {
			failed.Code = classifySearchFailure(envelope.Error)
		}
		return failed
	}
	if envelope.Output.IsError {
		failed.Code = classifySearchFailure(envelope.Output)
		return failed
	}
	result := envelope.Output.Details
	if result == nil {
		for _, part := range envelope.Output.Content {
			if json.Unmarshal([]byte(part.Text), &result) == nil && result != nil {
				break
			}
		}
	}
	if result == nil {
		return failed
	}
	if value, exists := result["error"]; exists && value != nil && !searchEmptyError(value) {
		failed.Code = classifySearchFailure(value)
		return failed
	}
	provider := stringValue(result["provider"])
	if provider == "" {
		return failed
	}
	return WebSearchTest{Status: "success", Provider: provider}
}

// 2026.6.8 tools.invoke forwards arguments to provider execute() without
// validating the provider schema. Auto selection may fall back between
// query-based and Parallel providers: supply both shapes in that one call.
// This preserves native selection/fallback and never probes providers twice.
func webSearchTestArgs(mode, provider, query string) map[string]any {
	args := map[string]any{"query": query, "count": 1}
	if provider == "parallel-free" || provider == "parallel" || mode == "auto" {
		args["objective"] = "Find the official OpenClaw documentation."
		args["search_queries"] = []string{query}
		if mode != "auto" {
			delete(args, "query")
		}
	}
	return args
}

func (s *Service) TestWebSearch(ctx context.Context, revision string) (WebSearchTest, error) {
	config, err := s.readWebSearchConfig()
	if err != nil {
		return WebSearchTest{}, err
	}
	settings := projectWebSearch(config)
	if revision == "" || revision != settings.Revision {
		return WebSearchTest{}, searchError("SEARCH_CONFIG_CONFLICT")
	}
	if !settings.Enabled {
		return WebSearchTest{}, searchError("SEARCH_DISABLED")
	}
	fingerprint := searchRevision(config, settings.Mode == "auto")
	started := time.Now()
	if settings.Mode == "native" {
		// tools.invoke cannot test provider-native search. Be explicit that this
		// checks only local setup; do not spend tokens or claim a network test.
		result := WebSearchTest{Status: "configured", Code: "SEARCH_NATIVE_CONFIGURED", Provider: "openai", CheckedAt: time.Now().Format(time.RFC3339)}
		code := settings.Native.Code
		if !s.nativeWebSearchAvailable() {
			code = "SEARCH_PROVIDER_UNAVAILABLE"
		}
		if policyCode := nativeWebSearchPolicyCode(config); policyCode != "" {
			code = policyCode
		}
		if code != "" {
			result.Status, result.Code = "failed", code
		}
		result.DurationMS = time.Since(started).Milliseconds()
		current, readErr := s.readWebSearchConfig()
		if readErr != nil {
			return WebSearchTest{}, readErr
		}
		if fingerprint != searchRevision(current, false) {
			return WebSearchTest{}, searchError("SEARCH_CONFIG_CONFLICT")
		}
		s.searchMu.Lock()
		s.searchTest, s.searchTestRevision = result, fingerprint
		s.searchMu.Unlock()
		return result, nil
	}
	query := fmt.Sprintf("OpenClaw documentation %x", started.UnixNano())
	args := webSearchTestArgs(settings.Mode, settings.Provider, query)
	raw, callErr := s.searchCall(ctx, "tools.invoke", map[string]any{"name": "web_search", "args": args, "agentId": "main", "sessionKey": "agent:main:a100-search-test"})
	result := parseWebSearchResult(raw)
	if callErr != nil {
		result = WebSearchTest{Status: "failed", Code: classifySearchFailure(callErr.Error())}
		if errors.Is(callErr, context.DeadlineExceeded) || errors.Is(ctx.Err(), context.DeadlineExceeded) {
			result.Code = "SEARCH_TEST_TIMEOUT"
		}
	}
	if freeSearchProvider(settings.Provider) && result.Code == "SEARCH_TEST_FAILED" {
		result.Code = "SEARCH_FREE_TEST_FAILED"
	}
	if result.Status == "success" && settings.Mode == "pinned" && result.Provider != settings.Provider {
		result = WebSearchTest{Status: "failed", Code: "SEARCH_PROVIDER_MISMATCH"}
	}
	result.CheckedAt = time.Now().Format(time.RFC3339)
	result.DurationMS = time.Since(started).Milliseconds()
	current, err := s.readWebSearchConfig()
	if err != nil {
		return WebSearchTest{}, err
	}
	if fingerprint != searchRevision(current, settings.Mode == "auto") {
		return WebSearchTest{}, searchError("SEARCH_CONFIG_CONFLICT")
	}
	s.searchMu.Lock()
	s.searchTest, s.searchTestRevision = result, fingerprint
	s.searchMu.Unlock()
	return result, nil
}
