package orchestrator

import (
	"bytes"
	"context"
	"crypto/sha256"
	"database/sql"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"syscall"
	"time"
)

//go:embed long_memory_worker.mjs
var longMemoryWorker string

type MemoryResourceLimit struct {
	Kind      string  `json:"kind"`
	Value     float64 `json:"value"`
	Threshold float64 `json:"threshold"`
}

type MemoryError struct {
	Code           string
	ResourceLimits []MemoryResourceLimit
}

func (e *MemoryError) Error() string { return e.Code }
func memoryError(code string) error  { return &MemoryError{Code: code} }

type MemoryUpdate struct {
	RequestID          string `json:"requestId,omitempty"`
	Enabled            bool   `json:"enabled"`
	Provider           string `json:"provider"`
	Model              string `json:"model"`
	BaseURL            string `json:"baseUrl"`
	APIKey             string `json:"apiKey"`
	CredentialProvider string `json:"credentialProvider"`
	Revision           string `json:"revision"`
	ConfirmDisable     bool   `json:"confirmDisable"`
	Rebuild            bool   `json:"rebuild"`
}
type MemoryJob struct {
	RequestID        string                `json:"requestId,omitempty"`
	ID               string                `json:"id"`
	Phase            string                `json:"phase"`
	Code             string                `json:"code,omitempty"`
	ResourceLimits   []MemoryResourceLimit `json:"resourceLimits,omitempty"`
	StartedAt        string                `json:"startedAt"`
	CompletedAt      string                `json:"completedAt,omitempty"`
	Revision         string                `json:"revision"`
	Identity         string                `json:"identity,omitempty"`
	Indexes          map[string]string     `json:"indexes,omitempty"`
	BuildIdentity    string                `json:"buildIdentity,omitempty"`
	RuntimeVerified  bool                  `json:"runtimeVerified,omitempty"`
	VerifiedRevision string                `json:"verifiedRevision,omitempty"`
	ConfigSaved      bool                  `json:"configSaved,omitempty"`
}
type MemorySettings struct {
	Enabled         bool            `json:"enabled"`
	Configured      bool            `json:"configured"`
	Provider        string          `json:"provider"`
	Model           string          `json:"model"`
	BaseURL         string          `json:"baseUrl"`
	HasKey          bool            `json:"hasKey"`
	Revision        string          `json:"revision"`
	Status          string          `json:"status"`
	SubmissionState string          `json:"submissionState,omitempty"`
	CurrentStatus   string          `json:"currentStatus"`
	Available       map[string]bool `json:"available"`
	Credentials     []string        `json:"credentials"`
	Agents          []string        `json:"agents"`
	Overrides       []string        `json:"overrides"`
	Job             *MemoryJob      `json:"job,omitempty"`
}
type memoryState struct {
	submissions     map[string]string
	submissionOrder []string
	mu              sync.Mutex
	job             *MemoryJob
	worker          chan struct{}
	fileReader      chan struct{}
	busy            bool
	closing         bool
	done            chan struct{}
	cancel          context.CancelFunc
	validationMu    sync.Mutex
	validationKey   string
	validationAt    time.Time
	validationValid bool
}

// Only fields that govern memory participate in conflicts. Chat models,
// channels, search keys and unrelated plugin settings can change independently.
func memoryRevision(c map[string]any) string {
	plugins := searchObject(c, "plugins")
	entries := map[string]any{}
	allow := map[string]bool{}
	deny := map[string]bool{}
	for _, id := range []string{"memory-core", "openai", "google"} {
		entries[id] = searchObject(plugins, "entries", id)["enabled"]
		for _, v := range configStringSlice(plugins["allow"]) {
			if v == id {
				allow[id] = true
			}
		}
		for _, v := range configStringSlice(plugins["deny"]) {
			if v == id {
				deny[id] = true
			}
		}
	}
	b, _ := json.Marshal(map[string]any{"identity": memoryIdentity(c), "pluginsEnabled": plugins["enabled"], "slot": searchObject(plugins, "slots")["memory"], "entries": entries, "allowRestricted": plugins["allow"] != nil, "allow": allow, "deny": deny})
	h := sha256.Sum256(b)
	return hex.EncodeToString(h[:])
}

// Rebase only the fields owned by the memory editor. Never replace an agents
// array from an old snapshot: current names, models, bindings and tools survive.
func rebaseMemoryConfig(current, before, after map[string]any) (map[string]any, error) {
	if memoryRevision(current) != memoryRevision(before) {
		return nil, memoryError("MEMORY_CONFLICT")
	}
	result, err := cloneConfigMap(current)
	if err != nil {
		return nil, err
	}
	setChanged := func(dst map[string]any, key string, old, next any) {
		a, _ := json.Marshal(old)
		b, _ := json.Marshal(next)
		if !bytes.Equal(a, b) {
			if next == nil {
				delete(dst, key)
			} else {
				dst[key] = next
			}
		}
	}
	setChanged(ensureObject(ensureObject(result, "agents"), "defaults"), "memorySearch", memoryDefaults(before), memoryDefaults(after))
	oldAgents, _ := searchObject(before, "agents")["list"].([]any)
	nextAgents, _ := searchObject(after, "agents")["list"].([]any)
	resultAgents, _ := searchObject(result, "agents")["list"].([]any)
	for _, v := range nextAgents {
		next, _ := v.(map[string]any)
		id := stringValue(next["id"])
		var old map[string]any
		for _, o := range oldAgents {
			a, _ := o.(map[string]any)
			if a["id"] == id {
				old = a
				break
			}
		}
		for _, r := range resultAgents {
			a, _ := r.(map[string]any)
			if a["id"] == id {
				setChanged(a, "memorySearch", old["memorySearch"], next["memorySearch"])
				break
			}
		}
	}
	oldPlugins, nextPlugins := searchObject(before, "plugins"), searchObject(after, "plugins")
	for _, id := range []string{"memory-core", "openai", "google"} {
		old, next := searchObject(oldPlugins, "entries", id), searchObject(nextPlugins, "entries", id)
		if next["enabled"] != old["enabled"] {
			setChanged(ensureObject(ensureObject(ensureObject(result, "plugins"), "entries"), id), "enabled", old["enabled"], next["enabled"])
		}
	}
	if searchObject(oldPlugins, "slots")["memory"] != searchObject(nextPlugins, "slots")["memory"] {
		setChanged(ensureObject(ensureObject(result, "plugins"), "slots"), "memory", searchObject(oldPlugins, "slots")["memory"], searchObject(nextPlugins, "slots")["memory"])
	}
	oldAllow, nextAllow := configStringSlice(oldPlugins["allow"]), configStringSlice(nextPlugins["allow"])
	for _, id := range nextAllow {
		found := false
		for _, old := range oldAllow {
			if old == id {
				found = true
			}
		}
		if !found {
			plugins := ensureObject(result, "plugins")
			allow := configStringSlice(plugins["allow"])
			present := false
			for _, v := range allow {
				if v == id {
					present = true
				}
			}
			if !present {
				plugins["allow"] = append(allow, id)
			}
		}
	}
	return result, nil
}

func memoryIdentity(c map[string]any) string {
	entries, _ := searchObject(c, "agents")["list"].([]any)
	agents := []any{}
	for _, v := range entries {
		a, _ := v.(map[string]any)
		agents = append(agents, map[string]any{"id": a["id"], "workspace": a["workspace"], "memorySearch": a["memorySearch"]})
	}
	raw, _ := json.Marshal(map[string]any{"settings": memoryDefaults(c), "workspace": searchObject(c, "agents", "defaults")["workspace"], "agents": agents, "memory": c["memory"]})
	h := sha256.Sum256(raw)
	return hex.EncodeToString(h[:])
}
func memoryBuildIdentity(c map[string]any) string {
	clone, _ := cloneConfigMap(c)
	strip := func(m map[string]any) {
		delete(m, "enabled")
		delete(searchObject(m, "remote"), "apiKey")
		delete(searchObject(m, "store"), "path")
		if len(searchObject(m, "store")) == 0 {
			delete(m, "store")
		}
	}
	strip(memoryDefaults(clone))
	entries, _ := searchObject(clone, "agents")["list"].([]any)
	for _, v := range entries {
		a, _ := v.(map[string]any)
		strip(searchObject(a, "memorySearch"))
		if len(searchObject(a, "memorySearch")) == 0 {
			delete(a, "memorySearch")
		}
	}
	return memoryIdentity(clone)
}
func memoryDefaults(c map[string]any) map[string]any {
	return searchObject(c, "agents", "defaults", "memorySearch")
}
func memoryAgents(c map[string]any) ([]string, []string) {
	ids, over := []string{}, []string{}
	entries, _ := searchObject(c, "agents")["list"].([]any)
	for _, v := range entries {
		a, _ := v.(map[string]any)
		id := stringValue(a["id"])
		if id == "" {
			continue
		}
		if memoryHasIndividualSettings(searchObject(a, "memorySearch")) {
			over = append(over, id)
		}
		ids = append(ids, id)
	}
	if len(ids) == 0 {
		ids = []string{"main"}
	}
	return ids, over
}

// A100 assigns per-agent index paths even when every agent inherits the same
// search settings. That bookkeeping alone is not an individual configuration.
func memoryHasIndividualSettings(settings map[string]any) bool {
	if len(settings) == 0 {
		return false
	}
	store := searchObject(settings, "store")
	return !(len(settings) == 1 && len(store) == 1 && strings.Contains(filepath.ToSlash(stringValue(store["path"])), "/memory/a100-"))
}

func mForAgent(c map[string]any, id string) map[string]any {
	entries, _ := searchObject(c, "agents")["list"].([]any)
	for _, v := range entries {
		a, _ := v.(map[string]any)
		if a["id"] == id {
			return searchObject(a, "memorySearch")
		}
	}
	return nil
}

// Fully independent agents are outside the default-memory editor's scope.
func memoryManagedAgents(c map[string]any) []string {
	ids, _ := memoryAgents(c)
	result := []string{}
	entries, _ := searchObject(c, "agents")["list"].([]any)
	for _, id := range ids {
		independent := false
		for _, v := range entries {
			a, _ := v.(map[string]any)
			if a["id"] != id {
				continue
			}
			m := searchObject(a, "memorySearch")
			independent = m["provider"] != nil && m["model"] != nil && searchObject(m, "store")["path"] != nil && (m["provider"] == "none" || searchObject(m, "remote")["apiKey"] != nil && searchObject(m, "remote")["baseUrl"] != nil)
		}
		if strings.Contains(filepath.ToSlash(stringValue(searchObject(mForAgent(c, id), "store")["path"])), "/memory/a100-") {
			independent = false
		}
		if !independent {
			result = append(result, id)
		}
	}
	return result
}
func (s *Service) memoryRecordPath() string {
	return filepath.Join(filepath.Dir(s.configPath), "a100-memory-job.json")
}
func (s *Service) memoryJobSnapshot() *MemoryJob {
	s.longMemory.mu.Lock()
	defer s.longMemory.mu.Unlock()
	if s.longMemory.job != nil {
		v := *s.longMemory.job
		return &v
	}
	b, e := os.ReadFile(s.memoryRecordPath())
	if e != nil {
		return nil
	}
	var j MemoryJob
	if json.Unmarshal(b, &j) != nil {
		return nil
	}
	if j.Phase == "building" || j.Phase == "testing" || j.Phase == "saving" {
		j.Phase = "interrupted"
		j.Code = "MEMORY_INTERRUPTED"
	}
	return &j
}
func (s *Service) setMemoryJob(j MemoryJob) error {
	s.longMemory.mu.Lock()
	defer s.longMemory.mu.Unlock()
	v := j
	b, _ := json.Marshal(j)
	if err := writeFileAtomic(s.memoryRecordPath(), b, 0600); err != nil {
		return memoryError("MEMORY_STATE_WRITE")
	}
	s.longMemory.job = &v
	return nil
}
func (s *Service) memorySuccessSnapshot() *MemoryJob {
	b, e := os.ReadFile(filepath.Join(filepath.Dir(s.configPath), "a100-memory-success.json"))
	if e != nil {
		return nil
	}
	var j MemoryJob
	if json.Unmarshal(b, &j) != nil {
		return nil
	}
	return &j
}
func (s *Service) saveMemorySuccess(j MemoryJob) error {
	b, _ := json.Marshal(j)
	if writeFileAtomic(filepath.Join(filepath.Dir(s.configPath), "a100-memory-success.json"), b, 0600) != nil {
		return memoryError("MEMORY_STATE_WRITE")
	}
	return nil
}
func (s *Service) LongMemorySettings() (MemorySettings, error) {
	c, e := s.readWebSearchConfig()
	if e != nil {
		return MemorySettings{}, e
	}
	m := memoryDefaults(c)
	enabled := m["enabled"] != false
	if !memoryPluginsEnabled(c) {
		enabled = false
	}
	r := MemorySettings{Enabled: enabled, Configured: len(m) > 0, Provider: stringValue(m["provider"]), Model: stringValue(m["model"]), BaseURL: stringValue(searchObject(m, "remote")["baseUrl"]), HasKey: searchCredentialPresent(searchObject(m, "remote")["apiKey"]), Revision: memoryRevision(c), Status: "unconfigured", Available: map[string]bool{"none": true}, Credentials: []string{}}
	for _, id := range []string{"openai", "gemini"} {
		plugin := id
		if id == "gemini" {
			plugin = "google"
		}
		_, e := os.Stat(filepath.Join(s.pluginDir, plugin, "memory-embedding-adapter.js"))
		r.Available[id] = e == nil
		if key, ok := searchObject(c, "models", "providers", plugin)["apiKey"].(string); ok && key != "" && key != "__OPENCLAW_REDACTED__" {
			r.Credentials = append(r.Credentials, plugin)
		}
	}
	r.Agents, r.Overrides = memoryAgents(c)
	r.Job = s.memoryJobSnapshot()
	if !r.Enabled {
		r.Status = "disabled"
	} else if r.Configured {
		r.Status = "needs_check"
	}
	if r.Enabled && r.Configured {
		if s.memoryIndexesValid(c) {
			r.Status = "ready"
			if good := s.memorySuccessSnapshot(); good == nil || !good.RuntimeVerified || good.VerifiedRevision != memoryRevision(c) {
				r.Status = "awaiting_activation"
			}
		}
	}
	r.CurrentStatus = r.Status
	if r.Job != nil {
		switch r.Job.Phase {
		case "testing", "building", "saving":
			r.Status = r.Job.Phase
		case "awaiting_activation":
			if r.Enabled {
				r.Status = "awaiting_activation"
			}
		case "failed", "interrupted":
			if r.Enabled && r.CurrentStatus != "ready" && r.CurrentStatus != "awaiting_activation" {
				r.Status = r.Job.Phase
			}
		}
	}

	return r, nil
}
func defaultEmbeddingModel(provider string) string {
	if provider == "gemini" {
		return "gemini-embedding-001"
	}
	if provider == "openai" {
		return "text-embedding-3-small"
	}
	return ""
}
func prepareMemoryUpdate(c map[string]any, u MemoryUpdate) (map[string]any, error) {
	if u.Revision == "" || u.Revision != memoryRevision(c) {
		return nil, memoryError("MEMORY_CONFLICT")
	}
	desired, _ := cloneConfigMap(c)
	defaults := ensureObject(ensureObject(desired, "agents"), "defaults")
	old := memoryDefaults(c)
	if !u.Enabled {
		if old["enabled"] != false && !u.ConfirmDisable {
			return nil, memoryError("MEMORY_CONFIRM_DISABLE")
		}
		ensureObject(defaults, "memorySearch")["enabled"] = false
		return desired, nil
	}
	if stringValue(searchObject(c, "memory")["backend"]) != "" && searchObject(c, "memory")["backend"] != "builtin" {
		return nil, memoryError("MEMORY_CUSTOM_CONFIG")
	}
	if len(searchObject(old, "local")) > 0 || searchObject(old, "multimodal")["enabled"] == true || len(configStringSlice(old["extraPaths"])) > 0 || len(searchObject(old, "remote", "headers")) > 0 || old["inputType"] != nil || old["queryInputType"] != nil || old["documentInputType"] != nil || old["outputDimensionality"] != nil {
		return nil, memoryError("MEMORY_CUSTOM_CONFIG")
	}
	if len(memoryManagedAgents(c)) == 0 {
		return nil, memoryError("MEMORY_CUSTOM_CONFIG")
	}
	if sources := configStringSlice(old["sources"]); len(sources) > 0 && (len(sources) != 1 || sources[0] != "memory") {
		return nil, memoryError("MEMORY_CUSTOM_CONFIG")
	}
	if u.Provider != "none" && u.Provider != "openai" && u.Provider != "gemini" {
		return nil, memoryError("MEMORY_PROVIDER")
	}
	plugins := ensureObject(desired, "plugins")
	if plugins["enabled"] == false {
		return nil, memoryError("MEMORY_PLUGIN_DISABLED")
	}
	if slot := stringValue(searchObject(plugins, "slots")["memory"]); slot != "" && slot != "none" && slot != "memory-core" {
		return nil, memoryError("MEMORY_CUSTOM_CONFIG")
	}
	for _, id := range configStringSlice(plugins["deny"]) {
		if id == "memory-core" || id == u.Provider || u.Provider == "gemini" && id == "google" {
			return nil, memoryError("MEMORY_PLUGIN_DISABLED")
		}
	}
	plugin := u.Provider
	if plugin == "gemini" {
		plugin = "google"
	}
	if len(searchObject(desired, "models", "providers", plugin, "headers")) > 0 {
		return nil, memoryError("MEMORY_CUSTOM_CONFIG")
	}
	for _, id := range []string{"memory-core", plugin} {
		if id == "none" {
			continue
		}
		if searchObject(plugins, "entries", id)["enabled"] == false && id != "memory-core" {
			return nil, memoryError("MEMORY_PLUGIN_DISABLED")
		}
		ensureObject(ensureObject(plugins, "entries"), id)["enabled"] = true
		if allow, ok := plugins["allow"].([]any); ok && !memoryListContains(allow, id) {
			plugins["allow"] = append(allow, id)
		}
	}
	ensureObject(plugins, "slots")["memory"] = "memory-core"
	m := ensureObject(defaults, "memorySearch")
	m["enabled"] = true
	m["provider"] = u.Provider
	m["fallback"] = "none"
	// Only this managed provider block changes; existing sources/ranking stay intact.
	if u.Provider == "none" {
		m["model"] = ""
		hybrid := ensureObject(ensureObject(m, "query"), "hybrid")
		hybrid["enabled"] = true
		ensureObject(ensureObject(m, "store"), "vector")["enabled"] = false
		// Use the native CJK-aware keyword path unless the user chose a tokenizer.
		// This changes the build identity, so the normal staged rebuild protects
		// the live index until the new configuration has been verified.
		fts := ensureObject(ensureObject(m, "store"), "fts")
		if _, configured := fts["tokenizer"]; !configured {
			fts["tokenizer"] = "trigram"
		}
		return desired, nil
	}
	model := strings.TrimSpace(u.Model)
	if model == "" {
		model = defaultEmbeddingModel(u.Provider)
	}
	if len(model) > 160 || strings.ContainsAny(model, "/\\ \r\n\x00?#") {
		return nil, memoryError("MEMORY_MODEL")
	}
	base := strings.TrimRight(strings.TrimSpace(u.BaseURL), "/")
	if base == "" {
		if u.Provider == "openai" {
			base = "https://api.openai.com/v1"
		} else {
			base = "https://generativelanguage.googleapis.com/v1beta"
		}
	}
	parsed, e := url.Parse(base)
	if e != nil || parsed.Scheme != "https" || parsed.Host == "" || parsed.User != nil || parsed.RawQuery != "" || parsed.Fragment != "" {
		return nil, memoryError("MEMORY_ENDPOINT")
	}
	key := strings.TrimSpace(u.APIKey)
	if u.CredentialProvider != "" {
		expected := u.Provider
		if expected == "gemini" {
			expected = "google"
		}
		if expected != u.CredentialProvider || key != "" {
			return nil, memoryError("MEMORY_KEY")
		}
		key, _ = searchObject(c, "models", "providers", expected)["apiKey"].(string)
	}
	if key == "" && old["provider"] == u.Provider {
		key, _ = searchObject(old, "remote")["apiKey"].(string)
	}
	if key == "" || key == "__OPENCLAW_REDACTED__" || len(key) > 8192 || strings.ContainsAny(key, "\r\n\x00") {
		return nil, memoryError("MEMORY_KEY")
	}

	m["model"] = model
	remote := ensureObject(m, "remote")
	remote["apiKey"] = key
	remote["baseUrl"] = base
	remote["nonBatchConcurrency"] = 1
	ensureObject(remote, "batch")["enabled"] = false
	ensureObject(ensureObject(m, "store"), "vector")["enabled"] = true
	return desired, nil
}

func (s *Service) memoryWorker(ctx context.Context, req map[string]any) (json.RawMessage, error) {
	s.longMemory.mu.Lock()
	// Read-only file access must not wait behind a long-running index job.
	// Keep both lanes bounded; writes and index jobs retain their original lane.
	slot := &s.longMemory.worker
	if req["action"] == "files" || req["action"] == "read" {
		slot = &s.longMemory.fileReader
	}
	if *slot == nil {
		*slot = make(chan struct{}, 1)
	}
	slots := *slot
	s.longMemory.mu.Unlock()
	select {
	case slots <- struct{}{}:
		defer func() { <-slots }()
	case <-ctx.Done():
		return nil, memoryError("MEMORY_TIMEOUT")
	}

	runtime := filepath.Dir(s.pluginDir)
	if filepath.Base(runtime) == "dist" {
		runtime = filepath.Dir(runtime)
	}
	req["runtime"] = runtime
	raw, _ := json.Marshal(req)
	node := os.Getenv("OPENCLAW_NODE")
	if node == "" {
		node = "/usr/bin/node"
	}
	cmd := exec.CommandContext(ctx, node, "--input-type=module", "-e", longMemoryWorker)
	cmd.Env = s.commandEnv()
	cmd.Stdin = bytes.NewReader(raw)
	cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true, Pdeathsig: syscall.SIGKILL}
	var out memoryOutputTail
	cmd.Stdout = &out
	cmd.Stderr = io.Discard
	cmd.Cancel = func() error {
		if cmd.Process != nil {
			return syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL)
		}
		return nil
	}
	cmd.WaitDelay = time.Second
	e := cmd.Run()
	if ctx.Err() != nil {
		return nil, memoryError("MEMORY_TIMEOUT")
	}
	marker := []byte("A100_MEMORY_RESULT:")
	at := bytes.LastIndex(out.data, marker)
	if at < 0 {
		return nil, memoryError("MEMORY_OPERATION_FAILED")
	}
	var result struct {
		OK             bool                  `json:"ok"`
		Code           string                `json:"code"`
		Result         json.RawMessage       `json:"result"`
		ResourceLimits []MemoryResourceLimit `json:"resourceLimits"`
	}
	if json.Unmarshal(bytes.TrimSpace(out.data[at+len(marker):]), &result) != nil {
		return nil, memoryError("MEMORY_OPERATION_FAILED")
	}
	if e != nil || !result.OK {
		failure := &MemoryError{Code: result.Code}
		if result.Code == "MEMORY_RESOURCE_LIMIT" {
			failure.ResourceLimits = result.ResourceLimits
		}
		return nil, failure
	}
	return result.Result, nil
}
func (s *Service) commitMemoryConfig(ctx context.Context, before, after map[string]any) error {
	s.configMu.Lock()
	defer s.configMu.Unlock()
	current, e := s.readWebSearchConfig()
	if e != nil {
		return e
	}
	if memoryRevision(current) != memoryRevision(before) {
		return memoryError("MEMORY_CONFLICT")
	}
	raw, e := s.searchCall(ctx, "config.get", map[string]any{})
	if e != nil {
		return memoryError("MEMORY_GATEWAY")
	}
	var snapshot nativeConfigSnapshot
	if json.Unmarshal(raw, &snapshot) != nil || !snapshot.Valid || snapshot.Hash == "" {
		return memoryError("MEMORY_GATEWAY")
	}
	data, e := os.ReadFile(s.configPath)
	if e != nil {
		return e
	}
	h := sha256.Sum256(data)
	if hex.EncodeToString(h[:]) != snapshot.Hash {
		return memoryError("MEMORY_CONFLICT")
	}
	// config.get may observe a newer, unrelated edit than the first local read.
	// Rebase against the exact unredacted file verified by its native hash.
	if json.Unmarshal(data, &current) != nil || current == nil {
		return memoryError("MEMORY_CONFLICT")
	}
	rebased, err := rebaseMemoryConfig(current, before, after)
	if err != nil {
		return err
	}
	// Subsequent verification and persistence must use exactly what was committed.
	for key := range after {
		delete(after, key)
	}
	for key, value := range rebased {
		after[key] = value
	}
	patch, changed := createJSONMergePatch(current, after)
	if !changed {
		return nil
	}
	b, _ := json.Marshal(patch)
	params := map[string]any{"baseHash": snapshot.Hash, "raw": string(b), "note": "A100 long-term memory"}
	if paths := changedArrayPaths(current, after, ""); len(paths) > 0 {
		params["replacePaths"] = paths
	}
	_, e = s.searchCall(ctx, "config.patch", params)
	if e != nil {
		saved, readErr := s.readWebSearchConfig()
		if readErr != nil || memoryRevision(saved) != memoryRevision(after) {
			return memoryError("MEMORY_SAVE_UNCONFIRMED")
		}
	}
	return nil
}

// Allows a lost HTTP reply to be reconciled without replaying a mutation.
func (s *Service) MemorySubmissionState(requestID string) string {
	if requestID == "" {
		return ""
	}
	s.longMemory.mu.Lock()
	phase := s.longMemory.submissions[requestID]
	s.longMemory.mu.Unlock()
	if phase != "" {
		return phase
	}
	if job := s.memoryJobSnapshot(); job != nil && job.RequestID == requestID {
		return "accepted"
	}
	return "not_received"
}

func (s *Service) StartLongMemory(ctx context.Context, u MemoryUpdate) (result *MemoryJob, resultErr error) {
	if u.RequestID != "" && !regexp.MustCompile(`^[a-zA-Z0-9-]{16,64}$`).MatchString(u.RequestID) {
		return nil, memoryError("MEMORY_OPERATION_FAILED")
	}
	if u.RequestID != "" {
		s.longMemory.mu.Lock()
		if s.longMemory.submissions == nil {
			s.longMemory.submissions = map[string]string{}
		}
		if s.longMemory.submissions[u.RequestID] != "" {
			var existing *MemoryJob
			if job := s.longMemory.job; job != nil && job.RequestID == u.RequestID {
				copy := *job
				existing = &copy
			}
			s.longMemory.mu.Unlock()
			if existing != nil {
				return existing, nil
			}
			return nil, memoryError("MEMORY_BUSY")
		}
		// A reload or preserved installation may still have this accepted job.
		s.longMemory.mu.Unlock()
		saved := s.memoryJobSnapshot()
		s.longMemory.mu.Lock()
		if saved != nil && saved.RequestID == u.RequestID {
			s.longMemory.mu.Unlock()
			return saved, nil
		}
		if s.longMemory.submissions[u.RequestID] != "" {
			s.longMemory.mu.Unlock()
			return nil, memoryError("MEMORY_BUSY")
		}
		s.longMemory.submissions[u.RequestID] = "pending"
		s.longMemory.submissionOrder = append(s.longMemory.submissionOrder, u.RequestID)
		if len(s.longMemory.submissionOrder) > 64 {
			delete(s.longMemory.submissions, s.longMemory.submissionOrder[0])
			s.longMemory.submissionOrder = s.longMemory.submissionOrder[1:]
		}
		s.longMemory.mu.Unlock()
		defer func() {
			s.longMemory.mu.Lock()
			defer s.longMemory.mu.Unlock()
			if resultErr != nil {
				s.longMemory.submissions[u.RequestID] = "rejected"
			} else {
				s.longMemory.submissions[u.RequestID] = "accepted"
			}
		}()
	}
	s.longMemory.mu.Lock()
	if s.longMemory.busy || s.longMemory.closing {
		s.longMemory.mu.Unlock()
		return nil, memoryError("MEMORY_BUSY")
	}
	s.longMemory.busy = true
	s.longMemory.done = make(chan struct{})
	done := s.longMemory.done
	jobCtx, cancel := context.WithTimeout(s.runtimeContext(), 20*time.Minute)
	s.longMemory.cancel = cancel
	s.longMemory.mu.Unlock()
	release := func() {
		cancel()
		s.longMemory.mu.Lock()
		s.longMemory.busy = false
		s.longMemory.cancel = nil
		close(done)
		s.longMemory.mu.Unlock()
	}
	before, e := s.readWebSearchConfig()
	if e != nil {
		release()
		return nil, e
	}
	desired, e := prepareMemoryUpdate(before, u)
	if e != nil {
		release()
		return nil, e
	}
	if u.Enabled {
		p := u.Provider
		if p == "gemini" {
			p = "google"
		}
		if p != "none" {
			if _, err := os.Stat(filepath.Join(s.pluginDir, p, "memory-embedding-adapter.js")); err != nil {
				release()
				return nil, memoryError("MEMORY_PROVIDER")
			}
		}
	}
	if e := s.RequireGatewayReady(ctx); e != nil {
		release()
		return nil, e
	}
	reuseIndex := !u.Rebuild && s.memoryIndexesValid(desired)
	job := MemoryJob{ID: gatewayRequestID(), RequestID: u.RequestID, Phase: "testing", StartedAt: time.Now().Format(time.RFC3339), Revision: memoryRevision(before)}
	if ctx.Err() != nil {
		release()
		return nil, memoryError("MEMORY_TIMEOUT")
	}
	if e := s.setMemoryJob(job); e != nil {
		release()
		return nil, e
	}
	accepted := job
	go func() {
		defer release()
		err := s.runMemorySetup(jobCtx, before, desired, &job, !reuseIndex)
		if err != nil {
			job.Phase = "failed"
			job.Code = "MEMORY_OPERATION_FAILED"
			var typed *MemoryError
			if errors.As(err, &typed) {
				job.Code = typed.Code
				job.ResourceLimits = typed.ResourceLimits
			}
			if jobCtx.Err() != nil {
				job.Code = "MEMORY_TIMEOUT"
				if errors.Is(jobCtx.Err(), context.Canceled) {
					job.Phase, job.Code = "interrupted", "MEMORY_INTERRUPTED"
				}
			}
		} else {
			job.Phase = "completed"
			job.Revision = memoryRevision(desired)
			job.Identity = memoryIdentity(desired)
			job.BuildIdentity = memoryBuildIdentity(desired)
			s.pruneMemoryIndexes(desired)
		}
		if job.Code == "MEMORY_SAVED_CHECK_PENDING" {
			job.Phase = "awaiting_activation"
			job.Identity = memoryIdentity(desired)
			job.BuildIdentity = memoryBuildIdentity(desired)
		}
		job.CompletedAt = time.Now().Format(time.RFC3339)
		if u.Enabled && len(job.Indexes) > 0 && (job.Phase == "completed" || job.Phase == "awaiting_activation") {
			if err := s.saveMemorySuccess(job); err != nil {
				job.Phase = "failed"
				job.Code = "MEMORY_STATE_WRITE"
			}
		}
		if err := s.setMemoryJob(job); err != nil {
			job.Phase, job.Code = "failed", "MEMORY_STATE_WRITE"
			s.longMemory.mu.Lock()
			s.longMemory.job = &job
			s.longMemory.mu.Unlock()
		}
	}()
	return &accepted, nil
}
func (s *Service) acquireMemoryCommit(ctx context.Context) (*channelOperationLease, error) {
	waitCtx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	for {
		lease, err := s.acquireOperation("memory-config", "")
		if err == nil {
			return lease, nil
		}
		var busy *ChannelOperationBusyError
		if !errors.As(err, &busy) {
			return nil, err
		}
		select {
		case <-waitCtx.Done():
			return nil, memoryError("MEMORY_BUSY")
		case <-time.After(200 * time.Millisecond):
		}
	}
}

func (s *Service) runMemorySetup(ctx context.Context, before, desired map[string]any, job *MemoryJob, force bool) error {
	newIndexDir := ""
	defer func() {
		if newIndexDir == "" {
			return
		}
		// Never remove an index referenced by a committed or externally edited config.
		current, err := s.readWebSearchConfig()
		if err != nil {
			return
		}
		raw, _ := json.Marshal(current)
		if !bytes.Contains(raw, []byte(newIndexDir)) {
			_ = os.RemoveAll(newIndexDir)
		}
	}()
	enabled := memoryDefaults(desired)["enabled"] != false
	if enabled {
		probeCtx, cancel := context.WithTimeout(ctx, 45*time.Second)
		ids := memoryManagedAgents(desired)
		_, e := s.memoryWorker(probeCtx, map[string]any{"action": "probe", "config": desired, "agents": ids})
		cancel()
		if e != nil {
			return e
		}
		if force {
			ids := memoryManagedAgents(desired)
			if len(ids) == 0 {
				return memoryError("MEMORY_CUSTOM_CONFIG")
			}
			state, e := s.stateDir()
			if e != nil {
				return e
			}
			dir := filepath.Join(state, "memory", "a100-"+job.ID)
			newIndexDir = dir
			if e = os.MkdirAll(dir, 0700); e != nil {
				return e
			}
			// A new path means the running Gateway keeps its original index until commit.
			planRaw, planErr := s.memoryWorker(ctx, map[string]any{"action": "plan", "config": desired, "before": before, "agents": ids})
			if planErr != nil {
				return planErr
			}
			var plan struct {
				Agents []string `json:"agents"`
			}
			if json.Unmarshal(planRaw, &plan) != nil {
				return memoryError("MEMORY_OPERATION_FAILED")
			}
			ids = plan.Agents
			entries, _ := searchObject(desired, "agents")["list"].([]any)
			if len(entries) == 0 {
				ensureObject(memoryDefaults(desired), "store")["path"] = filepath.Join(dir, "{agentId}.sqlite")
			} else {
				for _, v := range entries {
					a, _ := v.(map[string]any)
					for _, id := range ids {
						if a["id"] == id {
							ensureObject(ensureObject(a, "memorySearch"), "store")["path"] = filepath.Join(dir, id+".sqlite")
						}
					}
				}
			}
			job.Phase = "building"
			if e := s.setMemoryJob(*job); e != nil {
				_ = os.RemoveAll(dir)
				return e
			}
			_, e = s.memoryWorker(ctx, map[string]any{"action": "index", "config": desired, "agents": ids})
			if e != nil {
				_ = os.RemoveAll(dir)
				return e
			}
		}
	}
	job.Phase = "saving"
	if e := s.setMemoryJob(*job); e != nil {
		return e
	}
	// Wait briefly for another configuration operation, without holding its lock
	// during indexing or restarting any unrelated service.
	lease, e := s.acquireMemoryCommit(ctx)
	if e != nil {
		return memoryError("MEMORY_BUSY")
	}
	e = s.commitMemoryConfig(ctx, before, desired)
	lease.Release()
	if e != nil {
		return e
	}
	job.ConfigSaved = true
	job.Revision = memoryRevision(desired)
	if e := s.setMemoryJob(*job); e != nil {
		return e
	}
	// Persist index validation independently from runtime activation. A failed
	// control connection cannot erase a successfully built generation.
	current, err := s.readWebSearchConfig()
	if err != nil || memoryIdentity(current) != memoryIdentity(desired) {
		return memoryError("MEMORY_CONFLICT")
	}
	if enabled {
		job.Indexes, err = s.memoryIndexFingerprints(desired)
		if err != nil {
			return memoryError("MEMORY_SAVED_CHECK_PENDING")
		}
	}
	activationCtx, cancel := context.WithTimeout(ctx, 90*time.Second)
	defer cancel()
	if err := s.WaitForGatewayReady(activationCtx); err != nil {
		return memoryError("MEMORY_SAVED_CHECK_PENDING")
	}
	if enabled {
		if err := s.verifyMemoryRuntime(activationCtx, desired); err != nil {
			return memoryError("MEMORY_SAVED_CHECK_PENDING")
		}
	}
	current, err = s.readWebSearchConfig()
	if err != nil || memoryIdentity(current) != memoryIdentity(desired) {
		return memoryError("MEMORY_CONFLICT")
	}
	job.RuntimeVerified = true
	job.VerifiedRevision = memoryRevision(desired)

	return nil
}

// Read-only checks compare native index metadata with the last successful native
// validation. Do not replicate the runtime's provider/scope identity algorithm.
func memoryIndexPaths(c map[string]any, configPath string) map[string]string {
	ids := memoryManagedAgents(c)
	paths := map[string]string{}
	for _, id := range ids {
		m := memoryDefaults(c)
		var override map[string]any
		entries, _ := searchObject(c, "agents")["list"].([]any)
		for _, v := range entries {
			a, _ := v.(map[string]any)
			if a["id"] == id {
				override = searchObject(a, "memorySearch")
				break
			}
		}
		if override["enabled"] == false || (override["enabled"] == nil && m["enabled"] == false) {
			continue
		}
		p := stringValue(searchObject(override, "store")["path"])
		if p == "" {
			p = stringValue(searchObject(m, "store")["path"])
		}
		if p == "" {
			p = filepath.Join(filepath.Dir(configPath), "memory", "{agentId}.sqlite")
		}
		paths[id] = strings.ReplaceAll(p, "{agentId}", id)
	}
	return paths
}
func (s *Service) memoryIndexFingerprints(c map[string]any) (map[string]string, error) {
	out := map[string]string{}
	for id, p := range memoryIndexPaths(c, s.configPath) {
		meta, _, err := readMemoryIndexMeta(p)
		if err != nil || len(meta) == 0 {
			return nil, memoryError("MEMORY_INDEX_INVALID")
		}
		var identity map[string]any
		if err := json.Unmarshal([]byte(meta), &identity); err != nil {
			return nil, err
		}
		// An empty index gains vectorDims when the first memory is added; this
		// is a normal background update, not a change of configured identity.
		delete(identity, "vectorDims")
		canonical, _ := json.Marshal(identity)
		h := sha256.Sum256(canonical)
		out[id] = hex.EncodeToString(h[:])
	}
	if len(out) == 0 {
		return nil, memoryError("MEMORY_INDEX_INVALID")
	}
	return out, nil
}
func (s *Service) memoryIndexesValid(c map[string]any) bool {
	job := s.memorySuccessSnapshot()
	if job == nil {
		job = s.memoryJobSnapshot()
	}
	if job == nil || (job.Phase != "completed" && job.Phase != "awaiting_activation") || (job.BuildIdentity != "" && job.BuildIdentity != memoryBuildIdentity(c)) || (job.BuildIdentity == "" && job.Identity != memoryIdentity(c)) || len(job.Indexes) == 0 {
		return false
	}
	// Coalesce concurrent readers and cache index validation briefly. File/WAL
	// metadata and configuration changes invalidate immediately; no Node or model call.
	s.longMemory.validationMu.Lock()
	defer s.longMemory.validationMu.Unlock()
	keyData, _ := json.Marshal(job)
	key := memoryBuildIdentity(c) + string(keyData)
	cachePaths := memoryIndexPaths(c, s.configPath)
	ids := make([]string, 0, len(cachePaths))
	for id := range cachePaths {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	for _, id := range ids {
		p := cachePaths[id]
		key += id + p
		for _, file := range []string{p, p + "-wal"} {
			if info, err := os.Stat(file); err == nil {
				stat, _ := info.Sys().(*syscall.Stat_t)
				inode := uint64(0)
				if stat != nil {
					inode = stat.Ino
				}
				key += fmt.Sprintf("%s:%d:%d:%d", file, info.Size(), info.ModTime().UnixNano(), inode)
			} else {
				key += file + ":missing"
			}
		}
	}
	keyHash := sha256.Sum256([]byte(key))
	cacheKey := hex.EncodeToString(keyHash[:])
	if s.longMemory.validationKey == cacheKey && time.Since(s.longMemory.validationAt) < 5*time.Second {
		return s.longMemory.validationValid
	}
	valid := false
	defer func() {
		s.longMemory.validationKey = cacheKey
		s.longMemory.validationAt = time.Now()
		s.longMemory.validationValid = valid
	}()
	enabledConfig, _ := cloneConfigMap(c)
	memoryDefaults(enabledConfig)["enabled"] = true
	current, err := s.memoryIndexFingerprints(enabledConfig)
	if err != nil || len(current) != len(job.Indexes) {
		return false
	}
	for id, fingerprint := range current {
		if job.Indexes[id] != fingerprint {
			return false
		}
	}
	valid = true
	return true
}

// Inspection never initializes OpenClaw or a remote provider.
func readMemoryIndexMeta(file string) (string, int, error) {
	return readMemoryIndex(file, false)
}
func readMemoryIndex(file string, withCount bool) (string, int, error) {
	if !filepath.IsAbs(file) {
		return "", 0, memoryError("MEMORY_PATH")
	}
	if _, e := os.Stat(file); e != nil {
		return "", 0, e
	}
	u := &url.URL{Scheme: "file", Path: filepath.ToSlash(file), RawQuery: "mode=ro"}
	db, e := sql.Open("sqlite", u.String())
	if e != nil {
		return "", 0, e
	}
	defer db.Close()
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	var value string
	if e = db.QueryRowContext(ctx, "SELECT value FROM meta WHERE key='memory_index_meta_v1'").Scan(&value); e != nil {
		return "", 0, e
	}
	var count int
	if withCount {
		if e = db.QueryRowContext(ctx, "SELECT count(*) FROM chunks").Scan(&count); e != nil {
			return "", 0, e
		}
	}
	return value, count, nil
}
func inspectMemoryIndex(file string) (string, int, error) {
	value, count, err := readMemoryIndex(file, true)
	if err != nil {
		return "", 0, err
	}
	var meta map[string]any
	if err = json.Unmarshal([]byte(value), &meta); err != nil {
		return "", 0, err
	}
	return stringValue(meta["model"]), count, nil
}

// Keep only the tail containing the structured result, even if native logging is noisy.
type memoryOutputTail struct{ data []byte }

func (b *memoryOutputTail) Write(p []byte) (int, error) {
	const limit = 1024 * 1024
	n := len(p)
	if len(p) >= limit {
		b.data = append(b.data[:0], p[len(p)-limit:]...)
		return n, nil
	}
	if excess := len(b.data) + len(p) - limit; excess > 0 {
		b.data = b.data[excess:]
	}
	b.data = append(b.data, p...)
	return n, nil
}
func (s *Service) MemoryFiles(ctx context.Context, action, agent, path, content, revision string) (json.RawMessage, error) {
	if len(content) > 256*1024 {
		return nil, memoryError("MEMORY_FILE_TOO_LARGE")
	}
	if action == "write" || action == "delete" {
		s.longMemory.mu.Lock()
		if s.longMemory.busy {
			s.longMemory.mu.Unlock()
			return nil, memoryError("MEMORY_BUSY")
		}
		s.longMemory.busy = true
		s.longMemory.mu.Unlock()
		defer func() { s.longMemory.mu.Lock(); s.longMemory.busy = false; s.longMemory.mu.Unlock() }()
	}
	c, e := s.readWebSearchConfig()
	if e != nil {
		return nil, e
	}
	ids, over := memoryAgents(c)
	_ = over
	found := false
	for _, id := range ids {
		if id == agent {
			found = true
		}
	}
	if !found {
		return nil, memoryError("MEMORY_AGENT")
	}
	return s.memoryWorker(ctx, map[string]any{"action": action, "config": c, "agentId": agent, "path": path, "content": content, "revision": revision})
}

// Remove only old A100-owned index generations, never source memories or external indexes.
func (s *Service) pruneMemoryIndexes(c map[string]any) {
	root := filepath.Join(filepath.Dir(s.configPath), "memory")
	entries, e := os.ReadDir(root)
	if e != nil {
		return
	}
	owned := regexp.MustCompile(`^a100-[a-f0-9]{24}$`)
	type generation struct {
		name string
		at   time.Time
	}
	list := []generation{}
	raw, _ := json.Marshal(c)
	for _, entry := range entries {
		if !entry.IsDir() || !owned.MatchString(entry.Name()) {
			continue
		}
		info, e := entry.Info()
		if e == nil {
			list = append(list, generation{entry.Name(), info.ModTime()})
		}
	}
	sort.Slice(list, func(i, j int) bool { return list[i].at.After(list[j].at) })
	for n, g := range list {
		if n < 3 || bytes.Contains(raw, []byte(g.name)) {
			continue
		}
		_ = os.RemoveAll(filepath.Join(root, g.name))
	}
}

func (s *Service) verifyMemoryRuntime(ctx context.Context, c map[string]any) error {
	for id := range memoryIndexPaths(c, s.configPath) {
		raw, e := s.searchCall(ctx, "tools.invoke", map[string]any{"name": "memory_search", "agentId": id, "sessionKey": "agent:" + id + ":a100-memory-check", "args": map[string]any{"query": "A100 memory verification", "maxResults": 1, "minScore": 0, "corpus": "memory"}})
		if e != nil {
			return e
		}
		var result map[string]any
		if json.Unmarshal(raw, &result) != nil {
			return memoryError("MEMORY_SAVED_CHECK_PENDING")
		}
		// tools.invoke returns {ok, output}; reject transport/tool errors.
		if ok, exists := result["ok"]; exists && ok != true {
			return memoryError("MEMORY_SAVED_CHECK_PENDING")
		}
		if output, ok := result["output"].(map[string]any); ok {
			result = output
		}
		if result["isError"] == true {
			return memoryError("MEMORY_SAVED_CHECK_PENDING")
		}
		// Native RPC wraps tool output; prefer structured details, then JSON text.
		if r, ok := result["result"].(map[string]any); ok {
			result = r
		}
		if d, ok := result["details"].(map[string]any); ok {
			result = d
		} else if content, ok := result["content"].([]any); ok {
			for _, v := range content {
				item, _ := v.(map[string]any)
				if text, ok := item["text"].(string); ok {
					var parsed map[string]any
					if json.Unmarshal([]byte(text), &parsed) == nil {
						result = parsed
						break
					}
				}
			}
		}
		expected := memoryDefaults(c)
		entries, _ := searchObject(c, "agents")["list"].([]any)
		provider, model := expected["provider"], expected["model"]
		for _, v := range entries {
			a, _ := v.(map[string]any)
			if a["id"] == id {
				m := searchObject(a, "memorySearch")
				if m["provider"] != nil {
					provider = m["provider"]
				}
				if m["model"] != nil {
					model = m["model"]
				}
			}
		}
		modelMatches := result["model"] == model
		if provider == "none" {
			// OpenClaw 2026.6.8 omits model in keyword-only memory_search
			// responses. "fts-only" identifies SQLite chunks, not a required
			// runtime model. Do not relax model checks for remote providers.
			modelMatches = result["model"] == nil || result["model"] == "" || result["model"] == "fts-only"
		}
		_, hasResults := result["results"].([]any)
		if !hasResults || result["disabled"] == true || result["unavailable"] == true || result["error"] != nil || result["provider"] != provider || !modelMatches {
			return memoryError("MEMORY_SAVED_CHECK_PENDING")
		}
	}
	return nil
}

// memoryPluginsEnabled reflects the current native plugin policy without a network call.
func memoryPluginsEnabled(c map[string]any) bool {
	p := searchObject(c, "plugins")
	slot := stringValue(searchObject(p, "slots")["memory"])
	if p["enabled"] == false || (slot != "" && slot != "memory-core") {
		return false
	}
	ids := []string{"memory-core"}
	provider := stringValue(memoryDefaults(c)["provider"])
	if provider == "gemini" {
		provider = "google"
	}
	if provider != "" && provider != "none" && provider != "auto" {
		ids = append(ids, provider)
	}
	allow, deny := configStringSlice(p["allow"]), configStringSlice(p["deny"])
	for _, id := range ids {
		if searchObject(p, "entries", id)["enabled"] == false {
			return false
		}
		allowed := len(allow) == 0
		for _, value := range allow {
			if value == id {
				allowed = true
			}
		}
		if !allowed {
			return false
		}
		for _, value := range deny {
			if value == id {
				return false
			}
		}
	}
	return true
}

// CheckLongMemoryActivation checks the existing config/index; it never rebuilds
// an index or replays a save, and is only called explicitly by the user.
func (s *Service) CheckLongMemoryActivation(ctx context.Context) (MemorySettings, error) {
	s.longMemory.mu.Lock()
	if s.longMemory.busy || s.longMemory.closing {
		s.longMemory.mu.Unlock()
		return MemorySettings{}, memoryError("MEMORY_BUSY")
	}
	s.longMemory.busy = true
	s.longMemory.done = make(chan struct{})
	done := s.longMemory.done
	checkCtx, cancel := context.WithTimeout(ctx, 45*time.Second)
	s.longMemory.cancel = cancel
	s.longMemory.mu.Unlock()
	defer func() {
		cancel()
		s.longMemory.mu.Lock()
		s.longMemory.busy = false
		s.longMemory.cancel = nil
		close(done)
		s.longMemory.mu.Unlock()
	}()
	c, err := s.readWebSearchConfig()
	if err != nil {
		return MemorySettings{}, err
	}
	if !memoryPluginsEnabled(c) {
		return s.LongMemorySettings()
	}
	if !s.memoryIndexesValid(c) {
		return s.LongMemorySettings()
	}
	if err = s.RequireGatewayReady(checkCtx); err != nil {
		return MemorySettings{}, memoryError("MEMORY_GATEWAY")
	}
	if err = s.verifyMemoryRuntime(checkCtx, c); err != nil {
		return MemorySettings{}, memoryError("MEMORY_SAVED_CHECK_PENDING")
	}
	s.configMu.Lock()
	defer s.configMu.Unlock()
	current, err := s.readWebSearchConfig()
	if err != nil {
		return MemorySettings{}, err
	}
	if memoryRevision(current) != memoryRevision(c) {
		return MemorySettings{}, memoryError("MEMORY_CONFLICT")
	}
	good := s.memorySuccessSnapshot()
	if good == nil {
		return s.LongMemorySettings()
	}
	good.RuntimeVerified, good.VerifiedRevision = true, memoryRevision(c)
	good.Phase, good.Code = "completed", ""
	if err = s.saveMemorySuccess(*good); err != nil {
		return MemorySettings{}, err
	}
	if job := s.memoryJobSnapshot(); job != nil && job.ID == good.ID && job.Phase == "awaiting_activation" {
		job.Phase, job.Code, job.RuntimeVerified, job.VerifiedRevision = "completed", "", true, good.VerifiedRevision
		if err = s.setMemoryJob(*job); err != nil {
			return MemorySettings{}, err
		}
	}
	return s.LongMemorySettings()
}

// StopMemoryTasks closes admission first, cancels work, then waits for its
// durable terminal record. The upgrade helper still owns service replacement.
func (s *Service) StopMemoryTasks(ctx context.Context) error {
	s.longMemory.mu.Lock()
	s.longMemory.closing = true
	cancel, done := s.longMemory.cancel, s.longMemory.done
	s.longMemory.mu.Unlock()
	if cancel != nil {
		cancel()
	}
	if done == nil {
		return nil
	}
	select {
	case <-done:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}
