package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"io"
	"mime"
	"mime/multipart"
	"mime/quotedprintable"
	"net/mail"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"openclaw-orchestrator/orchestrator"
)

func TestBuildMIMEMessageWithAttachmentAndCC(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "报价单.txt")
	content := []byte("附件内容\nwith text")
	if err := os.WriteFile(path, content, 0o600); err != nil {
		t.Fatal(err)
	}
	sum := sha256.Sum256(content)
	message, messageID, err := buildMIMEMessageWithAttachments(
		EmailSettings{FromEmail: "sender@example.com", FromName: "发件人"},
		[]string{"to@example.com"}, []string{"cc@example.com"}, "主题", "正文",
		[]emailAttachment{{Name: "报价单.txt", Path: path, Mime: "text/plain; charset=utf-8", Size: int64(len(content)), SHA256: hex.EncodeToString(sum[:])}},
	)
	if err != nil {
		t.Fatal(err)
	}
	if messageID == "" {
		t.Fatal("attachment message has no Message-ID")
	}
	parsed, err := mail.ReadMessage(bytes.NewReader(message))
	if err != nil {
		t.Fatal(err)
	}
	if got := parsed.Header.Get("Cc"); got != "cc@example.com" {
		t.Fatalf("Cc = %q", got)
	}
	mediaType, params, err := mime.ParseMediaType(parsed.Header.Get("Content-Type"))
	if err != nil || mediaType != "multipart/mixed" || params["boundary"] == "" {
		t.Fatalf("Content-Type = %q, err = %v", parsed.Header.Get("Content-Type"), err)
	}
	reader := multipart.NewReader(parsed.Body, params["boundary"])
	body, err := reader.NextPart()
	if err != nil {
		t.Fatal(err)
	}
	bodyText, err := io.ReadAll(quotedprintable.NewReader(body))
	if err != nil || !strings.Contains(string(bodyText), "正文") {
		t.Fatalf("body = %q, err = %v", bodyText, err)
	}
	file, err := reader.NextPart()
	if err != nil {
		t.Fatal(err)
	}
	if file.FileName() != "报价单.txt" {
		t.Fatalf("filename = %q", file.FileName())
	}
	decoded, err := io.ReadAll(base64.NewDecoder(base64.StdEncoding, file))
	if err != nil || !bytes.Equal(decoded, content) {
		t.Fatalf("attachment = %q, err = %v", decoded, err)
	}
	if extra, err := reader.NextPart(); err != io.EOF || extra != nil {
		t.Fatalf("unexpected extra MIME part: %v, %v", extra, err)
	}
}

func TestMailAttachmentRegistryRejectsUnregisteredAndChangedFiles(t *testing.T) {
	api := testMailAgentAPI(t)
	root := filepath.Join(filepath.Dir(api.store.path), "attachments")
	if err := os.MkdirAll(root, 0o700); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(root, "att-test.txt")
	if err := os.WriteFile(path, []byte("original"), 0o600); err != nil {
		t.Fatal(err)
	}
	input := orchestrator.MessageAttachment{Name: "test.txt", Path: path, Mime: "text/plain", Size: 8}
	if err := api.mailAgent.registerChatAttachments("a100-mail-reader", []orchestrator.MessageAttachment{input}); err != nil {
		t.Fatalf("register attachment: %v", err)
	}
	attachments, err := api.mailAgent.resolveChatAttachments("a100-mail-reader", []mailToolAttachment{{Path: path}})
	if err != nil || len(attachments) != 1 || attachments[0].Name != "test.txt" {
		t.Fatalf("resolve attachment = %+v, err = %v", attachments, err)
	}
	if _, err := api.mailAgent.resolveChatAttachments("a100-mail-reader", []mailToolAttachment{{Path: filepath.Join(root, "unknown.txt")}}); err == nil {
		t.Fatal("unregistered attachment was accepted")
	}
	if err := os.WriteFile(path, []byte("changed!"), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := api.mailAgent.resolveChatAttachments("a100-mail-reader", []mailToolAttachment{{Path: path}}); err == nil {
		t.Fatal("changed attachment was accepted")
	}
}

func TestMailDraftValidationNormalizesCCAndRejectsDuplicateRecipients(t *testing.T) {
	req := mailToolRequest{To: []string{" to@example.com "}, Cc: []string{" cc@example.com "}, Subject: "subject", Body: "body"}
	if err := validateMailDraft(&req); err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(req.To, ","); got != "to@example.com" {
		t.Fatalf("normalized To = %q", got)
	}
	if got := strings.Join(req.Cc, ","); got != "cc@example.com" {
		t.Fatalf("normalized Cc = %q", got)
	}
	duplicate := mailToolRequest{To: []string{"same@example.com"}, Cc: []string{"SAME@example.com"}, Subject: "subject"}
	if err := validateMailDraft(&duplicate); err == nil {
		t.Fatal("duplicate To/Cc recipient was accepted")
	}
}
