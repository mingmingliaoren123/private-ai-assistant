package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"openclaw-orchestrator/orchestrator"
)

func TestModelProbeSavedAndUnsavedEndpointsAgree(t *testing.T) {
	models := orchestrator.New(orchestrator.Config{}).ModelSnapshot()
	for _, provider := range models.Providers {
		p := provider.Provider
		if !provider.APIKeySupported {
			continue
		}
		t.Run(p, func(t *testing.T) {
			base, api, ok := orchestrator.ModelProviderEndpoint(p)
			if !ok {
				t.Fatal("missing endpoint")
			}
			// MiniMax's auto mode intentionally selects a region; compare using
			// the explicit region which a successful test passes on to Save.
			mode := "auto"
			if p == "minimax" {
				mode = "domestic"
			}
			before, err := modelProbeTarget(p, "audit-model", "test-credential", mode, nil)
			after, savedErr := modelProbeTarget(p, "audit-model", "test-credential", mode, map[string]string{p: base})
			if err != nil || savedErr != nil || before.kind != after.kind || len(before.baseURLs) != 1 || before.baseURLs[0] != strings.TrimRight(base, "/") {
				t.Fatalf("before=%+v (%v), after=%+v (%v)", before, err, after, savedErr)
			}
			if api == "anthropic-messages" && before.kind != "anthropic" && before.kind != "minimax-anthropic" {
				t.Fatal("wrong Anthropic protocol")
			}
			if api == "ollama" && before.kind != "ollama" {
				t.Fatal("wrong Ollama protocol")
			}
		})
	}
}

func TestModelProbeTransportsAndResponses(t *testing.T) {
	cases := []struct{ provider, path, response string }{
		{"anthropic", "/v1/messages", `{"type":"message","content":[{"type":"text","text":"OK"}]}`},
		{"openai", "/responses", `{"status":"completed","output":[{"type":"message"}]}`},
		{"ollama-cloud", "/api/chat", `{"done":true,"message":{"role":"assistant","content":"OK"}}`},
		{"xiaomi", "/chat/completions", `{"choices":[{"message":{"role":"assistant","content":"OK"}}]}`},
	}
	for _, tc := range cases {
		t.Run(tc.provider, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Path != tc.path {
					t.Errorf("path=%s", r.URL.Path)
				}
				if tc.provider == "anthropic" {
					if r.Header.Get("X-Api-Key") != "test-credential" || r.Header.Get("Authorization") != "" {
						t.Error("wrong Anthropic auth")
					}
				} else if r.Header.Get("Authorization") != "Bearer test-credential" {
					t.Error("wrong Bearer auth")
				}
				var payload map[string]any
				if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
					t.Error(err)
				}
				if payload["model"] != "audit-model" {
					t.Error("wrong model")
				}
				if tc.provider == "openai" && payload["max_output_tokens"] != float64(32) {
					t.Error("wrong Responses token budget")
				}
				fmt.Fprint(w, tc.response)
			}))
			defer server.Close()
			if _, err := probeModelProvider(context.Background(), tc.provider+"/audit-model", "test-credential", "auto", map[string]string{tc.provider: server.URL}); err != nil {
				t.Fatal(err)
			}
		})
	}
}

func TestOpenAITerraProbeUsesExactModelAndPreservesProviderErrors(t *testing.T) {
	for _, tc := range []struct {
		name   string
		status int
		body   string
		ok     bool
	}{
		{"success", 200, `{"status":"completed","output":[{"type":"message","content":[{"type":"output_text","text":"OK"}]}]}`, true},
		{"invalid-key", 401, `{"error":{"code":"invalid_api_key","message":"Invalid API key"}}`, false},
		{"no-model-access", 404, `{"error":{"code":"model_not_found","message":"The model is unavailable for this account"}}`, false},
		{"quota", 429, `{"error":{"code":"insufficient_quota","message":"Quota exceeded"}}`, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				var payload map[string]any
				if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
					t.Error(err)
				}
				if r.URL.Path != "/responses" || payload["model"] != "gpt-6.1-terra" || payload["max_output_tokens"] != float64(32) {
					t.Errorf("unexpected Terra probe: %s %#v", r.URL.Path, payload)
				}
				w.WriteHeader(tc.status)
				fmt.Fprint(w, tc.body)
			}))
			defer server.Close()
			_, err := probeModelProvider(context.Background(), "openai/gpt-6.1-terra", "test-placeholder", "auto", map[string]string{"openai": server.URL})
			if (err == nil) != tc.ok {
				t.Fatalf("probe error=%v, want success=%v", err, tc.ok)
			}
		})
	}
}

func TestAnthropicCreditFailureMessage(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusBadRequest)
		fmt.Fprint(w, `{"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits."}}`)
	}))
	defer server.Close()
	_, err := probeModelProvider(context.Background(), "anthropic/claude-haiku-4-5-20251001", "test-credential", "auto", map[string]string{"anthropic": server.URL})
	if err == nil {
		t.Fatal("insufficient credit must fail the real model test")
	}
	if got := modelTestFailureMessage(err, "fallback"); got != "Anthropic 账户余额不足，请前往 Anthropic 控制台的 Plans & Billing 充值后重试" {
		t.Fatalf("unexpected credit message: %s", got)
	}
	for _, tc := range []struct{ body, want string }{
		{`{"error":{"type":"authentication_error","message":"invalid api key"}}`, "模型提供商鉴权失败，请重新检查并更新 API Key"},
		{`{"error":{"type":"rate_limit_error","message":"rate limit"}}`, "模型提供商当前触发限流，请稍后重试或检查账户并发限制"},
		{`{"error":{"message":"insufficient balance"}}`, "模型提供商账户余额或额度不足，请充值或更换有额度的凭据"},
	} {
		failure := newModelProbeHTTPError("https://provider.example", http.StatusBadRequest, []byte(tc.body), "test-credential")
		if got := modelTestFailureMessage(failure, "fallback"); got != tc.want {
			t.Errorf("classification changed: got %q, want %q", got, tc.want)
		}
	}
}

func TestOpenAICreditErrorCodeIsDistinctFromRateLimit(t *testing.T) {
	for _, tc := range []struct{ code, message, want string }{
		{"credit_balance_exhausted", "You have no credits remaining.", "OpenAI API 余额不足，请前往 OpenAI 平台的 Billing 页面充值后重试"},
		{"rate_limit_exceeded", "Rate limit reached for requests.", "模型提供商当前触发限流，请稍后重试或检查账户并发限制"},
		{"invalid_api_key", "Incorrect API key provided.", "模型提供商鉴权失败，请重新检查并更新 API Key"},
	} {
		t.Run(tc.code, func(t *testing.T) {
			body, err := json.Marshal(map[string]any{"error": map[string]string{"type": "requests", "code": tc.code, "message": tc.message}})
			if err != nil {
				t.Fatal(err)
			}
			failure := newModelProbeHTTPError("https://api.openai.com/v1", http.StatusTooManyRequests, body, "test-credential")
			if failure.providerCode != tc.code {
				t.Fatalf("code = %q", failure.providerCode)
			}
			if got := modelTestFailureMessage(fmt.Errorf("wrapped: %w", failure), "fallback"); got != tc.want {
				t.Fatalf("got %q, want %q", got, tc.want)
			}
		})
	}
}

func TestHTTP200CannotHideProviderFailure(t *testing.T) {
	for _, body := range []string{"", "<html>proxy</html>", `{}`, `{"choices":[]}`, `{"choices":[{"message":{}}]}`, `{"error":{"message":"quota exceeded"}}`, `{"base_resp":{"status_code":1008,"status_msg":"insufficient balance"}}`} {
		t.Run(body, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, body) }))
			defer server.Close()
			if err := postModelProbe(context.Background(), server.URL, "/chat/completions", []byte(`{}`), nil); err == nil {
				t.Fatal("invalid result accepted")
			}
		})
	}
}

func TestTokenLimitedResponsesRemainValid(t *testing.T) {
	for path, body := range map[string]string{
		"/responses":        `{"status":"incomplete","output":[],"incomplete_details":{"reason":"max_output_tokens"}}`,
		"/chat/completions": `{"choices":[{"message":{"role":"assistant","content":""},"finish_reason":"length"}]}`,
		"/v1/messages":      `{"type":"message","content":[],"stop_reason":"max_tokens"}`,
	} {
		if err := validateModelProbeResponse(path, []byte(body)); err != nil {
			t.Errorf("%s: %v", path, err)
		}
	}
}

func TestCustomOpenAICompatibleProviderStillUsesItsSavedEndpoint(t *testing.T) {
	request, err := modelProbeTarget("private-provider", "custom-model", "test-credential", "auto", map[string]string{"private-provider": "https://models.example.invalid/v1"})
	if err != nil || request.kind != "openai" || len(request.baseURLs) != 1 || request.baseURLs[0] != "https://models.example.invalid/v1" {
		t.Fatalf("custom provider compatibility changed: %+v %v", request, err)
	}
}

func TestSavedOAuthUsesRuntimeAuthOrderWithoutChangingExplicitKeyTest(t *testing.T) {
	models := orchestrator.Models{Providers: []orchestrator.ProviderStatus{{Provider: "openai", APIKeyConfigured: true, CredentialTypes: orchestrator.CredentialTypes{OAuth: 1}}}}
	if !shouldUseNativeModelAuth("openai", "openai/gpt-5.5", "", models) {
		t.Fatal("saved OAuth and key must use runtime auth order")
	}
	if shouldUseNativeModelAuth("openai", "openai/gpt-5.5", "explicit-key", models) {
		t.Fatal("explicit key test must test this key")
	}
	if shouldUseNativeModelAuth("openai", "openai/chat-latest", "", models) {
		t.Fatal("API-key-only model must not use OAuth")
	}
}
