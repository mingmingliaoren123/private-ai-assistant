package orchestrator

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

func TestBuiltinMemoryStatusUsesCoreSlotAndTrustSettings(t *testing.T) {
	root := t.TempDir()
	plugins := filepath.Join(root, "plugins")
	if err := os.MkdirAll(filepath.Join(plugins, "memory-core"), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(plugins, "memory-core", "openclaw.plugin.json"), []byte(`{"id":"memory-core"}`), 0600); err != nil {
		t.Fatal(err)
	}
	config := filepath.Join(root, "openclaw.json")
	service := New(Config{ConfigPath: config, PluginDir: plugins})
	for _, test := range []struct {
		name, config string
		enabled      bool
	}{
		{"default", `{}`, true},
		{"core", `{"plugins":{"slots":{"memory":"memory-core"}}}`, true},
		{"none", `{"plugins":{"slots":{"memory":"none"}}}`, false},
		{"other", `{"plugins":{"slots":{"memory":"memory-lancedb"}}}`, false},
		{"entry disabled", `{"plugins":{"entries":{"memory-core":{"enabled":false}}}}`, false},
		{"global disabled", `{"plugins":{"enabled":false}}`, false},
		{"allow excludes", `{"plugins":{"allow":["telegram"]}}`, false},
		{"allow includes", `{"plugins":{"allow":["telegram","memory-core"]}}`, true},
		{"deny wins", `{"plugins":{"allow":["memory-core"],"deny":["memory-core"]}}`, false},
	} {
		t.Run(test.name, func(t *testing.T) {
			if err := os.WriteFile(config, []byte(test.config), 0600); err != nil {
				t.Fatal(err)
			}
			result, err := service.BuiltinMemoryStatus(context.Background())
			if err != nil || result["enabled"] != test.enabled {
				t.Fatalf("status=%v err=%v", result, err)
			}
		})
	}
}

func TestBuiltinMemoryTogglePreservesOtherConfigurationAndStoredMemory(t *testing.T) {
	root := t.TempDir()
	state := filepath.Join(root, "data", "openclaw-state")
	plugins := filepath.Join(root, "openclaw", "dist", "extensions")
	configPath := filepath.Join(state, "openclaw.json")
	for _, dir := range []string{state, filepath.Join(root, "scripts"), filepath.Join(plugins, "memory-core")} {
		if err := os.MkdirAll(dir, 0700); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.WriteFile(filepath.Join(plugins, "memory-core", "openclaw.plugin.json"), []byte(`{"id":"memory-core"}`), 0600); err != nil {
		t.Fatal(err)
	}
	const original = `{"models":{"providers":{"example":{"apiKey":"test-secret"}}},"channels":{"telegram":{"enabled":false}},"plugins":{"allow":["telegram"],"deny":["memory-core","other"],"slots":{"memory":"none","contextEngine":"other"},"entries":{"telegram":{"enabled":false},"memory-lancedb":{"enabled":false}}}}`
	if err := os.WriteFile(configPath, []byte(original), 0600); err != nil {
		t.Fatal(err)
	}
	memoryPath := filepath.Join(state, "memory.db")
	if err := os.WriteFile(memoryPath, []byte("stored memory"), 0600); err != nil {
		t.Fatal(err)
	}
	launcher := "#!/bin/sh\n[ \"$1\" = restart-gateway ] || exit 2\nprintf 'restart\\n' >> \"$(dirname \"$0\")/restarts\"\n"
	if err := os.WriteFile(filepath.Join(root, "scripts", "sta100.sh"), []byte(launcher), 0700); err != nil {
		t.Fatal(err)
	}
	service := New(Config{ConfigPath: configPath, StateDir: state, PluginDir: plugins})
	service.systemctlProbe = func(context.Context) ([]byte, error) { return []byte("LoadState=not-found\n"), nil }
	service.startupProbe = func(context.Context) bool { return true }
	service.gatewayRPCProbe = func(context.Context) bool { return true }
	var before map[string]any
	if err := json.Unmarshal([]byte(original), &before); err != nil {
		t.Fatal(err)
	}
	for _, enabled := range []bool{true, false} {
		if err := service.SetBuiltinMemoryEnabled(t.Context(), enabled); err != nil {
			t.Fatal(err)
		}
		status, err := service.BuiltinMemoryStatus(t.Context())
		if err != nil || status["enabled"] != enabled {
			t.Fatalf("status=%v err=%v", status, err)
		}
		raw, err := os.ReadFile(configPath)
		if err != nil {
			t.Fatal(err)
		}
		var after map[string]any
		if err := json.Unmarshal(raw, &after); err != nil {
			t.Fatal(err)
		}
		for _, key := range []string{"models", "channels"} {
			if !reflect.DeepEqual(before[key], after[key]) {
				t.Fatalf("unrelated %s changed", key)
			}
		}
		settings := ensureObjectRead(after, "plugins")
		if !reflect.DeepEqual(settings["allow"], []any{"telegram", "memory-core"}) || !reflect.DeepEqual(settings["deny"], []any{"other"}) {
			t.Fatalf("unrelated trust settings changed: %v", settings)
		}
		if ensureObjectRead(settings, "slots")["contextEngine"] != "other" {
			t.Fatal("unrelated plugin slot changed")
		}
		for _, plugin := range []string{"telegram", "memory-lancedb"} {
			if !reflect.DeepEqual(ensureObjectRead(ensureObjectRead(before, "plugins"), "entries")[plugin], ensureObjectRead(settings, "entries")[plugin]) {
				t.Fatalf("unrelated plugin %s changed", plugin)
			}
		}
		if memory, err := os.ReadFile(memoryPath); err != nil || string(memory) != "stored memory" {
			t.Fatalf("stored memory changed: %v", err)
		}
	}
	if restarts, err := os.ReadFile(filepath.Join(root, "scripts", "restarts")); err != nil || strings.Count(string(restarts), "restart\n") != 2 {
		t.Fatalf("expected one restart per toggle: %q %v", restarts, err)
	}
}
