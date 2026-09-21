package orchestrator

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"testing"

	_ "modernc.org/sqlite"
)

func TestAPIKeyUsesCanonicalSharedAuthStoreAfterDoctorMigration(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	if err := os.WriteFile(configPath, []byte(`{"agents":{"entries":{"main":{}}},"auth":{"profiles":{"minimax:default":{"provider":"minimax","mode":"api_key"}}}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	statePath := filepath.Join(dir, "state", "openclaw.sqlite")
	if err := os.MkdirAll(filepath.Dir(statePath), 0o700); err != nil {
		t.Fatal(err)
	}
	db, err := sql.Open("sqlite", statePath)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`CREATE TABLE config_machine_state (state_key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_at_ms INTEGER NOT NULL)`); err != nil {
		t.Fatal(err)
	}
	owner, err := json.Marshal(map[string]string{"location": "state-db"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`INSERT INTO config_machine_state (state_key, value_json, updated_at_ms) VALUES (?, ?, 0)`, sharedAuthOwnershipKey, string(owner)); err != nil {
		t.Fatal(err)
	}
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}

	service := New(Config{ConfigPath: configPath, StateDir: dir})
	location, err := service.authProfileStoreLocation(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if !location.sharedState || location.databasePath != statePath {
		t.Fatalf("auth store location = %#v, want canonical shared state DB", location)
	}
	// This is deliberately a non-production test value; it proves that the
	// write/read/delete path uses the same canonical OpenClaw store.
	if err := writeAuthProfileStore(context.Background(), location, "minimax", "minimax:default", "test-key-12345"); err != nil {
		t.Fatal(err)
	}
	key, err := service.LoadAPIKey(context.Background(), "minimax")
	if err != nil {
		t.Fatal(err)
	}
	if key != "test-key-12345" {
		t.Fatalf("loaded test key does not match the canonical store")
	}
	legacyPath := filepath.Join(dir, "agents", "main", "agent", "openclaw-agent.sqlite")
	if _, err := os.Stat(legacyPath); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("canonical write unexpectedly created legacy store: %v", err)
	}
	if err := service.DeleteAPIKey(context.Background(), "minimax"); err != nil {
		t.Fatal(err)
	}
	if _, err := service.LoadAPIKey(context.Background(), "minimax"); !errors.Is(err, ErrInvalidAPIKey) {
		t.Fatalf("LoadAPIKey after delete = %v, want ErrInvalidAPIKey", err)
	}
}

func TestAuthStoreFallsBackToLegacyMainAgentBeforeMigration(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	if err := os.WriteFile(configPath, []byte(`{"agents":{"entries":{"main":{}}}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	service := New(Config{ConfigPath: configPath, StateDir: dir})
	location, err := service.authProfileStoreLocation(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if location.sharedState {
		t.Fatal("pre-migration state unexpectedly selected shared store")
	}
	want := filepath.Join(dir, "agents", "main", "agent", "openclaw-agent.sqlite")
	if location.databasePath != want {
		t.Fatalf("legacy store path = %q, want %q", location.databasePath, want)
	}
}
