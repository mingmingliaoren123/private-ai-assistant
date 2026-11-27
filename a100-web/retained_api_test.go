package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestProbeMiniMaxAnthropicUsesAPIKeyHeader(t *testing.T) {
	const apiKey = "sk-api-test-value"
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if got := r.Header.Get("X-Api-Key"); got != apiKey {
			t.Errorf("X-Api-Key = %q, want test key", got)
		}
		if got := r.Header.Get("Authorization"); got != "" {
			t.Errorf("Authorization = %q, want empty", got)
		}
		if got := r.Header.Get("anthropic-version"); got != "2023-06-01" {
			t.Errorf("anthropic-version = %q", got)
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"type":"message","content":[{"type":"text","text":"pong"}]}`))
	}))
	defer server.Close()

	err := probeMiniMaxAnthropicModel(context.Background(), modelProbeRequest{
		provider: "minimax",
		model:    "MiniMax-M3",
		apiKey:   apiKey,
	}, server.URL)
	if err != nil {
		t.Fatalf("probeMiniMaxAnthropicModel() error = %v", err)
	}
}
