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

func TestGoogleNativeProbe(t *testing.T) {
	for _, model := range []string{"gemini-2.5-flash", "gemini-2.5-pro", "gemini-3-flash-preview", "gemini-3.1-pro-preview"} {
		t.Run(model, func(t *testing.T) {
			calls := 0
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				calls++
				if r.Method != "POST" || r.URL.Path != "/v1beta/models/"+model+":generateContent" || r.URL.RawQuery != "" {
					t.Errorf("unexpected native request: %s %s", r.Method, r.URL)
				}
				if r.Header.Get("x-goog-api-key") != "google-test-key" || r.Header.Get("Authorization") != "" {
					t.Error("incorrect credential transport")
				}
				var body struct {
					Contents []struct {
						Role  string
						Parts []struct{ Text string }
					}
					GenerationConfig struct {
						MaxOutputTokens int
						ThinkingConfig  map[string]any
					}
				}
				if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
					t.Fatal(err)
				}
				if len(body.Contents) != 1 || body.Contents[0].Role != "user" || len(body.Contents[0].Parts) != 1 || body.Contents[0].Parts[0].Text != "Reply only OK." || body.GenerationConfig.MaxOutputTokens < 128 {
					t.Errorf("invalid payload: %+v", body)
				}
				if strings.HasPrefix(model, "gemini-3") && body.GenerationConfig.ThinkingConfig["thinkingLevel"] != "low" {
					t.Error("wrong Gemini 3 thinking control")
				}
				fmt.Fprint(w, `{"candidates":[{"content":{"role":"model","parts":[{"text":"OK"}]},"finishReason":"STOP"}]}`)
			}))
			defer server.Close()
			endpoint, err := probeModelProvider(context.Background(), "google/"+model, "google-test-key", "domestic", map[string]string{"google": server.URL + "/v1beta"})
			if err != nil || endpoint != server.URL+"/v1beta" || calls != 1 {
				t.Fatalf("probe: %s %v calls=%d", endpoint, err, calls)
			}
		})
	}
	target, err := modelProbeTarget("google", "gemini-2.5-flash", "key", "domestic", nil)
	if err != nil || target.kind != "google-generative-ai" || target.baseURLs[0] != "https://generativelanguage.googleapis.com/v1beta" {
		t.Fatalf("wrong pinned endpoint: %+v %v", target, err)
	}
}

func TestGoogleProbeRejectsNonGenerationAndRedactsKey(t *testing.T) {
	for _, body := range []string{`{}`, `<html>proxy</html>`, `{"models":[]}`, `{"candidates":[]}`, `{"promptFeedback":{"blockReason":"SAFETY"}}`, `{"candidates":[{"finishReason":"MAX_TOKENS"}]}`, `{"candidates":[{"content":{"role":"model","parts":[{"text":""}]}}]}`, `{"error":{"message":"google-test-key invalid"}}`} {
		t.Run(body, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, body) }))
			defer server.Close()
			_, err := probeModelProvider(context.Background(), "google/gemini-2.5-flash", "google-test-key", "auto", map[string]string{"google": server.URL})
			if err == nil || strings.Contains(err.Error(), "google-test-key") {
				t.Fatalf("invalid success or leaked key: %v", err)
			}
		})
	}
}

func TestGoogleFailuresAreActionable(t *testing.T) {
	cases := []struct {
		status     int
		body, want string
	}{
		{400, `{"error":{"status":"FAILED_PRECONDITION","message":"User location is not supported for the API use."}}`, "网络出口地区"},
		{400, `{"error":{"message":"API key not valid. Please pass a valid API key."}}`, "Key 无效"},
		{403, `{"error":{"message":"API has not been used in project or is disabled", "details":[{"reason":"SERVICE_DISABLED"}]}}`, "API 未启用"},
		{403, `{"error":{"status":"PERMISSION_DENIED"}}`, "项目权限"},
		{404, `{"error":{"status":"NOT_FOUND"}}`, "模型不存在"},
		{429, `{"error":{"status":"RESOURCE_EXHAUSTED"}}`, "配额不足"},
	}
	for _, tc := range cases {
		t.Run(tc.want, func(t *testing.T) {
			err := newModelProbeHTTPError("https://generativelanguage.googleapis.com/v1beta", tc.status, []byte(tc.body), "secret")
			if message := googleModelFailureMessage(err); !strings.Contains(message, tc.want) {
				t.Fatalf("%s", message)
			}
		})
	}
	calls := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		w.WriteHeader(400)
		fmt.Fprint(w, `{"error":{"message":"API key not valid google-test-key"}}`)
	}))
	defer server.Close()
	_, err := probeModelProvider(context.Background(), "google/gemini-2.5-flash", "google-test-key", "auto", map[string]string{"google": server.URL})
	if err == nil || calls != 1 || strings.Contains(err.Error(), "google-test-key") {
		t.Fatalf("permanent failure retried or leaked key: %d %v", calls, err)
	}
}
