package main

import (
	"bytes"
	"fmt"
	"log"
	"net/http"
	"net/http/httptest"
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
