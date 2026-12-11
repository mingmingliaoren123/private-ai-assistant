package main

import (
	"bytes"
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"openclaw-orchestrator/orchestrator"
)

func TestDisplayArchitecture(t *testing.T) {
	tests := map[string]string{
		"amd64": "AMD",
		"386":   "AMD",
		"arm64": "ARM",
		"arm":   "ARM",
		"riscv": "RISCV",
	}
	for input, want := range tests {
		if got := displayArchitecture(input); got != want {
			t.Errorf("displayArchitecture(%q) = %q, want %q", input, got, want)
		}
	}
}

func TestWeComSaveTimeoutAllowsSlowARMStartup(t *testing.T) {
	if got, want := weComSaveTimeout, 300*time.Second; got != want {
		t.Fatalf("WeCom save timeout = %s, want %s", got, want)
	}
}

func TestDashboardEntryURLUsesOpenClaw68ChatRoute(t *testing.T) {
	if got, want := dashboardEntryURL("http://127.0.0.1:18789/"), "http://127.0.0.1:18789/chat?session=agent%3Amain%3Amain"; got != want {
		t.Fatalf("dashboard entry = %q, want %q", got, want)
	}
}

func TestModelTestStateMessageNormalizesLegacyUnsavedSuccess(t *testing.T) {
	state := modelTestState{
		OK:           true,
		GenerationOK: true,
		Message:      legacyModelProbeUnsavedMessage,
	}
	if got := modelTestStateMessage(state); got != modelRealProbeSuccessMessage {
		t.Fatalf("model test message = %q, want %q", got, modelRealProbeSuccessMessage)
	}
}

func TestShouldPromoteTestedModelAsFirstDefault(t *testing.T) {
	configured := []orchestrator.Model{{Key: "openai/gpt-4.1"}}
	tests := []struct {
		name   string
		models orchestrator.Models
		model  string
		want   bool
	}{
		{name: "first configured model", models: orchestrator.Models{ConfiguredModels: configured}, model: "openai/gpt-4.1", want: true},
		{name: "existing configured default", models: orchestrator.Models{DefaultModel: "openai/gpt-4.1", ResolvedDefault: "openai/gpt-4.1", ConfiguredModels: configured}, model: "openai/gpt-4.1"},
		{name: "existing resolved default", models: orchestrator.Models{ResolvedDefault: "openai/gpt-4.1", ConfiguredModels: configured}, model: "openai/gpt-4.1"},
		{name: "unsaved model", models: orchestrator.Models{}, model: "openai/gpt-4.1"},
		{name: "different saved model", models: orchestrator.Models{ConfiguredModels: configured}, model: "anthropic/claude-sonnet-4"},
		{name: "empty model", models: orchestrator.Models{ConfiguredModels: configured}},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if got := shouldPromoteTestedModelAsFirstDefault(test.models, test.model, true); got != test.want {
				t.Fatalf("shouldPromoteTestedModelAsFirstDefault() = %t, want %t", got, test.want)
			}
		})
	}
	if shouldPromoteTestedModelAsFirstDefault(orchestrator.Models{ConfiguredModels: configured}, "openai/gpt-4.1", false) {
		t.Fatal("a test using unsaved credentials must not select a default")
	}
}

func TestTestModelConfigurationPreservesSavedCredentialSource(t *testing.T) {
	request := modelMutationRequest{APIKey: ""}
	normalizeModelMutationRequest(&request)
	usesSavedCredentials := request.APIKey == ""
	// This mirrors the later LoadAPIKey result. Loading the secret must not
	// change the source decision used by the default-model promotion path.
	request.APIKey = "loaded-saved-secret"
	if !usesSavedCredentials {
		t.Fatal("saved credential source was not preserved")
	}
}

func TestOpenClawOperationPathKeepsMailboxConnectionTestAvailable(t *testing.T) {
	service := &openClawService{}
	if service.isOpenClawOperationPath("mail-agent/accounts/example/test", "POST") {
		t.Fatal("mail connection test should not require Gateway readiness")
	}
	if !service.isOpenClawOperationPath("mail-agent/accounts/example/test-save", "POST") {
		t.Fatal("test-save must remain gated because it writes synchronized configuration")
	}
	if !service.isOpenClawOperationPath("mail-agent/chat", "POST") {
		t.Fatal("Mail Agent chat must require Gateway readiness")
	}
}

func TestChannelToggleRequiresConfiguredModel(t *testing.T) {
	if channelToggleModelConfigured(orchestrator.Models{}) {
		t.Fatal("channel toggle was allowed without a configured model")
	}
	if channelToggleModelConfigured(orchestrator.Models{Configured: true}) {
		t.Fatal("channel toggle was allowed without a selected configured model")
	}
	if !channelToggleModelConfigured(orchestrator.Models{Configured: true, ConfiguredModels: []orchestrator.Model{{Key: "minimax/MiniMax-M3"}}}) {
		t.Fatal("channel toggle was rejected with a configured selected model")
	}
}

func TestChannelEnabledEndpointRejectsMissingModel(t *testing.T) {
	dir := t.TempDir()
	api := &openClawService{service: orchestrator.New(orchestrator.Config{BinaryPath: filepath.Join(dir, "missing-openclaw"), StateDir: dir})}
	request := httptest.NewRequest(http.MethodPost, "/api/v1/openclaw/channels/openclaw-weixin/enabled", strings.NewReader(`{"enabled":true}`))
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("X-STA100-Request", "1")
	response := httptest.NewRecorder()
	api.channelHandler(response, request)
	if response.Code != http.StatusConflict {
		t.Fatalf("status = %d, want %d: %s", response.Code, http.StatusConflict, response.Body.String())
	}
	if body := response.Body.String(); !strings.Contains(body, "MODEL_CONFIGURATION_REQUIRED") || !strings.Contains(body, "请先添加并测试可用模型") {
		t.Fatalf("unexpected missing-model response: %s", body)
	}
}

func TestRestoreAndMemoryStatusRemainAvailableWithoutReadyGateway(t *testing.T) {
	service := &openClawService{}
	if service.isOpenClawOperationPath("openclaw/restore-initial", "POST") {
		t.Fatal("recovery must work when Gateway is unavailable")
	}
	if service.isOpenClawOperationPath("openclaw/memory-core", "GET") {
		t.Fatal("memory status must remain readable")
	}
	if !service.isOpenClawOperationPath("openclaw/memory-core", "POST") {
		t.Fatal("memory mutation must stay gated")
	}
}

func TestWhatsAppQRFailureMessageExplainsNetworkFailure(t *testing.T) {
	for _, input := range []string{
		"WhatsApp login failed: Non-Error rejection",
		"WhatsApp login failed (status=408): Connection Failure",
		"WhatsApp connection timed out after 30000ms",
	} {
		got := whatsAppQRFailureMessage(input)
		if !strings.Contains(got, "系统代理或 VPN") || !strings.Contains(got, input) {
			t.Fatalf("network failure %q was not made actionable: %q", input, got)
		}
	}
	if got := whatsAppQRFailureMessage("WhatsApp login failed (status=401): logged out"); strings.Contains(got, "系统代理或 VPN") {
		t.Fatalf("authentication failure was misclassified as network failure: %q", got)
	}
}

func TestWeixinQRFailureIsNotReportedAsModelQuotaFailure(t *testing.T) {
	recorder := httptest.NewRecorder()
	writeWeixinQRError(recorder, errors.New("微信通道 Gateway 注册状态无法确认: OpenClaw Gateway INVALID_REQUEST: unknown channel: openclaw-weixin"))
	if recorder.Code != http.StatusServiceUnavailable {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusServiceUnavailable)
	}
	body := recorder.Body.String()
	if !strings.Contains(body, "WEIXIN_QR_INITIALIZING") || !strings.Contains(body, "微信插件正在首次加载") {
		t.Fatalf("Weixin QR initialization response = %s", body)
	}
	if strings.Contains(body, "模型配置或账户额度") {
		t.Fatalf("Weixin QR initialization was misreported as a model failure: %s", body)
	}
}

func TestWeixinQRNetworkStartFailureIsActionable(t *testing.T) {
	recorder := httptest.NewRecorder()
	writeWeixinQRError(recorder, errors.New("Failed to start login: TypeError: fetch failed"))
	if recorder.Code != http.StatusBadGateway {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusBadGateway)
	}
	body := recorder.Body.String()
	if !strings.Contains(body, "WEIXIN_QR_NETWORK_FAILED") || !strings.Contains(body, "微信二维码服务连接失败") {
		t.Fatalf("Weixin QR network response = %s", body)
	}
	if strings.Contains(body, "TypeError: fetch failed") {
		t.Fatalf("Weixin QR network response exposed a Node implementation detail: %s", body)
	}
}

func TestChannelAuthenticationErrorIsNotReportedAsModelQuotaFailure(t *testing.T) {
	recorder := httptest.NewRecorder()
	writeOpenClawError(recorder, fmt.Errorf("%w: invalid bot credentials", orchestrator.ErrChannelAuth))
	if recorder.Code != 400 {
		t.Fatalf("status = %d, want 400", recorder.Code)
	}
	body := recorder.Body.String()
	if !strings.Contains(body, "CHANNEL_AUTH_FAILED") || !strings.Contains(body, "Bot ID 或 Secret 无效") {
		t.Fatalf("channel authentication response = %s", body)
	}
	if strings.Contains(body, "模型配置或账户额度") {
		t.Fatalf("channel authentication was misreported as a model failure: %s", body)
	}
}

func TestProviderTokenPlanLimitIsReportedExplicitly(t *testing.T) {
	recorder := httptest.NewRecorder()
	writeOpenClawError(recorder, fmt.Errorf("%w: provider diagnostic", orchestrator.ErrProviderTokenPlanLimit))
	if recorder.Code != http.StatusTooManyRequests {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusTooManyRequests)
	}
	body := recorder.Body.String()
	if !strings.Contains(body, "MODEL_TOKEN_PLAN_LIMIT") || !strings.Contains(body, "已达到 Token Plan 用量上限") || !strings.Contains(body, "2056") {
		t.Fatalf("Token Plan limit response = %s", body)
	}
	if strings.Contains(body, "provider diagnostic") {
		t.Fatalf("raw provider diagnostic leaked in response: %s", body)
	}
}

func TestProviderQuotaErrorIsReportedExplicitly(t *testing.T) {
	recorder := httptest.NewRecorder()
	writeOpenClawError(recorder, fmt.Errorf("%w: provider diagnostic", orchestrator.ErrProviderQuotaExceeded))
	if recorder.Code != http.StatusTooManyRequests {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusTooManyRequests)
	}
	body := recorder.Body.String()
	if !strings.Contains(body, "MODEL_QUOTA_EXHAUSTED") || !strings.Contains(body, "余额或额度不足") {
		t.Fatalf("provider quota response = %s", body)
	}
}

func TestGatewayControlUnavailableIsReportedExplicitly(t *testing.T) {
	recorder := httptest.NewRecorder()
	writeOpenClawError(recorder, orchestrator.ErrGatewayControlUnavailable)
	if recorder.Code != http.StatusServiceUnavailable {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusServiceUnavailable)
	}
	body := recorder.Body.String()
	if !strings.Contains(body, "OPENCLAW_CONTROL_UNAVAILABLE") || !strings.Contains(body, "Gateway 控制连接未恢复") {
		t.Fatalf("control-plane unavailable response = %s", body)
	}
}

func TestFullGatewayRestartPermissionFailureIsExplicit(t *testing.T) {
	recorder := httptest.NewRecorder()
	writeOpenClawError(recorder, errors.Join(orchestrator.ErrGatewayRestartUnconfirmed, errors.New("A100_GATEWAY_FULL_RESTART_DENIED: denied")))
	if recorder.Code != http.StatusServiceUnavailable || !strings.Contains(recorder.Body.String(), "OPENCLAW_FULL_RESTART_DENIED") || !strings.Contains(recorder.Body.String(), "服务重启权限") {
		t.Fatalf("full restart permission response = %d %s", recorder.Code, recorder.Body.String())
	}
}

func TestRequestLogRecordsAPIErrorCodeWithoutResponseMessage(t *testing.T) {
	var output bytes.Buffer
	previousOutput := log.Writer()
	previousFlags := log.Flags()
	log.SetOutput(&output)
	log.SetFlags(0)
	t.Cleanup(func() {
		log.SetOutput(previousOutput)
		log.SetFlags(previousFlags)
	})

	handler := requestLog(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		recordAPIErrorReason(w, "import_metadata_missing")
		writeAPIError(w, http.StatusNotFound, "UPGRADE_PACKAGE_NOT_FOUND", "未找到已校验的升级包，请重新导入：secret-value")
	}))
	request := httptest.NewRequest(http.MethodPost, "/api/v1/system/upgrade/install", nil)
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)

	if response.Code != http.StatusNotFound {
		t.Fatalf("response status = %d, want %d", response.Code, http.StatusNotFound)
	}
	if !strings.Contains(response.Body.String(), "UPGRADE_PACKAGE_NOT_FOUND") {
		t.Fatalf("response body did not retain the error code: %s", response.Body.String())
	}
	entry := output.String()
	for _, want := range []string{
		"[WARN] API request rejected",
		"method=POST",
		"path=\"/api/v1/system/upgrade/install\"",
		"status=404",
		"code=UPGRADE_PACKAGE_NOT_FOUND",
		"reason=import_metadata_missing",
	} {
		if !strings.Contains(entry, want) {
			t.Fatalf("log entry %q does not contain %q", entry, want)
		}
	}
	if strings.Contains(entry, "secret-value") || strings.Contains(entry, "未找到已校验") {
		t.Fatalf("log entry exposed an API error message: %q", entry)
	}
}

func TestFrenchDashboardLocaleAndMailSetup(t *testing.T) {
	if got := dashboardEntryURL("http://127.0.0.1:18789/", "fr"); got != "http://127.0.0.1:18789/chat?session=agent%3Amain%3Amain&lang=fr" {
		t.Fatal(got)
	}
	if got := mailChatLanguage("fr-FR"); got != "fr" {
		t.Fatal(got)
	}
	for _, lang := range []string{"en", "zh", "invalid"} {
		if mailChatLanguage(lang) != "" {
			t.Fatal(lang)
		}
	}
	for _, synced := range []bool{true, false} {
		message := frenchMailSetupText(map[string]any{"missing": []string{}, "openClawSynced": synced}, true)
		if !strings.Contains(message, "identifiants") || !strings.Contains(message, "A100") {
			t.Fatal(message)
		}
	}
	message := frenchMailSetupText(map[string]any{"missing": []string{"IMAP 主机", "邮箱地址"}}, false)
	if strings.Contains(message, "主机") || !strings.Contains(message, "adresse e-mail") {
		t.Fatal(message)
	}
	for _, message := range []string{"mot de passe: sample-secret", "code d’autorisation=sample-secret"} {
		if strings.Contains(redactMailChatMessage(message), "sample-secret") {
			t.Fatal("French credential was not redacted")
		}
	}
}

func TestFrenchMailSetupUsesExistingExplicitConfirmation(t *testing.T) {
	for _, message := range []string{"Ajoutez mon compte Gmail alice@example.com", "Configurer Gmail alice@example.com"} {
		intent := mailChatSetupIntent(message, nil)
		if !intent.Requested || intent.ProviderID != "gmail" || intent.Address != "alice@example.com" {
			t.Fatalf("French setup not recognized: %+v", intent)
		}
	}
	for _, message := range []string{"oui", "confirmez l’ajout", "ajoutez ce compte"} {
		if !mailChatConfirmationIntent(message) {
			t.Fatal(message)
		}
	}
	for _, message := range []string{"ne confirmez pas l’ajout", "n’ajoute pas ce compte", "pourquoi confirmer l’ajout ?"} {
		if mailChatConfirmationIntent(message) {
			t.Fatal(message)
		}
	}
	if intent := mailChatSetupIntent("Envoyez un e-mail à alice@example.com", nil); intent.Requested {
		t.Fatal("send request treated as account setup")
	}
}
