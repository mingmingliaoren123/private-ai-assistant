package orchestrator

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestEnsureProviderPluginInstallsLocalArchiveAndAcceptsCapabilities(t *testing.T) {
	releaseRoot := t.TempDir()
	stateDir := filepath.Join(releaseRoot, "data", "openclaw-state")
	archive := filepath.Join(releaseRoot, "offline-provider-plugins", "byteplus.tgz")
	if err := os.MkdirAll(filepath.Dir(archive), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(stateDir, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(archive, []byte("test archive"), 0o600); err != nil {
		t.Fatal(err)
	}
	logPath := filepath.Join(releaseRoot, "calls.log")
	installedPath := filepath.Join(releaseRoot, "installed")
	cliPath := filepath.Join(releaseRoot, "openclaw")
	script := `#!/usr/bin/env bash
printf '%s\n' "$*" >> ` + shellQuoteForTest(logPath) + `
if [[ "$1 $2" == "plugins list" ]]; then
		if [[ -f ` + shellQuoteForTest(installedPath) + ` ]]; then
	    printf '%s\n' '{"plugins":[{"id":"byteplus","origin":"global","enabled":true,"status":"loaded","providerIds":["byteplus"]}]}'
  else
    printf '%s\n' '{"plugins":[]}'
  fi
  exit 0
fi
if [[ "$1 $2" == "plugins install" ]]; then
  touch ` + shellQuoteForTest(installedPath) + `
fi
`
	if err := os.WriteFile(cliPath, []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}

	service := New(Config{BinaryPath: cliPath, ConfigPath: filepath.Join(stateDir, "openclaw.json"), StateDir: stateDir})
	changed, err := service.EnsureProviderPluginState(context.Background(), "byteplus")
	if err != nil {
		t.Fatal(err)
	}
	if !changed {
		t.Fatal("new plugin installation was not reported as a runtime change")
	}
	calls, err := os.ReadFile(logPath)
	if err != nil {
		t.Fatal(err)
	}
	output := string(calls)
	if !strings.Contains(output, "plugins install "+archive+" --force --accept-capabilities") {
		t.Fatalf("missing local plugin install call: %s", output)
	}
	if strings.Contains(output, "plugins enable byteplus --accept-capabilities") {
		t.Fatalf("installation already accepted capabilities but enable was repeated: %s", output)
	}
}

func TestEnsureProviderPluginSkipsLoadedPluginMutation(t *testing.T) {
	dir := t.TempDir()
	logPath := filepath.Join(dir, "calls.log")
	cliPath := filepath.Join(dir, "openclaw")
	script := `#!/usr/bin/env bash
printf '%s\n' "$*" >> ` + shellQuoteForTest(logPath) + `
if [[ "$1 $2" == "plugins list" ]]; then
		printf '%s\n' '{"plugins":[{"id":"byteplus","origin":"global","enabled":true,"status":"loaded","providerIds":["byteplus"]}]}'
fi
`
	if err := os.WriteFile(cliPath, []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	service := New(Config{BinaryPath: cliPath, StateDir: dir})
	changed, err := service.EnsureProviderPluginState(context.Background(), "byteplus")
	if err != nil {
		t.Fatal(err)
	}
	if changed {
		t.Fatal("loaded plugin was incorrectly reported as changed")
	}
	calls, err := os.ReadFile(logPath)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(calls), "plugins enable") || strings.Contains(string(calls), "plugins install") {
		t.Fatalf("loaded plugin was mutated: %s", calls)
	}
}

func TestEnsureProviderPluginSkipsBundledProvider(t *testing.T) {
	service := New(Config{StateDir: t.TempDir()})
	if err := service.EnsureProviderPlugin(context.Background(), "minimax"); err != nil {
		t.Fatalf("bundled provider should not require a plugin: %v", err)
	}
}

func TestFindProviderPluginIgnoresNativeCatalogEntryThatIsNotInstalled(t *testing.T) {
	installed := false
	inventory := []pluginInventoryEntry{{
		ID:        "deepseek",
		Origin:    "official",
		State:     "not-installed",
		Installed: &installed,
	}}
	if plugin, found := findProviderPlugin(inventory, "deepseek", "deepseek"); found {
		t.Fatalf("not-installed native catalog entry was accepted: %#v", plugin)
	}
}

func TestProviderPluginLoadedAcceptsNativeGatewayLifecycleState(t *testing.T) {
	installed := true
	plugin := pluginInventoryEntry{ID: "deepseek", Installed: &installed, Enabled: true, State: "enabled"}
	if !providerPluginLoaded(plugin) {
		t.Fatalf("native enabled plugin was not treated as loaded: %#v", plugin)
	}
}

func TestProviderPluginArchiveRequiresReleaseArtifact(t *testing.T) {
	releaseRoot := t.TempDir()
	stateDir := filepath.Join(releaseRoot, "data", "openclaw-state")
	service := New(Config{StateDir: stateDir})
	if _, err := service.providerPluginArchive("byteplus"); err == nil || !strings.Contains(err.Error(), "离线") {
		t.Fatalf("missing archive error = %v", err)
	}
}

func shellQuoteForTest(value string) string {
	return "'" + strings.ReplaceAll(value, "'", "'\\''") + "'"
}
