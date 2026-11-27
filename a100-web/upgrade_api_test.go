package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func TestUpgradeImportManufacturerMismatch(t *testing.T) {
	// Run the real handler from a supported installation layout, isolated from
	// the installed application. Package signatures are covered by helper tests.
	if os.Getenv("A100_IMPORT_MANUFACTURER_FIXTURE") != "1" {
		root := t.TempDir()
		live := filepath.Join(root, "bin", "a100-web")
		if err := os.MkdirAll(filepath.Dir(live), 0700); err != nil {
			t.Fatal(err)
		}
		raw, err := os.ReadFile(os.Args[0])
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(live, raw, 0700); err != nil {
			t.Fatal(err)
		}
		cmd := exec.Command(live, "-test.run=^TestUpgradeImportManufacturerMismatch$")
		cmd.Env = append(os.Environ(), "A100_IMPORT_MANUFACTURER_FIXTURE=1", "A100_UPGRADE_STATE_DIR=", "STA100_UPGRADE_HELPER=")
		if output, err := cmd.CombinedOutput(); err != nil {
			t.Fatalf("import fixture: %v\n%s", err, output)
		}
		return
	}
	root, state, err := upgradePaths()
	if err != nil {
		t.Fatal(err)
	}
	helper := filepath.Join(root, "bin", "a100-upgrade-helper")
	// Require the new installation-aware flag, then emulate the helper's
	// verified result or private diagnostic without exposing a customer name.
	script := `#!/bin/sh
test "$1" = verify || exit 2
test "$6" = --state-dir || exit 2
test "$7" = "$5/.upgrade/state" || exit 2
if test -f "$5/accept-fixture"; then
  printf '%s\n' '{"manifest":{"customerProfile":"fixture"}}'
else
  printf '%s\n' 'package customer profile does not match installation identity' >&2
  exit 1
fi
`
	if err := os.WriteFile(helper, []byte(script), 0700); err != nil {
		t.Fatal(err)
	}
	importPackage := func() *httptest.ResponseRecorder {
		t.Helper()
		var body bytes.Buffer
		writer := multipart.NewWriter(&body)
		file, err := writer.CreateFormFile("file", "fixture.zip")
		if err != nil {
			t.Fatal(err)
		}
		if _, err := file.Write([]byte("fixture")); err != nil {
			t.Fatal(err)
		}
		if err := writer.Close(); err != nil {
			t.Fatal(err)
		}
		req := httptest.NewRequest(http.MethodPost, "/api/v1/upgrade/import", &body)
		req.Header.Set("Content-Type", writer.FormDataContentType())
		response := httptest.NewRecorder()
		(&businessAPI{}).importUpgrade(response, req)
		return response
	}
	response := importPackage()
	if response.Code != http.StatusBadRequest {
		t.Fatalf("mismatched import: %d %s", response.Code, response.Body.String())
	}
	var result struct {
		Error struct{ Code, Message string }
	}
	if err := json.Unmarshal(response.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	if result.Error.Code != "UPGRADE_CUSTOMER_MISMATCH" || result.Error.Message != upgradeCustomerMismatchMessage {
		t.Fatalf("unexpected public error: %s", response.Body.String())
	}
	incoming := filepath.Join(root, ".upgrade", "incoming")
	entries, err := os.ReadDir(incoming)
	if err != nil || len(entries) != 0 {
		t.Fatalf("rejected upload was not cleaned: %v %v", entries, err)
	}
	if _, err := os.Stat(filepath.Join(state, "current.json")); !os.IsNotExist(err) {
		t.Fatalf("import started an upgrade: %v", err)
	}
	if err := os.WriteFile(filepath.Join(root, "accept-fixture"), nil, 0600); err != nil {
		t.Fatal(err)
	}
	response = importPackage()
	if response.Code != http.StatusOK {
		t.Fatalf("subsequent valid import blocked: %d %s", response.Code, response.Body.String())
	}
	if pending, err := pendingImportedUpgrade(incoming); err != nil || pending == nil {
		t.Fatalf("valid import not retained: %+v %v", pending, err)
	}
}

func TestResolveUpgradePathsDefaultsDebInstallToApplicationUpgradeState(t *testing.T) {
	root, state, err := resolveUpgradePaths("/opt/a100-private-ai-assistant/bin/a100-web", "")
	if err != nil {
		t.Fatal(err)
	}
	if root != "/opt/a100-private-ai-assistant" {
		t.Fatalf("root = %q", root)
	}
	if state != "/opt/a100-private-ai-assistant/.upgrade/state" {
		t.Fatalf("state = %q, want application upgrade state", state)
	}
}

func TestUpgradeStartFailureDistinguishesHelperFromAuthorization(t *testing.T) {
	for _, tc := range []struct {
		name   string
		output string
		exit   int
		sudo   bool
		code   string
	}{
		{"permission", `{"errorCode":"UPGRADE_STATE_PERMISSION_DENIED","stage":"accepted","errno":13}`, 1, false, "UPGRADE_STATE_PERMISSION_DENIED"},
		{"conflict", `{"errorCode":"UPGRADE_TRANSACTION_CONFLICT","stage":"lock"}`, 1, false, "UPGRADE_TRANSACTION_CONFLICT"},
		{"cancelled", "", 126, false, "UPGRADE_AUTH_CANCELLED"},
		{"no-agent", "", 127, false, "UPGRADE_AUTH_UNAVAILABLE"},
		{"sudo-denied", "", 1, true, "UPGRADE_SUDO_NOT_AUTHORIZED"},
		{"invalid-report", `{"errorCode":"SECRET_TOKEN","stage":"private-path"}`, 1, false, "UPGRADE_HELPER_START_FAILED"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			err := exec.Command("sh", "-c", "exit "+fmt.Sprint(tc.exit)).Run()
			failure := classifyUpgradeStartFailure([]byte(tc.output), err, tc.sudo)
			if failure.code != tc.code || failure.exitCode != tc.exit {
				t.Fatalf("failure = %+v, want %s", failure, tc.code)
			}
			if strings.Contains(failure.reason+failure.message, "SECRET_TOKEN") {
				t.Fatal("untrusted command output was exposed")
			}
		})
	}
}

func TestResolveUpgradePathsKeepsPortableStateInReleaseRoot(t *testing.T) {
	rootPath := t.TempDir()
	root, state, err := resolveUpgradePaths(filepath.Join(rootPath, "bin", "a100-web"), "")
	if err != nil {
		t.Fatal(err)
	}
	if root != rootPath {
		t.Fatalf("root = %q, want %q", root, rootPath)
	}
	if state != filepath.Join(rootPath, ".upgrade", "state") {
		t.Fatalf("state = %q, want application upgrade state", state)
	}
}

func TestResolveUpgradePathsRejectsExternalConfiguredState(t *testing.T) {
	_, _, err := resolveUpgradePaths("/opt/a100-private-ai-assistant/bin/a100-web", "/tmp/a100-upgrade-state")
	if err == nil {
		t.Fatal("external upgrade state directory was accepted")
	}
}

func TestUpgradeImportDirUsesApplicationUpgradeDirectory(t *testing.T) {
	root := t.TempDir()
	state := filepath.Join(root, ".upgrade", "state")
	directory, err := upgradeImportDir(root, state)
	if err != nil {
		t.Fatal(err)
	}
	if want := filepath.Join(root, ".upgrade", "incoming"); directory != want {
		t.Fatalf("import directory = %q, want %q", directory, want)
	}
}

func TestLoadImportedUpgradeDerivesPackagePathFromControlledDirectory(t *testing.T) {
	directory := t.TempDir()
	const id = "0123456789abcdef01234567"
	entry := importedUpgrade{
		ID:          id,
		PackagePath: "/untrusted/serialized/path.zip",
		ImportedAt:  "2026-10-13T00:00:00Z",
	}
	if err := saveImportedUpgrade(directory, entry); err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile(filepath.Join(directory, id+".json"))
	if err != nil {
		t.Fatal(err)
	}
	var stored map[string]any
	if err := json.Unmarshal(raw, &stored); err != nil {
		t.Fatal(err)
	}
	if _, exists := stored["PackagePath"]; exists {
		t.Fatal("persisted upload metadata must not contain a package path")
	}
	loaded, err := loadImportedUpgrade(directory, id)
	if err != nil {
		t.Fatal(err)
	}
	if want := filepath.Join(directory, id+".zip"); loaded.PackagePath != want {
		t.Fatalf("package path = %q, want %q", loaded.PackagePath, want)
	}
}

func TestOfflineUpgradeVerificationFailureMessageIsStableAndLocalizable(t *testing.T) {
	message := offlineUpgradeVerificationFailureMessage(fmt.Errorf("verify offline upgrade: package size is invalid"))
	if message != "升级包大小无效" {
		t.Fatalf("message = %q", message)
	}
	if strings.Contains(message, "verify offline upgrade") {
		t.Fatalf("internal helper error leaked into message: %q", message)
	}
}

func TestDiscardUnverifiedImportedUpgradeRemovesOnlyGeneratedArtifacts(t *testing.T) {
	directory := t.TempDir()
	const id = "0123456789abcdef01234567"
	for _, name := range []string{id + ".zip", id + ".json", id + ".json.tmp"} {
		if err := os.WriteFile(filepath.Join(directory, name), []byte("fixture"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.WriteFile(filepath.Join(directory, "unrelated.zip"), []byte("keep"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := discardUnverifiedImportedUpgrade(directory, id); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{id + ".zip", id + ".json", id + ".json.tmp"} {
		if _, err := os.Stat(filepath.Join(directory, name)); !os.IsNotExist(err) {
			t.Fatalf("unverified artifact remains at %s: %v", name, err)
		}
	}
	if _, err := os.Stat(filepath.Join(directory, "unrelated.zip")); err != nil {
		t.Fatalf("unrelated import was removed: %v", err)
	}
}
