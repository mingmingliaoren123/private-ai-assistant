package main

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"time"

	"openclaw-orchestrator/orchestrator"
)

func (a *businessAPI) settingsModelRouter(w http.ResponseWriter, r *http.Request, parts []string) {
	if len(parts) == 1 && parts[0] == "test" {
		if !allowMutation(w, r, http.MethodPost) {
			return
		}
		a.testModelConfigurationNative(w, r)
		return
	}
	if r.Method == http.MethodGet {
		models := a.openClaw.service.ModelSnapshot()
		a.decorateModelTestStates(r.Context(), &models)
		writeJSON(w, http.StatusOK, models)
		return
	}
	if !allowMutation(w, r, http.MethodPatch) {
		return
	}
	a.saveModelConfigurationNative(w, r)
}

// testedConfiguredDefaultModel returns the current usable default, followed
// by any previously verified configured model. It never treats a saved but
// failed model as a default candidate.
func (a *businessAPI) testedConfiguredDefaultModel(ctx context.Context, models orchestrator.Models) string {
	for _, model := range []string{models.ResolvedDefault, models.DefaultModel} {
		if model != "" && a.modelPreviouslyTestedOK(ctx, model) {
			return model
		}
	}
	for _, model := range models.ConfiguredModels {
		if model.Key != "" && a.modelPreviouslyTestedOK(ctx, model.Key) {
			return model.Key
		}
	}
	return ""
}

type modelTestState struct {
	OK           bool   `json:"ok"`
	Message      string `json:"message"`
	TestedAt     string `json:"testedAt"`
	GenerationOK bool   `json:"generationOK,omitempty"`
	Stage        string `json:"stage,omitempty"`
}

const (
	modelRealProbeSuccessMessage   = "真实模型调用验证通过"
	legacyModelProbeUnsavedMessage = "真实模型调用验证通过；尚未保存模型配置"
)

func (a *businessAPI) modelTestStates(ctx context.Context) map[string]modelTestState {
	states := map[string]modelTestState{}
	_ = a.store.getSetting(ctx, "model_test_states", &states)
	return states
}

func (a *businessAPI) saveModelTestState(ctx context.Context, model string, ok bool, message string) {
	model = strings.TrimSpace(model)
	if model == "" {
		return
	}
	states := map[string]modelTestState{}
	_ = a.store.updateSetting(ctx, "model_test_states", &states, func() error {
		states[model] = modelTestState{OK: ok, Message: message, TestedAt: timeNowUTC(), GenerationOK: ok && strings.Contains(message, "真实模型调用验证"), Stage: map[bool]string{true: "complete", false: "failed"}[ok]}
		return nil
	})
}

func (a *businessAPI) clearModelTestStates(ctx context.Context) {
	states := map[string]modelTestState{}
	_ = a.store.updateSetting(ctx, "model_test_states", &states, func() error {
		clear(states)
		return nil
	})
}

func (a *businessAPI) reconcileModelTestStates(ctx context.Context, selectedModels []string, invalidateModel string) {
	selected := make(map[string]bool, len(selectedModels))
	for _, model := range selectedModels {
		if model = strings.TrimSpace(model); model != "" {
			selected[model] = true
		}
	}
	invalidateModel = strings.TrimSpace(invalidateModel)
	states := map[string]modelTestState{}
	_ = a.store.updateSetting(ctx, "model_test_states", &states, func() error {
		for model := range states {
			if !selected[model] || model == invalidateModel {
				delete(states, model)
			}
		}
		return nil
	})
}

func (a *businessAPI) decorateModelTestStates(ctx context.Context, models *orchestrator.Models) {
	states := a.modelTestStates(ctx)
	for index := range models.Models {
		if state, ok := states[models.Models[index].Key]; ok {
			passed := modelTestStatePassed(state)
			models.Models[index].LastTestStatus = map[bool]string{true: "passed", false: "failed"}[passed]
			models.Models[index].LastTestMessage = modelTestStateMessage(state)
			models.Models[index].LastTestAt = state.TestedAt
		}
	}
	for index := range models.CatalogModels {
		if state, ok := states[models.CatalogModels[index].Key]; ok {
			passed := modelTestStatePassed(state)
			models.CatalogModels[index].LastTestStatus = map[bool]string{true: "passed", false: "failed"}[passed]
			models.CatalogModels[index].LastTestMessage = modelTestStateMessage(state)
			models.CatalogModels[index].LastTestAt = state.TestedAt
		}
	}
	for index := range models.ConfiguredModels {
		if state, ok := states[models.ConfiguredModels[index].Key]; ok {
			passed := modelTestStatePassed(state)
			models.ConfiguredModels[index].LastTestStatus = map[bool]string{true: "passed", false: "failed"}[passed]
			models.ConfiguredModels[index].LastTestMessage = modelTestStateMessage(state)
			models.ConfiguredModels[index].LastTestAt = state.TestedAt
		}
	}
}

func (a *businessAPI) modelPreviouslyTestedOK(ctx context.Context, model string) bool {
	state, ok := a.modelTestStates(ctx)[strings.TrimSpace(model)]
	return ok && modelTestStatePassed(state)
}

func modelTestStatePassed(state modelTestState) bool {
	return state.OK && (state.GenerationOK || strings.Contains(state.Message, "真实模型调用验证"))
}

func modelTestStateMessage(state modelTestState) string {
	if state.OK && !modelTestStatePassed(state) {
		return "历史测试只完成配置检查，未完成真实模型调用验证，请重新测试连通性"
	}
	// Older builds mixed persistence state into the connectivity result. A
	// model may have been saved immediately after that probe, leaving an
	// incorrect permanent "not saved" label in the model list.
	if state.OK && strings.TrimSpace(state.Message) == legacyModelProbeUnsavedMessage {
		return modelRealProbeSuccessMessage
	}
	return state.Message
}

func modelTestFailureMessage(err error, fallback string) string {
	if errors.Is(err, context.DeadlineExceeded) {
		return "真实模型调用超时，请检查网络、提供商服务或模型响应状态"
	}
	detail := strings.ToLower(err.Error())
	var probe *modelProbeHTTPError
	if errors.As(err, &probe) && probe.providerCode == "credit_balance_exhausted" {
		return "OpenAI API 余额不足，请前往 OpenAI 平台的 Billing 页面充值后重试"
	}
	switch {
	case err.Error() == miniMaxM4IncompleteMessage:
		return err.Error()
	case strings.Contains(detail, "credit balance is too low to access the anthropic api"):
		return "Anthropic 账户余额不足，请前往 Anthropic 控制台的 Plans & Billing 充值后重试"
	case modelProbeModelUnavailable(err):
		return "所选模型在当前接入区域已不可用，请选择其他模型后重试"
	case detail == "模型提供商返回了无效的模型响应，请检查服务入口或代理",
		detail == "模型提供商未返回有效的模型调用结果，请检查模型和服务入口":
		return err.Error()
	case strings.Contains(detail, "api key is required"), strings.Contains(detail, "missing api key"), strings.Contains(detail, "api key 为空"):
		return "该模型提供商没有可用 API Key，请先输入 API Key 后再测试"
	case strings.Contains(detail, "probe unsupported"), strings.Contains(detail, "尚未接入真实探测"):
		return "当前模型提供商尚未接入真实调用探测，不能标记为可用"
	case strings.Contains(detail, "insufficient balance"), strings.Contains(detail, "insufficient_balance"), strings.Contains(detail, "余额不足"), strings.Contains(detail, "quota exceeded"):
		return "模型提供商账户余额或额度不足，请充值或更换有额度的凭据"
	case strings.Contains(detail, "unauthorized"), strings.Contains(detail, "invalid api key"), strings.Contains(detail, "invalid_api_key"), strings.Contains(detail, "authentication"), strings.Contains(detail, "鉴权"):
		return "模型提供商鉴权失败，请重新检查并更新 API Key"
	case strings.Contains(detail, "rate limit"), strings.Contains(detail, "rate_limit"), strings.Contains(detail, "too many requests"), strings.Contains(detail, "限流"):
		return "模型提供商当前触发限流，请稍后重试或检查账户并发限制"
	case strings.Contains(detail, "selected model was not found"), strings.Contains(detail, "model was not found"), strings.Contains(detail, "model not found"), strings.Contains(detail, "model_not_found"), strings.Contains(detail, "no access to model"), strings.Contains(detail, "permission"):
		return "当前凭据无权使用所选模型，或模型 ID 已失效"
	case strings.Contains(detail, "network"), strings.Contains(detail, "connection"), strings.Contains(detail, "econn"), strings.Contains(detail, "dns"):
		return "无法连接模型提供商，请检查设备网络、DNS 和联网策略"
	}
	return fallback
}

func normalizedSelectedModels(defaultModel string, selected []string) []string {
	seen := map[string]bool{}
	result := make([]string, 0, len(selected)+1)
	add := func(model string) {
		model = strings.TrimSpace(model)
		if model == "" || seen[model] {
			return
		}
		seen[model] = true
		result = append(result, model)
	}
	add(defaultModel)
	for _, model := range selected {
		add(model)
	}
	return result
}

func normalizeModelEndpointMode(value string) string {
	switch strings.ToLower(strings.TrimSpace(value)) {
	case "domestic", "cn", "china", "mainland", "国内":
		return "domestic"
	case "international", "global", "overseas", "国外", "国际":
		return "international"
	default:
		return "auto"
	}
}

func resolveModelProviderEndpoint(provider, endpointMode, apiKey string) (string, string, bool, error) {
	provider = strings.ToLower(strings.TrimSpace(provider))
	mode := normalizeModelEndpointMode(endpointMode)
	if provider != "minimax" {
		return mode, "", false, nil
	}
	switch mode {
	case "domestic":
		return mode, "https://api.minimaxi.com/anthropic", true, nil
	case "international":
		return mode, "https://api.minimax.io/anthropic", true, nil
	default:
		// Key prefixes do not prove which region issued a credential. Auto
		// remains auto until a real probe identifies a working endpoint.
		return "auto", "", false, nil
	}
}

type modelProbeRequest struct {
	provider string
	model    string
	apiKey   string
	baseURLs []string
	kind     string
}

func probeModelProvider(ctx context.Context, modelID, apiKey, endpointMode string, providerBaseURLs map[string]string) (string, error) {
	provider, modelName, found := strings.Cut(strings.TrimSpace(modelID), "/")
	if !found || strings.TrimSpace(modelName) == "" {
		return "", orchestrator.ErrInvalidModel
	}
	provider = strings.ToLower(strings.TrimSpace(provider))
	apiKey = strings.TrimSpace(apiKey)
	if apiKey == "" {
		return "", fmt.Errorf("api key is required for %s", provider)
	}
	request, err := modelProbeTarget(provider, modelName, apiKey, endpointMode, providerBaseURLs)
	if err != nil {
		return "", err
	}
	var lastErr error
	for _, baseURL := range request.baseURLs {
		switch request.kind {
		case "openai":
			if err := probeOpenAICompatibleModel(ctx, request, baseURL); err != nil {
				lastErr = err
				continue
			}
		case "openai-responses":
			if err := probeOpenAIResponsesModel(ctx, request, baseURL); err != nil {
				lastErr = err
				continue
			}
		case "anthropic":
			if err := probeAnthropicModel(ctx, request, baseURL); err != nil {
				lastErr = err
				continue
			}
		case "minimax-anthropic":
			if err := probeMiniMaxAnthropicModel(ctx, request, baseURL); err != nil {
				if lastErr == nil || !modelProbeAuthenticationFailure(err) || modelProbeAuthenticationFailure(lastErr) {
					lastErr = err
				}
				continue
			}
		case "cohere":
			if err := probeCohereModel(ctx, request, baseURL); err != nil {
				lastErr = err
				continue
			}
		case "ollama":
			if err := probeOllamaModel(ctx, request, baseURL); err != nil {
				lastErr = err
				continue
			}
		case "google-generative-ai":
			if err := probeGoogleModel(ctx, request, baseURL); err != nil {
				lastErr = err
				continue
			}
		default:
			return "", fmt.Errorf("probe unsupported provider %s", provider)
		}
		return baseURL, nil
	}
	if lastErr != nil {
		return "", lastErr
	}
	return "", fmt.Errorf("probe unsupported provider %s: 尚未接入真实探测", provider)
}

func modelProviderHasOAuth(models orchestrator.Models, provider string) bool {
	provider = strings.TrimSpace(strings.ToLower(provider))
	if provider == "" {
		return false
	}
	for _, status := range models.Providers {
		if strings.EqualFold(strings.TrimSpace(status.Provider), provider) && status.CredentialTypes.OAuth > 0 {
			return true
		}
	}
	return false
}

func modelProbeTarget(provider, modelName, apiKey, endpointMode string, providerBaseURLs map[string]string) (modelProbeRequest, error) {
	request := modelProbeRequest{provider: provider, model: modelName, apiKey: apiKey, kind: "openai"}
	request.model = orchestrator.ModelRequestID(provider + "/" + modelName)
	baseURL, api, supported := orchestrator.ModelProviderEndpoint(provider)
	if provider == "cohere" {
		baseURL, api, supported = "https://api.cohere.com", "cohere", true
	}
	// Preserve the existing OpenAI-compatible custom endpoint path. Fixed
	// providers use their declared transport; unknown saved providers retain
	// the same compatibility behavior they had before this change.
	if !supported && strings.TrimSpace(providerBaseURLs[provider]) != "" {
		supported = true
	}
	if !supported {
		return request, fmt.Errorf("probe unsupported provider %s", provider)
	}
	// Determine the transport before applying an operator-owned endpoint.
	// Saving a URL must never turn Anthropic or Ollama into OpenAI Chat.
	switch api {
	case "anthropic-messages":
		request.kind = "anthropic"
		if provider == "minimax" {
			request.kind = "minimax-anthropic"
		}
	case "openai-responses", "ollama", "cohere", "google-generative-ai":
		request.kind = api
	}
	if baseURL := strings.TrimSpace(providerBaseURLs[provider]); baseURL != "" {
		if provider == "minimax" {
			baseURL = normalizeMinimaxAnthropicBaseURL(baseURL)
			// Preserve operator-owned gateways. Official regional endpoints
			// must not suppress Auto's fallback or override an explicit region.
			if baseURL == "https://api.minimaxi.com/anthropic" || baseURL == "https://api.minimax.io/anthropic" {
				request.baseURLs = minimaxProbeBaseURLs(apiKey, endpointMode)
				return request, nil
			}
		}
		request.baseURLs = []string{strings.TrimRight(baseURL, "/")}
		return request, nil
	}
	request.baseURLs = []string{strings.TrimRight(baseURL, "/")}
	if provider == "minimax" {
		request.baseURLs = minimaxProbeBaseURLs(apiKey, endpointMode)
	}
	return request, nil
}

func minimaxProbeBaseURLs(apiKey, endpointMode string) []string {
	hosts := []string{"https://api.minimax.io/anthropic", "https://api.minimaxi.com/anthropic"}
	switch normalizeModelEndpointMode(endpointMode) {
	case "domestic":
		hosts = []string{"https://api.minimaxi.com/anthropic"}
	case "international":
		hosts = []string{"https://api.minimax.io/anthropic"}
	default:
		if strings.HasPrefix(strings.TrimSpace(apiKey), "sk-cp-") {
			hosts = []string{"https://api.minimaxi.com/anthropic", "https://api.minimax.io/anthropic"}
		}
	}
	return hosts
}

func normalizeMinimaxAnthropicBaseURL(baseURL string) string {
	baseURL = strings.TrimRight(strings.TrimSpace(baseURL), "/")
	if baseURL == "" {
		return baseURL
	}
	if strings.HasSuffix(baseURL, "/v1") {
		baseURL = strings.TrimSuffix(baseURL, "/v1")
	}
	if strings.HasSuffix(baseURL, "/anthropic") {
		return baseURL
	}
	return baseURL + "/anthropic"
}

func probeOpenAICompatibleModel(ctx context.Context, request modelProbeRequest, baseURL string) error {
	payload := map[string]any{
		"model":      request.model,
		"messages":   []map[string]string{{"role": "user", "content": "ping"}},
		"max_tokens": 32,
		"stream":     false,
	}
	if field := orchestrator.ModelProbeTokenField(request.provider + "/" + request.model); field != "max_tokens" {
		delete(payload, "max_tokens")
		payload[field] = 32
	}
	data, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	return postModelProbe(ctx, baseURL, "/chat/completions", data, map[string]string{
		"Authorization": "Bearer " + request.apiKey,
	})
}

func probeOpenAIResponsesModel(ctx context.Context, request modelProbeRequest, baseURL string) error {
	payload := map[string]any{
		"model":             request.model,
		"input":             "ping",
		"max_output_tokens": 32,
	}
	data, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	return postModelProbe(ctx, baseURL, "/responses", data, map[string]string{
		"Authorization": "Bearer " + request.apiKey,
	})
}

func probeAnthropicModel(ctx context.Context, request modelProbeRequest, baseURL string) error {
	payload := map[string]any{
		"model":      request.model,
		"max_tokens": 32,
		"messages":   []map[string]string{{"role": "user", "content": "ping"}},
	}
	data, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	return postModelProbe(ctx, baseURL, "/v1/messages", data, map[string]string{
		"x-api-key":         request.apiKey,
		"anthropic-version": "2023-06-01",
	})
}

func probeMiniMaxAnthropicModel(ctx context.Context, request modelProbeRequest, baseURL string) error {
	if request.model == "MiniMax-M4" {
		return probeMiniMaxM4Model(ctx, request, baseURL)
	}
	payload := map[string]any{
		"model":      request.model,
		"max_tokens": 32,
		"messages":   []map[string]string{{"role": "user", "content": "ping"}},
	}
	data, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	return postModelProbe(ctx, baseURL, "/v1/messages", data, map[string]string{
		"X-Api-Key":         request.apiKey,
		"anthropic-version": "2023-06-01",
	})
}

// Keep enough structure to diagnose provider failures without logging keys,
// request headers or arbitrary upstream response bodies.
type modelProbeHTTPError struct {
	endpoint     string
	status       int
	providerCode string
	providerType string
	detail       string
}

func (e *modelProbeHTTPError) Error() string {
	return fmt.Sprintf("provider probe failed via %s: %d %s: %s", e.endpoint, e.status, http.StatusText(e.status), e.detail)
}

var modelProbeCodePattern = regexp.MustCompile(`\(([0-9]{1,8})\)\s*$`)
var modelProbeTypePattern = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,64}$`)

func newModelProbeHTTPError(endpoint string, status int, body []byte, apiKey string) *modelProbeHTTPError {
	detail := strings.TrimSpace(string(body))
	if apiKey != "" {
		detail = strings.ReplaceAll(detail, apiKey, "[REDACTED]")
	}
	err := &modelProbeHTTPError{endpoint: endpoint, status: status, detail: detail}
	var value struct {
		Error struct {
			Type    string          `json:"type"`
			Message string          `json:"message"`
			Code    json.RawMessage `json:"code"`
		} `json:"error"`
		Base struct {
			Code int `json:"status_code"`
		} `json:"base_resp"`
	}
	if json.Unmarshal([]byte(detail), &value) == nil {
		if modelProbeTypePattern.MatchString(value.Error.Type) {
			err.providerType = value.Error.Type
		}
		if value.Base.Code != 0 {
			err.providerCode = fmt.Sprint(value.Base.Code)
		} else {
			var code string
			if json.Unmarshal(value.Error.Code, &code) == nil && modelProbeTypePattern.MatchString(code) {
				err.providerCode = code
			} else if match := modelProbeCodePattern.FindStringSubmatch(value.Error.Message); len(match) == 2 {
				err.providerCode = match[1]
			}
		}
	}
	return err
}

func modelProbeAuthenticationFailure(err error) bool {
	var probe *modelProbeHTTPError
	return errors.As(err, &probe) && (probe.status == http.StatusUnauthorized || probe.providerType == "authentication_error")
}

func modelProbeModelUnavailable(err error) bool {
	var probe *modelProbeHTTPError
	if errors.As(err, &probe) && probe.providerCode == "2069" {
		return true
	}
	return strings.Contains(strings.ToLower(err.Error()), "no longer available")
}

func probeCohereModel(ctx context.Context, request modelProbeRequest, baseURL string) error {
	payload := map[string]any{
		"model":      request.model,
		"messages":   []map[string]string{{"role": "user", "content": "ping"}},
		"max_tokens": 32,
	}
	data, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	return postModelProbe(ctx, baseURL, "/v2/chat", data, map[string]string{
		"Authorization": "Bearer " + request.apiKey,
	})
}

func postModelProbe(ctx context.Context, baseURL, path string, data []byte, headers map[string]string) error {
	return postModelProbeWithPolicy(ctx, baseURL, path, data, headers, 30*time.Second, 2, 64<<10, nil)
}

func postModelProbeWithPolicy(ctx context.Context, baseURL, path string, data []byte, headers map[string]string, timeout time.Duration, attempts int, responseLimit int64, validate func([]byte) error) error {
	// ARM devices can spend several seconds in DNS/TLS setup after another
	// model has just been saved. Keep provider failures bounded, but allow one
	// retry for transport/5xx/transient rate-limit responses.
	client := &http.Client{Timeout: timeout}
	baseURL = strings.TrimRight(strings.TrimSpace(baseURL), "/")
	if baseURL == "" {
		return fmt.Errorf("probe endpoint is empty")
	}
	responsePath := path
	if strings.HasSuffix(baseURL, "/chat/completions") || strings.HasSuffix(baseURL, "/responses") || strings.HasSuffix(baseURL, "/v1/messages") || strings.HasSuffix(baseURL, "/v2/chat") || strings.HasSuffix(baseURL, "/api/chat") {
		path = ""
	}
	var lastErr error
	for attempt := 0; attempt < attempts; attempt++ {
		if attempt > 0 {
			select {
			case <-ctx.Done():
				return ctx.Err()
			case <-time.After(350 * time.Millisecond):
			}
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, baseURL+path, bytes.NewReader(data))
		if err != nil {
			return err
		}
		req.Header.Set("Content-Type", "application/json")
		for key, value := range headers {
			req.Header.Set(key, value)
		}
		resp, err := client.Do(req)
		if err != nil {
			lastErr = err
			if ctx.Err() != nil || attempt == attempts-1 {
				return err
			}
			continue
		}
		body, readErr := io.ReadAll(io.LimitReader(resp.Body, responseLimit))
		resp.Body.Close()
		if readErr != nil {
			return fmt.Errorf("read model probe response: %w", readErr)
		}
		if resp.StatusCode >= 200 && resp.StatusCode < 300 {
			var validationErr error
			if validate != nil {
				validationErr = validate(body)
			} else {
				validationErr = validateModelProbeResponse(responsePath, body)
			}
			if validationErr != nil && headers["x-goog-api-key"] != "" {
				return fmt.Errorf("%s", strings.ReplaceAll(validationErr.Error(), headers["x-goog-api-key"], "[REDACTED]"))
			}
			return validationErr
		}
		credential := headers["X-Api-Key"]
		if credential == "" {
			credential = headers["x-goog-api-key"]
		}
		if credential == "" {
			credential = headers["x-api-key"]
		}
		if credential == "" {
			credential = strings.TrimPrefix(headers["Authorization"], "Bearer ")
		}
		lastErr = newModelProbeHTTPError(baseURL, resp.StatusCode, body, credential)
		if resp.StatusCode < 500 && resp.StatusCode != http.StatusRequestTimeout && resp.StatusCode != http.StatusTooManyRequests {
			return lastErr
		}
	}
	return lastErr
}

func probeOllamaModel(ctx context.Context, request modelProbeRequest, baseURL string) error {
	payload, err := json.Marshal(map[string]any{
		"model": request.model, "messages": []map[string]string{{"role": "user", "content": "ping"}},
		"stream": false, "options": map[string]int{"num_predict": 32},
	})
	if err != nil {
		return err
	}
	baseURL = strings.TrimRight(baseURL, "/")
	path := "/api/chat"
	if strings.HasSuffix(baseURL, "/api") {
		path = "/chat"
	}
	return postModelProbe(ctx, baseURL, path, payload, map[string]string{"Authorization": "Bearer " + request.apiKey})
}

// A successful HTTP exchange is not evidence of a model call. Accept the
// transport's native response, including a token-limited completion, but never
// a proxy page, an empty body, or a provider's JSON business error.
func validateModelProbeResponse(path string, body []byte) error {
	if strings.HasSuffix(path, ":generateContent") {
		return validateGoogleModelProbeResponse(body)
	}
	var value map[string]json.RawMessage
	if json.Unmarshal(body, &value) != nil || value == nil {
		return fmt.Errorf("模型提供商返回了无效的模型响应，请检查服务入口或代理")
	}
	if raw := value["error"]; len(raw) > 0 && string(raw) != "null" {
		return fmt.Errorf("provider probe failed: %s", strings.TrimSpace(string(raw)))
	}
	var baseResponse struct {
		Code    int    `json:"status_code"`
		Message string `json:"status_msg"`
	}
	if json.Unmarshal(value["base_resp"], &baseResponse) == nil && baseResponse.Code != 0 {
		return fmt.Errorf("provider probe failed: %d: %s", baseResponse.Code, baseResponse.Message)
	}
	valid := false
	switch path {
	case "/responses":
		var status string
		_ = json.Unmarshal(value["status"], &status)
		var output []json.RawMessage
		valid = (status == "completed" || status == "incomplete") && json.Unmarshal(value["output"], &output) == nil && output != nil
	case "/v1/messages":
		var kind string
		var content []json.RawMessage
		_ = json.Unmarshal(value["type"], &kind)
		valid = kind == "message" && json.Unmarshal(value["content"], &content) == nil && content != nil
	case "/api/chat", "/chat":
		var done bool
		var message struct {
			Role string `json:"role"`
		}
		_ = json.Unmarshal(value["done"], &done)
		valid = done && json.Unmarshal(value["message"], &message) == nil && message.Role == "assistant"
	case "/v2/chat":
		var message struct {
			Role string `json:"role"`
		}
		valid = json.Unmarshal(value["message"], &message) == nil && message.Role == "assistant"
	default:
		var choices []struct {
			Message      map[string]json.RawMessage `json:"message"`
			FinishReason *string                    `json:"finish_reason"`
		}
		if json.Unmarshal(value["choices"], &choices) == nil && len(choices) > 0 {
			message := choices[0].Message
			valid = len(message["content"]) > 0 || len(message["reasoning_content"]) > 0 || len(message["refusal"]) > 0 || len(message["tool_calls"]) > 0
			if reason := choices[0].FinishReason; reason != nil && *reason == "length" {
				valid = true
			}
		}
	}
	if !valid {
		return fmt.Errorf("模型提供商未返回有效的模型调用结果，请检查模型和服务入口")
	}
	return nil
}

func (a *businessAPI) systemRouter(w http.ResponseWriter, r *http.Request, parts []string) {
	if len(parts) == 1 && parts[0] == "health" {
		a.systemHealth(w, r)
		return
	}
	if len(parts) >= 2 && parts[0] == "upgrade" {
		a.upgradeRouter(w, r, parts[1:])
		return
	}
	writeAPIError(w, http.StatusNotFound, "API_NOT_FOUND", "系统接口不存在")
}

func (a *businessAPI) systemHealth(w http.ResponseWriter, r *http.Request) {
	if !allowMethod(w, r, http.MethodGet) {
		return
	}
	databaseOK := a.store.db.PingContext(r.Context()) == nil
	ctx, cancel := context.WithTimeout(r.Context(), 6*time.Second)
	defer cancel()
	openClawStatus, openClawErr := a.openClaw.service.Status(ctx)
	openClawOK := openClawErr == nil && openClawStatus.Available
	writeJSON(w, http.StatusOK, map[string]any{
		"status": map[bool]string{true: "ok", false: "degraded"}[databaseOK && openClawOK],
		"runtime": map[string]any{
			"os":        runtime.GOOS,
			"arch":      runtime.GOARCH,
			"archLabel": displayArchitecture(runtime.GOARCH),
		},
		"build": map[string]any{
			"version": appVersion,
			"time":    appBuildTime,
		},
		"service": map[string]any{
			"ok":          databaseOK,
			"name":        "a100-web",
			"database":    databaseOK,
			"checkedAt":   time.Now().Format(time.RFC3339),
			"description": "A100 local web service and SQLite configuration store",
		},
		"openclaw": map[string]any{
			"ok":     openClawOK,
			"status": openClawStatus,
			"error":  map[bool]string{true: "", false: firstNonEmptyString(fmt.Sprint(openClawErr), openClawStatus.Error)}[openClawErr == nil],
		},
	})
}

func displayArchitecture(arch string) string {
	switch arch {
	case "amd64", "386":
		return "AMD"
	case "arm64", "arm":
		return "ARM"
	default:
		return strings.ToUpper(arch)
	}
}

func (a *businessAPI) agentBackupsHandler(w http.ResponseWriter, r *http.Request) {
	if !allowMutation(w, r, http.MethodPost) {
		return
	}
	source := strings.TrimSpace(os.Getenv("OPENCLAW_STATE_DIR"))
	if source == "" {
		writeAPIError(w, http.StatusServiceUnavailable, "OPENCLAW_STATE_UNAVAILABLE", "未配置 OpenClaw 状态目录")
		return
	}
	source = filepath.Clean(source)
	if _, err := os.Stat(source); err != nil {
		writeAPIError(w, http.StatusServiceUnavailable, "OPENCLAW_STATE_UNAVAILABLE", "未找到 OpenClaw 状态目录")
		return
	}
	backupRoot := filepath.Join(filepath.Dir(source), "backups")
	if err := os.MkdirAll(backupRoot, 0700); err != nil {
		writeBusinessError(w, err)
		return
	}
	target := filepath.Join(backupRoot, "openclaw-state-"+time.Now().Format("20060102-150405")+".tar.gz")
	if err := createTarGZ(source, target); err != nil {
		writeAPIError(w, http.StatusInternalServerError, "AGENT_BACKUP_FAILED", "Agent 备份创建失败")
		return
	}
	info, _ := os.Stat(target)
	a.store.audit(r.Context(), "backup", "agent", "all", requestOperator(r), map[string]any{"path": target})
	writeJSON(w, http.StatusCreated, map[string]any{"path": target, "bytes": info.Size(), "createdAt": currentText(), "restoreSupported": false})
}

func createTarGZ(source, target string) error {
	output, err := os.OpenFile(target, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return err
	}
	defer output.Close()
	gzipWriter := gzip.NewWriter(output)
	defer gzipWriter.Close()
	tarWriter := tar.NewWriter(gzipWriter)
	defer tarWriter.Close()
	base := filepath.Dir(source)
	return filepath.Walk(source, func(path string, info os.FileInfo, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		header, err := tar.FileInfoHeader(info, "")
		if err != nil {
			return err
		}
		header.Name, err = filepath.Rel(base, path)
		if err != nil {
			return err
		}
		if err := tarWriter.WriteHeader(header); err != nil {
			return err
		}
		if !info.Mode().IsRegular() {
			return nil
		}
		file, err := os.Open(path)
		if err != nil {
			return err
		}
		defer file.Close()
		_, err = io.Copy(tarWriter, file)
		return err
	})
}

func (a *businessAPI) openClawErrorStatus(err error) int {
	if errors.Is(err, orchestrator.ErrUnavailable) {
		return http.StatusServiceUnavailable
	}
	return http.StatusBadGateway
}
