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
	switch {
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
		if strings.HasPrefix(strings.TrimSpace(apiKey), "sk-cp-") {
			return "domestic", "https://api.minimaxi.com/anthropic", true, nil
		}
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
		case "anthropic":
			if err := probeAnthropicModel(ctx, request, baseURL); err != nil {
				lastErr = err
				continue
			}
		case "minimax-anthropic":
			if err := probeMiniMaxAnthropicModel(ctx, request, baseURL); err != nil {
				lastErr = err
				continue
			}
		case "cohere":
			if err := probeCohereModel(ctx, request, baseURL); err != nil {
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

func modelProbeTarget(provider, modelName, apiKey, endpointMode string, providerBaseURLs map[string]string) (modelProbeRequest, error) {
	request := modelProbeRequest{provider: provider, model: modelName, apiKey: apiKey, kind: "openai"}
	request.model = orchestrator.ModelRequestID(provider + "/" + modelName)
	if baseURL := strings.TrimSpace(providerBaseURLs[provider]); baseURL != "" {
		if provider == "minimax" {
			request.kind = "minimax-anthropic"
			baseURL = normalizeMinimaxAnthropicBaseURL(baseURL)
		}
		request.baseURLs = []string{strings.TrimRight(baseURL, "/")}
		return request, nil
	}
	switch provider {
	case "deepseek":
		request.baseURLs = []string{"https://api.deepseek.com", "https://api.deepseek.com/v1"}
	case "minimax":
		request.kind = "minimax-anthropic"
		request.baseURLs = minimaxProbeBaseURLs(apiKey, endpointMode)
	case "mistral":
		request.baseURLs = []string{"https://api.mistral.ai/v1"}
	case "moonshot":
		request.baseURLs = []string{"https://api.moonshot.cn/v1"}
	case "novita":
		request.baseURLs = []string{"https://api.novita.ai/v3/openai"}
	case "nvidia":
		request.baseURLs = []string{"https://integrate.api.nvidia.com/v1"}
	case "together":
		request.baseURLs = []string{"https://api.together.xyz/v1"}
	case "volcengine", "volcengine-plan":
		request.baseURLs = []string{"https://ark.cn-beijing.volces.com/api/v3"}
	case "byteplus", "byteplus-plan":
		request.baseURLs = []string{"https://ark.ap-southeast.bytepluses.com/api/v3"}
	case "anthropic":
		request.kind = "anthropic"
		request.baseURLs = []string{"https://api.anthropic.com"}
	case "cohere":
		request.kind = "cohere"
		request.baseURLs = []string{"https://api.cohere.com"}
	case "cerebras", "chutes", "deepinfra", "fireworks", "gmi", "groq", "kilocode", "qianfan", "qwen-oauth", "stepfun", "stepfun-plan", "tencent-tokenhub", "venice", "zai":
		baseURL, _, _ := orchestrator.ModelProviderEndpoint(provider)
		request.baseURLs = []string{strings.TrimRight(baseURL, "/")}
	default:
		return request, fmt.Errorf("probe unsupported provider %s: 尚未接入真实探测", provider)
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
		"max_tokens": 1,
		"stream":     false,
	}
	data, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	return postModelProbe(ctx, baseURL, "/chat/completions", data, map[string]string{
		"Authorization": "Bearer " + request.apiKey,
	})
}

func probeAnthropicModel(ctx context.Context, request modelProbeRequest, baseURL string) error {
	payload := map[string]any{
		"model":      request.model,
		"max_tokens": 1,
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
	payload := map[string]any{
		"model":      request.model,
		"max_tokens": 1,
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

func probeCohereModel(ctx context.Context, request modelProbeRequest, baseURL string) error {
	payload := map[string]any{
		"model":      request.model,
		"messages":   []map[string]string{{"role": "user", "content": "ping"}},
		"max_tokens": 1,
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
	// ARM devices can spend several seconds in DNS/TLS setup after another
	// model has just been saved. Keep provider failures bounded, but allow one
	// retry for transport/5xx/transient rate-limit responses.
	const probeTimeout = 30 * time.Second
	client := &http.Client{Timeout: probeTimeout}
	baseURL = strings.TrimRight(strings.TrimSpace(baseURL), "/")
	if baseURL == "" {
		return fmt.Errorf("probe endpoint is empty")
	}
	if strings.HasSuffix(baseURL, "/chat/completions") || strings.HasSuffix(baseURL, "/v1/messages") || strings.HasSuffix(baseURL, "/v2/chat") {
		path = ""
	}
	var lastErr error
	for attempt := 0; attempt < 2; attempt++ {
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
			if ctx.Err() != nil || attempt == 1 {
				return err
			}
			continue
		}
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 64<<10))
		resp.Body.Close()
		if resp.StatusCode < http.StatusBadRequest {
			return nil
		}
		lastErr = fmt.Errorf("provider probe failed via %s: %s: %s", baseURL, resp.Status, strings.TrimSpace(string(body)))
		if resp.StatusCode < 500 && resp.StatusCode != http.StatusRequestTimeout && resp.StatusCode != http.StatusTooManyRequests {
			return lastErr
		}
	}
	return lastErr
}

func (a *businessAPI) systemRouter(w http.ResponseWriter, r *http.Request, parts []string) {
	if len(parts) == 1 && parts[0] == "health" {
		a.systemHealth(w, r)
		return
	}
	if len(parts) >= 2 && parts[0] == "upgrade" {
		if parts[1] == "history" {
			if !allowMethod(w, r, http.MethodGet) {
				return
			}
			writeJSON(w, http.StatusOK, map[string]any{"items": []any{}, "total": 0})
			return
		}
		if !allowMutation(w, r, http.MethodPost) {
			return
		}
		writeTODO(w, "TODO_UPGRADE_PACKAGE_SPEC", "离线升级接口已保留，需提供升级包清单、签名、兼容和回滚规范", []string{"manifest 格式", "签名算法", "兼容版本", "迁移脚本", "回滚验收"})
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
			"name":        "sta100-web",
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
