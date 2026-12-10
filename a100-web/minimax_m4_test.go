package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestMiniMaxM4ProbeBudgetAndValidation(t *testing.T) {
	for _, tc := range []struct {
		name, response string
		status         int
		pass           bool
	}{
		{"text", `{"type":"message","stop_reason":"end_turn","content":[{"type":"thinking","thinking":"check"},{"type":"text","text":"OK"}]}`, 200, true},
		{"only-thinking", `{"type":"message","stop_reason":"end_turn","content":[{"type":"thinking","thinking":"check"}]}`, 200, false},
		{"truncated", `{"type":"message","stop_reason":"max_tokens","content":[{"type":"text","text":"O"}]}`, 200, false},
		{"empty", `{"type":"message","stop_reason":"end_turn","content":[]}`, 200, false},
		{"invalid", `<html>proxy error</html>`, 200, false},
		{"business-error", `{"type":"message","base_resp":{"status_code":2013,"status_msg":"bad parameter"},"content":[]}`, 200, false},
		{"auth", `{"error":{"type":"authentication_error","message":"invalid api key"}}`, 401, false},
		{"forbidden", `{"error":{"type":"permission_error"}}`, 403, false},
		{"rate-limit", `{"error":{"type":"rate_limit_error"}}`, 429, false},
		{"service-error", `{"error":{"type":"overloaded_error"}}`, 503, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			calls := 0
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				calls++
				if r.URL.Path != "/anthropic/v1/messages" || r.Header.Get("X-Api-Key") != "test-only" {
					t.Errorf("unexpected request path or credentials")
				}
				var payload map[string]any
				if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
					t.Error(err)
				}
				if payload["model"] != "MiniMax-M4" || payload["max_tokens"] != float64(4096) || payload["output_config"] != nil {
					t.Errorf("wrong M4 budget/default effort: %v", payload)
				}
				if payload["thinking"].(map[string]any)["type"] != "adaptive" {
					t.Error("thinking disabled")
				}
				w.WriteHeader(tc.status)
				fmt.Fprint(w, tc.response)
			}))
			defer server.Close()
			err := probeMiniMaxAnthropicModel(context.Background(), modelProbeRequest{provider: "minimax", model: "MiniMax-M4", apiKey: "test-only"}, server.URL+"/anthropic")
			if (err == nil) != tc.pass {
				t.Fatalf("pass=%v err=%v", tc.pass, err)
			}
			if calls != 1 {
				t.Fatalf("M4 probe unexpectedly retried %d times", calls)
			}
			if tc.name == "only-thinking" || tc.name == "truncated" || tc.name == "empty" {
				if modelTestFailureMessage(err, "fallback") != miniMaxM4IncompleteMessage {
					t.Fatal("specific failure lost")
				}
				if miniMaxEndpointFailureMessage(err) != miniMaxM4IncompleteMessage {
					t.Fatal("endpoint detection lost specific failure")
				}
			}
		})
	}
}

func TestMiniMaxM4DoesNotAlterLegacyProbes(t *testing.T) {
	for _, model := range []string{"MiniMax-M3", "MiniMax-M2.7", "MiniMax-M2.7-highspeed"} {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			var payload map[string]any
			json.NewDecoder(r.Body).Decode(&payload)
			if payload["max_tokens"] != float64(32) || payload["thinking"] != nil {
				t.Errorf("%s probe changed", model)
			}
			fmt.Fprint(w, `{"type":"message","content":[]}`)
		}))
		err := probeMiniMaxAnthropicModel(context.Background(), modelProbeRequest{provider: "minimax", model: model, apiKey: "test-only"}, server.URL)
		server.Close()
		if err != nil {
			t.Fatal(err)
		}
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	err := probeMiniMaxM4Model(ctx, modelProbeRequest{model: "MiniMax-M4", apiKey: "test-only"}, "http://127.0.0.1:1")
	if err == nil || !strings.Contains(err.Error(), "canceled") {
		t.Fatalf("cancellation lost: %v", err)
	}
}
