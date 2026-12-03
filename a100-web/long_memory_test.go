package main

import (
	"encoding/json"
	"net/http/httptest"
	"openclaw-orchestrator/orchestrator"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestMemoryFileRequestBoundary(t *testing.T) {
	for _, content := range []string{strings.Repeat("文", 80000), strings.Repeat("\x00", 256*1024)} {
		body, _ := json.Marshal(map[string]any{"agent": "main", "path": "MEMORY.md", "content": content, "revision": "missing"})
		req := httptest.NewRequest("PUT", "/", strings.NewReader(string(body)))
		req.Header.Set("Content-Type", "application/json")
		var value struct{ Agent, Path, Content, Revision string }
		w := httptest.NewRecorder()
		if e := decodeMemoryFileBody(w, req, &value); e != nil || value.Content != content {
			t.Fatalf("valid UTF-8 payload rejected: %v", e)
		}
	}
	req := httptest.NewRequest("PUT", "/", strings.NewReader(`{"agent":"main","error":"UI field"}`))
	req.Header.Set("Content-Type", "application/json")
	var v struct{ Agent string }
	if decodeMemoryFileBody(httptest.NewRecorder(), req, &v) == nil {
		t.Fatal("unknown field accepted")
	}
}

func TestLongMemoryHandlerAcceptsSettingsDTO(t *testing.T) {
	config := filepath.Join(t.TempDir(), "openclaw.json")
	if err := os.WriteFile(config, []byte(`{}`), 0600); err != nil {
		t.Fatal(err)
	}
	service := orchestrator.New(orchestrator.Config{ConfigPath: config})
	s := &openClawService{service: service}
	req := httptest.NewRequest("PUT", "/api/v1/openclaw/long-memory", strings.NewReader(`{"enabled":true,"provider":"none","model":"","baseUrl":"","apiKey":"","credentialProvider":"","revision":"stale","confirmDisable":false,"rebuild":false,"requestId":"0123456789abcdef0123456789abcdef"}`))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-STA100-Request", "1")
	w := httptest.NewRecorder()
	s.longMemoryHandler(w, req)
	if w.Code != 409 || !strings.Contains(w.Body.String(), "MEMORY_CONFLICT") {
		t.Fatalf("DTO rejected before revision validation: %d %s", w.Code, w.Body.String())
	}
}
