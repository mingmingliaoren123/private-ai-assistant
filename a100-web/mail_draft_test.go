package main

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func draftTestRequest(api *businessAPI, method, path, body string, trusted bool) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.RemoteAddr = "127.0.0.1:12345"
	req.Header.Set("Content-Type", "application/json")
	if trusted {
		req.Header.Set("X-STA100-Request", "1")
	}
	rec := httptest.NewRecorder()
	api.ServeHTTP(rec, req)
	return rec
}

func seedDraftAccount(t *testing.T, api *businessAPI, port int) {
	t.Helper()
	err := api.store.putMailAccount(context.Background(), MailAccount{ID: "sender", Address: "sender@example.com", Enabled: true, SMTPHost: "127.0.0.1", SMTPPort: port, SMTPSecurity: "none"})
	if err != nil {
		t.Fatal(err)
	}
	if err = api.mailAgent.writeSecrets(map[string]mailSecret{"sender": {Password: "fixture"}}); err != nil {
		t.Fatal(err)
	}
}

func createTestDraft(t *testing.T, api *businessAPI) string {
	t.Helper()
	body := `{"action":"draft","accountId":"sender","to":["to@example.com"],"cc":["cc@example.com"],"subject":"Review me","body":"` + strings.Repeat("complete body ", 80) + `"}`
	rec := draftTestRequest(api, "POST", "/api/v1/mail-agent/tool", body, false)
	if rec.Code != 200 {
		t.Fatalf("draft: %d %s", rec.Code, rec.Body.String())
	}
	var result struct {
		Token string `json:"confirmationToken"`
		Sent  bool   `json:"sent"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	if result.Token == "" || result.Sent {
		t.Fatalf("draft must be pending: %s", rec.Body.String())
	}
	return result.Token
}

func TestMailDraftRequiresApplicationConfirmation(t *testing.T) {
	api := testMailAgentAPI(t)
	seedDraftAccount(t, api, 1)
	id := createTestDraft(t, api)
	rec := draftTestRequest(api, "GET", "/api/v1/mail-agent/drafts", "", false)
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), strings.Repeat("complete body ", 80)) || strings.Contains(rec.Body.String(), "fixture") {
		t.Fatalf("full non-secret draft: %d %s", rec.Code, rec.Body.String())
	}
	rec = draftTestRequest(api, "POST", "/api/v1/mail-agent/tool", `{"action":"send_confirmed","accountId":"sender","confirmationToken":"`+id+`"}`, false)
	if rec.Code != 409 || !strings.Contains(rec.Body.String(), "MAIL_USER_CONFIRMATION_REQUIRED") {
		t.Fatalf("model bypass: %d %s", rec.Code, rec.Body.String())
	}
	rec = draftTestRequest(api, "POST", "/api/v1/mail-agent/drafts/"+id+"/send", `{"confirmed":true}`, false)
	if rec.Code != 403 {
		t.Fatalf("missing mutation header: %d", rec.Code)
	}
	rec = draftTestRequest(api, "POST", "/api/v1/mail-agent/drafts/"+id+"/send", `{}`, true)
	if rec.Code != 409 {
		t.Fatalf("missing explicit confirmation: %d", rec.Code)
	}
	rec = draftTestRequest(api, "DELETE", "/api/v1/mail-agent/drafts/"+id, "", true)
	if rec.Code != 200 {
		t.Fatalf("cancel: %d", rec.Code)
	}
	rec = draftTestRequest(api, "POST", "/api/v1/mail-agent/drafts/"+id+"/send", `{"confirmed":true}`, true)
	if rec.Code != 400 {
		t.Fatalf("cancelled draft: %d", rec.Code)
	}
}

func TestMailDraftRejectsExpiredChangedAndBusyState(t *testing.T) {
	for _, scenario := range []string{"expired", "changed-from", "changed-body", "busy-account"} {
		t.Run(scenario, func(t *testing.T) {
			api := testMailAgentAPI(t)
			seedDraftAccount(t, api, 1)
			id := createTestDraft(t, api)
			draft := api.mailAgent.drafts[id]
			want := "MAIL_CONFIRMATION_INVALID"
			switch scenario {
			case "expired":
				draft.Expires = time.Now().Add(-time.Second)
			case "changed-from":
				draft.From = "another@example.com"
				want = "MAIL_CONFIRMATION_MISMATCH"
			case "changed-body":
				draft.Body = "tampered"
			case "busy-account":
				if !api.mailAgent.reserveAccountMutation("sender") {
					t.Fatal("reserve")
				}
				defer api.mailAgent.releaseAccountMutation("sender")
				want = "MAIL_ACCOUNT_BUSY"
			}
			api.mailAgent.drafts[id] = draft
			rec := draftTestRequest(api, "POST", "/api/v1/mail-agent/drafts/"+id+"/send", `{"confirmed":true}`, true)
			if !strings.Contains(rec.Body.String(), want) {
				t.Fatalf("%d %s", rec.Code, rec.Body.String())
			}
		})
	}
}

func TestMailDraftConfirmedSendIsSingleUse(t *testing.T) {
	api := testMailAgentAPI(t)
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	seedDraftAccount(t, api, listener.Addr().(*net.TCPAddr).Port)
	started, release, finished := make(chan struct{}), make(chan struct{}), make(chan error, 1)
	var deliveries atomic.Int32
	go func() {
		conn, err := listener.Accept()
		if err != nil {
			finished <- err
			return
		}
		defer conn.Close()
		_ = conn.SetDeadline(time.Now().Add(5 * time.Second))
		reader := bufio.NewReader(conn)
		_, _ = fmt.Fprint(conn, "220 test SMTP\r\n")
		for {
			line, e := reader.ReadString('\n')
			if e != nil {
				finished <- e
				return
			}
			switch {
			case strings.HasPrefix(line, "EHLO"), strings.HasPrefix(line, "HELO"):
				_, _ = fmt.Fprint(conn, "250 localhost\r\n")
			case strings.HasPrefix(line, "MAIL"), strings.HasPrefix(line, "RCPT"):
				_, _ = fmt.Fprint(conn, "250 OK\r\n")
			case strings.HasPrefix(line, "DATA"):
				_, _ = fmt.Fprint(conn, "354 Go ahead\r\n")
				for {
					line, e = reader.ReadString('\n')
					if e != nil {
						finished <- e
						return
					}
					if line == ".\r\n" {
						break
					}
				}
				deliveries.Add(1)
				close(started)
				<-release
				_, _ = fmt.Fprint(conn, "250 accepted\r\n")
			case strings.HasPrefix(line, "QUIT"):
				_, _ = fmt.Fprint(conn, "221 bye\r\n")
				finished <- nil
				return
			default:
				finished <- fmt.Errorf("unexpected SMTP command %q", line)
				return
			}
		}
	}()
	id := createTestDraft(t, api)
	response := make(chan *httptest.ResponseRecorder, 1)
	go func() {
		response <- draftTestRequest(api, "POST", "/api/v1/mail-agent/drafts/"+id+"/send", `{"confirmed":true}`, true)
	}()
	select {
	case <-started:
	case <-time.After(4 * time.Second):
		t.Fatal("SMTP did not start")
	}
	duplicate := draftTestRequest(api, "POST", "/api/v1/mail-agent/drafts/"+id+"/send", `{"confirmed":true}`, true)
	cancel := draftTestRequest(api, "DELETE", "/api/v1/mail-agent/drafts/"+id, "", true)
	close(release)
	if duplicate.Code != 409 || cancel.Code != 409 {
		t.Fatalf("concurrent send/cancel = %d/%d", duplicate.Code, cancel.Code)
	}
	rec := <-response
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), `"sent":true`) {
		t.Fatalf("send: %d %s", rec.Code, rec.Body.String())
	}
	if err := <-finished; err != nil {
		t.Fatal(err)
	}
	if deliveries.Load() != 1 {
		t.Fatalf("deliveries=%d", deliveries.Load())
	}
	rec = draftTestRequest(api, "POST", "/api/v1/mail-agent/drafts/"+id+"/send", `{"confirmed":true}`, true)
	if rec.Code != 400 {
		t.Fatalf("replay=%d", rec.Code)
	}
}

func TestMailDraftUncertainSendIsNotRetried(t *testing.T) {
	api := testMailAgentAPI(t)
	seedDraftAccount(t, api, 1)
	id := createTestDraft(t, api)
	rec := draftTestRequest(api, http.MethodPost, "/api/v1/mail-agent/drafts/"+id+"/send", `{"confirmed":true}`, true)
	if rec.Code != 502 || !strings.Contains(rec.Body.String(), "MAIL_SEND_UNCERTAIN") {
		t.Fatalf("failed send: %d %s", rec.Code, rec.Body.String())
	}
	rec = draftTestRequest(api, http.MethodPost, "/api/v1/mail-agent/drafts/"+id+"/send", `{"confirmed":true}`, true)
	if rec.Code != 400 {
		t.Fatalf("uncertain send replay=%d", rec.Code)
	}
}
