package orchestrator

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestTelegramPairingUsesFixedOpenClawCommands(t *testing.T) {
	dir := t.TempDir()
	callLog := filepath.Join(dir, "calls.log")
	bin := filepath.Join(dir, "openclaw")
	script := `#!/usr/bin/env bash
printf '%s\n' "$*" >>"` + callLog + `"
if [[ "$1 $2" == "pairing list" ]]; then
  printf '%s\n' '{"channel":"telegram","requests":[{"code":"ABCDEFGH","id":"123456","createdAt":"2026-09-29T08:00:00Z","lastSeenAt":"2026-09-29T08:01:00Z","meta":{"accountId":"default"}}]}'
  exit 0
fi
if [[ "$1 $2" == "pairing approve" ]]; then
  printf '%s\n' 'Approved telegram sender 123456.'
  exit 0
fi
exit 2
`
	if err := os.WriteFile(bin, []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	service := New(Config{BinaryPath: bin, StateDir: dir})
	requests, err := service.ListTelegramPairing(t.Context(), "default")
	if err != nil {
		t.Fatal(err)
	}
	if len(requests) != 1 || requests[0].Code != "ABCDEFGH" || requests[0].ID != "123456" {
		t.Fatalf("unexpected Telegram pairing requests: %#v", requests)
	}
	result, err := service.ApproveTelegramPairing(t.Context(), "default", "abcdefgh")
	if err != nil {
		t.Fatal(err)
	}
	if result["approved"] != true || result["account"] != "default" {
		t.Fatalf("unexpected approval result: %#v", result)
	}
	calls, err := os.ReadFile(callLog)
	if err != nil {
		t.Fatal(err)
	}
	callText := string(calls)
	for _, want := range []string{
		"pairing list --channel telegram --account default --json",
		"pairing approve --channel telegram ABCDEFGH --account default --notify",
	} {
		if !strings.Contains(callText, want) {
			t.Errorf("command log %q does not contain %q", callText, want)
		}
	}
}

func TestTelegramPairingRejectsInvalidInputsBeforeRunningCLI(t *testing.T) {
	dir := t.TempDir()
	callLog := filepath.Join(dir, "calls.log")
	bin := filepath.Join(dir, "openclaw")
	if err := os.WriteFile(bin, []byte("#!/usr/bin/env bash\nprintf '%s\\n' \"$*\" >>\""+callLog+"\"\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	service := New(Config{BinaryPath: bin, StateDir: dir})
	if _, err := service.ListTelegramPairing(t.Context(), "../../bad"); !errors.Is(err, ErrInvalidPairing) {
		t.Fatalf("invalid account error = %v, want ErrInvalidPairing", err)
	}
	if _, err := service.ApproveTelegramPairing(t.Context(), "default", "ABC;1234"); !errors.Is(err, ErrInvalidPairing) {
		t.Fatalf("invalid code error = %v, want ErrInvalidPairing", err)
	}
	if raw, err := os.ReadFile(callLog); err == nil && len(raw) > 0 {
		t.Fatalf("invalid input reached CLI: %s", raw)
	}
}

func TestTelegramPairingRejectsMalformedCLIResponse(t *testing.T) {
	dir := t.TempDir()
	bin := filepath.Join(dir, "openclaw")
	if err := os.WriteFile(bin, []byte("#!/usr/bin/env bash\nprintf '%s\\n' 'not-json'\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	service := New(Config{BinaryPath: bin, StateDir: dir})
	if _, err := service.ListTelegramPairing(t.Context(), "default"); !errors.Is(err, ErrInvalidResponse) {
		t.Fatalf("malformed response error = %v, want ErrInvalidResponse", err)
	}
}

func TestTelegramApprovedSendersUsesScopedAndLegacyStructuredStores(t *testing.T) {
	dir := t.TempDir()
	credentialDir := filepath.Join(dir, "credentials")
	if err := os.MkdirAll(credentialDir, 0o700); err != nil {
		t.Fatal(err)
	}
	files := map[string]string{
		"telegram-default-allowFrom.json": `{"version":1,"allowFrom":["10001","10002","*"]}`,
		"telegram-allowFrom.json":         `{"version":1,"allowFrom":["10002","10003"]}`,
		"telegram-work-allowFrom.json":    `{"version":1,"allowFrom":["20001"]}`,
	}
	for name, content := range files {
		if err := os.WriteFile(filepath.Join(credentialDir, name), []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	service := New(Config{StateDir: dir})
	defaultApproved, err := service.TelegramApprovedSenders("default")
	if err != nil {
		t.Fatal(err)
	}
	if got, want := strings.Join(defaultApproved, ","), "10001,10002,10003"; got != want {
		t.Fatalf("default approved senders = %q, want %q", got, want)
	}
	workApproved, err := service.TelegramApprovedSenders("work")
	if err != nil {
		t.Fatal(err)
	}
	if got, want := strings.Join(workApproved, ","), "20001"; got != want {
		t.Fatalf("work approved senders = %q, want %q", got, want)
	}
}
