package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"openclaw-orchestrator/orchestrator"
)

func TestTelegramPairingRoutesUseDedicatedServiceMethods(t *testing.T) {
	dir := t.TempDir()
	bin := filepath.Join(dir, "openclaw")
	script := `#!/usr/bin/env bash
if [[ "$1 $2" == "pairing list" ]]; then
  printf '%s\n' '{"channel":"telegram","requests":[{"code":"ABCDEFGH","id":"123456","createdAt":"2026-09-29T08:00:00Z"}]}'
  exit 0
fi
if [[ "$1 $2" == "pairing approve" ]]; then exit 0; fi
exit 2
`
	if err := os.WriteFile(bin, []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(dir, "credentials"), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "credentials", "telegram-default-allowFrom.json"), []byte(`{"version":1,"allowFrom":["123456"]}`), 0o600); err != nil {
		t.Fatal(err)
	}
	api := &openClawService{service: orchestrator.New(orchestrator.Config{BinaryPath: bin, StateDir: dir})}

	listRequest := httptest.NewRequest(http.MethodGet, "/api/v1/openclaw/channels/telegram/pairing?account=default", nil)
	listResponse := httptest.NewRecorder()
	api.channelHandler(listResponse, listRequest)
	if listResponse.Code != http.StatusOK || !strings.Contains(listResponse.Body.String(), `"requests":[]`) || !strings.Contains(listResponse.Body.String(), `"queryState":"failed"`) || !strings.Contains(listResponse.Body.String(), `"lastError":"openclaw unavailable"`) {
		t.Fatalf("unexpected list response %d: %s", listResponse.Code, listResponse.Body.String())
	}

	approveRequest := httptest.NewRequest(http.MethodPost, "/api/v1/openclaw/channels/telegram/pairing/approve", strings.NewReader(`{"account":"default","code":"ABCDEFGH"}`))
	approveRequest.Header.Set("Content-Type", "application/json")
	approveRequest.Header.Set("X-STA100-Request", "1")
	approveResponse := httptest.NewRecorder()
	api.channelHandler(approveResponse, approveRequest)
	if approveResponse.Code != http.StatusOK || !strings.Contains(approveResponse.Body.String(), `"approved":true`) {
		t.Fatalf("unexpected approve response %d: %s", approveResponse.Code, approveResponse.Body.String())
	}
}

func TestTelegramChannelUIProvidesSaveProgressAndPairing(t *testing.T) {
	raw, err := os.ReadFile("assets/app.js")
	if err != nil {
		t.Fatal(err)
	}
	source := string(raw)
	checks := []string{
		"if (isChannelActionLoading(channel, 'save')) return;",
		"text('保存并连接中','Saving and connecting')",
		"try { status = await refreshChannelStatus(channel); } catch (_) {}",
		"if (data.ready || status.connected || status.running)",
		"if (data.status && !status.connected && !status.running)",
		"const delay = requests === null ? 15000 : 8000;",
		`refreshButton("refresh-telegram-pairing",text("立即检查","Check now"),{id:"telegramPairingRefresh"})`,
		"data-action=\"approve-telegram-pairing\"",
		"data-action=\"start-telegram-new-account\"",
		"data-action=\"cancel-telegram-new-account\"",
		"id=\"telegramTokenHint\"",
		"id=\"telegramPairingAccount\"",
		"formText('telegramPairingAccount') || formText('channelAccount')",
		"/api/v1/openclaw/channels/telegram/pairing/approve",
		"if (tokenInput) tokenInput.value = '';",
		"if (telegram) startTelegramPairingPoll(body.account);",
		"renderTelegramPairingSuccess(account);",
		"Array.isArray(data.approved)?data.approved:[]",
		"text('已批准用户','Approved users')",
		"if (closedTelegramAccount) stopTelegramPairingPoll();",
		"state.telegramPairingPollDeadline = Date.now() + 3 * 60 * 1000;",
		"state.telegramPairingPollGeneration += 1;",
		"options.generation !== state.telegramPairingPollGeneration",
		"const delay = requests === null ? 15000 : 8000;",
		"state.modalContext?.telegramAccountMode==='existing'",
	}
	for _, check := range checks {
		if !strings.Contains(source, check) {
			t.Errorf("Telegram channel UI is missing %q", check)
		}
	}
	if strings.Contains(source, "if (telegram && telegramAccountModalActive()) closeModal();") {
		t.Fatal("Telegram save must keep the dialog open until the pairing workflow is complete")
	}
	if !strings.Contains(source, "const account = isTelegram && configuredAccounts.length ? configuredAccounts[0] : suggestedAccount;") {
		t.Fatal("Telegram existing accounts must open in management mode instead of suggesting a new account")
	}
}
