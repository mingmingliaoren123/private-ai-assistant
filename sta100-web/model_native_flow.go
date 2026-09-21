package main

import (
	"context"
	"net/http"
	"strings"
	"time"

	"openclaw-orchestrator/orchestrator"
)

type modelMutationRequest struct {
	Model                    string   `json:"model"`
	DefaultModel             string   `json:"defaultModel"`
	Provider                 string   `json:"provider"`
	APIKey                   string   `json:"apiKey"`
	EndpointMode             string   `json:"endpointMode"`
	SelectedModels           []string `json:"selectedModels"`
	ClearProviderCredentials bool     `json:"clearProviderCredentials"`
}

func (a *businessAPI) testModelConfigurationNative(w http.ResponseWriter, r *http.Request) {
	started := time.Now()
	var request modelMutationRequest
	if err := decodeJSONBody(w, r, &request); err != nil {
		return
	}
	normalizeModelMutationRequest(&request)
	response := map[string]any{
		"ok": false, "gatewayOK": false, "configurationOK": false, "generationOK": false,
		"testedAt": timeNowUTC(),
	}
	finish := func(stage, message string) {
		response["stage"] = stage
		response["message"] = message
		response["durationMs"] = time.Since(started).Milliseconds()
		writeJSON(w, http.StatusOK, response)
	}
	if request.Model == "" {
		finish("configuration", "模型 ID 格式无效")
		return
	}
	modelProvider, _, found := strings.Cut(request.Model, "/")
	if !found {
		finish("configuration", "模型 ID 格式无效")
		return
	}
	if request.Provider == "" {
		request.Provider = strings.ToLower(modelProvider)
	}
	if modelProvider != request.Provider {
		finish("configuration", "模型与 API Key 提供商不一致，请重新选择")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), modelOperationTimeout)
	defer cancel()
	modelsBefore := a.openClaw.service.ModelSnapshot()
	if request.APIKey == "" {
		request.APIKey, _ = a.openClaw.service.LoadAPIKey(ctx, request.Provider)
	}
	if request.APIKey == "" {
		finish("credential", "首次配置该提供商需要输入 API Key 或 Token")
		return
	}

	mode, baseURL, applyBaseURL, err := resolveModelProviderEndpoint(request.Provider, request.EndpointMode, request.APIKey)
	if err != nil {
		message := modelTestFailureMessage(err, "模型接入区域配置失败")
		a.saveModelTestState(r.Context(), request.Model, false, message)
		finish("endpoint", message)
		return
	}
	request.EndpointMode = mode
	response["endpointMode"] = mode
	response["providerBaseUrl"] = baseURL

	providerURLs := make(map[string]string, len(modelsBefore.ProviderBaseURLs)+1)
	for provider, value := range modelsBefore.ProviderBaseURLs {
		providerURLs[provider] = value
	}
	if applyBaseURL {
		providerURLs[request.Provider] = baseURL
	}
	probeEndpoint, probeErr := probeModelProvider(ctx, request.Model, request.APIKey, request.EndpointMode, providerURLs)
	if probeErr != nil {
		message := modelTestFailureMessage(probeErr, "模型 API Key 或模型权限真实调用验证失败")
		a.saveModelTestState(r.Context(), request.Model, false, message)
		finish("provider", message)
		return
	}

	pluginChanged, err := a.openClaw.service.EnsureProviderPluginState(ctx, request.Provider)
	if err != nil {
		message := modelTestFailureMessage(err, "OpenClaw 提供商插件准备失败")
		a.saveModelTestState(r.Context(), request.Model, false, message)
		finish("provider-plugin", message)
		return
	}
	if pluginChanged {
		if err := a.restartGatewayForProviderPlugin(ctx); err != nil {
			message := modelTestFailureMessage(err, "OpenClaw 提供商插件已安装，但网关准备失败")
			a.saveModelTestState(r.Context(), request.Model, false, message)
			finish("provider-plugin", message)
			return
		}
		response["gatewayRestarted"] = true
	}

	selectionDefault := strings.TrimSpace(request.DefaultModel)
	if selectionDefault == "" {
		selectionDefault = a.testedConfiguredDefaultModel(r.Context(), modelsBefore)
	}
	selectedModels := normalizedSelectedModels(selectionDefault, append(request.SelectedModels, request.Model))
	if selectionDefault == "" {
		selectionDefault = request.Model
	}
	selectedModels = normalizedSelectedModels(selectionDefault, selectedModels)
	if err := a.openClaw.service.ApplyModelConfigMutation(ctx, orchestrator.ModelConfigMutation{
		Provider:           request.Provider,
		APIKey:             request.APIKey,
		APIKeyProvided:     true,
		DefaultModel:       selectionDefault,
		SelectedModels:     selectedModels,
		BaseURL:            baseURL,
		BaseURLProvided:    applyBaseURL,
		ConfigureWebSearch: true,
	}); err != nil {
		message := modelTestFailureMessage(err, "模型已通过真实调用测试，但写入 OpenClaw 配置失败")
		finish("configuration", message)
		return
	}

	response["configurationOK"] = true
	response["model"] = request.Model
	response["generationOK"] = true
	syncStatus := a.openClaw.service.BeginConfiguredModelSync(request.Model)
	response["gatewayOK"] = syncStatus.State == "ready"
	response["gatewayReloaded"] = syncStatus.State == "ready" && !pluginChanged
	response["gatewaySyncState"] = syncStatus.State
	if syncStatus.Error != "" {
		response["gatewaySyncError"] = syncStatus.Error
	}
	response["providerProbe"] = probeEndpoint
	response["defaultModel"] = selectionDefault
	response["selectedModels"] = selectedModels
	response["ok"] = true
	response["stage"] = "complete"
	response["message"] = modelRealProbeSuccessMessage
	response["durationMs"] = time.Since(started).Milliseconds()
	a.store.audit(r.Context(), "test", "setting", "model", requestOperator(r), map[string]any{"model": request.Model, "ok": true, "durationMs": response["durationMs"]})
	a.saveModelTestState(r.Context(), request.Model, true, modelRealProbeSuccessMessage)
	writeJSON(w, http.StatusOK, response)
}

func normalizeModelMutationRequest(request *modelMutationRequest) {
	request.Model = strings.TrimSpace(request.Model)
	request.DefaultModel = strings.TrimSpace(request.DefaultModel)
	request.Provider = strings.TrimSpace(strings.ToLower(request.Provider))
	request.APIKey = strings.TrimSpace(request.APIKey)
	request.EndpointMode = normalizeModelEndpointMode(request.EndpointMode)
}

func (a *businessAPI) restartGatewayForProviderPlugin(ctx context.Context) error {
	if err := a.openClaw.service.RestartGatewayForConfig(ctx); err != nil {
		return err
	}
	return a.openClaw.service.WaitForGatewayRPC(ctx)
}

func (a *businessAPI) saveModelConfigurationNative(w http.ResponseWriter, r *http.Request) {
	var request modelMutationRequest
	if err := decodeJSONBody(w, r, &request); err != nil {
		return
	}
	normalizeModelMutationRequest(&request)
	deletingModel := request.Model == "" && request.SelectedModels != nil
	if request.Model != "" {
		modelProvider, _, found := strings.Cut(request.Model, "/")
		if !found {
			writeAPIError(w, http.StatusBadRequest, "INVALID_MODEL", "模型 ID 格式无效")
			return
		}
		if request.Provider == "" {
			request.Provider = strings.ToLower(modelProvider)
		}
		if modelProvider != request.Provider {
			writeAPIError(w, http.StatusBadRequest, "MODEL_PROVIDER_MISMATCH", "模型与 API Key 提供商不一致")
			return
		}
	}
	ctx, cancel := context.WithTimeout(r.Context(), modelOperationTimeout)
	defer cancel()
	pluginChanged := false
	if request.Provider != "" && !deletingModel {
		changed, err := a.openClaw.service.EnsureProviderPluginState(ctx, request.Provider)
		if err != nil {
			writeOpenClawError(w, err)
			return
		}
		pluginChanged = changed
		if changed {
			if err := a.restartGatewayForProviderPlugin(ctx); err != nil {
				writeOpenClawError(w, err)
				return
			}
		}
	}
	effectiveAPIKey := request.APIKey
	if effectiveAPIKey == "" && request.Provider != "" && !deletingModel {
		effectiveAPIKey, _ = a.openClaw.service.LoadAPIKey(ctx, request.Provider)
	}
	endpointMode, providerBaseURL, endpointApply := request.EndpointMode, "", false
	if !deletingModel {
		var err error
		endpointMode, providerBaseURL, endpointApply, err = resolveModelProviderEndpoint(request.Provider, request.EndpointMode, effectiveAPIKey)
		if err != nil {
			writeOpenClawError(w, err)
			return
		}
	}
	models := a.openClaw.service.ModelSnapshot()
	explicitlyClearing := request.Model == "" && request.DefaultModel == "" && request.SelectedModels != nil && len(request.SelectedModels) == 0
	selectionDefault := request.DefaultModel
	if selectionDefault == "" && !explicitlyClearing {
		selectionDefault = a.testedConfiguredDefaultModel(r.Context(), models)
	}
	selectedModels := normalizedSelectedModels(selectionDefault, append(request.SelectedModels, request.Model))
	if len(selectedModels) == 0 {
		selectionDefault = ""
	}
	mutation := orchestrator.ModelConfigMutation{
		Provider:                 request.Provider,
		APIKey:                   request.APIKey,
		APIKeyProvided:           request.APIKey != "",
		ClearProviderCredentials: request.ClearProviderCredentials,
		BaseURL:                  providerBaseURL,
		BaseURLProvided:          endpointApply,
		DefaultModel:             selectionDefault,
		SelectedModels:           selectedModels,
		ConfigureWebSearch:       request.APIKey != "",
	}
	if err := a.openClaw.service.ApplyModelConfigMutation(ctx, mutation); err != nil {
		writeOpenClawError(w, err)
		return
	}
	if explicitlyClearing {
		a.clearModelTestStates(r.Context())
	} else {
		a.reconcileModelTestStates(r.Context(), selectedModels, request.Model)
	}
	syncStatus := a.openClaw.service.BeginConfiguredModelSync("")
	a.store.audit(r.Context(), "update", "setting", "model", requestOperator(r), map[string]any{"model": request.Model, "provider": request.Provider, "apiKeyUpdated": request.APIKey != ""})
	writeJSON(w, http.StatusOK, map[string]any{
		"saved": true, "apiKeySaved": request.APIKey != "", "modelSet": len(selectedModels) > 0,
		"modelCount": len(selectedModels), "model": request.Model, "defaultModel": selectionDefault,
		"provider": request.Provider, "endpointMode": endpointMode, "providerBaseUrl": providerBaseURL,
		"gatewayRestarted": pluginChanged, "gatewayReloaded": syncStatus.State == "ready" && !pluginChanged,
		"gatewaySyncState": syncStatus.State, "gatewaySyncError": syncStatus.Error,
		"message": "配置已保存。连通性和模型权限请点击“测试连通性”单独验证。",
	})
}
