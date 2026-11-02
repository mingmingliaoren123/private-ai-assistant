package orchestrator

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

func writeReadOnlyCLIFixture(t *testing.T) (string, string) {
	t.Helper()
	dir := t.TempDir()
	calls := filepath.Join(dir, "calls")
	bin := filepath.Join(dir, "openclaw")
	if err := os.WriteFile(bin, []byte("#!/bin/sh\nif ! mkdir \"$READONLY_CLI_LOCK\" 2>/dev/null; then printf 'overlap\\n' >> \"$READONLY_CLI_CALLS\"; fi\nprintf 'x\\n' >> \"$READONLY_CLI_CALLS\"\nsleep 0.1\nrmdir \"$READONLY_CLI_LOCK\" 2>/dev/null || true\nprintf ok\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("READONLY_CLI_CALLS", calls)
	t.Setenv("READONLY_CLI_LOCK", filepath.Join(dir, "lock"))
	return bin, calls
}

func readReadOnlyCLICalls(t *testing.T, path string) int {
	t.Helper()
	raw, err := os.ReadFile(path)
	if os.IsNotExist(err) {
		return 0
	}
	if err != nil {
		t.Fatal(err)
	}
	return strings.Count(string(raw), "x\n")
}

func TestReadOnlyCLICoalescesReloadRequestsAndInvalidates(t *testing.T) {
	bin, calls := writeReadOnlyCLIFixture(t)
	service := New(Config{BinaryPath: bin})

	var group sync.WaitGroup
	errors := make(chan error, 16)
	for index := 0; index < 16; index++ {
		group.Add(1)
		go func() {
			defer group.Done()
			output, err := service.runReadOnlyCLI(context.Background(), "models-status", time.Second, "models", "status", "--json")
			if err == nil && string(output) != "ok" {
				err = os.ErrInvalid
			}
			errors <- err
		}()
	}
	group.Wait()
	close(errors)
	for err := range errors {
		if err != nil {
			t.Fatalf("coalesced read failed: %v", err)
		}
	}
	if count := readReadOnlyCLICalls(t, calls); count != 1 {
		t.Fatalf("CLI calls after concurrent reads = %d, want 1", count)
	}

	if _, err := service.runReadOnlyCLI(context.Background(), "models-status", time.Second, "models", "status", "--json"); err != nil {
		t.Fatal(err)
	}
	if count := readReadOnlyCLICalls(t, calls); count != 1 {
		t.Fatalf("cached CLI calls = %d, want 1", count)
	}

	service.invalidateReadOnlyCLI("models-status")
	if _, err := service.runReadOnlyCLI(context.Background(), "models-status", time.Second, "models", "status", "--json"); err != nil {
		t.Fatal(err)
	}
	if count := readReadOnlyCLICalls(t, calls); count != 2 {
		t.Fatalf("CLI calls after invalidation = %d, want 2", count)
	}
}

func TestStatusUsesGatewayProbesWithoutOpenClawCLI(t *testing.T) {
	bin, calls := writeReadOnlyCLIFixture(t)
	service := New(Config{BinaryPath: bin})
	service.systemctlProbe = func(context.Context) ([]byte, error) {
		return []byte("LoadState=loaded\nActiveState=active\nSubState=running\nMainPID=42\n"), nil
	}
	service.startupProbe = func(context.Context) bool { return true }
	service.readyProbe = func(context.Context) bool { return true }
	service.gatewayRPCProbe = func(context.Context) bool { return true }

	status, err := service.Status(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if !status.Available || !status.RPCOK || status.ServiceStatus != "running" {
		t.Fatalf("unexpected status: %+v", status)
	}
	if count := readReadOnlyCLICalls(t, calls); count != 0 {
		t.Fatalf("status launched OpenClaw CLI %d times, want 0", count)
	}
}

func TestReadOnlyCLISerializesDifferentStatusReads(t *testing.T) {
	bin, calls := writeReadOnlyCLIFixture(t)
	service := New(Config{BinaryPath: bin})
	var group sync.WaitGroup
	for _, key := range []string{"models-status", "plugins-list"} {
		group.Add(1)
		go func(key string) {
			defer group.Done()
			_, _ = service.runReadOnlyCLI(context.Background(), key, time.Second, "read", key)
		}(key)
	}
	group.Wait()
	raw, err := os.ReadFile(calls)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Count(string(raw), "x\n") != 2 || strings.Contains(string(raw), "overlap\n") {
		t.Fatalf("read-only CLI concurrency guard failed: %q", raw)
	}
}
