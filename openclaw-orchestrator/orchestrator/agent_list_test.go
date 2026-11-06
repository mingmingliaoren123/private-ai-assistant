package orchestrator

import (
	"context"
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func TestListAgentsReadsModernAgentsListWithoutStartingCLI(t *testing.T) {
	root := t.TempDir()
	configPath := filepath.Join(root, "openclaw.json")
	config := `{"agents":{"defaults":{"model":{"primary":"deepseek/deepseek-v4-pro"}},"list":[{"id":"main","identity":{"name":"AI Assistant","emoji":"🤖"}},{"id":"mail_reader","name":"Mail Reader","model":{"primary":"minimax/MiniMax-M3"}}]}}`
	if err := os.WriteFile(configPath, []byte(config), 0600); err != nil {
		t.Fatal(err)
	}
	markerPath := filepath.Join(root, "cli-was-started")
	cliPath := filepath.Join(root, "openclaw")
	cli := "#!/bin/sh\nprintf started > " + markerPath + "\nexit 91\n"
	if err := os.WriteFile(cliPath, []byte(cli), 0700); err != nil {
		t.Fatal(err)
	}

	service := New(Config{BinaryPath: cliPath, ConfigPath: configPath})
	agents, err := service.ListAgents(context.Background())
	if err != nil {
		t.Fatalf("ListAgents returned an error: %v", err)
	}
	want := []Agent{
		{ID: "main", IdentityName: "AI Assistant", IdentityEmoji: "🤖", Model: "deepseek/deepseek-v4-pro", IsDefault: true},
		{ID: "mail_reader", Name: "Mail Reader", Model: "minimax/MiniMax-M3"},
	}
	if !reflect.DeepEqual(agents, want) {
		t.Fatalf("ListAgents() = %#v, want %#v", agents, want)
	}
	if _, err := os.Stat(markerPath); !os.IsNotExist(err) {
		t.Fatalf("OpenClaw CLI was started on the local-config fast path (stat error: %v)", err)
	}
}

func TestListAgentsKeepsLegacyEntriesCompatibility(t *testing.T) {
	root := t.TempDir()
	configPath := filepath.Join(root, "openclaw.json")
	config := `{"agents":{"defaults":{"model":"deepseek/deepseek-v4-pro"},"entries":{"worker":{"name":"Worker","identity":{"name":"Worker Identity","emoji":"🔧"}},"main":{"model":"minimax/MiniMax-M3"}}}}`
	if err := os.WriteFile(configPath, []byte(config), 0600); err != nil {
		t.Fatal(err)
	}

	service := New(Config{ConfigPath: configPath})
	agents, err := service.listConfiguredAgents()
	if err != nil {
		t.Fatalf("listConfiguredAgents returned an error: %v", err)
	}
	want := []Agent{
		{ID: "main", Model: "minimax/MiniMax-M3", IsDefault: true},
		{ID: "worker", Name: "Worker", IdentityName: "Worker Identity", IdentityEmoji: "🔧", Model: "deepseek/deepseek-v4-pro"},
	}
	if !reflect.DeepEqual(agents, want) {
		t.Fatalf("listConfiguredAgents() = %#v, want %#v", agents, want)
	}
}

func TestListAgentsUsesConfiguredModernDefault(t *testing.T) {
	root := t.TempDir()
	configPath := filepath.Join(root, "openclaw.json")
	config := `{"agents":{"list":[{"id":"mail_reader"},{"id":"main","default":true}]}}`
	if err := os.WriteFile(configPath, []byte(config), 0600); err != nil {
		t.Fatal(err)
	}

	service := New(Config{ConfigPath: configPath})
	agents, err := service.listConfiguredAgents()
	if err != nil {
		t.Fatalf("listConfiguredAgents returned an error: %v", err)
	}
	if len(agents) != 2 || agents[0].IsDefault || !agents[1].IsDefault {
		t.Fatalf("modern configured default was not preserved: %#v", agents)
	}
}
