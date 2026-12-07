package orchestrator

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func reviewMemoryFixture(t *testing.T) (*Service, map[string]any, MemoryJob) {
	t.Helper()
	dir := t.TempDir()
	c := memoryFixture()
	m := ensureObject(searchObject(c, "agents", "defaults"), "memorySearch")
	m["enabled"], m["provider"], m["model"] = true, "openai", "text-embedding-3-small"
	ensureObject(m, "remote")["apiKey"] = "fixture-key"
	file := filepath.Join(dir, "memory.sqlite")
	ensureObject(m, "store")["path"] = file
	db, err := sql.Open("sqlite", file)
	if err != nil {
		t.Fatal(err)
	}
	_, err = db.Exec(`CREATE TABLE meta(key TEXT,value TEXT); INSERT INTO meta VALUES('memory_index_meta_v1','{"provider":"openai","model":"text-embedding-3-small"}')`)
	db.Close()
	if err != nil {
		t.Fatal(err)
	}
	s := &Service{configPath: filepath.Join(dir, "openclaw.json"), pluginDir: dir}
	searchWrite(t, s.configPath, c)
	indexes, err := s.memoryIndexFingerprints(c)
	if err != nil {
		t.Fatal(err)
	}
	good := MemoryJob{ID: "review-fixture", Phase: "completed", RuntimeVerified: true, VerifiedRevision: memoryRevision(c), Identity: memoryIdentity(c), BuildIdentity: memoryBuildIdentity(c), Indexes: indexes}
	if err = s.saveMemorySuccess(good); err != nil {
		t.Fatal(err)
	}
	return s, c, good
}

func TestMemoryReadinessUsesCurrentCredentialAndPluginPolicy(t *testing.T) {
	s, c, _ := reviewMemoryFixture(t)
	for _, scenario := range []string{"unchanged", "key-changed", "plugin-denied", "plugin-not-allowed"} {
		t.Run(scenario, func(t *testing.T) {
			next, _ := cloneConfigMap(c)
			want := "ready"
			switch scenario {
			case "key-changed":
				searchObject(next, "agents", "defaults", "memorySearch", "remote")["apiKey"] = "new-fixture-key"
				want = "awaiting_activation"
			case "plugin-denied":
				ensureObject(next, "plugins")["deny"] = []string{"memory-core"}
				want = "disabled"
			case "plugin-not-allowed":
				ensureObject(next, "plugins")["allow"] = []string{"openai"}
				want = "disabled"
			}
			searchWrite(t, s.configPath, next)
			settings, err := s.LongMemorySettings()
			if err != nil || settings.Status != want {
				t.Fatalf("got %+v %v want %s", settings, err, want)
			}
			if !s.memoryIndexesValid(next) {
				t.Fatal("credential or policy change destroyed reusable index")
			}
		})
	}
}

func TestMemoryExplicitActivationCheckDoesNotRewriteConfigOrIndex(t *testing.T) {
	s, c, good := reviewMemoryFixture(t)
	good.Phase, good.RuntimeVerified, good.VerifiedRevision = "awaiting_activation", false, ""
	if err := s.saveMemorySuccess(good); err != nil {
		t.Fatal(err)
	}
	if err := s.setMemoryJob(good); err != nil {
		t.Fatal(err)
	}
	s.systemctlProbe = func(context.Context) ([]byte, error) { return []byte("LoadState=not-found\n"), nil }
	s.startupProbe = func(context.Context) bool { return true }
	s.readyProbe = func(context.Context) bool { return true }
	s.gatewayRPCProbe = func(context.Context) bool { return true }
	calls := 0
	s.searchGatewayCall = func(_ context.Context, method string, _ any) (json.RawMessage, error) {
		if method != "tools.invoke" {
			t.Fatalf("unexpected write/build RPC: %s", method)
		}
		calls++
		return json.RawMessage(`{"ok":true,"output":{"details":{"provider":"openai","model":"text-embedding-3-small","results":[]}}}`), nil
	}
	before, _ := os.ReadFile(s.configPath)
	settings, err := s.CheckLongMemoryActivation(context.Background())
	if err != nil || settings.Status != "ready" || calls == 0 {
		t.Fatalf("got %+v %v calls %d", settings, err, calls)
	}
	after, _ := os.ReadFile(s.configPath)
	if string(before) != string(after) || !s.memoryIndexesValid(c) {
		t.Fatal("check changed config/index")
	}
	if s.memoryJobSnapshot().Phase != "completed" {
		t.Fatal("pending activation not resolved")
	}
}

func TestMemoryShutdownCancelsDrainsAndClosesAdmission(t *testing.T) {
	s := &Service{}
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	s.longMemory.busy = true
	s.longMemory.done = done
	s.longMemory.cancel = cancel
	finished := make(chan error, 1)
	go func() { finished <- s.StopMemoryTasks(context.Background()) }()
	select {
	case <-ctx.Done():
	case <-time.After(time.Second):
		t.Fatal("not cancelled")
	}
	select {
	case <-finished:
		t.Fatal("shutdown returned before worker drained")
	default:
	}
	close(done)
	if err := <-finished; err != nil {
		t.Fatal(err)
	}
	if _, err := s.StartLongMemory(context.Background(), MemoryUpdate{}); err == nil {
		t.Fatal("shutdown accepted new task")
	}
}

func TestMemoryShutdownInterruptsActualWorkerAndPersistsState(t *testing.T) {
	dir := t.TempDir()
	started := filepath.Join(dir, "started")
	node := filepath.Join(dir, "node")
	if err := os.WriteFile(node, []byte("#!/bin/sh\ntouch '"+started+"'\nexec sleep 60\n"), 0700); err != nil {
		t.Fatal(err)
	}
	t.Setenv("OPENCLAW_NODE", node)
	s := newReadinessTestService("LoadState=not-found\n", true)
	s.configPath = filepath.Join(dir, "openclaw.json")
	s.pluginDir = dir
	c := memoryFixture()
	searchWrite(t, s.configPath, c)
	if _, err := s.StartLongMemory(context.Background(), MemoryUpdate{Enabled: true, Provider: "none", Revision: memoryRevision(c)}); err != nil {
		t.Fatal(err)
	}
	deadline := time.Now().Add(3 * time.Second)
	for {
		if _, err := os.Stat(started); err == nil {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("worker not started")
		}
		time.Sleep(10 * time.Millisecond)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	if err := s.StopMemoryTasks(ctx); err != nil {
		t.Fatal(err)
	}
	job := s.memoryJobSnapshot()
	if job.Phase != "interrupted" || job.Code != "MEMORY_INTERRUPTED" {
		t.Fatalf("job: %+v", job)
	}
	fresh := &Service{configPath: s.configPath}
	if fresh.memoryJobSnapshot().Phase != "interrupted" {
		t.Fatal("terminal state not durable")
	}
	raw, _ := os.ReadFile(s.configPath)
	var after map[string]any
	json.Unmarshal(raw, &after)
	if memoryRevision(after) != memoryRevision(c) {
		t.Fatal("cancelled task changed config")
	}
}

func TestSearchAutomaticChoiceRequiresExplicitServiceWithoutMutation(t *testing.T) {
	dir := t.TempDir()
	c := modelMutationTestConfig()
	ensureObject(ensureObject(c, "models"), "providers")["google"] = map[string]any{"apiKey": "fixture"}
	ensureObject(c, "agents")["defaults"] = map[string]any{"model": "google/gemini-2.5-flash"}
	applyWebSearchUpdate(c, WebSearchUpdate{Enabled: true, Mode: "auto"})
	s := &Service{configPath: filepath.Join(dir, "openclaw.json"), pluginDir: dir}
	searchWrite(t, s.configPath, c)
	s.searchGatewayCall = func(_ context.Context, method string, _ any) (json.RawMessage, error) {
		if method != "config.get" {
			t.Fatalf("unexpected write: %s", method)
		}
		raw, _ := os.ReadFile(s.configPath)
		hash := sha256.Sum256(raw)
		return json.Marshal(nativeConfigSnapshot{Valid: true, Hash: hex.EncodeToString(hash[:]), Config: c})
	}
	settings, err := s.WebSearchSettings()
	if err != nil || !settings.InitialModel.Eligible {
		t.Fatalf("initial recommendation missing %+v %v", settings, err)
	}
	before, _ := os.ReadFile(s.configPath)
	_, err = s.SaveWebSearch(context.Background(), WebSearchUpdate{Enabled: true, Mode: "auto", Revision: settings.Revision})
	if err == nil || err.Error() != "SEARCH_PROVIDER_REQUIRED" {
		t.Fatalf("automatic selection accepted: %v", err)
	}
	after, _ := os.ReadFile(s.configPath)
	if string(before) != string(after) {
		t.Fatal("rejected selection changed configuration")
	}
	fresh := &Service{configPath: s.configPath, pluginDir: dir}
	again, err := fresh.WebSearchSettings()
	if err != nil || again.Mode != "auto" || !again.ModelCredentials["gemini"].Reusable {
		t.Fatalf("reopen lost the existing state or reusable model key: %+v %v", again, err)
	}
}
