package main

import (
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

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
