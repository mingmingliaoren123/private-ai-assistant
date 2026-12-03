package orchestrator

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func memoryFixture() map[string]any {
	return map[string]any{"agents": map[string]any{"defaults": map[string]any{"model": map[string]any{"primary": "openai/test"}, "workspace": "/unused"}, "list": []any{map[string]any{"id": "main"}, map[string]any{"id": "mail_reader"}}}, "models": map[string]any{"providers": map[string]any{"openai": map[string]any{"apiKey": "test-only-key"}}}, "channels": map[string]any{"telegram": map[string]any{"enabled": true}}, "tools": map[string]any{"web": map[string]any{"search": map[string]any{"enabled": true}}}}
}

func TestMemoryScopeDoesNotLabelGeneratedIndexAsIndividualSettings(t *testing.T) {
	for _, tc := range []struct {
		name       string
		settings   map[string]any
		individual bool
	}{
		{"inherited", nil, false},
		{"generated index", map[string]any{"store": map[string]any{"path": "/data/memory/a100-job/main.sqlite"}}, false},
		{"custom path", map[string]any{"store": map[string]any{"path": "/data/custom.sqlite"}}, true},
		{"custom query with generated index", map[string]any{"store": map[string]any{"path": "/data/memory/a100-job/main.sqlite"}, "query": map[string]any{"maxResults": 3}}, true},
		{"disabled with generated index", map[string]any{"store": map[string]any{"path": "/data/memory/a100-job/main.sqlite"}, "enabled": false}, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			c := memoryFixture()
			entries := searchObject(c, "agents")["list"].([]any)
			entries[0].(map[string]any)["memorySearch"] = tc.settings
			before, _ := json.Marshal(c)
			ids, overrides := memoryAgents(c)
			if len(ids) != 2 || (len(overrides) == 1) != tc.individual {
				t.Fatalf("incorrect display scope: %v %v", ids, overrides)
			}
			after, _ := json.Marshal(c)
			if string(before) != string(after) {
				t.Fatal("display classification changed config")
			}
		})
	}
}
func TestMemoryConfigIsolationAndSecretProjection(t *testing.T) {
	c := memoryFixture()
	original, _ := json.Marshal(c)
	d, e := prepareMemoryUpdate(c, MemoryUpdate{Enabled: true, Provider: "openai", CredentialProvider: "openai", Revision: memoryRevision(c)})
	if e != nil {
		t.Fatal(e)
	}
	after, _ := json.Marshal(c)
	if string(after) != string(original) {
		t.Fatal("source mutated")
	}
	for _, field := range []string{"models", "channels", "tools"} {
		a, _ := json.Marshal(c[field])
		b, _ := json.Marshal(d[field])
		if string(a) != string(b) {
			t.Fatalf("unrelated %s changed", field)
		}
	}
	if searchObject(memoryDefaults(d), "remote")["apiKey"] != "test-only-key" {
		t.Fatal("key not copied")
	}
	identity := memoryIdentity(d)
	applyModelMutationToConfig(d, ModelConfigMutation{Provider: "openai", ClearProviderCredentials: true})
	if memoryIdentity(d) != identity {
		t.Fatal("model edit changed independent memory")
	}
	dir := t.TempDir()
	p := filepath.Join(dir, "openclaw.json")
	searchWrite(t, p, d)
	s := &Service{configPath: p, pluginDir: dir}
	r, e := s.LongMemorySettings()
	if e != nil {
		t.Fatal(e)
	}
	b, _ := json.Marshal(r)
	if strings.Contains(string(b), "test-only-key") {
		t.Fatal("secret exposed")
	}
}
func TestMemoryRejectsConflictAndInvalidInputs(t *testing.T) {
	c := memoryFixture()
	cases := []MemoryUpdate{{Enabled: true, Provider: "none"}, {Enabled: true, Provider: "local", Revision: memoryRevision(c)}, {Enabled: true, Provider: "openai", APIKey: "bad\nkey", Revision: memoryRevision(c)}, {Enabled: true, Provider: "openai", APIKey: "key", BaseURL: "http://example.com", Revision: memoryRevision(c)}, {Enabled: true, Provider: "openai", APIKey: "key", Model: "../../bad", Revision: memoryRevision(c)}}
	for _, u := range cases {
		if _, e := prepareMemoryUpdate(c, u); e == nil {
			t.Fatalf("accepted invalid %+v", u.Provider)
		}
	}
	d, e := prepareMemoryUpdate(c, MemoryUpdate{Enabled: true, Provider: "none", Revision: memoryRevision(c)})
	if e != nil {
		t.Fatal(e)
	}
	if _, e = prepareMemoryUpdate(d, MemoryUpdate{Enabled: false, Revision: memoryRevision(d)}); e == nil {
		t.Fatal("disable lacked confirmation")
	}
	disabled, e := prepareMemoryUpdate(d, MemoryUpdate{Enabled: false, ConfirmDisable: true, Revision: memoryRevision(d)})
	if e != nil || memoryDefaults(disabled)["provider"] != "none" {
		t.Fatal("disabled lost settings", e)
	}
}

func TestMemoryKeywordTokenizerDefaultsAndIsolation(t *testing.T) {
	for _, tokenizer := range []string{"", "unicode61", "trigram", "porter"} {
		t.Run("tokenizer-"+tokenizer, func(t *testing.T) {
			c := memoryFixture()
			if tokenizer != "" {
				ensureObject(ensureObject(ensureObject(searchObject(c, "agents", "defaults"), "memorySearch"), "store"), "fts")["tokenizer"] = tokenizer
			}
			entries := searchObject(c, "agents")["list"].([]any)
			entries[1].(map[string]any)["memorySearch"] = map[string]any{"store": map[string]any{"fts": map[string]any{"tokenizer": "unicode61"}}}
			original, _ := json.Marshal(c)
			d, err := prepareMemoryUpdate(c, MemoryUpdate{Enabled: true, Provider: "none", Revision: memoryRevision(c)})
			if err != nil {
				t.Fatal(err)
			}
			want := tokenizer
			if want == "" {
				want = "trigram"
			}
			if searchObject(memoryDefaults(d), "store", "fts")["tokenizer"] != want {
				t.Fatal("incorrect tokenizer default")
			}
			for _, field := range []string{"models", "channels", "tools"} {
				a, _ := json.Marshal(c[field])
				b, _ := json.Marshal(d[field])
				if !bytes.Equal(a, b) {
					t.Fatalf("unrelated %s changed", field)
				}
			}
			beforeAgents, _ := json.Marshal(entries)
			afterAgents, _ := json.Marshal(searchObject(d, "agents")["list"])
			if !bytes.Equal(beforeAgents, afterAgents) {
				t.Fatal("agent override changed")
			}
			after, _ := json.Marshal(c)
			if !bytes.Equal(original, after) {
				t.Fatal("source config changed")
			}
			old, _ := cloneConfigMap(d)
			delete(searchObject(memoryDefaults(old), "store", "fts"), "tokenizer")
			if memoryBuildIdentity(old) == memoryBuildIdentity(d) {
				t.Fatal("tokenizer change must invalidate index reuse")
			}
		})
	}
	c := memoryFixture()
	d, err := prepareMemoryUpdate(c, MemoryUpdate{Enabled: true, Provider: "openai", CredentialProvider: "openai", Revision: memoryRevision(c)})
	if err != nil {
		t.Fatal(err)
	}
	if searchObject(memoryDefaults(d), "store", "fts")["tokenizer"] != nil {
		t.Fatal("remote default changed")
	}
}

func TestMemoryFileReadLaneIsBounded(t *testing.T) {
	s := &Service{}
	s.longMemory.fileReader = make(chan struct{}, 1)
	s.longMemory.fileReader <- struct{}{}
	for _, action := range []string{"files", "read"} {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Millisecond)
		_, err := s.memoryWorker(ctx, map[string]any{"action": action})
		cancel()
		if err == nil || err.Error() != "MEMORY_TIMEOUT" {
			t.Fatalf("unbounded %s reader: %v", action, err)
		}
	}
}

func TestNativeMemoryWorker(t *testing.T) {
	root := os.Getenv("A100_TEST_MEMORY_RUNTIME")
	if root == "" {
		t.Skip("set A100_TEST_MEMORY_RUNTIME for bundled runtime tests")
	}
	dir := t.TempDir()
	state := filepath.Join(dir, "state")
	os.MkdirAll(state, 0700)
	workspace := filepath.Join(dir, "workspace")
	os.MkdirAll(workspace, 0700)
	c := memoryFixture()
	searchObject(c, "agents", "defaults")["workspace"] = workspace
	d, e := prepareMemoryUpdate(c, MemoryUpdate{Enabled: true, Provider: "none", Revision: memoryRevision(c)})
	if e != nil {
		t.Fatal(e)
	}
	ensureObject(memoryDefaults(d), "store")["path"] = filepath.Join(state, "memory", "{agentId}.sqlite")
	s := &Service{configPath: filepath.Join(state, "openclaw.json"), stateDirPath: state, pluginDir: filepath.Join(root, "dist", "extensions")}
	searchWrite(t, s.configPath, d)
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	content := "# Preferences\n我喜欢清淡口味，不吃香菜，旅行时偏好安静的住宿环境。\n我负责电动自行车出口业务，主要关注德国市场。\nProject orchard starts in May."
	raw, e := s.MemoryFiles(ctx, "write", "main", "MEMORY.md", content, "missing")
	if e != nil {
		t.Fatal(e, string(raw))
	}
	if _, e = s.MemoryFiles(ctx, "write", "main", "MEMORY.md", "bad", "missing"); e == nil {
		t.Fatal("lost edit conflict")
	}
	if _, e = s.MemoryFiles(ctx, "write", "main", "../escape", "bad", "missing"); e == nil {
		t.Fatal("escaped workspace")
	}
	// A busy index lane must not stall file reads; the read lane remains bounded.
	s.longMemory.worker <- struct{}{}
	readCtx, readCancel := context.WithTimeout(ctx, 5*time.Second)
	start := time.Now()
	raw, e = s.MemoryFiles(readCtx, "read", "main", "MEMORY.md", "", "")
	readCancel()
	<-s.longMemory.worker
	if e != nil || !bytes.Contains(raw, []byte("香菜")) {
		t.Fatalf("read blocked by index lane: %v", e)
	}
	t.Logf("native file read while index lane occupied: %v", time.Since(start))
	if _, e = s.memoryWorker(ctx, map[string]any{"action": "index", "config": d, "agents": []string{"main"}}); e != nil {
		t.Fatal(e)
	}
	model, count, e := inspectMemoryIndex(filepath.Join(state, "memory", "main.sqlite"))
	if e != nil || model != "fts-only" || count < 1 {
		t.Fatalf("index %s %d %v", model, count, e)
	}
	// Exercise native retrieval, including the short-CJK fallback and Markdown.
	queryScript := `import fs from 'node:fs'; import {pathToFileURL} from 'node:url';
const {root,config}=JSON.parse(fs.readFileSync(0,'utf8'));
const {MemoryIndexManager}=await import(pathToFileURL(root+'/dist/extensions/memory-core/runtime-api.js'));
const m=await MemoryIndexManager.get({cfg:config,agentId:'main',purpose:'cli'});
try { for (const q of ['香菜','德国','安静','电动自行车','orchard']) {
 const rows=await m.search(q,{maxResults:3,minScore:0});
 if(!rows.some(r=>r.path==='MEMORY.md'))throw Error('native search missed '+q);
}} finally { await m.close(); }`
	cmd := exec.CommandContext(ctx, "/usr/bin/node", "--input-type=module", "-e", queryScript)
	cmd.Env = s.commandEnv()
	input, _ := json.Marshal(map[string]any{"root": root, "config": d})
	cmd.Stdin = bytes.NewReader(input)
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("native keyword retrieval: %v: %s", err, out)
	}
	os.WriteFile(filepath.Join(dir, "outside.md"), []byte("private"), 0600)
	os.MkdirAll(filepath.Join(workspace, "memory"), 0700)
	os.Symlink(filepath.Join(dir, "outside.md"), filepath.Join(workspace, "memory", "link.md"))
	if _, e = s.MemoryFiles(ctx, "read", "main", "memory/link.md", "", ""); e == nil {
		t.Fatal("followed symlink")
	}
	b, _ := os.ReadFile(filepath.Join(workspace, "MEMORY.md"))
	if string(b) != content {
		t.Fatal("index changed source")
	}
}

func TestNativeMemoryRemoteProvider(t *testing.T) {
	root := os.Getenv("A100_TEST_MEMORY_RUNTIME")
	if root == "" {
		t.Skip("set A100_TEST_MEMORY_RUNTIME for bundled runtime tests")
	}
	var mode atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer fixture-key" {
			t.Error("missing independent credential")
		}
		switch mode.Load() {
		case 401:
			w.WriteHeader(401)
			w.Write([]byte(`{"error":{"message":"unauthorized"}}`))
			return
		case 429:
			w.WriteHeader(429)
			w.Write([]byte(`{"error":{"message":"quota exceeded"}}`))
			return
		case 1:
			w.Write([]byte(`{"data":[{"embedding":["invalid"]}]}`))
			return
		}
		var body struct {
			Input []string `json:"input"`
			Model string   `json:"model"`
		}
		if json.NewDecoder(r.Body).Decode(&body) != nil || body.Model != "text-embedding-3-small" {
			t.Error("invalid native request")
		}
		data := []any{}
		for i := range body.Input {
			data = append(data, map[string]any{"index": i, "embedding": []float64{0.1, 0.2, 0.3}})
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]any{"data": data})
	}))
	defer server.Close()
	dir := t.TempDir()
	c := memoryFixture()
	searchObject(c, "agents", "defaults")["workspace"] = filepath.Join(dir, "workspace")
	os.MkdirAll(filepath.Join(dir, "workspace"), 0700)
	os.WriteFile(filepath.Join(dir, "workspace", "MEMORY.md"), []byte("User prefers short replies."), 0600)
	d, err := prepareMemoryUpdate(c, MemoryUpdate{Enabled: true, Provider: "openai", APIKey: "fixture-key", Revision: memoryRevision(c)})
	if err != nil {
		t.Fatal(err)
	}
	// HTTP is used only by this loopback fixture; production accepts HTTPS only.
	searchObject(memoryDefaults(d), "remote")["baseUrl"] = server.URL
	ensureObject(memoryDefaults(d), "store")["path"] = filepath.Join(dir, "memory", "{agentId}.sqlite")
	s := &Service{configPath: filepath.Join(dir, "openclaw.json"), pluginDir: filepath.Join(root, "dist", "extensions")}
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	for _, tc := range []struct {
		mode int32
		code string
	}{{401, "MEMORY_AUTH"}, {429, "MEMORY_QUOTA"}, {1, "MEMORY_PROVIDER_RESPONSE"}, {0, ""}} {
		mode.Store(tc.mode)
		_, err := s.memoryWorker(ctx, map[string]any{"action": "probe", "config": d, "agents": []string{"main"}})
		if tc.code == "" {
			if err != nil {
				t.Fatal(err)
			}
		} else {
			var m *MemoryError
			if !errors.As(err, &m) || m.Code != tc.code {
				t.Fatalf("mode %d: %v", tc.mode, err)
			}
		}
	}
	if _, err := s.memoryWorker(ctx, map[string]any{"action": "index", "config": d, "agents": []string{"main", "mail_reader"}}); err != nil {
		t.Fatal(err)
	}
	fingerprints, err := s.memoryIndexFingerprints(d)
	if err != nil {
		t.Fatal(err)
	}
	if err := s.setMemoryJob(MemoryJob{Phase: "completed", Identity: memoryIdentity(d), Indexes: fingerprints}); err != nil {
		t.Fatal(err)
	}
	if !s.memoryIndexesValid(d) {
		t.Fatal("validated remote index rejected")
	}
	changed, _ := cloneConfigMap(d)
	memoryDefaults(changed)["model"] = "different-model"
	if s.memoryIndexesValid(changed) {
		t.Fatal("model change was not detected")
	}
}

func TestMemoryJobPersistenceAndBoundedOutput(t *testing.T) {
	dir := t.TempDir()
	s := &Service{configPath: filepath.Join(dir, "openclaw.json")}
	if err := s.setMemoryJob(MemoryJob{ID: "interrupted", Phase: "building"}); err != nil {
		t.Fatal(err)
	}
	fresh := &Service{configPath: s.configPath}
	if job := fresh.memoryJobSnapshot(); job == nil || job.Phase != "interrupted" {
		t.Fatalf("lost interrupted state: %+v", job)
	}
	blocked := filepath.Join(dir, "file")
	os.WriteFile(blocked, []byte("x"), 0600)
	broken := &Service{configPath: filepath.Join(blocked, "openclaw.json")}
	if broken.setMemoryJob(MemoryJob{Phase: "testing"}) == nil {
		t.Fatal("ignored persistence failure")
	}
	var output memoryOutputTail
	output.Write([]byte(strings.Repeat("x", 2*1024*1024)))
	output.Write([]byte("A100_MEMORY_RESULT:done"))
	if len(output.data) > 1024*1024 || !strings.HasSuffix(string(output.data), "A100_MEMORY_RESULT:done") {
		t.Fatal("unbounded output")
	}
}

func TestNativeMemorySetupTransaction(t *testing.T) {
	root := os.Getenv("A100_TEST_MEMORY_RUNTIME")
	if root == "" {
		t.Skip("set A100_TEST_MEMORY_RUNTIME for bundled runtime tests")
	}
	for _, disconnect := range []bool{false, true} {
		t.Run(map[bool]string{false: "normal", true: "reply-lost-after-save"}[disconnect], func(t *testing.T) {
			dir := t.TempDir()
			workspace := filepath.Join(dir, "workspace")
			os.MkdirAll(workspace, 0700)
			os.WriteFile(filepath.Join(workspace, "MEMORY.md"), []byte("User prefers concise answers."), 0600)
			c := memoryFixture()
			searchObject(c, "agents", "defaults")["workspace"] = workspace
			s := newReadinessTestService("LoadState=not-found\n", true)
			s.configPath = filepath.Join(dir, "openclaw.json")
			s.pluginDir = filepath.Join(root, "dist", "extensions")
			searchWrite(t, s.configPath, c)
			s.searchGatewayCall = func(ctx context.Context, method string, params any) (json.RawMessage, error) {
				switch method {
				case "tools.invoke":
					return json.RawMessage(`{"ok":true,"output":{"details":{"provider":"none","model":"fts-only","results":[]}}}`), nil
				case "config.get":
					raw, err := os.ReadFile(s.configPath)
					if err != nil {
						return nil, err
					}
					hash := sha256.Sum256(raw)
					out, _ := json.Marshal(nativeConfigSnapshot{Valid: true, Hash: hex.EncodeToString(hash[:])})
					return out, nil
				case "config.patch":
					raw, err := os.ReadFile(s.configPath)
					if err != nil {
						return nil, err
					}
					var current, patch map[string]any
					json.Unmarshal(raw, &current)
					json.Unmarshal([]byte(params.(map[string]any)["raw"].(string)), &patch)
					// Independent merge implementation emulates native RFC 7396 application.
					var merge func(map[string]any, map[string]any)
					merge = func(dst, p map[string]any) {
						for k, v := range p {
							if v == nil {
								delete(dst, k)
								continue
							}
							if obj, ok := v.(map[string]any); ok {
								target, ok := dst[k].(map[string]any)
								if !ok {
									target = map[string]any{}
									dst[k] = target
								}
								merge(target, obj)
							} else {
								dst[k] = v
							}
						}
					}
					merge(current, patch)
					updated, _ := json.Marshal(current)
					if err := os.WriteFile(s.configPath, updated, 0600); err != nil {
						return nil, err
					}
					if disconnect {
						return nil, errors.New("connection reset after commit")
					}
					return json.RawMessage(`{}`), nil
				}
				return nil, errors.New("unexpected RPC")
			}
			accepted, err := s.StartLongMemory(context.Background(), MemoryUpdate{Enabled: true, Provider: "none", Revision: memoryRevision(c)})
			if err != nil || accepted.Phase != "testing" {
				t.Fatalf("start: %+v %v", accepted, err)
			}
			if op := s.currentOperationSnapshot(); op != nil {
				t.Fatalf("memory build holds global operation lock: %+v", op)
			}
			deadline := time.Now().Add(time.Minute)
			for time.Now().Before(deadline) {
				job := s.memoryJobSnapshot()
				if job.Phase == "failed" {
					t.Fatalf("setup failed: %+v", job)
				}
				if job.Phase == "completed" {
					break
				}
				time.Sleep(20 * time.Millisecond)
			}
			settings, err := s.LongMemorySettings()
			if err != nil || settings.Status != "ready" {
				t.Fatalf("setup not ready: %+v %v", settings, err)
			}
			saved, err := s.readWebSearchConfig()
			if err != nil {
				t.Fatal(err)
			}
			for _, field := range []string{"models", "tools", "channels"} {
				a, _ := json.Marshal(c[field])
				b, _ := json.Marshal(saved[field])
				if string(a) != string(b) {
					t.Fatalf("changed %s", field)
				}
			}
			toggled, _ := cloneConfigMap(saved)
			memoryDefaults(toggled)["enabled"] = false
			if !s.memoryIndexesValid(toggled) {
				t.Fatal("disabled config lost reusable index")
			}
			memoryDefaults(toggled)["enabled"] = true
			if !s.memoryIndexesValid(toggled) {
				t.Fatal("reenabling requires unnecessary rebuild")
			}
			if e := s.setMemoryJob(MemoryJob{Phase: "failed", Code: "MEMORY_AUTH"}); e != nil {
				t.Fatal(e)
			}
			if !s.memoryIndexesValid(saved) {
				t.Fatal("failed recheck erased good index")
			}
			failedSettings, err := s.LongMemorySettings()
			if err != nil || failedSettings.Status != "ready" || failedSettings.CurrentStatus != "ready" || failedSettings.Job.Phase != "failed" {
				t.Fatalf("failed check masked working index: %+v %v", failedSettings, err)
			}
			good := s.memorySuccessSnapshot()
			s.setMemoryJob(*good)
			restarted := &Service{configPath: s.configPath, pluginDir: s.pluginDir}
			restored, err := restarted.LongMemorySettings()
			if err != nil || restored.Status != "ready" {
				t.Fatalf("lost persistent state: %+v %v", restored, err)
			}
		})
	}
}

func TestNativeGeminiMemoryAndSchema(t *testing.T) {
	root := os.Getenv("A100_TEST_MEMORY_RUNTIME")
	if root == "" {
		t.Skip("native runtime not set")
	}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("x-goog-api-key") != "gemini-fixture-key" {
			t.Error("Gemini used wrong credential")
		}
		w.Header().Set("Content-Type", "application/json")
		if strings.HasSuffix(r.URL.Path, ":embedContent") {
			w.Write([]byte(`{"embedding":{"values":[0.1,0.2,0.3]}}`))
			return
		}
		if !strings.HasSuffix(r.URL.Path, ":batchEmbedContents") {
			t.Error("wrong native Gemini route")
		}
		var req struct {
			Requests []any `json:"requests"`
		}
		json.NewDecoder(r.Body).Decode(&req)
		embeddings := []any{}
		for range req.Requests {
			embeddings = append(embeddings, map[string]any{"values": []float64{0.1, 0.2, 0.3}})
		}
		json.NewEncoder(w).Encode(map[string]any{"embeddings": embeddings})
	}))
	defer server.Close()
	dir := t.TempDir()
	c := memoryFixture()
	searchObject(c, "agents", "defaults")["workspace"] = dir
	d, err := prepareMemoryUpdate(c, MemoryUpdate{Enabled: true, Provider: "gemini", APIKey: "gemini-fixture-key", Revision: memoryRevision(c)})
	if err != nil {
		t.Fatal(err)
	}
	searchObject(memoryDefaults(d), "remote")["baseUrl"] = server.URL
	ensureObject(memoryDefaults(d), "store")["path"] = filepath.Join(dir, "index", "{agentId}.sqlite")
	os.WriteFile(filepath.Join(dir, "MEMORY.md"), []byte("User grows apples."), 0600)
	s := &Service{configPath: filepath.Join(dir, "openclaw.json"), pluginDir: filepath.Join(root, "dist", "extensions")}
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	for _, action := range []string{"probe", "index"} {
		if _, err := s.memoryWorker(ctx, map[string]any{"action": action, "config": d, "agents": []string{"main"}}); err != nil {
			t.Fatalf("Gemini %s: %v", action, err)
		}
	}
}

func TestMemoryPartialOverridesAndBuildIdentity(t *testing.T) {
	c := memoryFixture()
	d, e := prepareMemoryUpdate(c, MemoryUpdate{Enabled: true, Provider: "openai", APIKey: "test-key", Revision: memoryRevision(c)})
	if e != nil {
		t.Fatal(e)
	}
	entries := searchObject(d, "agents")["list"].([]any)
	entries[0].(map[string]any)["memorySearch"] = map[string]any{"query": map[string]any{"maxResults": 4}}
	entries[1].(map[string]any)["memorySearch"] = map[string]any{"provider": "none", "model": "", "store": map[string]any{"path": "/independent.sqlite"}}
	if ids := memoryManagedAgents(d); len(ids) != 1 || ids[0] != "main" {
		t.Fatalf("partial inheritance lost: %v", ids)
	}
	before := memoryBuildIdentity(d)
	memoryDefaults(d)["enabled"] = false
	searchObject(memoryDefaults(d), "remote")["apiKey"] = "rotated-key"
	if memoryBuildIdentity(d) != before {
		t.Fatal("toggle/key rotation invalidates index")
	}
	memoryDefaults(d)["model"] = "different"
	if memoryBuildIdentity(d) == before {
		t.Fatal("model change not detected")
	}
}

func TestNativeMemoryResourceAdmission(t *testing.T) {
	root := os.Getenv("A100_TEST_MEMORY_RUNTIME")
	if root == "" {
		t.Skip("native runtime not set")
	}
	policy := filepath.Join(t.TempDir(), "policy.json")
	// Exercise the ARM policy path on the test architecture without changing the host.
	raw, _ := os.ReadFile("../../config/arm-resource-notices.json")
	var resourcePolicy map[string]any
	json.Unmarshal(raw, &resourcePolicy)
	resourcePolicy["architectures"] = []string{"arm64", "x64"}
	resourcePolicy["minimumAvailableBytes"] = 1e16
	raw, _ = json.Marshal(resourcePolicy)
	os.WriteFile(policy, raw, 0600)
	t.Setenv("A100_RESOURCE_NOTICES_PATH", policy)
	s := &Service{pluginDir: filepath.Join(root, "dist", "extensions")}
	c := memoryFixture()
	_, err := s.memoryWorker(context.Background(), map[string]any{"action": "probe", "config": c, "agents": []string{"main"}})
	var m *MemoryError
	if !errors.As(err, &m) || m.Code != "MEMORY_RESOURCE_LIMIT" {
		t.Fatalf("resource check not enforced: %v", err)
	}
}

func TestMemoryFailureKeepsLastSuccessfulIndex(t *testing.T) {
	s := &Service{configPath: filepath.Join(t.TempDir(), "openclaw.json")}
	good := MemoryJob{ID: "good", Phase: "completed", BuildIdentity: "same", Indexes: map[string]string{"main": "fingerprint"}}
	if e := s.saveMemorySuccess(good); e != nil {
		t.Fatal(e)
	}
	if e := s.setMemoryJob(MemoryJob{ID: "failed", Phase: "failed"}); e != nil {
		t.Fatal(e)
	}
	if got := s.memorySuccessSnapshot(); got == nil || got.ID != "good" {
		t.Fatalf("lost last success: %+v", got)
	}
}

func TestMemoryRuntimeMustConfirmProviderAndModel(t *testing.T) {
	c := memoryFixture()
	memory := ensureObject(searchObject(c, "agents", "defaults"), "memorySearch")
	memory["provider"] = "openai"
	memory["model"] = "expected"
	s := &Service{searchGatewayCall: func(context.Context, string, any) (json.RawMessage, error) {
		return json.RawMessage(`{"details":{"provider":"openai","model":"old","results":[]}}`), nil
	}}
	if s.verifyMemoryRuntime(context.Background(), c) == nil {
		t.Fatal("old runtime model accepted")
	}
	s.searchGatewayCall = func(context.Context, string, any) (json.RawMessage, error) {
		return json.RawMessage(`{"ok":true,"output":{"content":[{"type":"text","text":"{\"provider\":\"openai\",\"model\":\"expected\",\"results\":[]}"}]}}`), nil
	}
	if e := s.verifyMemoryRuntime(context.Background(), c); e != nil {
		t.Fatal(e)
	}
}

func TestMemoryKeywordRuntimeResponse(t *testing.T) {
	for _, tc := range []struct {
		name string
		raw  string
		ok   bool
	}{
		{"native keyword response", `{"ok":true,"output":{"content":[{"type":"text","text":"{\"results\":[],\"provider\":\"none\",\"citations\":\"auto\",\"debug\":{}}"}],"details":{"results":[],"provider":"none","citations":"auto","debug":{}}}}`, true},
		{"keyword text response", `{"ok":true,"output":{"content":[{"type":"text","text":"{\"results\":[],\"provider\":\"none\"}"}]}}`, true},
		{"explicit keyword model", `{"details":{"results":[],"provider":"none","model":"fts-only"}}`, true},
		{"unexpected provider", `{"details":{"results":[],"provider":"openai"}}`, false},
		{"unexpected model", `{"details":{"results":[],"provider":"none","model":"old-embedding"}}`, false},
		{"missing results", `{"details":{"provider":"none"}}`, false},
		{"disabled", `{"details":{"results":[],"provider":"none","disabled":true}}`, false},
		{"unavailable", `{"details":{"results":[],"provider":"none","unavailable":true}}`, false},
		{"error", `{"details":{"results":[],"provider":"none","error":"index mismatch"}}`, false},
		{"tool failure", `{"ok":false,"error":{"code":"not_found"}}`, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			c := memoryFixture()
			memory := ensureObject(searchObject(c, "agents", "defaults"), "memorySearch")
			memory["provider"], memory["model"] = "none", ""
			s := &Service{searchGatewayCall: func(context.Context, string, any) (json.RawMessage, error) {
				return json.RawMessage(tc.raw), nil
			}}
			if err := s.verifyMemoryRuntime(context.Background(), c); (err == nil) != tc.ok {
				t.Fatalf("verifyMemoryRuntime() = %v, want success %v", err, tc.ok)
			}
		})
	}
}

func TestMemoryRemoteRuntimeStillRequiresModel(t *testing.T) {
	for _, provider := range []string{"openai", "gemini"} {
		c := memoryFixture()
		memory := ensureObject(searchObject(c, "agents", "defaults"), "memorySearch")
		memory["provider"], memory["model"] = provider, "expected"
		s := &Service{searchGatewayCall: func(context.Context, string, any) (json.RawMessage, error) {
			return json.Marshal(map[string]any{"details": map[string]any{"results": []any{}, "provider": provider}})
		}}
		if s.verifyMemoryRuntime(context.Background(), c) == nil {
			t.Fatalf("accepted missing model for %s", provider)
		}
	}
}

func TestNativeMemoryPlanIncludesPartialOverrides(t *testing.T) {
	root := os.Getenv("A100_TEST_MEMORY_RUNTIME")
	if root == "" {
		t.Skip("native runtime not set")
	}
	before := memoryFixture()
	d, e := prepareMemoryUpdate(before, MemoryUpdate{Enabled: true, Provider: "none", Revision: memoryRevision(before)})
	if e != nil {
		t.Fatal(e)
	}
	entries := searchObject(d, "agents")["list"].([]any)
	entries[0].(map[string]any)["memorySearch"] = map[string]any{"query": map[string]any{"maxResults": 3}}
	entries[1].(map[string]any)["memorySearch"] = map[string]any{"provider": "none", "model": "", "store": map[string]any{"path": "/independent.sqlite"}}
	// The independent agent existed unchanged before this default edit.
	beforeEntries := searchObject(before, "agents")["list"].([]any)
	beforeEntries[1].(map[string]any)["memorySearch"] = entries[1].(map[string]any)["memorySearch"]
	s := &Service{pluginDir: filepath.Join(root, "dist", "extensions")}
	raw, e := s.memoryWorker(context.Background(), map[string]any{"action": "plan", "config": d, "before": before, "agents": []string{"main", "mail_reader"}})
	if e != nil {
		t.Fatal(e)
	}
	var plan struct{ Agents []string }
	json.Unmarshal(raw, &plan)
	if len(plan.Agents) != 1 || plan.Agents[0] != "main" {
		t.Fatalf("incorrect effective inheritance plan: %s", raw)
	}
}
