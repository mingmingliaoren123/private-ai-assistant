package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

func TestResolveUpgradePathsDefaultsDebInstallToPersistentState(t *testing.T) {
	root, state, err := resolveUpgradePaths("/opt/a100-private-ai-assistant/bin/a100-web", "")
	if err != nil {
		t.Fatal(err)
	}
	if root != "/opt/a100-private-ai-assistant" {
		t.Fatalf("root = %q", root)
	}
	if state != "/var/lib/a100-private-ai-assistant/upgrades" {
		t.Fatalf("state = %q, want Debian persistent upgrade state", state)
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
	if state != filepath.Join(rootPath, "upgrade-state") {
		t.Fatalf("state = %q, want portable upgrade state", state)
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
