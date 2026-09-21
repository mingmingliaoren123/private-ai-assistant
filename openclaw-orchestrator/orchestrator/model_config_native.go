package orchestrator

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"os"
	"reflect"
	"sort"
	"strings"
)

// ModelConfigMutation describes one application-owned model configuration
// change. Every field is committed through one native OpenClaw config.patch so
// the Gateway owns validation, conflict detection, hot reload, and any restart
// decision.
type ModelConfigMutation struct {
	Provider                 string
	APIKey                   string
	APIKeyProvided           bool
	ClearProviderCredentials bool
	BaseURL                  string
	BaseURLProvided          bool
	DefaultModel             string
	SelectedModels           []string
	ConfigureWebSearch       bool
}

type nativeConfigSnapshot struct {
	Valid  bool           `json:"valid"`
	Hash   string         `json:"hash"`
	Config map[string]any `json:"config"`
}

// ApplyModelConfigMutation follows the same config.get/config.patch contract as
// OpenClaw's native model-provider page. It intentionally does not poll the
// catalog or restart the Gateway after the patch acknowledgement.
func (s *Service) ApplyModelConfigMutation(ctx context.Context, mutation ModelConfigMutation) error {
	if err := validateModelConfigMutation(mutation); err != nil {
		return err
	}
	// Share the same optimistic config transaction lock as channel mutations.
	// Background readiness polling never holds this lock.
	s.configMu.Lock()
	defer s.configMu.Unlock()
	var lastErr error
	for attempt := 0; attempt < 2; attempt++ {
		err := s.applyModelConfigMutationOnce(ctx, mutation)
		if err == nil {
			if mutation.APIKeyProvided || mutation.ClearProviderCredentials {
				if err := s.removeProviderAPIKeyFromLegacyStore(ctx, mutation.Provider); err != nil {
					return fmt.Errorf("OpenClaw 模型配置已更新，但旧凭据清理失败: %w", err)
				}
			}
			return nil
		}
		lastErr = err
		if !strings.Contains(strings.ToLower(err.Error()), "re-run config.get") &&
			!strings.Contains(strings.ToLower(err.Error()), "config changed") {
			break
		}
	}
	return lastErr
}

func validateModelConfigMutation(mutation ModelConfigMutation) error {
	provider := strings.TrimSpace(strings.ToLower(mutation.Provider))
	if provider != "" && !providerPattern.MatchString(provider) {
		return ErrInvalidProvider
	}
	if mutation.APIKeyProvided {
		apiKey := strings.TrimSpace(mutation.APIKey)
		if provider == "" || len(apiKey) < 8 || len(apiKey) > 8192 || strings.ContainsAny(apiKey, "\r\n\x00") {
			return ErrInvalidAPIKey
		}
	}
	if mutation.ClearProviderCredentials && provider == "" {
		return ErrInvalidProvider
	}
	if mutation.BaseURLProvided {
		if provider == "" {
			return ErrInvalidProvider
		}
		if err := validateProviderBaseURL(mutation.BaseURL); err != nil {
			return err
		}
	}
	defaultModel := strings.TrimSpace(mutation.DefaultModel)
	if defaultModel != "" && !modelIDPattern.MatchString(defaultModel) {
		return ErrInvalidModel
	}
	seen := map[string]bool{}
	for _, modelID := range mutation.SelectedModels {
		modelID = strings.TrimSpace(modelID)
		if modelID == "" || seen[modelID] {
			continue
		}
		if !modelIDPattern.MatchString(modelID) {
			return ErrInvalidModel
		}
		if _, found := fixedCatalogModel(modelID); !found {
			return ErrModelUnavailable
		}
		seen[modelID] = true
	}
	if defaultModel != "" && !seen[defaultModel] {
		return ErrInvalidModel
	}
	return nil
}

func validateProviderBaseURL(value string) error {
	value = strings.TrimSpace(value)
	if value == "" {
		return nil
	}
	parsed, err := urlParseHTTPS(value)
	if err != nil || parsed == "" {
		return ErrInvalidResponse
	}
	return nil
}

// Kept small so URL validation remains independently testable without exposing
// a parsed URL through the model mutation API.
func urlParseHTTPS(value string) (string, error) {
	parsed, err := url.Parse(value)
	if err != nil || parsed.Scheme != "https" || parsed.Host == "" {
		return "", ErrInvalidResponse
	}
	return parsed.String(), nil
}

func (s *Service) applyModelConfigMutationOnce(ctx context.Context, mutation ModelConfigMutation) error {
	rawSnapshot, err := s.gatewayCall(ctx, "config.get", map[string]any{})
	if err != nil {
		return err
	}
	var snapshot nativeConfigSnapshot
	if err := json.Unmarshal(rawSnapshot, &snapshot); err != nil {
		return fmt.Errorf("%w: OpenClaw config.get: %v", ErrInvalidResponse, err)
	}
	if !snapshot.Valid || strings.TrimSpace(snapshot.Hash) == "" || snapshot.Config == nil {
		return fmt.Errorf("%w: OpenClaw config.get returned no writable snapshot", ErrInvalidResponse)
	}
	original, err := cloneConfigMap(snapshot.Config)
	if err != nil {
		return err
	}
	desired, err := cloneConfigMap(snapshot.Config)
	if err != nil {
		return err
	}
	applyModelMutationToConfig(desired, mutation)
	patchValue, changed := createJSONMergePatch(original, desired)
	if !changed {
		return nil
	}
	patchObject, ok := patchValue.(map[string]any)
	if !ok {
		return fmt.Errorf("%w: model config patch is not an object", ErrInvalidResponse)
	}
	patchJSON, err := json.Marshal(patchObject)
	if err != nil {
		return err
	}
	params := map[string]any{
		"baseHash": snapshot.Hash,
		"raw":      string(patchJSON),
		"note":     "A100 Private AI Assistant model configuration",
	}
	replacePaths := changedArrayPaths(original, desired, "")
	if len(replacePaths) > 0 {
		params["replacePaths"] = replacePaths
	}
	if _, err := s.gatewayCall(ctx, "config.patch", params); err != nil {
		return err
	}
	return nil
}

func applyModelMutationToConfig(config map[string]any, mutation ModelConfigMutation) {
	provider := strings.TrimSpace(strings.ToLower(mutation.Provider))
	selected := normalizedModelIDs(mutation.SelectedModels)
	defaultModel := strings.TrimSpace(mutation.DefaultModel)

	agents := ensureObject(config, "agents")
	defaults := ensureObject(agents, "defaults")
	if defaultModel == "" {
		delete(defaults, "model")
	} else {
		defaults["model"] = map[string]any{"primary": defaultModel}
	}
	clearMainAgentModelOverride(agents)
	allowed := make(map[string]any, len(selected))
	for _, modelID := range selected {
		allowed[modelID] = map[string]any{}
	}
	defaults["models"] = allowed
	syncConfiguredModelPolicy(config, selected)
	ensureConfiguredProviderModels(config, selected)

	if provider == "" {
		return
	}
	models := ensureObject(config, "models")
	providers := ensureObject(models, "providers")
	providerConfig := ensureObject(providers, provider)
	ensureFixedProviderConfig(providerConfig, provider)
	if mutation.APIKeyProvided {
		providerConfig["apiKey"] = strings.TrimSpace(mutation.APIKey)
	}
	if mutation.ClearProviderCredentials {
		delete(providerConfig, "apiKey")
	}
	if mutation.BaseURLProvided {
		if baseURL := strings.TrimSpace(mutation.BaseURL); baseURL == "" {
			delete(providerConfig, "baseUrl")
		} else {
			providerConfig["baseUrl"] = baseURL
		}
	}
	if mutation.ConfigureWebSearch && strings.TrimSpace(mutation.APIKey) != "" {
		applyWebSearchConfigValue(config, provider, mutation.APIKey)
	}
	if mutation.ClearProviderCredentials {
		removeWebSearchCredential(config, provider)
	}
	if mutation.APIKeyProvided || mutation.ClearProviderCredentials {
		removeProviderAuthProfiles(config, provider)
	}
}

func applyWebSearchConfigValue(config map[string]any, provider, apiKey string) {
	webSearchProvider, ok := webSearchProviderForModelProvider(provider)
	if !ok {
		return
	}
	tools := ensureObject(config, "tools")
	web := ensureObject(tools, "web")
	search := ensureObject(web, "search")
	search["enabled"] = true
	search["provider"] = webSearchProvider
	if _, ok := search["maxResults"]; !ok {
		search["maxResults"] = 10
	}
	if _, ok := search["timeoutSeconds"]; !ok {
		search["timeoutSeconds"] = 30
	}
	plugins := ensureObject(config, "plugins")
	entries := ensureObject(plugins, "entries")
	plugin := ensureObject(entries, provider)
	plugin["enabled"] = true
	pluginConfig := ensureObject(plugin, "config")
	webSearch := ensureObject(pluginConfig, "webSearch")
	webSearch["apiKey"] = strings.TrimSpace(apiKey)
}

func removeWebSearchCredential(config map[string]any, provider string) {
	plugins, _ := config["plugins"].(map[string]any)
	entries, _ := plugins["entries"].(map[string]any)
	plugin, _ := entries[provider].(map[string]any)
	pluginConfig, _ := plugin["config"].(map[string]any)
	webSearch, _ := pluginConfig["webSearch"].(map[string]any)
	delete(webSearch, "apiKey")
}

func removeProviderAuthProfiles(config map[string]any, provider string) {
	auth, _ := config["auth"].(map[string]any)
	profiles, _ := auth["profiles"].(map[string]any)
	for profileID, rawProfile := range profiles {
		profile, _ := rawProfile.(map[string]any)
		profileProvider := strings.TrimSpace(strings.ToLower(stringValue(profile["provider"])))
		if profileProvider == provider || strings.HasPrefix(strings.ToLower(profileID), provider+":") {
			delete(profiles, profileID)
		}
	}
}

func normalizedModelIDs(values []string) []string {
	seen := map[string]bool{}
	result := make([]string, 0, len(values))
	for _, value := range values {
		value = strings.TrimSpace(value)
		if value == "" || seen[value] {
			continue
		}
		seen[value] = true
		result = append(result, value)
	}
	return result
}

func cloneConfigMap(input map[string]any) (map[string]any, error) {
	raw, err := json.Marshal(input)
	if err != nil {
		return nil, err
	}
	var output map[string]any
	if err := json.Unmarshal(raw, &output); err != nil {
		return nil, err
	}
	return output, nil
}

func createJSONMergePatch(before, after any) (any, bool) {
	beforeObject, beforeOK := before.(map[string]any)
	afterObject, afterOK := after.(map[string]any)
	if beforeOK && afterOK {
		patch := map[string]any{}
		for key := range beforeObject {
			if _, exists := afterObject[key]; !exists {
				patch[key] = nil
			}
		}
		for key, afterValue := range afterObject {
			beforeValue, exists := beforeObject[key]
			if !exists {
				patch[key] = afterValue
				continue
			}
			if child, changed := createJSONMergePatch(beforeValue, afterValue); changed {
				patch[key] = child
			}
		}
		return patch, len(patch) > 0
	}
	if valuesEqual(before, after) {
		return nil, false
	}
	return after, true
}

func valuesEqual(left, right any) bool {
	leftJSON, leftErr := json.Marshal(left)
	rightJSON, rightErr := json.Marshal(right)
	return leftErr == nil && rightErr == nil && string(leftJSON) == string(rightJSON)
}

func changedArrayPaths(before, after any, prefix string) []string {
	paths := changedArrayPathsUnsorted(before, after, prefix)
	sort.Strings(paths)
	return paths
}

func changedArrayPathsUnsorted(before, after any, prefix string) []string {
	beforeObject, beforeOK := before.(map[string]any)
	afterObject, afterOK := after.(map[string]any)
	if !beforeOK || !afterOK {
		return nil
	}
	paths := []string{}
	for key, afterValue := range afterObject {
		beforeValue, exists := beforeObject[key]
		if !exists {
			continue
		}
		path := key
		if prefix != "" {
			path = prefix + "." + key
		}
		if isJSONArray(afterValue) {
			if isJSONArray(beforeValue) && !valuesEqual(beforeValue, afterValue) {
				paths = append(paths, path)
			}
			continue
		}
		paths = append(paths, changedArrayPathsUnsorted(beforeValue, afterValue, path)...)
	}
	return paths
}

func isJSONArray(value any) bool {
	if value == nil {
		return false
	}
	kind := reflect.TypeOf(value).Kind()
	return kind == reflect.Array || kind == reflect.Slice
}

func (s *Service) removeProviderAPIKeyFromLegacyStore(ctx context.Context, provider string) error {
	provider = strings.TrimSpace(strings.ToLower(provider))
	if !providerPattern.MatchString(provider) {
		return ErrInvalidProvider
	}
	storeTarget, err := s.authProfileStoreLocation(ctx)
	if err != nil {
		return err
	}
	if _, err := os.Stat(storeTarget.databasePath); errors.Is(err, os.ErrNotExist) {
		return nil
	} else if err != nil {
		return err
	}
	store, found, err := readAuthProfileStore(ctx, storeTarget)
	if err != nil && strings.Contains(strings.ToLower(err.Error()), "no such table") {
		return nil
	}
	if err != nil || !found {
		return err
	}
	changed := false
	for profileID, profile := range store.Profiles {
		profileProvider := strings.TrimSpace(strings.ToLower(stringValue(profile["provider"])))
		if profileProvider == provider || strings.HasPrefix(strings.ToLower(profileID), provider+":") {
			delete(store.Profiles, profileID)
			changed = true
		}
	}
	if !changed {
		return nil
	}
	return writeAuthProfileStoreValue(ctx, storeTarget, store)
}
