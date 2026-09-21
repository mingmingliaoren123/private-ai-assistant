package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestStandaloneOpenClawMailboxCreationIsRejected(t *testing.T) {
	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodPut, "/api/v1/email/mailboxes/openclaw-personal", nil)
	new(businessAPI).saveMailboxCredential(recorder, request, "openclaw-personal", mailboxCredentialRequest{})
	if recorder.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d: %s", recorder.Code, http.StatusBadRequest, recorder.Body.String())
	}
	if !bytes.Contains(recorder.Body.Bytes(), []byte(`"code":"CLAWS_ACCOUNT_REQUIRED"`)) {
		t.Fatalf("response did not explain the Claws Mail requirement: %s", recorder.Body.String())
	}
}

func TestMailCredentialVaultEncryptsSecretsAndUsesPrivatePermissions(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "data", "claws-mail")
	vaultPath := filepath.Join(dir, "openclaw-credentials.json")
	keyPath := filepath.Join(dir, "openclaw-credentials.key")
	payload := emptyMailCredentialPayload()
	payload.Accounts["claws-1"] = mailCredentialRecord{
		Source: "claws-mail", IMAPPassword: "imap-secret-value", SMTPPassword: "smtp-secret-value",
	}

	if err := writeMailCredentialPayload(vaultPath, keyPath, payload); err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile(vaultPath)
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(raw, []byte("imap-secret-value")) || bytes.Contains(raw, []byte("smtp-secret-value")) {
		t.Fatal("credential vault contains plaintext secrets")
	}
	for _, path := range []string{vaultPath, keyPath} {
		info, statErr := os.Stat(path)
		if statErr != nil {
			t.Fatal(statErr)
		}
		if info.Mode().Perm() != 0o600 {
			t.Fatalf("%s mode = %o, want 600", path, info.Mode().Perm())
		}
	}
	if info, err := os.Stat(dir); err != nil {
		t.Fatal(err)
	} else if info.Mode().Perm() != 0o700 {
		t.Fatalf("credential directory mode = %o, want 700", info.Mode().Perm())
	}

	decoded, err := readMailCredentialPayload(vaultPath, keyPath)
	if err != nil {
		t.Fatal(err)
	}
	account := decoded.Accounts["claws-1"]
	if account.IMAPPassword != "imap-secret-value" || account.SMTPPassword != "smtp-secret-value" {
		t.Fatalf("credential round trip failed: %#v", account)
	}
}

func TestLegacyMailCredentialVaultCanBeMigratedWithoutPlaintext(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "data", "claws-mail")
	if err := os.MkdirAll(dir, 0o700); err != nil {
		t.Fatal(err)
	}
	vaultPath := filepath.Join(dir, "openclaw-credentials.json")
	keyPath := filepath.Join(dir, "openclaw-credentials.key")
	legacy := `{"version":1,"accounts":{"claws-1":{"imapPassword":"legacy-imap-secret","smtpPassword":"legacy-smtp-secret"}}}`
	if err := os.WriteFile(vaultPath, []byte(legacy), 0o600); err != nil {
		t.Fatal(err)
	}
	payload, err := readMailCredentialPayload(vaultPath, keyPath)
	if err != nil {
		t.Fatal(err)
	}
	if err := writeMailCredentialPayload(vaultPath, keyPath, payload); err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile(vaultPath)
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(raw, []byte("legacy-imap-secret")) || bytes.Contains(raw, []byte("legacy-smtp-secret")) {
		t.Fatal("legacy secrets remained in plaintext after migration")
	}
	var envelope mailCredentialEnvelope
	if err := json.Unmarshal(raw, &envelope); err != nil {
		t.Fatal(err)
	}
	if envelope.Version != mailCredentialVaultVersion || envelope.Cipher != "AES-256-GCM" {
		t.Fatalf("unexpected migrated envelope: %#v", envelope)
	}
}

func TestMailCredentialVaultRejectsTamperedCiphertext(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "data", "claws-mail")
	vaultPath := filepath.Join(dir, "openclaw-credentials.json")
	keyPath := filepath.Join(dir, "openclaw-credentials.key")
	payload := emptyMailCredentialPayload()
	payload.Accounts["mailbox"] = mailCredentialRecord{Source: "openclaw", IMAPPassword: "secret"}
	if err := writeMailCredentialPayload(vaultPath, keyPath, payload); err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile(vaultPath)
	if err != nil {
		t.Fatal(err)
	}
	var envelope mailCredentialEnvelope
	if err := json.Unmarshal(raw, &envelope); err != nil {
		t.Fatal(err)
	}
	sealed, err := base64.StdEncoding.DecodeString(envelope.Ciphertext)
	if err != nil {
		t.Fatal(err)
	}
	sealed[len(sealed)/2] ^= 0xff
	envelope.Ciphertext = base64.StdEncoding.EncodeToString(sealed)
	tampered, _ := json.Marshal(envelope)
	if err := os.WriteFile(vaultPath, tampered, 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := readMailCredentialPayload(vaultPath, keyPath); err == nil {
		t.Fatal("tampered credential ciphertext was accepted")
	}
}

func TestMailboxJSONNeverIncludesPasswords(t *testing.T) {
	account := clawsBridgeAccount{
		ID: "claws-1", IMAPUser: "person@example.com", SMTPUser: "person@example.com",
		IMAPPassword: "imap-secret", SMTPPassword: "smtp-secret",
	}
	raw, err := json.Marshal(account)
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(raw, []byte("imap-secret")) || bytes.Contains(raw, []byte("smtp-secret")) {
		t.Fatal("mailbox API JSON contains a password")
	}
	if !bytes.Contains(raw, []byte(`"imapUser":"person@example.com"`)) {
		t.Fatalf("mailbox API JSON omitted the non-sensitive username: %s", raw)
	}
}

func TestEncryptedCredentialOverridesLegacyClawsPassword(t *testing.T) {
	config := []byte(`[Account: 1]
address=person@example.com
protocol=1
receive_server=imap.example.com
smtp_server=smtp.example.com
user_id=person@example.com
recvpass=old-imap-secret
smtppass=old-smtp-secret
`)
	accounts := parseClawsBridgeAccounts(config, clawsMailSupplements{Accounts: map[string]clawsMailAccountSupplement{
		"claws-1": {IMAPPassword: "verified-imap-secret", SMTPPassword: "verified-smtp-secret"},
	}})
	if len(accounts) != 1 {
		t.Fatalf("got %d accounts, want 1", len(accounts))
	}
	if accounts[0].IMAPPassword != "verified-imap-secret" || accounts[0].SMTPPassword != "verified-smtp-secret" {
		t.Fatal("freshly verified credentials did not override legacy Claws Mail values")
	}
}
