package orchestrator

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestSearchDiagnosticClassification(t *testing.T) {
	for _, tc := range []struct{ message, code string }{
		{"HTTP 401 invalid api key sk-secret-value", "SEARCH_AUTH"},
		{"HTTP 403 permission denied", "SEARCH_AUTH"},
		{"HTTP 429 quota exceeded", "SEARCH_QUOTA"},
		{"HTTP 402 payment required", "SEARCH_QUOTA"},
		{"User location is not supported for the API use.", "SEARCH_REGION"},
		{"TypeError: fetch failed", "SEARCH_NETWORK"},
		{"context deadline exceeded", "SEARCH_TEST_TIMEOUT"},
		{"invalid argument: objective is required", "SEARCH_PARAMETERS"},
		{"missing_minimax_api_key", "SEARCH_KEY_REQUIRED"},
		{"unrecognized error sk-secret-value", "SEARCH_TEST_FAILED"},
	} {
		raw, _ := json.Marshal(map[string]any{"ok": false, "error": map[string]any{"code": "internal_error", "message": tc.message}})
		got := parseWebSearchResult(raw)
		if got.Code != tc.code || got.Status != "failed" {
			t.Errorf("classification: got %+v want %s", got, tc.code)
		}
		serialized, _ := json.Marshal(got)
		if strings.Contains(string(serialized), "sk-secret-value") {
			t.Fatal("upstream key leaked")
		}
	}
}
func TestSearchAutomaticArgumentsAndSingleInvocation(t *testing.T) {
	for _, provider := range []string{"parallel", "parallel-free", "gemini", "minimax", "duckduckgo"} {
		t.Run(provider, func(t *testing.T) {
			c := searchFixture()
			applyWebSearchUpdate(c, WebSearchUpdate{Enabled: true, Mode: "auto"})
			file := filepath.Join(t.TempDir(), "openclaw.json")
			searchWrite(t, file, c)
			calls := 0
			s := &Service{configPath: file}
			s.searchGatewayCall = func(_ context.Context, method string, p any) (json.RawMessage, error) {
				calls++
				if method != "tools.invoke" {
					t.Fatal("unexpected provider probe")
				}
				args := p.(map[string]any)["args"].(map[string]any)
				if args["query"] == nil || args["objective"] == nil || len(args["search_queries"].([]string)) != 1 {
					t.Fatal("automatic fallback lacks both shapes")
				}
				return json.Marshal(map[string]any{"ok": true, "output": map[string]any{"details": map[string]any{"provider": provider}}})
			}
			got, err := s.TestWebSearch(context.Background(), projectWebSearch(c).Revision)
			if err != nil || got.Status != "success" || calls != 1 {
				t.Fatalf("%+v %v calls=%d", got, err, calls)
			}
		})
	}
	for _, provider := range []string{"parallel", "parallel-free"} {
		args := webSearchTestArgs("pinned", provider, "test")
		if args["query"] != nil || args["objective"] == nil {
			t.Fatal("pinned Parallel arguments")
		}
	}
}

func TestMemoryScopeRebasePreservesConcurrentSettings(t *testing.T) {
	before := memoryFixture()
	ensureObject(before, "plugins")["allow"] = []string{"a100-mail"}
	after, err := prepareMemoryUpdate(before, MemoryUpdate{Enabled: true, Provider: "none", Revision: memoryRevision(before)})
	if err != nil {
		t.Fatal(err)
	}
	ensureObject(after["agents"].(map[string]any)["list"].([]any)[0].(map[string]any), "memorySearch")["store"] = map[string]any{"path": "/tmp/a100-index.sqlite"}
	current, _ := cloneConfigMap(before)
	ensureObject(current, "models")["providers"] = map[string]any{"new-model": map[string]any{"apiKey": "fixture-key"}}
	applyWebSearchUpdate(current, WebSearchUpdate{Enabled: true, Mode: "pinned", Provider: "brave", APIKey: "search-fixture-key"})
	agent := current["agents"].(map[string]any)["list"].([]any)[0].(map[string]any)
	agent["model"] = "new-model/new"
	agent["name"] = "New name"
	agent["tools"] = map[string]any{"profile": "coding"}
	if memoryRevision(current) != memoryRevision(before) {
		t.Fatal("unrelated changes invalidate memory")
	}
	got, err := rebaseMemoryConfig(current, before, after)
	if err != nil {
		t.Fatal(err)
	}
	for _, key := range []string{"models", "tools", "channels"} {
		if !reflect.DeepEqual(current[key], got[key]) {
			t.Fatalf("overwrote %s", key)
		}
	}
	currentSearch := searchObject(current, "plugins", "entries", "brave")
	if !reflect.DeepEqual(currentSearch, searchObject(got, "plugins", "entries", "brave")) {
		t.Fatal("overwrote search plugin")
	}
	a := got["agents"].(map[string]any)["list"].([]any)[0].(map[string]any)
	if a["name"] != "New name" || a["model"] != "new-model/new" || searchObject(a, "tools")["profile"] != "coding" || searchObject(a, "memorySearch", "store")["path"] != "/tmp/a100-index.sqlite" {
		t.Fatal("agent merge lost fields")
	}
	if !reflect.DeepEqual(configStringSlice(searchObject(got, "plugins")["allow"]), []string{"a100-mail", "brave", "memory-core"}) {
		t.Fatal("lost concurrent allow entry")
	}
	changed, _ := cloneConfigMap(current)
	ensureObject(ensureObject(changed, "agents"), "defaults")["workspace"] = "/changed"
	if _, err := rebaseMemoryConfig(changed, before, after); err == nil {
		t.Fatal("workspace conflict ignored")
	}
	changed, _ = cloneConfigMap(current)
	ensureObject(ensureObject(ensureObject(changed, "plugins"), "entries"), "memory-core")["enabled"] = false
	if _, err := rebaseMemoryConfig(changed, before, after); err == nil {
		t.Fatal("plugin disable ignored")
	}
}

func TestMemoryCommitRebasesNativePatchAndLostReply(t *testing.T) {
	for _, lost := range []bool{false, true} {
		before := memoryFixture()
		after, err := prepareMemoryUpdate(before, MemoryUpdate{Enabled: true, Provider: "none", Revision: memoryRevision(before)})
		if err != nil {
			t.Fatal(err)
		}
		current, _ := cloneConfigMap(before)
		current["agents"].(map[string]any)["list"].([]any)[0].(map[string]any)["model"] = "deepseek/latest"
		applyWebSearchUpdate(current, WebSearchUpdate{Enabled: true, Mode: "pinned", Provider: "brave", APIKey: "fixture-search"})
		file := filepath.Join(t.TempDir(), "config.json")
		searchWrite(t, file, current)
		s := &Service{configPath: file}
		s.searchGatewayCall = func(_ context.Context, method string, params any) (json.RawMessage, error) {
			if method == "config.get" {
				// An unrelated edit can land between the initial read and RPC.
				current["newerUnrelatedSetting"] = "must-survive"
				searchWrite(t, file, current)
				raw, _ := os.ReadFile(file)
				hash := sha256.Sum256(raw)
				return json.Marshal(nativeConfigSnapshot{Valid: true, Hash: hex.EncodeToString(hash[:])})
			}
			if method != "config.patch" {
				t.Fatal(method)
			}
			p := params.(map[string]any)
			raw, _ := os.ReadFile(file)
			hash := sha256.Sum256(raw)
			if p["baseHash"] != hex.EncodeToString(hash[:]) {
				t.Fatal("stale hash")
			}
			var patch map[string]any
			json.Unmarshal([]byte(p["raw"].(string)), &patch)
			if _, exists := patch["newerUnrelatedSetting"]; exists {
				t.Fatal("stale rebase deletes latest setting")
			}
			if searchObject(patch, "models") != nil || searchObject(patch, "tools") != nil {
				t.Fatal("patch touches unrelated config")
			}
			if list, ok := searchObject(patch, "agents")["list"].([]any); ok && list[0].(map[string]any)["model"] != "deepseek/latest" {
				t.Fatal("native array replacement lost concurrent model")
			}
			merged, err := rebaseMemoryConfig(current, before, after)
			if err != nil {
				t.Fatal(err)
			}
			searchWrite(t, file, merged)
			if lost {
				return nil, errors.New("lost reply")
			}
			return []byte(`{}`), nil
		}
		if err := s.commitMemoryConfig(context.Background(), before, after); err != nil {
			t.Fatal(err)
		}
	}
}
func TestMemoryCommitBrieflyWaitsWithoutLosingLease(t *testing.T) {
	s := &Service{}
	held, err := s.acquireOperation("model", "")
	if err != nil {
		t.Fatal(err)
	}
	done := make(chan *channelOperationLease, 1)
	go func() { lease, _ := s.acquireMemoryCommit(context.Background()); done <- lease }()
	time.Sleep(30 * time.Millisecond)
	select {
	case <-done:
		t.Fatal("acquired occupied lease")
	default:
	}
	held.Release()
	select {
	case lease := <-done:
		if lease == nil {
			t.Fatal("no lease")
		}
		lease.Release()
	case <-time.After(time.Second):
		t.Fatal("did not resume")
	}
}

func TestNativeMemoryListLargeFilesAndSafety(t *testing.T) {
	root := os.Getenv("A100_TEST_MEMORY_RUNTIME")
	if root == "" {
		t.Skip("bundled runtime required")
	}
	dir := t.TempDir()
	workspace := filepath.Join(dir, "workspace")
	os.MkdirAll(filepath.Join(workspace, "memory"), 0700)
	os.WriteFile(filepath.Join(workspace, "MEMORY.md"), []byte("Normal source"), 0600)
	os.WriteFile(filepath.Join(workspace, "memory", "large.md"), []byte(strings.Repeat("x", 262145)), 0600)
	outside := filepath.Join(dir, "outside.md")
	os.WriteFile(outside, []byte("private"), 0600)
	os.Symlink(outside, filepath.Join(workspace, "memory", "link.md"))
	os.Link(outside, filepath.Join(workspace, "memory", "hard.md"))
	c := memoryFixture()
	searchObject(c, "agents", "defaults")["workspace"] = workspace
	file := filepath.Join(dir, "config.json")
	searchWrite(t, file, c)
	s := &Service{configPath: file, pluginDir: filepath.Join(root, "dist", "extensions")}
	raw, err := s.MemoryFiles(context.Background(), "files", "main", "", "", "")
	if err != nil {
		t.Fatal(err)
	}
	var rows []struct {
		Files []struct {
			Path     string
			ReadOnly bool
			Code     string
		}
	}
	if json.Unmarshal(raw, &rows) != nil {
		t.Fatal("invalid list")
	}
	if len(rows) != 1 || len(rows[0].Files) != 4 {
		t.Fatalf("missing files: %s", raw)
	}
	for _, f := range rows[0].Files {
		if f.Path == "MEMORY.md" {
			if f.ReadOnly {
				t.Fatal("normal file blocked")
			}
		} else if !f.ReadOnly {
			t.Fatal("unsafe/large file editable")
		}
	}
	_, err = s.MemoryFiles(context.Background(), "read", "main", "memory/large.md", "", "")
	if err == nil || err.Error() != "MEMORY_FILE_TOO_LARGE" {
		t.Fatalf("bad size code %v", err)
	}
	for _, file := range []string{"memory/link.md", "memory/hard.md"} {
		if _, err = s.MemoryFiles(context.Background(), "read", "main", file, "", ""); err == nil {
			t.Fatal("unsafe file read")
		}
	}
}

func TestMemoryMetadataStatusDoesNotRequireChunkScan(t *testing.T) {
	file := filepath.Join(t.TempDir(), "memory.sqlite")
	db, err := sql.Open("sqlite", file)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(`CREATE TABLE meta (key TEXT,value TEXT);INSERT INTO meta VALUES ('memory_index_meta_v1','{"provider":"none","model":"fts-only"}')`); err != nil {
		t.Fatal(err)
	}
	db.Close()
	if meta, _, err := readMemoryIndexMeta(file); err != nil || meta == "" {
		t.Fatalf("metadata unnecessarily requires chunks: %s %v", meta, err)
	}
}
func TestMemorySubmissionStatusAndIdempotentAcceptedRequest(t *testing.T) {
	s := &Service{}
	id := "0123456789abcdef0123456789abcdef"
	if got := s.MemorySubmissionState(id); got != "not_received" {
		t.Fatal(got)
	}
	s.longMemory.submissions = map[string]string{id: "accepted"}
	s.longMemory.job = &MemoryJob{ID: "job", RequestID: id, Phase: "building"}
	got, err := s.StartLongMemory(context.Background(), MemoryUpdate{RequestID: id})
	if err != nil || got.ID != "job" || got.Phase != "building" {
		t.Fatalf("duplicate submission not idempotent: %+v %v", got, err)
	}
	if s.MemorySubmissionState(id) != "accepted" {
		t.Fatal("accepted state lost")
	}
	dir := t.TempDir()
	file := filepath.Join(dir, "config.json")
	searchWrite(t, file, memoryFixture())
	s = &Service{configPath: file}
	if _, err := s.StartLongMemory(context.Background(), MemoryUpdate{RequestID: id, Revision: "stale"}); err == nil {
		t.Fatal("expected conflict")
	}
	if s.MemorySubmissionState(id) != "rejected" {
		t.Fatal("rejected status missing")
	}
	persisted := &Service{configPath: filepath.Join(t.TempDir(), "config.json")}
	if err := persisted.setMemoryJob(MemoryJob{ID: "persisted", RequestID: id, Phase: "building"}); err != nil {
		t.Fatal(err)
	}
	reopened := &Service{configPath: persisted.configPath}
	got, err = reopened.StartLongMemory(context.Background(), MemoryUpdate{RequestID: id})
	if err != nil || got.ID != "persisted" || got.Phase != "interrupted" {
		t.Fatalf("duplicate after restart: %+v %v", got, err)
	}
}
