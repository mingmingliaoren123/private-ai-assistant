package main

import (
	"bufio"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/smtp"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"

	"crypto/tls"
)

const (
	mailCredentialVaultVersion = 2
	mailCredentialVaultAAD     = "sta100-mail-credentials-v2"
)

var mailboxIDPattern = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,63}$`)

type mailCredentialRecord struct {
	Source       string `json:"source"`
	Protocol     string `json:"protocol,omitempty"`
	Label        string `json:"label,omitempty"`
	Address      string `json:"address,omitempty"`
	IMAPHost     string `json:"imapHost,omitempty"`
	IMAPPort     int    `json:"imapPort,omitempty"`
	IMAPTLS      bool   `json:"imapTLS,omitempty"`
	IMAPStartTLS bool   `json:"imapStartTLS,omitempty"`
	IMAPUser     string `json:"imapUser,omitempty"`
	IMAPPassword string `json:"imapPassword,omitempty"`
	Mailbox      string `json:"mailbox,omitempty"`
	SMTPHost     string `json:"smtpHost,omitempty"`
	SMTPPort     int    `json:"smtpPort,omitempty"`
	SMTPTLS      bool   `json:"smtpTLS,omitempty"`
	SMTPStartTLS bool   `json:"smtpStartTLS,omitempty"`
	SMTPUser     string `json:"smtpUser,omitempty"`
	SMTPPassword string `json:"smtpPassword,omitempty"`
	VerifiedAt   string `json:"verifiedAt,omitempty"`
}

type mailCredentialPayload struct {
	Version  int                             `json:"version"`
	Accounts map[string]mailCredentialRecord `json:"accounts"`
}

type mailCredentialEnvelope struct {
	Version    int    `json:"version"`
	Cipher     string `json:"cipher"`
	Nonce      string `json:"nonce"`
	Ciphertext string `json:"ciphertext"`
	UpdatedAt  string `json:"updatedAt"`
}

type mailboxCredentialRequest struct {
	IMAPPassword   string `json:"imapPassword"`
	SMTPPassword   string `json:"smtpPassword"`
	SameCredential bool   `json:"sameCredential"`
}

type mailProbeStatus struct {
	OK        bool   `json:"ok"`
	Message   string `json:"message"`
	LatencyMs int    `json:"latencyMs,omitempty"`
}

func (a *businessAPI) mailCredentialDir() string {
	return filepath.Join(a.releaseRoot(), "data", "claws-mail")
}

func (a *businessAPI) mailCredentialPath() string {
	return filepath.Join(a.mailCredentialDir(), "openclaw-credentials.json")
}

func (a *businessAPI) mailCredentialKeyPath() string {
	return filepath.Join(a.mailCredentialDir(), "openclaw-credentials.key")
}

func emptyMailCredentialPayload() mailCredentialPayload {
	return mailCredentialPayload{Version: mailCredentialVaultVersion, Accounts: map[string]mailCredentialRecord{}}
}

func readMailCredentialPayload(vaultPath, keyPath string) (mailCredentialPayload, error) {
	empty := emptyMailCredentialPayload()
	raw, err := os.ReadFile(vaultPath)
	if os.IsNotExist(err) {
		return empty, nil
	}
	if err != nil {
		return empty, err
	}
	var envelope mailCredentialEnvelope
	if err := json.Unmarshal(raw, &envelope); err != nil {
		return empty, fmt.Errorf("邮箱凭据文件格式无效: %w", err)
	}
	if envelope.Version == 1 && envelope.Ciphertext == "" {
		var legacy struct {
			Accounts map[string]clawsMailAccountSupplement `json:"accounts"`
		}
		if err := json.Unmarshal(raw, &legacy); err != nil {
			return empty, err
		}
		for id, account := range legacy.Accounts {
			empty.Accounts[id] = mailCredentialRecord{
				Source: "claws-mail", IMAPHost: account.IMAPHost, IMAPPort: account.IMAPPort,
				IMAPTLS: boolValue(account.IMAPTLS), IMAPStartTLS: boolValue(account.IMAPStartTLS),
				IMAPUser: account.IMAPUser, IMAPPassword: account.IMAPPassword, Mailbox: account.Mailbox,
				SMTPHost: account.SMTPHost, SMTPPort: account.SMTPPort,
				SMTPTLS: boolValue(account.SMTPTLS), SMTPStartTLS: boolValue(account.SMTPStartTLS),
				SMTPUser: account.SMTPUser, SMTPPassword: account.SMTPPassword,
			}
		}
		return empty, nil
	}
	if envelope.Version != mailCredentialVaultVersion || envelope.Cipher != "AES-256-GCM" {
		return empty, errors.New("不支持的邮箱凭据文件版本")
	}
	key, err := readCredentialKey(keyPath)
	if err != nil {
		return empty, err
	}
	nonce, err := base64.StdEncoding.DecodeString(envelope.Nonce)
	if err != nil {
		return empty, errors.New("邮箱凭据随机数格式无效")
	}
	ciphertext, err := base64.StdEncoding.DecodeString(envelope.Ciphertext)
	if err != nil {
		return empty, errors.New("邮箱凭据密文格式无效")
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return empty, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return empty, err
	}
	plaintext, err := gcm.Open(nil, nonce, ciphertext, []byte(mailCredentialVaultAAD))
	if err != nil {
		return empty, errors.New("邮箱凭据无法解密，请重新授权邮箱")
	}
	var payload mailCredentialPayload
	if err := json.Unmarshal(plaintext, &payload); err != nil {
		return empty, errors.New("邮箱凭据内容格式无效")
	}
	payload.Version = mailCredentialVaultVersion
	if payload.Accounts == nil {
		payload.Accounts = map[string]mailCredentialRecord{}
	}
	return payload, nil
}

func boolValue(value *bool) bool {
	return value != nil && *value
}

func readCredentialKey(path string) ([]byte, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, errors.New("邮箱凭据密钥不存在，请重新授权邮箱")
		}
		return nil, err
	}
	key, err := base64.StdEncoding.DecodeString(strings.TrimSpace(string(raw)))
	if err != nil || len(key) != 32 {
		return nil, errors.New("邮箱凭据密钥格式无效，请重新授权邮箱")
	}
	return key, nil
}

func ensureCredentialKey(path string) ([]byte, error) {
	if key, err := readCredentialKey(path); err == nil {
		return key, nil
	} else if _, statErr := os.Stat(path); statErr == nil {
		return nil, err
	}
	key := make([]byte, 32)
	if _, err := io.ReadFull(rand.Reader, key); err != nil {
		return nil, err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return nil, err
	}
	if err := os.Chmod(filepath.Dir(path), 0o700); err != nil {
		return nil, err
	}
	if err := os.WriteFile(path, []byte(base64.StdEncoding.EncodeToString(key)+"\n"), 0o600); err != nil {
		return nil, err
	}
	if err := os.Chmod(path, 0o600); err != nil {
		return nil, err
	}
	return key, nil
}

func writeMailCredentialPayload(vaultPath, keyPath string, payload mailCredentialPayload) error {
	key, err := ensureCredentialKey(keyPath)
	if err != nil {
		return err
	}
	payload.Version = mailCredentialVaultVersion
	if payload.Accounts == nil {
		payload.Accounts = map[string]mailCredentialRecord{}
	}
	plaintext, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return err
	}
	ciphertext := gcm.Seal(nil, nonce, plaintext, []byte(mailCredentialVaultAAD))
	envelope := mailCredentialEnvelope{
		Version: mailCredentialVaultVersion, Cipher: "AES-256-GCM",
		Nonce: base64.StdEncoding.EncodeToString(nonce), Ciphertext: base64.StdEncoding.EncodeToString(ciphertext),
		UpdatedAt: time.Now().UTC().Format(time.RFC3339Nano),
	}
	raw, err := json.MarshalIndent(envelope, "", "  ")
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(vaultPath), 0o700); err != nil {
		return err
	}
	if err := os.Chmod(filepath.Dir(vaultPath), 0o700); err != nil {
		return err
	}
	temporary, err := os.CreateTemp(filepath.Dir(vaultPath), ".openclaw-credentials-*")
	if err != nil {
		return err
	}
	temporaryPath := temporary.Name()
	defer os.Remove(temporaryPath)
	if err := temporary.Chmod(0o600); err != nil {
		temporary.Close()
		return err
	}
	if _, err := temporary.Write(append(raw, '\n')); err != nil {
		temporary.Close()
		return err
	}
	if err := temporary.Sync(); err != nil {
		temporary.Close()
		return err
	}
	if err := temporary.Close(); err != nil {
		return err
	}
	if err := os.Rename(temporaryPath, vaultPath); err != nil {
		return err
	}
	return os.Chmod(vaultPath, 0o600)
}

func (a *businessAPI) readMailCredentialPayload() (mailCredentialPayload, error) {
	return readMailCredentialPayload(a.mailCredentialPath(), a.mailCredentialKeyPath())
}

func (a *businessAPI) writeMailCredentialPayload(payload mailCredentialPayload) error {
	return writeMailCredentialPayload(a.mailCredentialPath(), a.mailCredentialKeyPath(), payload)
}

func (a *businessAPI) migrateMailCredentialVault() error {
	vaultPath := a.mailCredentialPath()
	if err := os.MkdirAll(a.mailCredentialDir(), 0o700); err != nil {
		return err
	}
	if err := os.Chmod(a.mailCredentialDir(), 0o700); err != nil {
		return err
	}
	raw, err := os.ReadFile(vaultPath)
	if err == nil {
		if chmodErr := os.Chmod(vaultPath, 0o600); chmodErr != nil {
			return chmodErr
		}
		var envelope mailCredentialEnvelope
		if json.Unmarshal(raw, &envelope) == nil && envelope.Version == mailCredentialVaultVersion && envelope.Ciphertext != "" {
			if _, keyErr := os.Stat(a.mailCredentialKeyPath()); keyErr == nil {
				if chmodErr := os.Chmod(a.mailCredentialKeyPath(), 0o600); chmodErr != nil {
					return chmodErr
				}
			}
			return nil
		}
		payload, readErr := readMailCredentialPayload(vaultPath, a.mailCredentialKeyPath())
		if readErr != nil {
			return readErr
		}
		return a.writeMailCredentialPayload(payload)
	}
	if !os.IsNotExist(err) {
		return err
	}
	legacy, legacyErr := readClawsMailSupplements(a.clawsMailSupplementsPath())
	if legacyErr != nil || len(legacy.Accounts) == 0 {
		return legacyErr
	}
	payload := emptyMailCredentialPayload()
	for id, account := range legacy.Accounts {
		payload.Accounts[id] = mailCredentialRecord{
			Source: "claws-mail", IMAPHost: account.IMAPHost, IMAPPort: account.IMAPPort,
			IMAPTLS: boolValue(account.IMAPTLS), IMAPStartTLS: boolValue(account.IMAPStartTLS),
			IMAPUser: account.IMAPUser, IMAPPassword: account.IMAPPassword, Mailbox: account.Mailbox,
			SMTPHost: account.SMTPHost, SMTPPort: account.SMTPPort, SMTPTLS: boolValue(account.SMTPTLS), SMTPStartTLS: boolValue(account.SMTPStartTLS),
			SMTPUser: account.SMTPUser, SMTPPassword: account.SMTPPassword,
		}
	}
	return a.writeMailCredentialPayload(payload)
}

func (a *businessAPI) mailboxesRouter(w http.ResponseWriter, r *http.Request, parts []string) {
	if len(parts) == 0 || parts[0] == "" {
		if !allowMethod(w, r, http.MethodGet) {
			return
		}
		accounts, err := a.clawsBridgeAccounts()
		if err != nil {
			writeAPIError(w, http.StatusInternalServerError, "MAIL_CREDENTIAL_STORE_FAILED", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"accounts": accounts})
		return
	}
	id := strings.ToLower(strings.TrimSpace(parts[0]))
	if !mailboxIDPattern.MatchString(id) {
		writeAPIError(w, http.StatusBadRequest, "MAILBOX_ID_INVALID", "邮箱账号标识无效")
		return
	}
	if len(parts) == 2 && parts[1] == "test" {
		if !allowMutation(w, r, http.MethodPost) {
			return
		}
		a.testSavedMailbox(w, r, id)
		return
	}
	if len(parts) != 1 {
		writeAPIError(w, http.StatusNotFound, "MAILBOX_ENDPOINT_NOT_FOUND", "邮箱接口不存在")
		return
	}
	if r.Method == http.MethodDelete {
		if !allowMutation(w, r, http.MethodDelete) {
			return
		}
		a.deleteMailboxCredential(w, r, id)
		return
	}
	if !allowMutation(w, r, http.MethodPut) {
		return
	}
	var request mailboxCredentialRequest
	if err := decodeJSONBody(w, r, &request); err != nil {
		return
	}
	a.saveMailboxCredential(w, r, id, request)
}

func (a *businessAPI) saveMailboxCredential(w http.ResponseWriter, r *http.Request, id string, request mailboxCredentialRequest) {
	if !strings.HasPrefix(id, "claws-") {
		writeAPIError(w, http.StatusBadRequest, "CLAWS_ACCOUNT_REQUIRED", "请先在 Claws Mail 中配置邮箱账号；也可以改用 OpenClaw 原生邮箱功能")
		return
	}
	payload, err := a.readMailCredentialPayload()
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "MAIL_CREDENTIAL_STORE_FAILED", err.Error())
		return
	}
	existing := payload.Accounts[id]
	account, found := a.clawsMailboxByID(id)
	if !found {
		writeAPIError(w, http.StatusNotFound, "CLAWS_ACCOUNT_NOT_FOUND", "Claws Mail 账号不存在，请先在 Claws Mail 中保存账号")
		return
	}
	record := mailRecordFromClawsAccount(account)
	record.Source = "claws-mail"
	if record.IMAPPort == 0 {
		record.IMAPPort = 993
	}
	if record.SMTPPort == 0 {
		record.SMTPPort = 465
	}
	if record.Mailbox == "" {
		record.Mailbox = "INBOX"
	}
	newIMAPPassword := strings.TrimSpace(request.IMAPPassword)
	newSMTPPassword := strings.TrimSpace(request.SMTPPassword)
	record.IMAPPassword = newIMAPPassword
	if record.IMAPPassword == "" {
		record.IMAPPassword = existing.IMAPPassword
	}
	record.SMTPPassword = newSMTPPassword
	if request.SameCredential && record.SMTPPassword == "" && newIMAPPassword != "" {
		record.SMTPPassword = newIMAPPassword
	}
	if record.SMTPPassword == "" {
		record.SMTPPassword = existing.SMTPPassword
	}
	if record.IMAPPassword == "" || record.SMTPPassword == "" {
		writeAPIError(w, http.StatusBadRequest, "MAIL_AUTH_REQUIRED", "请填写收件和发件授权码；如果两者相同，可选择共用授权码")
		return
	}
	probeCtx, cancel := context.WithTimeout(r.Context(), 25*time.Second)
	defer cancel()
	imapStatus, smtpStatus := probeMailboxCredentials(probeCtx, record)
	if !imapStatus.OK || !smtpStatus.OK {
		writeJSON(w, http.StatusBadGateway, map[string]any{
			"error": map[string]any{"code": "MAIL_AUTH_TEST_FAILED", "message": mailboxProbeFailureMessage(imapStatus, smtpStatus)},
			"imap":  imapStatus, "smtp": smtpStatus,
		})
		return
	}
	record.VerifiedAt = time.Now().UTC().Format(time.RFC3339)
	payload.Accounts[id] = record
	if err := a.writeMailCredentialPayload(payload); err != nil {
		writeAPIError(w, http.StatusInternalServerError, "MAIL_CREDENTIAL_STORE_FAILED", "邮箱授权已验证，但加密保存失败: "+err.Error())
		return
	}
	accounts, _ := a.clawsBridgeAccounts()
	writeJSON(w, http.StatusOK, map[string]any{"saved": true, "id": id, "imap": imapStatus, "smtp": smtpStatus, "accounts": accounts})
}

func (a *businessAPI) testSavedMailbox(w http.ResponseWriter, r *http.Request, id string) {
	payload, err := a.readMailCredentialPayload()
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "MAIL_CREDENTIAL_STORE_FAILED", err.Error())
		return
	}
	record, found := payload.Accounts[id]
	if !found && strings.HasPrefix(id, "claws-") {
		// Older Claws Mail releases may still expose credentials directly in
		// accountrc. Let the explicit Test action validate them once, then move
		// the verified values into the encrypted vault.
		if account, ok := a.clawsMailboxByID(id); ok && account.IMAPPassword != "" && account.SMTPPassword != "" {
			record = mailRecordFromClawsAccount(account)
			record.IMAPPassword = account.IMAPPassword
			record.SMTPPassword = account.SMTPPassword
			found = true
		}
	}
	if !found {
		writeAPIError(w, http.StatusBadRequest, "MAIL_AUTH_REQUIRED", "该邮箱尚未完成 OpenClaw 安全授权")
		return
	}
	if record.Source == "claws-mail" {
		if account, ok := a.clawsMailboxByID(id); ok {
			base := mailRecordFromClawsAccount(account)
			base.IMAPPassword, base.SMTPPassword = record.IMAPPassword, record.SMTPPassword
			base.VerifiedAt = record.VerifiedAt
			record = base
		} else {
			writeAPIError(w, http.StatusNotFound, "CLAWS_ACCOUNT_NOT_FOUND", "Claws Mail 账号已不存在")
			return
		}
	}
	probeCtx, cancel := context.WithTimeout(r.Context(), 25*time.Second)
	defer cancel()
	imapStatus, smtpStatus := probeMailboxCredentials(probeCtx, record)
	if !imapStatus.OK || !smtpStatus.OK {
		writeJSON(w, http.StatusBadGateway, map[string]any{
			"error": map[string]any{"code": "MAIL_AUTH_TEST_FAILED", "message": mailboxProbeFailureMessage(imapStatus, smtpStatus)},
			"imap":  imapStatus, "smtp": smtpStatus,
		})
		return
	}
	record.VerifiedAt = time.Now().UTC().Format(time.RFC3339)
	payload.Accounts[id] = record
	if err := a.writeMailCredentialPayload(payload); err != nil {
		writeAPIError(w, http.StatusInternalServerError, "MAIL_CREDENTIAL_STORE_FAILED", "邮箱连接验证成功，但验证状态加密保存失败: "+err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "imap": imapStatus, "smtp": smtpStatus})
}

func (a *businessAPI) deleteMailboxCredential(w http.ResponseWriter, r *http.Request, id string) {
	payload, err := a.readMailCredentialPayload()
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "MAIL_CREDENTIAL_STORE_FAILED", err.Error())
		return
	}
	_, found := payload.Accounts[id]
	if !found {
		writeAPIError(w, http.StatusNotFound, "MAILBOX_NOT_FOUND", "OpenClaw 邮箱授权不存在")
		return
	}
	delete(payload.Accounts, id)
	if err := a.writeMailCredentialPayload(payload); err != nil {
		writeAPIError(w, http.StatusInternalServerError, "MAIL_CREDENTIAL_STORE_FAILED", err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"deleted": id, "credentialsOnly": true,
		"message": "已撤销 OpenClaw 对该 Claws Mail 账号的授权，Claws Mail 账号未删除",
	})
}

func probeMailboxCredentials(ctx context.Context, record mailCredentialRecord) (mailProbeStatus, mailProbeStatus) {
	incomingProtocol := "IMAP"
	incomingStart := time.Now()
	var incomingErr error
	if record.Protocol == "pop3" {
		incomingProtocol = "POP3"
		incomingErr = probePOP3LoginWithStartTLS(ctx, record.IMAPHost, record.IMAPPort, record.IMAPTLS, record.IMAPStartTLS, record.IMAPUser, record.IMAPPassword)
	} else {
		_, incomingErr = probeIMAPLoginWithStartTLS(ctx, record.IMAPHost, record.IMAPPort, record.IMAPTLS, record.IMAPStartTLS, record.IMAPUser, record.IMAPPassword, record.Mailbox)
	}
	incoming := mailProbeStatus{OK: incomingErr == nil, LatencyMs: int(time.Since(incomingStart).Milliseconds())}
	if incomingErr != nil {
		incoming.Message = friendlyMailboxConnectionError(incomingProtocol, incomingErr)
	} else {
		incoming.Message = incomingProtocol + " 收件连接验证成功"
	}
	smtpStart := time.Now()
	smtpErr := probeSMTPLogin(ctx, record.SMTPHost, record.SMTPPort, record.SMTPTLS, record.SMTPStartTLS, record.SMTPUser, record.SMTPPassword)
	smtpStatus := mailProbeStatus{OK: smtpErr == nil, LatencyMs: int(time.Since(smtpStart).Milliseconds())}
	if smtpErr != nil {
		smtpStatus.Message = friendlyMailboxConnectionError("SMTP", smtpErr)
	} else {
		smtpStatus.Message = "SMTP 发件鉴权验证成功"
	}
	return incoming, smtpStatus
}

// probePOP3LoginWithStartTLS verifies POP3 authorization without downloading,
// deleting, or otherwise modifying messages. In Claws Mail ssl_pop=1 means
// implicit TLS and ssl_pop=2 means STLS.
func probePOP3LoginWithStartTLS(ctx context.Context, host string, port int, secure, startTLS bool, user, password string) error {
	if port == 0 {
		port = 110
	}
	if strings.ContainsAny(user, "\r\n") || strings.ContainsAny(password, "\r\n") {
		return errors.New("POP3 用户名或授权码格式无效")
	}
	raw, err := (&net.Dialer{}).DialContext(ctx, "tcp", net.JoinHostPort(host, strconv.Itoa(port)))
	if err != nil {
		return fmt.Errorf("POP3 连接失败: %w", err)
	}
	deadline := time.Now().Add(12 * time.Second)
	if contextDeadline, ok := ctx.Deadline(); ok && contextDeadline.Before(deadline) {
		deadline = contextDeadline
	}
	_ = raw.SetDeadline(deadline)
	var conn net.Conn = raw
	if secure {
		tlsConn := tls.Client(raw, &tls.Config{ServerName: host, MinVersion: tls.VersionTLS12})
		if err := tlsConn.HandshakeContext(ctx); err != nil {
			raw.Close()
			return fmt.Errorf("POP3 TLS 握手失败: %w", err)
		}
		conn = tlsConn
	}
	defer conn.Close()
	reader := bufio.NewReader(conn)
	if err := expectPOP3OK(reader); err != nil {
		return fmt.Errorf("POP3 服务器未就绪: %w", err)
	}
	if startTLS && !secure {
		if err := writePOP3Command(conn, "STLS"); err != nil {
			return err
		}
		if err := expectPOP3OK(reader); err != nil {
			return fmt.Errorf("POP3 STLS 失败: %w", err)
		}
		tlsConn := tls.Client(conn, &tls.Config{ServerName: host, MinVersion: tls.VersionTLS12})
		if err := tlsConn.HandshakeContext(ctx); err != nil {
			return fmt.Errorf("POP3 STLS 握手失败: %w", err)
		}
		conn, reader = tlsConn, bufio.NewReader(tlsConn)
	}
	if err := writePOP3Command(conn, "USER "+user); err != nil {
		return err
	}
	if err := expectPOP3OK(reader); err != nil {
		return fmt.Errorf("POP3 用户名验证失败: %w", err)
	}
	if err := writePOP3Command(conn, "PASS "+password); err != nil {
		return err
	}
	if err := expectPOP3OK(reader); err != nil {
		return fmt.Errorf("POP3 登录失败: %w", err)
	}
	if err := writePOP3Command(conn, "STAT"); err != nil {
		return err
	}
	if err := expectPOP3OK(reader); err != nil {
		return fmt.Errorf("POP3 状态验证失败: %w", err)
	}
	_ = writePOP3Command(conn, "QUIT")
	return nil
}

func writePOP3Command(conn net.Conn, command string) error {
	if _, err := io.WriteString(conn, command+"\r\n"); err != nil {
		return fmt.Errorf("写入 POP3 命令失败: %w", err)
	}
	return nil
}

func expectPOP3OK(reader *bufio.Reader) error {
	line, err := reader.ReadString('\n')
	if err != nil {
		return err
	}
	line = strings.TrimSpace(line)
	if !strings.HasPrefix(strings.ToUpper(line), "+OK") {
		return errors.New(truncateForLog(line, 160))
	}
	return nil
}

func probeSMTPLogin(ctx context.Context, host string, port int, secure, startTLS bool, user, password string) error {
	address := net.JoinHostPort(host, strconv.Itoa(port))
	dialer := &net.Dialer{}
	raw, err := dialer.DialContext(ctx, "tcp", address)
	if err != nil {
		return fmt.Errorf("SMTP 连接失败: %w", err)
	}
	deadline := time.Now().Add(12 * time.Second)
	if contextDeadline, ok := ctx.Deadline(); ok && contextDeadline.Before(deadline) {
		deadline = contextDeadline
	}
	_ = raw.SetDeadline(deadline)
	var connection net.Conn = raw
	if secure {
		tlsConnection := tls.Client(raw, &tls.Config{ServerName: host, MinVersion: tls.VersionTLS12})
		if err := tlsConnection.HandshakeContext(ctx); err != nil {
			raw.Close()
			if tlsCompatibilityFallbackRequired(err) {
				return probeSMTPLoginWithOpenSSL(ctx, host, port, secure, startTLS, user, password)
			}
			return fmt.Errorf("SMTP TLS 握手失败: %w", err)
		}
		connection = tlsConnection
	}
	client, err := smtp.NewClient(connection, host)
	if err != nil {
		connection.Close()
		return err
	}
	defer client.Close()
	if startTLS && !secure {
		if ok, _ := client.Extension("STARTTLS"); !ok {
			return errors.New("SMTP 服务器不支持 STARTTLS")
		}
		if err := client.StartTLS(&tls.Config{ServerName: host, MinVersion: tls.VersionTLS12}); err != nil {
			if tlsCompatibilityFallbackRequired(err) {
				return probeSMTPLoginWithOpenSSL(ctx, host, port, secure, startTLS, user, password)
			}
			return fmt.Errorf("SMTP STARTTLS 失败: %w", err)
		}
	}
	if err := client.Auth(smtp.PlainAuth("", user, password, host)); err != nil {
		return fmt.Errorf("SMTP 鉴权失败: %w", err)
	}
	return client.Quit()
}

func friendlyMailboxConnectionError(protocol string, err error) string {
	message := strings.TrimSpace(err.Error())
	lower := strings.ToLower(message)
	switch {
	case strings.Contains(lower, "unsafe login"):
		return protocol + " 服务器触发了安全风控，请在邮箱服务商页面完成安全验证或更换允许的网络后重试"
	case strings.Contains(lower, "auth") || strings.Contains(lower, "login failed") || strings.Contains(lower, "authenticationfailed") || strings.Contains(lower, "535") || strings.Contains(lower, "password"):
		return protocol + " 授权码或密码不正确，请重新输入服务商生成的授权码"
	case strings.Contains(lower, "disabled") || strings.Contains(lower, "not enabled"):
		return protocol + " 服务尚未在邮箱服务商中启用"
	case strings.Contains(lower, "timeout") || strings.Contains(lower, "deadline"):
		return protocol + " 连接超时，请检查网络、DNS 和服务器地址"
	case strings.Contains(lower, "no such host") || strings.Contains(lower, "connection refused") || strings.Contains(lower, "network is unreachable"):
		return protocol + " 服务器不可达，请检查网络、DNS、主机和端口"
	default:
		return protocol + " 验证失败: " + message
	}
}

func mailboxProbeFailureMessage(imap, smtp mailProbeStatus) string {
	parts := make([]string, 0, 2)
	if !imap.OK {
		parts = append(parts, imap.Message)
	}
	if !smtp.OK {
		parts = append(parts, smtp.Message)
	}
	return strings.Join(parts, "；")
}
