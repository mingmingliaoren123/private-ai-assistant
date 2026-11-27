package main

import (
	"path/filepath"
	"strings"
	"testing"
)

func TestFactoryResetStartupInitializesEmptyBusinessStore(t *testing.T) {
	t.Setenv("STA100_DB_PATH", filepath.Join(t.TempDir(), "data", "sta100.db"))

	store, err := openBusinessStore(true)
	if err != nil {
		t.Fatalf("initialize empty factory-reset store: %v", err)
	}
	defer store.Close()

	if err := verifyBusinessStoreSchema(store.db); err != nil {
		t.Fatalf("factory-reset store schema is unavailable: %v", err)
	}
}

func TestPreserveUpgradeStartupDoesNotInitializeMissingBusinessStore(t *testing.T) {
	t.Setenv("STA100_DB_PATH", filepath.Join(t.TempDir(), "data", "sta100.db"))

	store, err := openBusinessStore(false)
	if store != nil {
		store.Close()
	}
	if err == nil {
		t.Fatal("preserve startup initialized a missing business-store schema")
	}
	if !strings.Contains(err.Error(), "required database table settings is unavailable") {
		t.Fatalf("unexpected preserve startup error: %v", err)
	}
}
