package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"openclaw-orchestrator/orchestrator"
)

// Exercise the real HTTP route and orchestrator validation. Only the final
// OpenClaw process is replaced; no model calls or mail delivery are performed.
func TestMailChatSourcePolicyAcrossLanguages(t *testing.T) {
	api := testMailAgentAPI(t)
	dir := t.TempDir()
	bin := filepath.Join(dir, "openclaw")
	promptPath := filepath.Join(dir, "prompt.txt")
	t.Setenv("A100_TEST_MAIL_PROMPT", promptPath)
	script := `#!/bin/sh
set -eu
[ "$1" = agent ] || exit 2
while [ "$#" -gt 0 ]; do
  if [ "$1" = --message ]; then printf '%s' "$2" > "$A100_TEST_MAIL_PROMPT"; break; fi
  shift
done
printf '%s\n' '{"status":"ok","payloads":[{"text":"test reply"}]}'
`
	if err := os.WriteFile(bin, []byte(script), 0o700); err != nil {
		t.Fatal(err)
	}
	config := filepath.Join(dir, "openclaw.json")
	if err := os.WriteFile(config, []byte(`{"agents":{"defaults":{"timeoutSeconds":7200},"list":[{"id":"mail_reader"}]}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	api.openClaw = &openClawService{service: orchestrator.New(orchestrator.Config{BinaryPath: bin, ConfigPath: config, StateDir: dir})}
	for _, lang := range []string{"zh", "en", "fr"} {
		for _, tc := range []struct {
			name     string
			internet bool
			domains  []string
			status   int
		}{
			{"offline", false, nil, http.StatusOK},
			{"offline-ignores-domains", false, []string{"https://invalid/path"}, http.StatusOK},
			{"online", true, nil, http.StatusOK},
			{"online-domain", true, []string{"example.com"}, http.StatusOK},
			{"invalid-domain", true, []string{"https://invalid/path"}, http.StatusBadRequest},
		} {
			t.Run(lang+"/"+tc.name, func(t *testing.T) {
				_ = os.Remove(promptPath)
				body, err := json.Marshal(map[string]any{"message": "Summarize unread messages", "sessionKey": "a100-mail-reader", "lang": lang, "internetSearch": tc.internet, "allowlist": tc.domains})
				if err != nil {
					t.Fatal(err)
				}
				req := httptest.NewRequest(http.MethodPost, "/api/v1/mail-agent/chat", bytes.NewReader(body))
				req.Header.Set("Content-Type", "application/json")
				req.Header.Set("X-STA100-Request", "1")
				rec := httptest.NewRecorder()
				api.ServeHTTP(rec, req)
				if rec.Code != tc.status {
					t.Fatalf("response = %d %s", rec.Code, rec.Body.String())
				}
				prompt, err := os.ReadFile(promptPath)
				if tc.status != http.StatusOK {
					if !os.IsNotExist(err) || !strings.Contains(rec.Body.String(), "INVALID_SOURCE_POLICY") {
						t.Fatalf("invalid domain reached the model or lost error code: %v, %s", err, rec.Body.String())
					}
					return
				}
				if err != nil {
					t.Fatal(err)
				}
				mailLabel, searchLabel := "邮箱", "联网检索"
				if lang == "fr" {
					mailLabel, searchLabel = "e-mail", "recherche en ligne"
					if !strings.Contains(string(prompt), "Répondez en français") || strings.Contains(string(prompt), "邮箱") {
						t.Fatalf("French source prompt = %s", prompt)
					}
				}
				if !strings.Contains(string(prompt), mailLabel) || strings.Contains(string(prompt), searchLabel) != tc.internet || !strings.Contains(string(prompt), "Summarize unread messages") {
					t.Fatalf("source constraints or user message changed: %s", prompt)
				}
				if tc.internet && len(tc.domains) > 0 && !strings.Contains(string(prompt), "example.com") {
					t.Fatalf("domain constraint lost: %s", prompt)
				}
			})
		}
	}
}
