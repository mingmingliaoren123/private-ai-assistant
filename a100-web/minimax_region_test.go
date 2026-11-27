package main

import (
	"context"
	"errors"
	"io"
	"net/http"
	"reflect"
	"strings"
	"testing"
)

type minimaxTestTransport func(*http.Request) (*http.Response, error)

func (f minimaxTestTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestMiniMaxExplicitRegionsAndAutoIgnoreStaleOfficialEndpoint(t *testing.T) {
	global := "https://api.minimax.io/anthropic"
	china := "https://api.minimaxi.com/anthropic"
	for _, tc := range []struct {
		name, mode, key, saved string
		want                   []string
	}{
		{"auto-overseas-with-china-saved", "auto", "test-key", china, []string{global, china}},
		{"auto-prefixed-key-is-only-a-hint", "auto", "sk-cp-test-key", china, []string{china, global}},
		{"international-overrides-china", "international", "test-key", china, []string{global}},
		{"china-overrides-international", "domestic", "test-key", global, []string{china}},
		{"custom-gateway-is-preserved", "auto", "test-key", "https://private.example/anthropic", []string{"https://private.example/anthropic"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			request, err := modelProbeTarget("minimax", "MiniMax-M3", tc.key, tc.mode, map[string]string{"minimax": tc.saved})
			if err != nil || !reflect.DeepEqual(request.baseURLs, tc.want) {
				t.Fatalf("urls=%v error=%v", request.baseURLs, err)
			}
		})
	}
	for _, key := range []string{"test-key", "sk-cp-test-key"} {
		mode, endpoint, apply, err := resolveModelProviderEndpoint("minimax", "auto", key)
		if err != nil || mode != "auto" || endpoint != "" || apply {
			t.Fatalf("Auto prematurely selected an endpoint: %s %s %v %v", mode, endpoint, apply, err)
		}
	}
}

func TestMiniMaxAutoFallsBackButExplicitRegionDoesNot(t *testing.T) {
	original := http.DefaultTransport
	defer func() { http.DefaultTransport = original }()
	var hosts []string
	http.DefaultTransport = minimaxTestTransport(func(r *http.Request) (*http.Response, error) {
		hosts = append(hosts, r.URL.Host)
		if r.Header.Get("X-Api-Key") != "sk-cp-test-key" {
			t.Fatal("credential changed")
		}
		status, body := 200, `{"type":"message","content":[{"type":"text","text":"pong"}]}`
		if r.URL.Host == "api.minimaxi.com" {
			status = 401
			body = `{"type":"error","error":{"type":"authentication_error","message":"invalid api key"}}`
		}
		return &http.Response{StatusCode: status, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(body)), Request: r}, nil
	})
	saved := map[string]string{"minimax": "https://api.minimaxi.com/anthropic"}
	endpoint, err := probeModelProvider(context.Background(), "minimax/MiniMax-M3", "sk-cp-test-key", "auto", saved)
	if err != nil || endpoint != "https://api.minimax.io/anthropic" || !reflect.DeepEqual(hosts, []string{"api.minimaxi.com", "api.minimax.io"}) {
		t.Fatalf("endpoint=%s hosts=%v error=%v", endpoint, hosts, err)
	}
	if saved["minimax"] != "https://api.minimaxi.com/anthropic" {
		t.Fatal("testing modified saved provider config")
	}
	hosts = nil
	_, err = probeModelProvider(context.Background(), "minimax/MiniMax-M3", "sk-cp-test-key", "domestic", saved)
	if !modelProbeAuthenticationFailure(err) || !reflect.DeepEqual(hosts, []string{"api.minimaxi.com"}) {
		t.Fatalf("explicit region fell back: hosts=%v error=%v", hosts, err)
	}
}

func TestMiniMaxAutoPreservesModelUnavailableInsteadOfLaterAuthError(t *testing.T) {
	original := http.DefaultTransport
	defer func() { http.DefaultTransport = original }()
	http.DefaultTransport = minimaxTestTransport(func(r *http.Request) (*http.Response, error) {
		status, body := 404, `{"type":"error","error":{"type":"not_found_error","message":"The model MiniMax-M2.7 is no longer available. (2069)"}}`
		if r.URL.Host == "api.minimaxi.com" {
			status = 401
			body = `{"error":{"type":"authentication_error","message":"invalid api key"}}`
		}
		return &http.Response{StatusCode: status, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(body)), Request: r}, nil
	})
	for _, key := range []string{"test-key", "sk-cp-test-key"} {
		_, err := probeModelProvider(context.Background(), "minimax/MiniMax-M2.7", key, "auto", nil)
		var failure *modelProbeHTTPError
		if !errors.As(err, &failure) || failure.status != 404 || failure.providerCode != "2069" {
			t.Fatalf("wrong failure: %v", err)
		}
		if got := modelTestFailureMessage(err, "fallback"); got != "所选模型在当前接入区域已不可用，请选择其他模型后重试" {
			t.Fatal(got)
		}
	}
}

func TestModelProbeFailuresRedactEchoedCredentialsAndKeepNativeAuthClassification(t *testing.T) {
	key := "private-test-credential"
	failure := newModelProbeHTTPError("https://api.minimax.io/anthropic", 404, []byte(`{"error":{"type":"not_found_error","message":"no longer available. (2069)","echo":"`+key+`"}}`), key)
	if strings.Contains(failure.Error(), key) || failure.providerCode != "2069" || failure.providerType != "not_found_error" {
		t.Fatal("credential redaction or structured error failed")
	}
	auth := newModelProbeHTTPError("https://provider.example", 401, []byte(`{}`), key)
	if got := modelTestFailureMessage(auth, "fallback"); got != "模型提供商鉴权失败，请重新检查并更新 API Key" {
		t.Fatalf("other provider auth classification changed: %s", got)
	}
}
