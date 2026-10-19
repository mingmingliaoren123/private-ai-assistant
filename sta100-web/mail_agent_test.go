package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"mime/multipart"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"openclaw-orchestrator/orchestrator"
)

func TestParseMailMessageDecodesMIMEBodyAndRFC2047Headers(t *testing.T) {
	body := "这是完整的邮件正文，包含中文内容。"
	raw := strings.Join([]string{
		"From: =?UTF-8?B?5byg5LiJ?= <sender@example.com>",
		"Subject: =?UTF-8?B?5rWL6K+V6YKu5Lu2?=",
		"Date: Sun, 28 Sep 2026 10:00:00 +0800",
		"MIME-Version: 1.0",
		"Content-Type: multipart/alternative; boundary=mail-boundary",
		"",
		"--mail-boundary",
		"Content-Type: text/plain; charset=UTF-8",
		"Content-Transfer-Encoding: base64",
		"",
		base64.StdEncoding.EncodeToString([]byte(body)),
		"--mail-boundary",
		"Content-Type: text/html; charset=UTF-8",
		"",
		"<p>不应优先于纯文本</p>",
		"--mail-boundary--",
		"",
	}, "\r\n")

	message := parseMailMessage("42", []byte(raw), true)
	if message.Subject != "测试邮件" {
		t.Fatalf("decoded subject = %q", message.Subject)
	}
	if message.From != "张三 <sender@example.com>" {
		t.Fatalf("decoded from = %q", message.From)
	}
	if message.Body != body || !strings.Contains(message.Preview, "完整的邮件正文") {
		t.Fatalf("decoded body = %q, preview = %q", message.Body, message.Preview)
	}
}

func TestParseMailMessageUsesHTMLWhenPlainTextIsMissing(t *testing.T) {
	raw := "Subject: HTML only\r\nContent-Type: text/html; charset=UTF-8\r\n\r\n<p>第一段</p><p>第二段 &amp; 内容</p>"
	message := parseMailMessage("7", []byte(raw), true)
	if !strings.Contains(message.Body, "第一段") || !strings.Contains(message.Body, "第二段 & 内容") || strings.Contains(message.Body, "<p>") {
		t.Fatalf("HTML body was not converted to readable text: %q", message.Body)
	}
}

func TestReadIMAPFetchLiteralReadsExactMessageBytes(t *testing.T) {
	raw := []byte("Subject: test\r\n\r\nbody\r\n")
	response := fmt.Sprintf("* 1 FETCH (UID 42 BODY[]<0> {%d}\r\n%s)\r\na005 OK FETCH completed\r\n", len(raw), raw)
	got, err := readIMAPFetchLiteral(bufio.NewReader(strings.NewReader(response)), "a005", len(raw))
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(got, raw) {
		t.Fatalf("literal = %q, want %q", got, raw)
	}
}

func TestSendMailIMAPIdentityKeepsUnsupportedServersCompatible(t *testing.T) {
	var command bytes.Buffer
	accepted, err := sendMailIMAPIdentity(&command, bufio.NewReader(strings.NewReader("a002 BAD ID not supported\r\n")), "a002")
	if err != nil {
		t.Fatal(err)
	}
	if accepted {
		t.Fatal("unsupported IMAP ID command was reported as accepted")
	}
	if got := command.String(); !strings.Contains(got, `a002 ID ("name" "A100 Private AI Assistant"`) {
		t.Fatalf("identity command = %q", got)
	}
}

func TestReadMailTaggedPreservesServerError(t *testing.T) {
	err := readMailTagged(bufio.NewReader(strings.NewReader("a004 NO SELECT Unsafe Login. Please contact kefu@188.com for help\r\n")), "a004")
	if err == nil || !strings.Contains(err.Error(), "Unsafe Login") {
		t.Fatalf("error = %v, want original IMAP response", err)
	}
}

func TestMailCredentialHonorsSelectedAuthenticationMethod(t *testing.T) {
	secret := mailSecret{Password: "password-value", AuthorizationCode: "code-value"}
	if got := mailCredential(MailAccount{AuthMethod: "password"}, secret); got != "password-value" {
		t.Fatalf("password credential = %q", got)
	}
	if got := mailCredential(MailAccount{AuthMethod: "authorization-code"}, secret); got != "code-value" {
		t.Fatalf("authorization-code credential = %q", got)
	}
}

func TestFetchMailIMAPMessageUsesUIDAndReturnsDecodedBody(t *testing.T) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()

	raw := "Subject: =?UTF-8?B?5rWL6K+V6YKu5Lu2?=\r\nFrom: sender@example.com\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n邮件详情正文"
	serverErr := make(chan error, 1)
	go func() {
		conn, acceptErr := listener.Accept()
		if acceptErr != nil {
			serverErr <- acceptErr
			return
		}
		defer conn.Close()
		reader := bufio.NewReader(conn)
		if _, writeErr := fmt.Fprint(conn, "* OK test server ready\r\n"); writeErr != nil {
			serverErr <- writeErr
			return
		}
		steps := []struct {
			prefix   string
			response string
		}{
			{"a001 LOGIN ", "a001 OK logged in\r\n"},
			{"a002 ID ", "* ID NIL\r\na002 OK identity accepted\r\n"},
			{"a004 SELECT ", "a004 OK selected\r\n"},
			{"a005 UID SEARCH UID 42", "* SEARCH 42\r\na005 OK searched\r\n"},
			{"a006 UID FETCH 42 ", fmt.Sprintf("* 1 FETCH (UID 42 BODY[]<0> {%d}\r\n%s)\r\na006 OK fetched\r\n", len(raw), raw)},
		}
		for _, step := range steps {
			line, readErr := reader.ReadString('\n')
			if readErr != nil {
				serverErr <- readErr
				return
			}
			if !strings.HasPrefix(strings.TrimSpace(line), step.prefix) {
				serverErr <- fmt.Errorf("command %q does not start with %q", strings.TrimSpace(line), step.prefix)
				return
			}
			if _, writeErr := fmt.Fprint(conn, step.response); writeErr != nil {
				serverErr <- writeErr
				return
			}
		}
		serverErr <- nil
	}()

	address := listener.Addr().(*net.TCPAddr)
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	items, err := fetchMailIMAPMessage(ctx, MailAccount{
		Username: "person@example.com", IMAPHost: "127.0.0.1", IMAPPort: address.Port,
		IMAPSecurity: "none", Mailbox: "INBOX", AuthMethod: "password",
	}, mailSecret{Password: "secret"}, "42", "")
	if err != nil {
		t.Fatal(err)
	}
	if err := <-serverErr; err != nil {
		t.Fatal(err)
	}
	if len(items) != 1 || items[0].ID != "42" || items[0].Subject != "测试邮件" || items[0].Body != "邮件详情正文" {
		t.Fatalf("message detail = %+v", items)
	}
}

func TestAssistantAttachmentUpload(t *testing.T) {
	api := testMailAgentAPI(t)
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	part, err := writer.CreateFormFile("file", "photo.png")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := part.Write([]byte("image-bytes")); err != nil {
		t.Fatal(err)
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest(http.MethodPost, "/api/v1/assistant/attachments", &body)
	req.Header.Set("Content-Type", writer.FormDataContentType())
	req.Header.Set("X-STA100-Request", "1")
	rec := httptest.NewRecorder()
	api.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("upload attachment: %d %s", rec.Code, rec.Body.String())
	}
	var response struct {
		Attachment struct {
			Name string `json:"name"`
			Path string `json:"path"`
			Size int64  `json:"size"`
		} `json:"attachment"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &response); err != nil {
		t.Fatal(err)
	}
	if response.Attachment.Name != "photo.png" || response.Attachment.Size != int64(len("image-bytes")) {
		t.Fatalf("unexpected attachment: %+v", response.Attachment)
	}
	if _, err := os.Stat(response.Attachment.Path); err != nil {
		t.Fatalf("attachment not stored: %v", err)
	}
}

func testMailAgentAPI(t *testing.T) *businessAPI {
	t.Helper()
	dir := t.TempDir()
	t.Setenv("STA100_DB_PATH", filepath.Join(dir, "a100.db"))
	t.Setenv("STA100_MAIL_SECRET_DIR", filepath.Join(dir, "secrets"))
	store, err := newBusinessStore()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = store.Close() })
	mail := newMailAgentService(store, nil)
	return &businessAPI{store: store, mailAgent: mail}
}

func TestMailAgentAccountAndSecretAreSeparated(t *testing.T) {
	api := testMailAgentAPI(t)
	body := `{"label":"Primary","address":"person@example.com","username":"person@example.com","protocol":"imap","imapHost":"imap.example.com","imapPort":993,"imapSecurity":"tls","smtpHost":"smtp.example.com","smtpPort":465,"smtpSecurity":"tls","authMethod":"app-password","enabled":true,"authorizationCode":"do-not-leak"}`
	req := httptest.NewRequest(http.MethodPut, "/api/v1/mail-agent/accounts/primary", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-STA100-Request", "1")
	rec := httptest.NewRecorder()
	api.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("save account: %d %s", rec.Code, rec.Body.String())
	}
	listReq := httptest.NewRequest(http.MethodGet, "/api/v1/mail-agent/accounts", nil)
	listRec := httptest.NewRecorder()
	api.ServeHTTP(listRec, listReq)
	if strings.Contains(listRec.Body.String(), "do-not-leak") {
		t.Fatal("secret leaked in account response")
	}
	if !strings.Contains(listRec.Body.String(), `"hasSecret":true`) {
		t.Fatalf("secret state missing: %s", listRec.Body.String())
	}
	secretPath := api.mailAgent.secretPath()
	info, err := os.Stat(secretPath)
	if err != nil {
		t.Fatal(err)
	}
	if info.Mode().Perm() != 0o600 {
		t.Fatalf("secret mode=%o", info.Mode().Perm())
	}
	var account MailAccount
	if err := api.store.db.QueryRowContext(context.Background(), `SELECT value_json FROM mail_accounts WHERE id='primary'`).Scan(new(string)); err != nil {
		t.Fatal(err)
	}
	_ = account
}

func TestMailAgentRejectsUnknownBackend(t *testing.T) {
	account := MailAccount{Address: "a@example.com", Username: "a@example.com", Protocol: "imap", IMAPHost: "imap.example.com", IMAPPort: 993, IMAPSecurity: "tls", SMTPHost: "smtp.example.com", SMTPPort: 465, SMTPSecurity: "tls", Backend: "shell"}
	if err := validateMailAccount(account); err == nil {
		t.Fatal("unknown backend accepted")
	}
}

func TestMailAccountValidationIdentifiesInvalidField(t *testing.T) {
	account := MailAccount{Address: "person@example.com", Username: "person@example.com", Protocol: "imap", IMAPHost: "imap.example.com", IMAPPort: 70000, IMAPSecurity: "tls", SMTPHost: "smtp.example.com", SMTPPort: 465, SMTPSecurity: "tls"}
	err := validateMailAccount(account)
	var validation *mailAccountValidationError
	if !errors.As(err, &validation) || validation.Field != "imapPort" {
		t.Fatalf("validation = %#v, err = %v", validation, err)
	}
	account.IMAPPort = 993
	account.Address = "not-an-email"
	err = validateMailAccount(account)
	if !errors.As(err, &validation) || validation.Field != "address" {
		t.Fatalf("validation = %#v, err = %v", validation, err)
	}
}

func TestMailAccountValidationEnforcesFieldLengths(t *testing.T) {
	account := MailAccount{Label: strings.Repeat("名", 100), Address: "person@example.com", Username: "person@example.com", Protocol: "imap", IMAPHost: "imap.example.com", IMAPPort: 993, IMAPSecurity: "tls", SMTPHost: "smtp.example.com", SMTPPort: 465, SMTPSecurity: "tls"}
	err := validateMailAccount(account)
	var validation *mailAccountValidationError
	if !errors.As(err, &validation) || validation.Field != "label" {
		t.Fatalf("validation = %#v, err = %v", validation, err)
	}
	account.Label = "Primary mailbox"
	account.Username = strings.Repeat("a", 255)
	err = validateMailAccount(account)
	if !errors.As(err, &validation) || validation.Field != "username" {
		t.Fatalf("validation = %#v, err = %v", validation, err)
	}
}

func TestMailAccountInvalidRequestReturnsFieldDetail(t *testing.T) {
	api := testMailAgentAPI(t)
	req := httptest.NewRequest(http.MethodPut, "/api/v1/mail-agent/accounts/invalid", strings.NewReader(`{"address":"person@example.com","username":"person@example.com","imapHost":"imap.example.com","imapPort":70000,"imapSecurity":"tls","smtpHost":"smtp.example.com","smtpPort":465,"smtpSecurity":"tls"}`))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-STA100-Request", "1")
	rec := httptest.NewRecorder()
	api.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest || !strings.Contains(rec.Body.String(), `"field":"imapPort"`) {
		t.Fatalf("invalid account response = %d %s", rec.Code, rec.Body.String())
	}
}

func TestMailAccountJSONNeverContainsSecretFields(t *testing.T) {
	data, err := json.Marshal(MailAccount{ID: "x", HasSecret: true})
	if err != nil {
		t.Fatal(err)
	}
	text := string(data)
	if strings.Contains(text, "password") || strings.Contains(text, "authorizationCode") {
		t.Fatalf("account JSON contains secret field: %s", text)
	}
}

func TestMailChatCredentialRedaction(t *testing.T) {
	message := "添加 QQ 邮箱，授权码是 SecretCode123"
	redacted := redactMailChatMessage(message)
	if strings.Contains(redacted, "SecretCode123") || !strings.Contains(redacted, "[已隐藏]") {
		t.Fatalf("credential was not redacted: %q", redacted)
	}
}

func TestMailAgentAccountDefaultsAndDetail(t *testing.T) {
	api := testMailAgentAPI(t)
	req := httptest.NewRequest(http.MethodPost, "/api/v1/mail-agent/accounts", strings.NewReader(`{"address":"person@example.com","username":"person@example.com","imapHost":"imap.example.com","smtpHost":"smtp.example.com"}`))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-STA100-Request", "1")
	rec := httptest.NewRecorder()
	api.ServeHTTP(rec, req)
	if rec.Code != http.StatusCreated {
		t.Fatalf("create account: %d %s", rec.Code, rec.Body.String())
	}
	var emptyCreated struct {
		Account MailAccount `json:"account"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &emptyCreated); err != nil {
		t.Fatal(err)
	}
	if emptyCreated.Account.HasSecret || emptyCreated.Account.Status != "secret_required" {
		t.Fatalf("credential-free account state = %+v", emptyCreated.Account)
	}
	if _, ok := api.mailAgent.readSecrets()[emptyCreated.Account.ID]; ok {
		t.Fatal("empty credential unexpectedly persisted")
	}
	createBody := `{"address":"person@example.com","username":"person@example.com","imapHost":"imap.example.com","smtpHost":"smtp.example.com","password":"test-password"}`
	req = httptest.NewRequest(http.MethodPost, "/api/v1/mail-agent/accounts", strings.NewReader(createBody))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-STA100-Request", "1")
	rec = httptest.NewRecorder()
	api.ServeHTTP(rec, req)
	if rec.Code != http.StatusCreated {
		t.Fatalf("create account: %d %s", rec.Code, rec.Body.String())
	}
	var created struct {
		Account MailAccount `json:"account"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &created); err != nil {
		t.Fatal(err)
	}
	if created.Account.IMAPPort != 993 || created.Account.SMTPPort != 465 || created.Account.IMAPSecurity != "tls" || created.Account.SMTPSecurity != "tls" {
		t.Fatalf("defaults not applied: %+v", created.Account)
	}
	detail := httptest.NewRequest(http.MethodGet, "/api/v1/mail-agent/accounts/"+created.Account.ID, nil)
	detailRec := httptest.NewRecorder()
	api.ServeHTTP(detailRec, detail)
	if detailRec.Code != http.StatusOK || strings.Contains(detailRec.Body.String(), `"authorizationCode"`) || strings.Contains(detailRec.Body.String(), `"secret"`) {
		t.Fatalf("bad detail response: %d %s", detailRec.Code, detailRec.Body.String())
	}
}

func TestMailAgentTestSaveWithoutCredentialStillSavesAccount(t *testing.T) {
	api := testMailAgentAPI(t)
	req := httptest.NewRequest(http.MethodPost, "/api/v1/mail-agent/accounts/no-secret/test-save", strings.NewReader(`{"address":"person@example.com","username":"person@example.com","imapHost":"imap.example.com","smtpHost":"smtp.example.com"}`))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-STA100-Request", "1")
	rec := httptest.NewRecorder()
	api.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"saved":true`) || !strings.Contains(rec.Body.String(), `"testPassed":false`) {
		t.Fatalf("test-save without credential = %d %s", rec.Code, rec.Body.String())
	}
	if _, err := api.store.getMailAccount(context.Background(), "no-secret"); err != nil {
		t.Fatalf("test-save did not persist account: %v", err)
	}
}

func TestLogicalMailboxSelection(t *testing.T) {
	if !isSentMailQuery("查询 163 已发送邮件") {
		t.Fatal("Chinese sent-mail query not detected")
	}
	mailboxes := []imapMailbox{
		{Name: "INBOX", Attributes: map[string]bool{`\inbox`: true}},
		{Name: "&XfJT0ZAB-", Attributes: map[string]bool{`\sent`: true}},
		{Name: "&g0l6Pw-", Attributes: map[string]bool{`\drafts`: true}},
		{Name: "Spam", Attributes: map[string]bool{`\junk`: true}},
		{Name: "Deleted Items", Attributes: map[string]bool{`\trash`: true}},
	}
	if got := selectLogicalMailbox(mailboxes, "sent"); got != "&XfJT0ZAB-" {
		t.Fatalf("sent mailbox=%q", got)
	}
	if got := selectLogicalMailbox(mailboxes, "drafts"); got != "&g0l6Pw-" {
		t.Fatalf("drafts mailbox=%q", got)
	}
	if got := selectLogicalMailbox(mailboxes, "junk"); got != "Spam" {
		t.Fatalf("junk mailbox=%q", got)
	}
	if got := selectLogicalMailbox(mailboxes, "trash"); got != "Deleted Items" {
		t.Fatalf("trash mailbox=%q", got)
	}
	if got := selectLogicalMailbox([]imapMailbox{{Name: "&XfJT0ZAB-", Attributes: map[string]bool{}}}, "sent"); got != "&XfJT0ZAB-" {
		t.Fatalf("modified UTF-7 fallback mailbox=%q", got)
	}
	if decoded, err := decodeModifiedUTF7Mailbox("&XfJT0ZAB-"); err != nil || decoded != "已发送" {
		t.Fatalf("sent modified UTF-7 = %q, %v", decoded, err)
	}
	if decoded, err := decodeModifiedUTF7Mailbox("&XfJSIJZkkK5O9g-"); err != nil || decoded != "已删除邮件" {
		t.Fatalf("trash modified UTF-7 = %q, %v", decoded, err)
	}
}

func TestNormalizeMailToolMailbox(t *testing.T) {
	for input, want := range map[string]string{"": "inbox", "INBOX": "inbox", "sent": "sent", " SeNt ": "sent", "drafts": "drafts", "junk": "junk", "trash": "trash"} {
		got, err := normalizeMailToolMailbox(input)
		if err != nil || got != want {
			t.Fatalf("normalizeMailToolMailbox(%q) = %q, %v; want %q", input, got, err, want)
		}
	}
	if _, err := normalizeMailToolMailbox("Sent Items"); err == nil {
		t.Fatal("provider folder name was accepted as a tool mailbox")
	}
}

func TestParseIMAPListMailboxPreservesSpecialUseAndServerName(t *testing.T) {
	mailbox, literalBytes, err := parseIMAPListMailbox(`* LIST (\HasNoChildren \Sent) "/" "&XfJT0ZAB-"`)
	if err != nil || literalBytes != -1 {
		t.Fatalf("parse LIST = %#v, literal=%d, err=%v", mailbox, literalBytes, err)
	}
	if !mailbox.hasAnyAttribute(`\sent`) || mailbox.Name != "&XfJT0ZAB-" {
		t.Fatalf("parsed mailbox = %#v", mailbox)
	}
	mailbox, literalBytes, err = parseIMAPListMailbox(`* LIST (\HasNoChildren \Trash) "/" {22}`)
	if err != nil || literalBytes != 22 || !mailbox.hasAnyAttribute(`\trash`) {
		t.Fatalf("parse literal LIST = %#v, literal=%d, err=%v", mailbox, literalBytes, err)
	}
	if got := selectLogicalMailbox([]imapMailbox{{Name: "Spam", Attributes: map[string]bool{`\spam`: true}}}, "junk"); got != "Spam" {
		t.Fatalf("legacy spam mailbox=%q", got)
	}
}

func TestFetchMailIMAPSentMailboxUsesListedFolder(t *testing.T) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()

	raw := "Subject: sent message\r\nFrom: person@example.com\r\n\r\nsent body"
	serverErr := make(chan error, 1)
	go func() {
		conn, acceptErr := listener.Accept()
		if acceptErr != nil {
			serverErr <- acceptErr
			return
		}
		defer conn.Close()
		reader := bufio.NewReader(conn)
		if _, writeErr := fmt.Fprint(conn, "* OK test server ready\r\n"); writeErr != nil {
			serverErr <- writeErr
			return
		}
		steps := []struct {
			prefix   string
			response string
		}{
			{"a001 LOGIN ", "a001 OK logged in\r\n"},
			{"a002 ID ", "* ID NIL\r\na002 OK identity accepted\r\n"},
			{"a003 LIST ", "* LIST (\\HasNoChildren) \"/\" \"INBOX\"\r\n* LIST (\\HasNoChildren \\Sent) \"/\" \"&XfJT0ZAB-\"\r\na003 OK listed\r\n"},
			{"a004 SELECT \"&XfJT0ZAB-\"", "a004 OK selected\r\n"},
			{"a005 UID SEARCH ALL", "* SEARCH 42\r\na005 OK searched\r\n"},
			{"a006 UID FETCH 42 ", fmt.Sprintf("* 1 FETCH (UID 42 BODY[]<0> {%d}\r\n%s)\r\na006 OK fetched\r\n", len(raw), raw)},
		}
		for _, step := range steps {
			line, readErr := reader.ReadString('\n')
			if readErr != nil {
				serverErr <- readErr
				return
			}
			if !strings.HasPrefix(strings.TrimSpace(line), step.prefix) {
				serverErr <- fmt.Errorf("command %q does not start with %q", strings.TrimSpace(line), step.prefix)
				return
			}
			if _, writeErr := fmt.Fprint(conn, step.response); writeErr != nil {
				serverErr <- writeErr
				return
			}
		}
		serverErr <- nil
	}()

	address := listener.Addr().(*net.TCPAddr)
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	items, err := fetchMailIMAPMailbox(ctx, MailAccount{
		Username: "person@example.com", IMAPHost: "127.0.0.1", IMAPPort: address.Port,
		IMAPSecurity: "none", Mailbox: "INBOX", AuthMethod: "password",
	}, mailSecret{Password: "secret"}, "ALL", "sent")
	if err != nil {
		t.Fatal(err)
	}
	if err := <-serverErr; err != nil {
		t.Fatal(err)
	}
	if len(items) != 1 || items[0].ID != "42" || items[0].Subject != "sent message" {
		t.Fatalf("sent items = %+v", items)
	}
}

func TestMailProviderCatalogIncludesInternationalAndCustom(t *testing.T) {
	api := testMailAgentAPI(t)
	req := httptest.NewRequest(http.MethodGet, "/api/v1/mail-agent/providers", nil)
	rec := httptest.NewRecorder()
	api.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("providers: %d %s", rec.Code, rec.Body.String())
	}
	for _, id := range []string{`"id":"qq"`, `"id":"gmail"`, `"id":"outlook"`, `"id":"proton-bridge"`, `"id":"custom"`} {
		if !strings.Contains(rec.Body.String(), id) {
			t.Fatalf("provider %s missing: %s", id, rec.Body.String())
		}
	}
	if !strings.Contains(rec.Body.String(), `"nameEn":"QQ Mail"`) {
		t.Fatal("provider English label missing")
	}
}

func TestMailAccountTestSaveFailurePersistsAccountAndCredential(t *testing.T) {
	api := testMailAgentAPI(t)
	payload := `{"id":"test-failure","label":"Test","address":"person@example.com","username":"person@example.com","imapHost":"127.0.0.1","imapPort":1,"imapSecurity":"none","smtpHost":"127.0.0.1","smtpPort":1,"smtpSecurity":"none","password":"secret-value"}`
	testReq := httptest.NewRequest(http.MethodPost, "/api/v1/mail-agent/accounts/test-failure/test-save", strings.NewReader(payload))
	testReq.Header.Set("Content-Type", "application/json")
	testReq.Header.Set("X-STA100-Request", "1")
	testRec := httptest.NewRecorder()
	api.ServeHTTP(testRec, testReq)
	if testRec.Code != http.StatusOK || !strings.Contains(testRec.Body.String(), `"saved":true`) || !strings.Contains(testRec.Body.String(), `"testPassed":false`) {
		t.Fatalf("expected saved failed test, got %d %s", testRec.Code, testRec.Body.String())
	}
	if _, err := api.store.getMailAccount(context.Background(), "test-failure"); err != nil {
		t.Fatalf("failed test did not persist account: %v", err)
	}
	if strings.Contains(testRec.Body.String(), "secret-value") {
		t.Fatal("credential leaked in error response")
	}

	if got := api.mailAgent.readSecrets()["test-failure"].Password; got != "secret-value" {
		t.Fatalf("credential not securely saved: %q", got)
	}
}

func TestMailChatAccountSetupPersistsNonSecretConfiguration(t *testing.T) {
	api := testMailAgentAPI(t)
	req := httptest.NewRequest(http.MethodPost, "/api/v1/mail-agent/chat", strings.NewReader(`{"message":"配置企业邮箱 avwainfo@avwa.com.cn，IMAP p401.chinaemail.cn:143，SMTP s401.chinaemail.cn:465，用户名 avwainfo@avwa.com.cn","sessionKey":"a100-mail-reader"}`))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-STA100-Request", "1")
	rec := httptest.NewRecorder()
	api.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"accountSetup"`) {
		t.Fatalf("account setup response = %d %s", rec.Code, rec.Body.String())
	}
	accounts, err := api.mailAgent.accounts(context.Background())
	if err != nil || len(accounts) != 1 || accounts[0].IMAPHost != "p401.chinaemail.cn" || accounts[0].IMAPPort != 143 || accounts[0].IMAPSecurity != "starttls" {
		t.Fatalf("account setup not persisted: %+v, err=%v", accounts, err)
	}
}

func TestMailChatQQSetupWithoutAddressReturnsPrefilledDraft(t *testing.T) {
	api := testMailAgentAPI(t)
	req := httptest.NewRequest(http.MethodPost, "/api/v1/mail-agent/chat", strings.NewReader(`{"message":"添加 QQ 邮箱","sessionKey":"a100-mail-reader"}`))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-STA100-Request", "1")
	rec := httptest.NewRecorder()
	api.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"accountSetup"`) || !strings.Contains(rec.Body.String(), `"provider":"qq"`) {
		t.Fatalf("QQ setup draft = %d %s", rec.Code, rec.Body.String())
	}
	if !strings.Contains(rec.Body.String(), `"imapHost":"imap.qq.com"`) || !strings.Contains(rec.Body.String(), `"smtpHost":"smtp.qq.com"`) || !strings.Contains(rec.Body.String(), "邮箱地址") {
		t.Fatalf("QQ preset or missing field not returned: %s", rec.Body.String())
	}
	accounts, err := api.mailAgent.accounts(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if len(accounts) != 0 {
		t.Fatalf("incomplete QQ draft was persisted: %+v", accounts)
	}
}

func TestMailChatDraftMergesFollowUpAddress(t *testing.T) {
	api := testMailAgentAPI(t)
	first := httptest.NewRequest(http.MethodPost, "/api/v1/mail-agent/chat", strings.NewReader(`{"message":"添加 QQ 邮箱","sessionKey":"a100-mail-reader"}`))
	first.Header.Set("Content-Type", "application/json")
	first.Header.Set("X-STA100-Request", "1")
	firstRec := httptest.NewRecorder()
	api.ServeHTTP(firstRec, first)
	var firstBody struct {
		AccountSetup struct {
			Account MailAccount `json:"account"`
		} `json:"accountSetup"`
	}
	if err := json.Unmarshal(firstRec.Body.Bytes(), &firstBody); err != nil {
		t.Fatal(err)
	}
	if firstBody.AccountSetup.Account.ID == "" {
		t.Fatalf("missing draft account: %s", firstRec.Body.String())
	}
	draft, _ := json.Marshal(firstBody.AccountSetup.Account)
	body := `{"message":"邮箱地址是 123456@qq.com","sessionKey":"a100-mail-reader","accountDraft":` + string(draft) + `}`
	second := httptest.NewRequest(http.MethodPost, "/api/v1/mail-agent/chat", strings.NewReader(body))
	second.Header.Set("Content-Type", "application/json")
	second.Header.Set("X-STA100-Request", "1")
	secondRec := httptest.NewRecorder()
	api.ServeHTTP(secondRec, second)
	if secondRec.Code != http.StatusOK || !strings.Contains(secondRec.Body.String(), `"accountSetup"`) || !strings.Contains(secondRec.Body.String(), `"address":"123456@qq.com"`) {
		t.Fatalf("merged QQ draft = %d %s", secondRec.Code, secondRec.Body.String())
	}
	if strings.Contains(secondRec.Body.String(), "邮箱地址") {
		t.Fatalf("address still reported missing after merge: %s", secondRec.Body.String())
	}
	accounts, err := api.mailAgent.accounts(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if len(accounts) != 1 || accounts[0].Address != "123456@qq.com" || accounts[0].Provider != "qq" {
		t.Fatalf("merged account not persisted: %+v", accounts)
	}
}

func postMailChat(t *testing.T, api *businessAPI, message string) *httptest.ResponseRecorder {
	t.Helper()
	payload, err := json.Marshal(map[string]string{"message": message, "sessionKey": "a100-mail-reader"})
	if err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest(http.MethodPost, "/api/v1/mail-agent/chat", bytes.NewReader(payload))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-STA100-Request", "1")
	rec := httptest.NewRecorder()
	api.ServeHTTP(rec, req)
	return rec
}

func TestMailChatConfirmsSetupFromPreviousMessage(t *testing.T) {
	api := testMailAgentAPI(t)
	first := postMailChat(t, api, "163邮箱账号 15800000000@163.com，用户名是 15800000000@163.com，授权码是 TopSecret123")
	if strings.Contains(first.Body.String(), "TopSecret123") {
		t.Fatalf("credential leaked from first response: %s", first.Body.String())
	}

	rec := postMailChat(t, api, "确定添加")
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"accountSetup"`) || !strings.Contains(rec.Body.String(), `"provider":"163"`) {
		t.Fatalf("confirmed setup response = %d %s", rec.Code, rec.Body.String())
	}
	if !strings.Contains(rec.Body.String(), `"address":"15800000000@163.com"`) || !strings.Contains(rec.Body.String(), `"imapHost":"imap.163.com"`) {
		t.Fatalf("confirmed setup did not retain non-secret fields: %s", rec.Body.String())
	}
	accounts, err := api.mailAgent.accounts(context.Background())
	if err != nil || len(accounts) != 1 || accounts[0].Address != "15800000000@163.com" {
		t.Fatalf("confirmed account not persisted: %+v, err=%v", accounts, err)
	}
	if _, exists := api.mailAgent.setupCandidates["a100-mail-reader"]; exists {
		t.Fatal("setup candidate was not cleared after opening the account form")
	}
}

func TestMailChatSetupCandidateMergesMultipleMessages(t *testing.T) {
	api := testMailAgentAPI(t)
	postMailChat(t, api, "邮箱账号 user@example.com")
	postMailChat(t, api, "IMAP imap.example.com:993")
	postMailChat(t, api, "SMTP smtp.example.com:587")
	rec := postMailChat(t, api, "确认")
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"accountSetup"`) {
		t.Fatalf("multi-message setup response = %d %s", rec.Code, rec.Body.String())
	}
	for _, expected := range []string{`"address":"user@example.com"`, `"imapHost":"imap.example.com"`, `"smtpHost":"smtp.example.com"`, `"smtpPort":587`, `"smtpSecurity":"starttls"`} {
		if !strings.Contains(rec.Body.String(), expected) {
			t.Fatalf("multi-message setup missing %s: %s", expected, rec.Body.String())
		}
	}
}

func TestMailChatSetupCandidateKeepsEnterpriseAddressWhenServerIsAdded(t *testing.T) {
	api := testMailAgentAPI(t)
	postMailChat(t, api, "企业邮箱信息 avwainfo@avwa.com.cn")
	rec := postMailChat(t, api, "IMAP p401.chinaemail.cn:143，SMTP s401.chinaemail.cn:465")
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"accountSetup"`) {
		t.Fatalf("enterprise multi-message setup response = %d %s", rec.Code, rec.Body.String())
	}
	for _, expected := range []string{`"address":"avwainfo@avwa.com.cn"`, `"imapHost":"p401.chinaemail.cn"`, `"smtpHost":"s401.chinaemail.cn"`} {
		if !strings.Contains(rec.Body.String(), expected) {
			t.Fatalf("enterprise setup missing %s: %s", expected, rec.Body.String())
		}
	}
}

func TestMailChatSetupCandidateIgnoresRecipientMessage(t *testing.T) {
	api := testMailAgentAPI(t)
	postMailChat(t, api, "给邮箱账号 customer@163.com 发邮件")
	if len(api.mailAgent.setupCandidates) != 0 {
		t.Fatalf("recipient message created setup candidate: %+v", api.mailAgent.setupCandidates)
	}
	rec := postMailChat(t, api, "确定")
	if strings.Contains(rec.Body.String(), `"accountSetup"`) {
		t.Fatalf("confirmation without candidate opened setup: %s", rec.Body.String())
	}
}

func TestMailChatSetupCandidateExpires(t *testing.T) {
	api := testMailAgentAPI(t)
	api.mailAgent.rememberMailSetupCandidate("a100-mail-reader", "163邮箱账号 old@163.com")
	candidate := api.mailAgent.setupCandidates["a100-mail-reader"]
	candidate.ExpiresAt = time.Now().Add(-time.Second)
	api.mailAgent.setupCandidates["a100-mail-reader"] = candidate
	if account, confirmed := api.mailAgent.confirmedMailSetupCandidate("a100-mail-reader", "确定添加"); confirmed || account != nil {
		t.Fatalf("expired candidate was confirmed: %+v", account)
	}
	if len(api.mailAgent.setupCandidates) != 0 {
		t.Fatal("expired candidate was not removed")
	}
}

func TestMailChatSetupCandidateResetsForDifferentAccount(t *testing.T) {
	api := testMailAgentAPI(t)
	api.mailAgent.rememberMailSetupCandidate("a100-mail-reader", "QQ邮箱信息 first@qq.com，IMAP old.example.com:993")
	api.mailAgent.rememberMailSetupCandidate("a100-mail-reader", "163邮箱信息 second@163.com")
	candidate := api.mailAgent.setupCandidates["a100-mail-reader"].Account
	if candidate.Provider != "163" || candidate.Address != "second@163.com" {
		t.Fatalf("candidate did not switch account: %+v", candidate)
	}
	if candidate.IMAPHost != "" {
		t.Fatalf("fields from previous account leaked into new candidate: %+v", candidate)
	}
}

func TestMailChatSetupCandidateNeverStoresCredential(t *testing.T) {
	api := testMailAgentAPI(t)
	secret := "NeverStoreThisCredential"
	safeMessage := redactMailChatMessage("邮箱账号 safe@example.com，密码是 " + secret)
	api.mailAgent.rememberMailSetupCandidate("a100-mail-reader", safeMessage)
	data, err := json.Marshal(api.mailAgent.setupCandidates["a100-mail-reader"])
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(data), secret) || strings.Contains(strings.ToLower(string(data)), "password") || strings.Contains(string(data), "授权码") {
		t.Fatalf("credential entered setup candidate: %s", data)
	}
}

func TestMailAccountSyncsNonSecretConfigToOpenClaw(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	if err := os.WriteFile(configPath, []byte("{}\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("OPENCLAW_CONFIG_PATH", configPath)
	syncOpenClawMailAccount(MailAccount{ID: "qq-account", Provider: "qq", Address: "123456@qq.com", Username: "123456@qq.com", Protocol: "imap", Mailbox: "INBOX", IMAPHost: "imap.qq.com", IMAPPort: 993, IMAPSecurity: "tls", SMTPHost: "smtp.qq.com", SMTPPort: 465, SMTPSecurity: "tls", AuthMethod: "authorization-code", Backend: "auto", Enabled: true})
	data, err := os.ReadFile(configPath)
	if err != nil {
		t.Fatal(err)
	}
	value := string(data)
	for _, expected := range []string{"a100-mail", "qq-account", "123456@qq.com", "imap.qq.com", "smtp.qq.com"} {
		if !strings.Contains(value, expected) {
			t.Fatalf("OpenClaw config missing %q: %s", expected, value)
		}
	}
	if strings.Contains(value, "authorizationCode") || strings.Contains(value, "password") {
		t.Fatalf("OpenClaw config contains a secret: %s", value)
	}
}

func TestMailAccountConfigSyncUsesOpenClawConfigLock(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	if err := os.WriteFile(configPath, []byte("{}\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("OPENCLAW_CONFIG_PATH", configPath)
	service := orchestrator.New(orchestrator.Config{ConfigPath: configPath, StateDir: dir})
	mail := newMailAgentService(nil, &openClawService{service: service})
	locked := make(chan struct{})
	release := make(chan struct{})
	lockDone := make(chan error, 1)
	go func() {
		lockDone <- service.WithConfigMutation(func() error {
			close(locked)
			<-release
			return nil
		})
	}()
	<-locked
	syncStarted := make(chan struct{})
	syncDone := make(chan bool, 1)
	var wait sync.WaitGroup
	wait.Add(1)
	go func() {
		defer wait.Done()
		close(syncStarted)
		syncDone <- mail.syncOpenClawMailAccount(MailAccount{ID: "locked-account", Address: "a@example.com"})
	}()
	<-syncStarted
	select {
	case <-syncDone:
		t.Fatal("mail config sync bypassed the OpenClaw config lock")
	case <-time.After(25 * time.Millisecond):
	}
	close(release)
	if err := <-lockDone; err != nil {
		t.Fatal(err)
	}
	wait.Wait()
	if !<-syncDone {
		t.Fatal("mail config sync failed after the OpenClaw config lock was released")
	}
}

func TestModelTestStatesConcurrentUpdatesArePreserved(t *testing.T) {
	api := testMailAgentAPI(t)
	const count = 24
	var wait sync.WaitGroup
	for i := 0; i < count; i++ {
		wait.Add(1)
		go func(i int) {
			defer wait.Done()
			api.saveModelTestState(context.Background(), fmt.Sprintf("provider/model-%d", i), true, modelRealProbeSuccessMessage)
		}(i)
	}
	wait.Wait()
	states := api.modelTestStates(context.Background())
	if len(states) != count {
		t.Fatalf("concurrent model test states = %d, want %d", len(states), count)
	}
	for i := 0; i < count; i++ {
		if _, ok := states[fmt.Sprintf("provider/model-%d", i)]; !ok {
			t.Errorf("model test state %d was lost", i)
		}
	}
}

func TestMailAccountMutationRejectedWhileTaskActive(t *testing.T) {
	api := testMailAgentAPI(t)
	done, ok := api.mailAgent.beginAccountTask("busy")
	if !ok {
		t.Fatal("failed to start mail task")
	}
	defer done()
	for _, method := range []string{http.MethodPut, http.MethodDelete} {
		req := httptest.NewRequest(method, "/api/v1/mail-agent/accounts/busy", strings.NewReader(`{"address":"a@example.com","username":"a@example.com","imapHost":"imap.example.com","smtpHost":"smtp.example.com","password":"x"}`))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-STA100-Request", "1")
		rec := httptest.NewRecorder()
		api.ServeHTTP(rec, req)
		if rec.Code != http.StatusConflict || !strings.Contains(rec.Body.String(), "MAIL_ACCOUNT_BUSY") {
			t.Fatalf("%s allowed during task: %d %s", method, rec.Code, rec.Body.String())
		}
	}
}

func TestMailChatRejectsLegacyUnknownFields(t *testing.T) {
	api := testMailAgentAPI(t)
	req := httptest.NewRequest(http.MethodPost, "/api/v1/mail-agent/chat", strings.NewReader(`{"message":"hello","sessionKey":"a100-mail-reader","page":"agents"}`))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-STA100-Request", "1")
	rec := httptest.NewRecorder()
	api.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest || !strings.Contains(rec.Body.String(), `unknown field \"page\"`) {
		t.Fatalf("legacy field was not rejected: %d %s", rec.Code, rec.Body.String())
	}
}

func TestMailChatSessionKeyIsA100(t *testing.T) {
	api := testMailAgentAPI(t)
	req := httptest.NewRequest(http.MethodPost, "/api/v1/mail-agent/chat", strings.NewReader(`{"message":"hello","sessionKey":"sta100-mail-reader"}`))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-STA100-Request", "1")
	rec := httptest.NewRecorder()
	api.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest || !strings.Contains(rec.Body.String(), "a100-mail-reader") {
		t.Fatalf("old session accepted: %d %s", rec.Code, rec.Body.String())
	}
}

func TestMailToolRequiresKnownActionAndAccount(t *testing.T) {
	api := testMailAgentAPI(t)
	t.Setenv("STA100_MAIL_TOOL_TOKEN", "test-token")
	req := httptest.NewRequest(http.MethodPost, "/api/v1/mail-agent/tool", strings.NewReader(`{"action":"exec","command":"whoami"}`))
	req.RemoteAddr = "127.0.0.1:12345"
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-A100-Mail-Tool", "test-token")
	rec := httptest.NewRecorder()
	api.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("unsafe tool action accepted: %d %s", rec.Code, rec.Body.String())
	}
}
