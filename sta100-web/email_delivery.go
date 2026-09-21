package main

import (
	"bufio"
	"bytes"
	"context"
	"crypto/tls"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"mime"
	"net"
	"net/http"
	"net/smtp"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
)

type EmailSettings struct {
	Profiles           []EmailProfile `json:"profiles,omitempty"`
	Host               string         `json:"host"`
	Port               int            `json:"port"`
	Security           string         `json:"security"`
	Username           string         `json:"username"`
	Password           string         `json:"password,omitempty"`
	FromName           string         `json:"fromName"`
	FromEmail          string         `json:"fromEmail"`
	Purpose            string         `json:"purpose,omitempty"`
	IMAPHost           string         `json:"imapHost,omitempty"`
	IMAPPort           int            `json:"imapPort,omitempty"`
	IMAPSecure         bool           `json:"imapSecure,omitempty"`
	IMAPUsername       string         `json:"imapUsername,omitempty"`
	IMAPPassword       string         `json:"imapPassword,omitempty"`
	IMAPMailbox        string         `json:"imapMailbox,omitempty"`
	IMAPAllowedSenders []string       `json:"imapAllowedSenders,omitempty"`
	IMAPAgentID        string         `json:"imapAgentId,omitempty"`
	IMAPConfigured     bool           `json:"imapConfigured,omitempty"`
}

// EmailProfile maps one UI mailbox profile to one native OpenClaw IMAP
// account. OpenClaw's IMAP plugin is provider-neutral, so provider is used
// only for a safe, editable preset in the A100 interface.
type EmailProfile struct {
	ID             string   `json:"id"`
	Provider       string   `json:"provider"`
	Label          string   `json:"label"`
	Host           string   `json:"host"`
	Port           int      `json:"port"`
	Secure         bool     `json:"secure"`
	Username       string   `json:"username"`
	Password       string   `json:"password,omitempty"`
	Mailbox        string   `json:"mailbox"`
	AllowedSenders []string `json:"allowedSenders"`
	AgentID        string   `json:"agentId"`
	Configured     bool     `json:"configured"`
}

type emailProviderPreset struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	Host         string `json:"host"`
	Port         int    `json:"port"`
	Secure       bool   `json:"secure"`
	AuthHint     string `json:"authHint"`
	SMTPHost     string `json:"smtpHost"`
	SMTPPort     int    `json:"smtpPort"`
	SMTPSecurity string `json:"smtpSecurity"`
}

type EmailSendRequest struct {
	To      []string `json:"to"`
	Cc      []string `json:"cc,omitempty"`
	Subject string   `json:"subject"`
	Body    string   `json:"body"`
}

var emailAddressPattern = regexp.MustCompile(`^[^@\s]+@[^@\s]+\.[^@\s]+$`)

func emailProviderPresets() []emailProviderPreset {
	return []emailProviderPreset{
		{ID: "gmail", Name: "Gmail", Host: "imap.gmail.com", Port: 993, Secure: true, AuthHint: "Google App Password", SMTPHost: "smtp.gmail.com", SMTPPort: 587, SMTPSecurity: "starttls"},
		{ID: "microsoft365", Name: "Microsoft 365", Host: "outlook.office365.com", Port: 993, Secure: true, AuthHint: "App password or tenant-approved IMAP password", SMTPHost: "smtp.office365.com", SMTPPort: 587, SMTPSecurity: "starttls"},
		{ID: "outlook", Name: "Outlook.com", Host: "imap-mail.outlook.com", Port: 993, Secure: true, AuthHint: "Microsoft app password when required", SMTPHost: "smtp-mail.outlook.com", SMTPPort: 587, SMTPSecurity: "starttls"},
		{ID: "icloud", Name: "iCloud Mail", Host: "imap.mail.me.com", Port: 993, Secure: true, AuthHint: "Apple app-specific password", SMTPHost: "smtp.mail.me.com", SMTPPort: 587, SMTPSecurity: "starttls"},
		{ID: "yahoo", Name: "Yahoo Mail", Host: "imap.mail.yahoo.com", Port: 993, Secure: true, AuthHint: "Yahoo app password", SMTPHost: "smtp.mail.yahoo.com", SMTPPort: 587, SMTPSecurity: "starttls"},
		{ID: "qq", Name: "QQ Mail", Host: "imap.qq.com", Port: 993, Secure: true, AuthHint: "QQ Mail authorization code", SMTPHost: "smtp.qq.com", SMTPPort: 465, SMTPSecurity: "tls"},
		{ID: "163", Name: "NetEase 163 Mail", Host: "imap.163.com", Port: 993, Secure: true, AuthHint: "163 Mail authorization code", SMTPHost: "smtp.163.com", SMTPPort: 465, SMTPSecurity: "tls"},
		{ID: "126", Name: "NetEase 126 Mail", Host: "imap.126.com", Port: 993, Secure: true, AuthHint: "126 Mail authorization code", SMTPHost: "smtp.126.com", SMTPPort: 465, SMTPSecurity: "tls"},
		{ID: "custom", Name: "Custom IMAP", Port: 993, Secure: true, AuthHint: "Provider app password or authorization code"},
	}
}

func defaultEmailSettings() EmailSettings {
	return EmailSettings{Host: "", Port: 587, Security: "starttls", FromName: "A100 Private AI Assistant", Purpose: "primary-sender", IMAPPort: 993, IMAPSecure: true, IMAPMailbox: "INBOX", IMAPAgentID: "main"}
}

func (a *businessAPI) emailSettings(ctx context.Context) EmailSettings {
	settings := defaultEmailSettings()
	_ = a.store.getSetting(ctx, "email", &settings)
	if len(settings.Profiles) == 0 && (settings.IMAPConfigured || (settings.IMAPHost != "" && settings.IMAPUsername != "")) {
		settings.Profiles = []EmailProfile{{ID: "primary", Provider: "custom", Label: "Primary mailbox", Host: settings.IMAPHost, Port: settings.IMAPPort, Secure: settings.IMAPSecure, Username: settings.IMAPUsername, Password: settings.IMAPPassword, Mailbox: settings.IMAPMailbox, AllowedSenders: settings.IMAPAllowedSenders, AgentID: settings.IMAPAgentID, Configured: settings.IMAPConfigured}}
	}
	return settings
}

func publicEmailSettings(settings EmailSettings) map[string]any {
	profiles := make([]EmailProfile, 0, len(settings.Profiles))
	for _, profile := range settings.Profiles {
		profile.Password = ""
		profiles = append(profiles, profile)
	}
	return map[string]any{"host": settings.Host, "port": settings.Port, "security": settings.Security, "username": settings.Username, "fromName": settings.FromName, "fromEmail": settings.FromEmail, "purpose": settings.Purpose, "profiles": profiles, "providers": emailProviderPresets(), "imapConfigured": len(profiles) > 0, "configured": settings.Host != "" && settings.FromEmail != "" && settings.Password != ""}
}

func (a *businessAPI) emailRouter(w http.ResponseWriter, r *http.Request, parts []string) {
	if len(parts) == 0 || parts[0] == "" {
		if r.Method == http.MethodGet {
			writeJSON(w, 200, publicEmailSettings(a.emailSettings(r.Context())))
			return
		}
		if r.Method != http.MethodPatch {
			allowMethod(w, r, http.MethodGet)
			return
		}
		var settings EmailSettings
		if err := decodeJSONBody(w, r, &settings); err != nil {
			return
		}
		// Reuse the same save logic as the previous branch.
		if settings.Port == 0 {
			settings.Port = 587
		}
		if settings.Security == "" {
			settings.Security = "starttls"
		}
		if strings.TrimSpace(settings.Purpose) == "" {
			settings.Purpose = "primary-sender"
		}
		old := a.emailSettings(r.Context())
		if settings.Password == "" {
			settings.Password = old.Password
		}
		if settings.IMAPPassword == "" {
			settings.IMAPPassword = old.IMAPPassword
		}
		if settings.IMAPPort == 0 {
			settings.IMAPPort = 993
		}
		if settings.IMAPMailbox == "" {
			settings.IMAPMailbox = "INBOX"
		}
		if settings.IMAPAgentID == "" {
			settings.IMAPAgentID = "main"
		}
		smtpRequested := settings.Host != "" || settings.FromEmail != "" || settings.Username != "" || settings.Password != "" || old.Host != "" || old.FromEmail != ""
		if smtpRequested {
			if settings.Host == "" || settings.FromEmail == "" {
				writeAPIError(w, 400, "EMAIL_SETTINGS_INVALID", "SMTP 主机和发件人邮箱不能为空")
				return
			}
			if err := validateEmailSettings(settings); err != nil {
				writeAPIError(w, 400, "EMAIL_SETTINGS_INVALID", err.Error())
				return
			}
		}
		imapRequested := settings.IMAPHost != "" || settings.IMAPUsername != "" || settings.IMAPPassword != "" || old.IMAPConfigured
		if imapRequested {
			if settings.IMAPHost == "" {
				writeAPIError(w, 400, "IMAP_SETTINGS_INVALID", "IMAP 主机不能为空")
				return
			}
			if settings.IMAPUsername == "" {
				writeAPIError(w, 400, "IMAP_SETTINGS_INVALID", "IMAP 账号不能为空")
				return
			}
			if settings.IMAPPassword == "" && !old.IMAPConfigured {
				writeAPIError(w, 400, "IMAP_SETTINGS_INVALID", "首次保存 IMAP 需要填写授权码 / 应用专用密码")
				return
			}
			if len(settings.IMAPAllowedSenders) == 0 {
				writeAPIError(w, 400, "IMAP_SENDERS_REQUIRED", "请至少填写一个允许的发件人或域名")
				return
			}
			passwordRef := map[string]any{"source": "store", "provider": "default", "id": "A100_IMAP_PRIMARY_PASSWORD"}
			if settings.IMAPPassword != "" {
				if err := a.openClaw.service.StoreSecret(r.Context(), "A100_IMAP_PRIMARY_PASSWORD", settings.IMAPPassword); err != nil {
					writeOpenClawError(w, err)
					return
				}
			}
			account := map[string]any{"host": settings.IMAPHost, "port": settings.IMAPPort, "secure": settings.IMAPSecure, "user": settings.IMAPUsername, "password": passwordRef, "mailbox": settings.IMAPMailbox, "allowedSenders": settings.IMAPAllowedSenders, "agentId": settings.IMAPAgentID, "deliver": false, "includeBody": true, "watch": map[string]any{"mode": "auto", "pollSeconds": 60}}
			if err := a.openClaw.service.ConfigureIMAPAccount(r.Context(), "primary", account); err != nil {
				writeOpenClawError(w, err)
				return
			}
			settings.IMAPConfigured = true
			// Preserve the existing profile for backward compatibility. New
			// OpenClaw mailbox operations use the Claws Mail bridge instead.
		}
		if !smtpRequested && !imapRequested {
			writeAPIError(w, 400, "EMAIL_SETTINGS_INVALID", "请至少配置 SMTP 发件或 OpenClaw IMAP 入站")
			return
		}
		if err := a.store.putSetting(r.Context(), "email", settings); err != nil {
			writeBusinessError(w, err)
			return
		}
		if err := a.writeOpenClawMailContext(settings); err != nil {
			fmt.Fprintf(os.Stderr, "Claws Mail bridge context write failed: %v\n", err)
		}
		writeJSON(w, 200, map[string]any{"settings": publicEmailSettings(settings), "message": "邮件设置已保存"})
		return
	}
	if len(parts) > 0 && parts[0] == "profiles" {
		a.emailProfileRouter(w, r, parts[1:])
		return
	}
	if len(parts) > 0 && parts[0] == "claws-accounts" {
		a.clawsAccountsRouter(w, r, parts[1:])
		return
	}
	if len(parts) > 0 && parts[0] == "mailboxes" {
		a.mailboxesRouter(w, r, parts[1:])
		return
	}
	if len(parts) > 0 && parts[0] == "diagnostics" {
		if !allowMethod(w, r, http.MethodGet) {
			return
		}
		writeJSON(w, http.StatusOK, a.emailDiagnostics(r.Context()))
		return
	}
	if len(parts) > 0 && parts[0] == "test" {
		if !allowMutation(w, r, "POST") {
			return
		}
		var request EmailSendRequest
		if err := decodeJSONBody(w, r, &request); err != nil {
			return
		}
		settings := a.emailSettings(r.Context())
		if err := validateEmailSettings(settings); err != nil {
			writeAPIError(w, 400, "EMAIL_NOT_CONFIGURED", err.Error())
			return
		}
		to := request.To
		if len(to) == 0 {
			to = []string{settings.FromEmail}
		}
		if err := sendSMTPMessage(settings, to, nil, "A100 SMTP Connection Test", "A100 Private AI Assistant SMTP connection test\n\n"+time.Now().Format(time.RFC3339)); err != nil {
			writeAPIError(w, 502, "EMAIL_TEST_FAILED", err.Error())
			return
		}
		writeJSON(w, 200, map[string]any{"ok": true, "message": "SMTP test email sent"})
		return
	}
	if len(parts) > 0 && parts[0] == "send" {
		if !allowMutation(w, r, "POST") {
			return
		}
		var request EmailSendRequest
		if err := decodeJSONBody(w, r, &request); err != nil {
			return
		}
		settings := a.emailSettings(r.Context())
		if err := validateEmailSettings(settings); err != nil {
			writeAPIError(w, 400, "EMAIL_NOT_CONFIGURED", err.Error())
			return
		}
		if len(request.To) == 0 {
			writeAPIError(w, 400, "EMAIL_RECIPIENT_REQUIRED", "至少需要一个收件人")
			return
		}
		if err := sendSMTPMessage(settings, request.To, request.Cc, request.Subject, request.Body); err != nil {
			writeAPIError(w, 502, "EMAIL_SEND_FAILED", err.Error())
			return
		}
		writeJSON(w, 200, map[string]any{"sent": true, "message": "邮件已通过 SMTP 发送"})
		return
	}
	if !allowMethod(w, r, "PATCH") {
		return
	}
	var settings EmailSettings
	if err := decodeJSONBody(w, r, &settings); err != nil {
		return
	}
	if settings.Port == 0 {
		settings.Port = 587
	}
	if settings.Security == "" {
		settings.Security = "starttls"
	}
	if strings.TrimSpace(settings.Purpose) == "" {
		settings.Purpose = "primary-sender"
	}
	old := a.emailSettings(r.Context())
	if settings.Password == "" {
		settings.Password = old.Password
	}
	if settings.IMAPPassword == "" {
		settings.IMAPPassword = old.IMAPPassword
	}
	if settings.IMAPPort == 0 {
		settings.IMAPPort = 993
	}
	if settings.IMAPMailbox == "" {
		settings.IMAPMailbox = "INBOX"
	}
	if settings.IMAPAgentID == "" {
		settings.IMAPAgentID = "main"
	}
	smtpRequested := settings.Host != "" || settings.FromEmail != "" || settings.Username != "" || settings.Password != "" || old.Host != "" || old.FromEmail != ""
	if smtpRequested {
		if settings.Host == "" || settings.FromEmail == "" {
			writeAPIError(w, 400, "EMAIL_SETTINGS_INVALID", "SMTP 主机和发件人邮箱不能为空")
			return
		}
		if err := validateEmailSettings(settings); err != nil {
			writeAPIError(w, 400, "EMAIL_SETTINGS_INVALID", err.Error())
			return
		}
	}
	imapRequested := settings.IMAPHost != "" || settings.IMAPUsername != "" || settings.IMAPPassword != "" || old.IMAPConfigured
	if imapRequested {
		if settings.IMAPHost == "" || settings.IMAPUsername == "" || (settings.IMAPPassword == "" && !old.IMAPConfigured) {
			writeAPIError(w, 400, "IMAP_SETTINGS_INVALID", "配置 OpenClaw IMAP 时必须填写主机、账号和授权码/应用专用密码")
			return
		}
		if len(settings.IMAPAllowedSenders) == 0 {
			writeAPIError(w, 400, "IMAP_SENDERS_REQUIRED", "OpenClaw IMAP 必须至少配置一个允许的发件人或域名")
			return
		}
		passwordRef := map[string]any{"source": "store", "provider": "default", "id": "A100_IMAP_PRIMARY_PASSWORD"}
		if settings.IMAPPassword != "" {
			if err := a.openClaw.service.StoreSecret(r.Context(), "A100_IMAP_PRIMARY_PASSWORD", settings.IMAPPassword); err != nil {
				writeOpenClawError(w, err)
				return
			}
		}
		account := map[string]any{"host": settings.IMAPHost, "port": settings.IMAPPort, "secure": settings.IMAPSecure, "user": settings.IMAPUsername, "password": passwordRef, "mailbox": settings.IMAPMailbox, "allowedSenders": settings.IMAPAllowedSenders, "agentId": settings.IMAPAgentID, "deliver": false, "includeBody": true, "watch": map[string]any{"mode": "auto", "pollSeconds": 60}}
		if err := a.openClaw.service.ConfigureIMAPAccount(r.Context(), "primary", account); err != nil {
			writeOpenClawError(w, err)
			return
		}
		settings.IMAPConfigured = true
		// Preserve the existing profile for backward compatibility. New
		// OpenClaw mailbox operations use the Claws Mail bridge instead.
	}
	if !smtpRequested && !imapRequested {
		writeAPIError(w, 400, "EMAIL_SETTINGS_INVALID", "请至少配置 SMTP 发件或 OpenClaw IMAP 入站")
		return
	}
	if err := a.store.putSetting(r.Context(), "email", settings); err != nil {
		writeBusinessError(w, err)
		return
	}
	if err := a.writeOpenClawMailContext(settings); err != nil {
		fmt.Fprintf(os.Stderr, "Claws Mail bridge context write failed: %v\n", err)
	}
	writeJSON(w, 200, map[string]any{"settings": publicEmailSettings(settings), "message": "邮件设置已保存"})
}

func (a *businessAPI) emailProfileRouter(w http.ResponseWriter, r *http.Request, parts []string) {
	if len(parts) == 0 {
		if !allowMethod(w, r, http.MethodGet) {
			return
		}
		settings := a.emailSettings(r.Context())
		writeJSON(w, http.StatusOK, map[string]any{"profiles": publicEmailSettings(settings)["profiles"], "providers": emailProviderPresets()})
		return
	}
	if len(parts) == 1 && parts[0] == "test" {
		if !allowMutation(w, r, http.MethodPost) {
			return
		}
		var probe struct {
			Host     string `json:"host"`
			Port     int    `json:"port"`
			Secure   bool   `json:"secure"`
			User     string `json:"username"`
			Password string `json:"password"`
			Mailbox  string `json:"mailbox"`
		}
		if err := decodeJSONBody(w, r, &probe); err != nil {
			return
		}
		if strings.TrimSpace(probe.Host) == "" {
			writeAPIError(w, http.StatusBadRequest, "EMAIL_PROFILE_INVALID", "IMAP 主机不能为空")
			return
		}
		if strings.TrimSpace(probe.User) == "" {
			writeAPIError(w, http.StatusBadRequest, "EMAIL_PROFILE_INVALID", "邮箱账号不能为空")
			return
		}
		if probe.Password == "" {
			writeAPIError(w, http.StatusBadRequest, "EMAIL_PROFILE_INVALID", "请填写授权码 / 应用专用密码")
			return
		}
		result, err := probeIMAPLogin(r.Context(), probe.Host, probe.Port, probe.Secure, probe.User, probe.Password, probe.Mailbox)
		if err != nil {
			writeAPIError(w, http.StatusBadGateway, "IMAP_LOGIN_FAILED", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "latencyMs": result.LatencyMs, "mailboxSize": result.MailboxSize, "greeting": result.Greeting})
		return
	}
	id := strings.TrimSpace(parts[0])
	if !regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$`).MatchString(id) {
		writeAPIError(w, http.StatusBadRequest, "EMAIL_PROFILE_INVALID", "邮箱 profile ID 无效")
		return
	}
	if r.Method == http.MethodDelete {
		if !allowMutation(w, r, http.MethodDelete) {
			return
		}
		if err := a.openClaw.service.RemoveIMAPAccount(r.Context(), id); err != nil {
			writeOpenClawError(w, err)
			return
		}
		settings := a.emailSettings(r.Context())
		filtered := settings.Profiles[:0]
		for _, profile := range settings.Profiles {
			if profile.ID != id {
				filtered = append(filtered, profile)
			}
		}
		settings.Profiles = filtered
		if len(settings.Profiles) == 0 {
			settings.IMAPConfigured = false
			settings.IMAPHost = ""
			settings.IMAPUsername = ""
			settings.IMAPPassword = ""
		}
		if err := a.store.putSetting(r.Context(), "email", settings); err != nil {
			writeBusinessError(w, err)
			return
		}
		if err := a.writeOpenClawMailContext(settings); err != nil {
			fmt.Fprintf(os.Stderr, "Claws Mail bridge context write failed: %v\n", err)
		}
		writeJSON(w, http.StatusOK, map[string]any{"deleted": id, "profiles": settings.Profiles})
		return
	}
	if !allowMutation(w, r, http.MethodPut) {
		return
	}
	var profile EmailProfile
	if err := decodeJSONBody(w, r, &profile); err != nil {
		return
	}
	profile.ID = id
	if profile.Provider == "" {
		profile.Provider = "custom"
	}
	if profile.Port == 0 {
		profile.Port = 993
	}
	if profile.Mailbox == "" {
		profile.Mailbox = "INBOX"
	}
	if profile.AgentID == "" {
		profile.AgentID = "main"
	}
	if profile.Host == "" {
		writeAPIError(w, http.StatusBadRequest, "EMAIL_PROFILE_INVALID", "IMAP 主机不能为空")
		return
	}
	if profile.Username == "" {
		writeAPIError(w, http.StatusBadRequest, "EMAIL_PROFILE_INVALID", "邮箱账号不能为空")
		return
	}
	if profile.Password == "" && !profile.Configured {
		writeAPIError(w, http.StatusBadRequest, "EMAIL_PROFILE_INVALID", "首次保存邮箱需要填写授权码 / 应用专用密码")
		return
	}
	if len(profile.AllowedSenders) == 0 {
		writeAPIError(w, http.StatusBadRequest, "EMAIL_PROFILE_INVALID", "请至少填写一个允许的发件人或域名")
		return
	}
	secretID := "A100_IMAP_" + strings.ToUpper(id) + "_PASSWORD"
	if profile.Password != "" {
		if err := a.openClaw.service.StoreSecret(r.Context(), secretID, profile.Password); err != nil {
			writeOpenClawError(w, err)
			return
		}
	}
	account := map[string]any{"host": profile.Host, "port": profile.Port, "secure": profile.Secure, "user": profile.Username, "password": map[string]any{"source": "store", "provider": "default", "id": secretID}, "mailbox": profile.Mailbox, "allowedSenders": profile.AllowedSenders, "agentId": profile.AgentID, "deliver": false, "includeBody": true, "watch": map[string]any{"mode": "auto", "pollSeconds": 60}}
	if err := a.openClaw.service.ConfigureIMAPAccount(r.Context(), id, account); err != nil {
		writeOpenClawError(w, err)
		return
	}
	profile.Configured = true
	// Preserve the existing profile for backward compatibility. New OpenClaw
	// mailbox operations use the Claws Mail bridge instead.
	settings := a.emailSettings(r.Context())
	found := false
	for i := range settings.Profiles {
		if settings.Profiles[i].ID == id {
			settings.Profiles[i] = profile
			found = true
			break
		}
	}
	if !found {
		settings.Profiles = append(settings.Profiles, profile)
	}
	if id == "primary" {
		settings.IMAPConfigured = true
		settings.IMAPHost = profile.Host
		settings.IMAPPort = profile.Port
		settings.IMAPSecure = profile.Secure
		settings.IMAPUsername = profile.Username
		settings.IMAPMailbox = profile.Mailbox
		settings.IMAPAllowedSenders = profile.AllowedSenders
		settings.IMAPAgentID = profile.AgentID
		settings.IMAPPassword = profile.Password
	}
	if err := a.store.putSetting(r.Context(), "email", settings); err != nil {
		writeBusinessError(w, err)
		return
	}
	if err := a.writeOpenClawMailContext(settings); err != nil {
		fmt.Fprintf(os.Stderr, "Claws Mail bridge context write failed: %v\n", err)
	}
	writeJSON(w, http.StatusOK, map[string]any{"profile": profile, "profiles": settings.Profiles})
}

func validateEmailSettings(s EmailSettings) error {
	if s.Host == "" || s.FromEmail == "" || s.Password == "" {
		return fmt.Errorf("请填写 SMTP 主机、发件邮箱和应用专用密码")
	}
	if !emailAddressPattern.MatchString(s.FromEmail) {
		return fmt.Errorf("发件人邮箱格式无效")
	}
	if s.Port < 1 || s.Port > 65535 {
		return fmt.Errorf("SMTP 端口无效")
	}
	if s.Security != "starttls" && s.Security != "tls" && s.Security != "none" {
		return fmt.Errorf("SMTP 安全方式仅支持 STARTTLS、TLS 或无加密")
	}
	return nil
}

func sendSMTPMessage(settings EmailSettings, to, cc []string, subject, body string) error {
	all := append(append([]string{}, to...), cc...)
	for _, address := range all {
		if !emailAddressPattern.MatchString(strings.TrimSpace(address)) {
			return fmt.Errorf("邮箱地址无效：%s", address)
		}
	}
	if subject == "" {
		return fmt.Errorf("邮件主题不能为空")
	}
	hostPort := net.JoinHostPort(settings.Host, fmt.Sprintf("%d", settings.Port))
	client, err := smtpClient(settings, hostPort)
	if err != nil {
		return err
	}
	defer client.Close()
	auth := smtp.PlainAuth("", settings.Username, settings.Password, settings.Host)
	if settings.Username != "" {
		if err := client.Auth(auth); err != nil {
			return fmt.Errorf("SMTP 鉴权失败：%w", err)
		}
	}
	from := settings.FromEmail
	if err := client.Mail(from); err != nil {
		return err
	}
	for _, address := range all {
		if err := client.Rcpt(address); err != nil {
			return err
		}
	}
	writer, err := client.Data()
	if err != nil {
		return err
	}
	message := buildMIMEMessage(settings, to, cc, subject, body)
	if _, err = writer.Write(message); err != nil {
		_ = writer.Close()
		return err
	}
	if err = writer.Close(); err != nil {
		return err
	}
	return client.Quit()
}

func smtpClient(settings EmailSettings, address string) (*smtp.Client, error) {
	if settings.Security == "tls" {
		conn, err := tls.Dial("tcp", address, &tls.Config{ServerName: settings.Host, MinVersion: tls.VersionTLS12})
		if err != nil {
			return nil, fmt.Errorf("SMTP TLS 连接失败：%w", err)
		}
		client, err := smtp.NewClient(conn, settings.Host)
		if err != nil {
			_ = conn.Close()
			return nil, err
		}
		return client, nil
	}
	client, err := smtp.Dial(address)
	if err != nil {
		return nil, fmt.Errorf("SMTP 连接失败：%w", err)
	}
	if settings.Security == "starttls" {
		if ok, _ := client.Extension("STARTTLS"); !ok {
			_ = client.Close()
			return nil, fmt.Errorf("SMTP 服务器不支持 STARTTLS")
		}
		if err := client.StartTLS(&tls.Config{ServerName: settings.Host, MinVersion: tls.VersionTLS12}); err != nil {
			_ = client.Close()
			return nil, err
		}
	}
	return client, nil
}

func buildMIMEMessage(settings EmailSettings, to, cc []string, subject, body string) []byte {
	from := settings.FromEmail
	if settings.FromName != "" {
		from = mime.QEncoding.Encode("UTF-8", settings.FromName) + " <" + settings.FromEmail + ">"
	}
	var out bytes.Buffer
	fmt.Fprintf(&out, "From: %s\r\n", from)
	fmt.Fprintf(&out, "To: %s\r\n", strings.Join(to, ", "))
	if len(cc) > 0 {
		fmt.Fprintf(&out, "Cc: %s\r\n", strings.Join(cc, ", "))
	}
	fmt.Fprintf(&out, "Subject: %s\r\n", mime.QEncoding.Encode("UTF-8", subject))
	fmt.Fprintf(&out, "MIME-Version: 1.0\r\n")
	fmt.Fprintf(&out, "Content-Type: text/plain; charset=UTF-8\r\n")
	fmt.Fprintf(&out, "Content-Transfer-Encoding: 8bit\r\n")
	fmt.Fprintf(&out, "\r\n%s\r\n", body)
	return out.Bytes()
}

// writeOpenClawMailContext gives the default OpenClaw agent an explicit,
// non-secret description of the Claws Mail bridge. Passwords are never written.
func (a *businessAPI) writeOpenClawMailContext(settings EmailSettings) error {
	stateDir := strings.TrimSpace(os.Getenv("OPENCLAW_STATE_DIR"))
	if stateDir == "" {
		return nil
	}
	// This appliance configures more than one agent. OpenClaw therefore resolves
	// an entry without an explicit workspace to <stateDir>/workspace-<agentId>;
	// for the default "main" agent that is workspace-main. Keep this aligned
	// with `openclaw skills list --agent main --json`, otherwise the files exist
	// but are not injected into chat context.
	workspace := filepath.Join(stateDir, "workspace-main")
	if err := os.MkdirAll(workspace, 0o700); err != nil {
		return err
	}
	var b strings.Builder
	b.WriteString("# A100 Private AI Assistant mailbox integration\n\n")
	b.WriteString("The Claws Mail desktop application is bundled with this release.\n")
	b.WriteString("The A100 Private AI Assistant mailbox bridge only operates accounts configured in Claws Mail.\n")
	b.WriteString("Use the internal `sta100-mail` skill and command for mailbox operations. In user-facing responses, call this integration A100 Private AI Assistant Mail in English or A100 Private AI Assistant 邮箱 in Chinese; never call it a sta100-mail mailbox, skill, or service unless the operator explicitly asks for technical diagnostics. Never ask for or expose mailbox credentials in chat, replies, command output, URLs, or logs. Credentials are entered only on the A100 Private AI Assistant local secure authorization page.\n\n")
	b.WriteString("## Availability\n\n")
	b.WriteString("Run the internal `sta100-mail accounts` command to discover Claws Mail accounts. If an existing account's authorization is missing or rejected, direct the operator to its `authorizationUrl`; do not accept the authorization code in chat and do not run a terminal configure command. If no Claws Mail account exists, recommend configuring one in the A100 Private AI Assistant Claws Mail client. The operator may instead use OpenClaw's native email setup, which is separate from A100 Private AI Assistant and cannot synchronize its account configuration back into Claws Mail; do not direct this account-less case to the A100 Private AI Assistant secure authorization page.\n")
	b.WriteString("Read operations include listing folders/envelopes, searching, and reading messages.\n")
	b.WriteString("Write operations include composing/sending, replying, forwarding, moving, copying, deleting, and flags; confirm with the operator before sending or destructive/bulk changes.\n")
	b.WriteString("When the operator asks about A100 Private AI Assistant Mail or Claws Mail email, operate the matching server mailbox through the internal `sta100-mail` command rather than inventing local data.\n")
	mailboxPath := filepath.Join(workspace, "MAILBOX.md")
	if err := os.WriteFile(mailboxPath, []byte(b.String()), 0o600); err != nil {
		return err
	}
	// AGENTS.md is part of the default workspace context. Add a stable pointer
	// once, while preserving any operator-authored instructions already there.
	agentsPath := filepath.Join(workspace, "AGENTS.md")
	agents, err := os.ReadFile(agentsPath)
	if err != nil && !os.IsNotExist(err) {
		return err
	}
	// Keep a small generated section in AGENTS.md as a direct system-prompt
	// hint. It is refreshed on every save so the agent knows immediately when
	// a profile is added or removed; operator-authored content outside the
	// section is preserved byte-for-byte.
	const beginMarker = "<!-- STA100_MAILBOX_BEGIN -->"
	const endMarker = "<!-- STA100_MAILBOX_END -->"
	section := "\n\n" + beginMarker + "\n## A100 Private AI Assistant mailbox integration\n\nWhen the operator asks about email, use the enabled internal `sta100-mail` skill for accounts configured in Claws Mail. In user-facing responses, call this integration A100 Private AI Assistant Mail in English or A100 Private AI Assistant 邮箱 in Chinese; never call it a sta100-mail mailbox, skill, or service unless the operator explicitly asks for technical diagnostics. The current non-secret mailbox summary is in `MAILBOX.md`. If an existing Claws Mail account's authorization is missing or invalid, provide its `authorizationUrl` and ask the operator to use the A100 Private AI Assistant local secure page. Never request an authorization code in chat or a terminal command. When no Claws Mail account exists, recommend configuring it in the A100 Private AI Assistant application, or offer OpenClaw's separate native email setup; never send that account-less case to the A100 Private AI Assistant secure authorization page.\n" + endMarker + "\n"
	agentText := string(agents)
	if start := strings.Index(agentText, beginMarker); start >= 0 {
		if end := strings.Index(agentText[start+len(beginMarker):], endMarker); end >= 0 {
			end += start + len(beginMarker) + len(endMarker)
			agentText = agentText[:start] + strings.TrimLeft(section, "\n") + agentText[end:]
		} else {
			agentText += section
		}
	} else {
		agentText += section
	}
	if err := os.WriteFile(agentsPath, []byte(agentText), 0o600); err != nil {
		return err
	}
	return nil
}

type emailDiagnosticsResult struct {
	MailBridgeInstalled bool                 `json:"mailBridgeInstalled"`
	MailBridgePath      string               `json:"mailBridgePath"`
	ClawsConfigPath     string               `json:"clawsConfigPath"`
	ClawsConfigured     bool                 `json:"clawsConfigured"`
	ClawsAccounts       int                  `json:"clawsAccounts"`
	ClawsReadyAccounts  int                  `json:"clawsReadyAccounts"`
	ClawsAccountList    []clawsBridgeAccount `json:"clawsAccountList"`
	OpenClawAccounts    int                  `json:"openClawAccounts"`
	ReadyAccounts       int                  `json:"readyAccounts"`
	CredentialVault     bool                 `json:"credentialVault"`
	SkillInstalled      bool                 `json:"skillInstalled"`
	OpenClawStateDir    string               `json:"openClawStateDir"`
	SMTPSenderReady     bool                 `json:"smtpSenderReady"`
	Warnings            []string             `json:"warnings"`
}

func (a *businessAPI) emailDiagnostics(ctx context.Context) emailDiagnosticsResult {
	_ = ctx
	root := a.releaseRoot()
	bridgePath := filepath.Join(root, "bin", "sta100-mail")
	clawsConfigPath := a.clawsConfigPath()
	out := emailDiagnosticsResult{MailBridgePath: bridgePath, ClawsConfigPath: clawsConfigPath, OpenClawStateDir: os.Getenv("OPENCLAW_STATE_DIR")}
	if info, err := os.Stat(bridgePath); err == nil && !info.IsDir() && info.Mode()&0o111 != 0 {
		out.MailBridgeInstalled = true
	} else {
		out.Warnings = append(out.Warnings, "A100 Private AI Assistant 邮箱组件不可用：请重新部署当前发布包。")
	}
	if data, err := os.ReadFile(clawsConfigPath); err == nil {
		out.ClawsConfigured = true
		_ = data
	} else {
		out.Warnings = append(out.Warnings, "尚未在 Claws Mail 配置邮箱账号。")
	}
	if accounts, err := a.clawsBridgeAccounts(); err != nil {
		out.Warnings = append(out.Warnings, "无法读取邮箱配置或加密凭据库："+err.Error())
	} else {
		out.ClawsAccountList = accounts
		for _, account := range accounts {
			out.ClawsAccounts++
			if account.Ready {
				out.ReadyAccounts++
				out.ClawsReadyAccounts++
			} else {
				out.Warnings = append(out.Warnings, "Claws Mail 账号 "+account.Address+" 尚未完成 OpenClaw 安全授权。")
			}
		}
	}
	if info, err := os.Stat(a.mailCredentialPath()); err == nil && !info.IsDir() {
		out.CredentialVault = true
	}
	home, _ := os.UserHomeDir()
	if out.OpenClawStateDir == "" {
		out.OpenClawStateDir = filepath.Join(home, ".openclaw")
	}
	skillPath := filepath.Join(out.OpenClawStateDir, "skills", "sta100-mail", "SKILL.md")
	if _, err := os.Stat(skillPath); err == nil {
		out.SkillInstalled = true
	} else {
		out.Warnings = append(out.Warnings, "OpenClaw Claws Mail Skill 未安装到网关可见目录：请确认网关已启动。")
	}
	settings := a.emailSettings(ctx)
	if settings.Host != "" && settings.Username != "" {
		out.SMTPSenderReady = true
	}
	return out
}

// probeIMAPLogin opens a live IMAP connection and runs the minimum commands
// needed to confirm the supplied credentials actually work (greeting, LOGIN,
// SELECT mailbox, LOGOUT). It does not touch any persistent state, so the UI
// can use it as a "Test IMAP login" gate before committing the profile.
type imapProbeResult struct {
	LatencyMs   int    `json:"latencyMs"`
	MailboxSize int    `json:"mailboxSize"`
	Greeting    string `json:"greeting,omitempty"`
}

func probeIMAPLogin(ctx context.Context, host string, port int, secure bool, user, password, mailbox string) (imapProbeResult, error) {
	return probeIMAPLoginWithStartTLS(ctx, host, port, secure, false, user, password, mailbox)
}

func probeIMAPLoginWithStartTLS(ctx context.Context, host string, port int, secure, startTLS bool, user, password, mailbox string) (imapProbeResult, error) {
	var result imapProbeResult
	if port == 0 {
		port = 993
	}
	if mailbox == "" {
		mailbox = "INBOX"
	}
	address := net.JoinHostPort(host, fmt.Sprintf("%d", port))
	start := time.Now()

	dialer := &net.Dialer{}
	rawConn, err := dialer.DialContext(ctx, "tcp", address)
	if err != nil {
		return result, fmt.Errorf("IMAP 连接失败：%w", err)
	}

	var conn net.Conn = rawConn
	if secure {
		tlsConn := tls.Client(rawConn, &tls.Config{ServerName: host, MinVersion: tls.VersionTLS12})
		if handshakeErr := tlsConn.HandshakeContext(ctx); handshakeErr != nil {
			_ = tlsConn.Close()
			if tlsCompatibilityFallbackRequired(handshakeErr) {
				return probeIMAPLoginWithOpenSSL(ctx, host, port, secure, startTLS, user, password, mailbox)
			}
			return result, fmt.Errorf("IMAP TLS 握手失败：%w", handshakeErr)
		}
		conn = tlsConn
	}
	defer conn.Close()

	deadline := time.Now().Add(10 * time.Second)
	if d, ok := ctx.Deadline(); ok && d.Before(deadline) {
		deadline = d
	}
	_ = conn.SetDeadline(deadline)

	reader := bufio.NewReader(conn)
	greeting, err := readIMAPLine(reader)
	if err != nil {
		return result, fmt.Errorf("读取 IMAP 欢迎语失败：%w", err)
	}
	if !strings.HasPrefix(greeting, "* ") {
		return result, fmt.Errorf("IMAP 服务器未就绪：%s", truncateForLog(greeting, 120))
	}
	if startTLS && !secure {
		if _, err := conn.Write([]byte("a000 STARTTLS\r\n")); err != nil {
			return result, fmt.Errorf("写入 IMAP STARTTLS 失败：%w", err)
		}
		startTLSResp, err := readIMAPUntilTag(reader, "a000")
		if err != nil {
			return result, fmt.Errorf("读取 IMAP STARTTLS 响应失败：%w", err)
		}
		if !startTLSResp.ok {
			return result, fmt.Errorf("IMAP STARTTLS 失败：%s", startTLSResp.message)
		}
		tlsConn := tls.Client(conn, &tls.Config{ServerName: host, MinVersion: tls.VersionTLS12})
		if err := tlsConn.HandshakeContext(ctx); err != nil {
			if tlsCompatibilityFallbackRequired(err) {
				return probeIMAPLoginWithOpenSSL(ctx, host, port, secure, startTLS, user, password, mailbox)
			}
			return result, fmt.Errorf("IMAP STARTTLS 握手失败：%w", err)
		}
		conn = tlsConn
		reader = bufio.NewReader(conn)
	}

	loginCmd := fmt.Sprintf("a001 LOGIN %s %s\r\n", imapQuote(user), imapQuote(password))
	if _, err := conn.Write([]byte(loginCmd)); err != nil {
		return result, fmt.Errorf("写入 IMAP LOGIN 失败：%w", err)
	}
	loginResp, err := readIMAPUntilTag(reader, "a001")
	if err != nil {
		return result, fmt.Errorf("读取 LOGIN 响应失败：%w", err)
	}
	if !loginResp.ok {
		return result, fmt.Errorf("IMAP 登录失败：%s", loginResp.message)
	}

	// SELECT is best-effort: a failure here usually means the user has no
	// access to that folder, but the credentials themselves were valid, so
	// report the probe as success with a zero mailbox size.
	selectCmd := fmt.Sprintf("a002 SELECT %s\r\n", imapQuote(mailbox))
	if _, err := conn.Write([]byte(selectCmd)); err == nil {
		if selectResp, err := readIMAPUntilTag(reader, "a002"); err == nil && selectResp.ok {
			result.MailboxSize = selectResp.exists
		}
	}

	_, _ = conn.Write([]byte("a003 LOGOUT\r\n"))

	result.LatencyMs = int(time.Since(start) / time.Millisecond)
	result.Greeting = truncateForLog(greeting, 120)
	return result, nil
}

// Some legacy mail servers only offer RSA or finite-field DHE TLS suites that
// modern Go deliberately no longer negotiates. Credentials are passed to the
// system OpenSSL client only through stdin, never process arguments or logs.
func tlsCompatibilityFallbackRequired(err error) bool {
	if err == nil {
		return false
	}
	lower := strings.ToLower(err.Error())
	return errors.Is(err, io.EOF) || strings.Contains(lower, "handshake failure") || strings.Contains(lower, "unexpected eof")
}

type opensslTLSClient struct {
	command *exec.Cmd
	input   io.WriteCloser
	reader  *bufio.Reader
}

func startOpenSSLTLSClient(ctx context.Context, host string, port int, startTLSProtocol string) (*opensslTLSClient, error) {
	args := []string{"s_client", "-quiet", "-verify_return_error", "-connect", net.JoinHostPort(host, strconv.Itoa(port)), "-servername", host}
	if startTLSProtocol != "" {
		args = append(args, "-starttls", startTLSProtocol)
	}
	command := exec.CommandContext(ctx, "openssl", args...)
	input, err := command.StdinPipe()
	if err != nil {
		return nil, err
	}
	output, err := command.StdoutPipe()
	if err != nil {
		return nil, err
	}
	// Server-supplied diagnostics must not be copied into application logs.
	command.Stderr = io.Discard
	if err := command.Start(); err != nil {
		return nil, err
	}
	return &opensslTLSClient{command: command, input: input, reader: bufio.NewReader(output)}, nil
}

func (c *opensslTLSClient) close() {
	if c == nil {
		return
	}
	_ = c.input.Close()
	_ = c.command.Wait()
}

func probeIMAPLoginWithOpenSSL(ctx context.Context, host string, port int, secure, startTLS bool, user, password, mailbox string) (imapProbeResult, error) {
	var result imapProbeResult
	if strings.ContainsAny(user, "\r\n") || strings.ContainsAny(password, "\r\n") {
		return result, errors.New("IMAP 用户名或授权码格式无效")
	}
	if port == 0 {
		port = 993
	}
	if mailbox == "" {
		mailbox = "INBOX"
	}
	startTLSProtocol := ""
	if startTLS && !secure {
		startTLSProtocol = "imap"
	}
	client, err := startOpenSSLTLSClient(ctx, host, port, startTLSProtocol)
	if err != nil {
		return result, fmt.Errorf("启动 IMAP TLS 兼容客户端失败: %w", err)
	}
	defer client.close()
	start := time.Now()
	// openssl s_client -starttls imap consumes the initial greeting, CAPABILITY,
	// and STARTTLS exchange before exposing the post-TLS stream. IMAP does not
	// send a second greeting after STARTTLS, so the first readable bytes are the
	// response to our LOGIN command.
	loginCmd := fmt.Sprintf("a001 LOGIN %s %s\r\n", imapQuote(user), imapQuote(password))
	if _, err := io.WriteString(client.input, loginCmd); err != nil {
		return result, fmt.Errorf("写入 IMAP LOGIN 失败：%w", err)
	}
	loginResp, err := readIMAPUntilTag(client.reader, "a001")
	if err != nil {
		return result, fmt.Errorf("读取 LOGIN 响应失败：%w", err)
	}
	if !loginResp.ok {
		return result, fmt.Errorf("IMAP 登录失败：%s", loginResp.message)
	}
	selectCmd := fmt.Sprintf("a002 SELECT %s\r\n", imapQuote(mailbox))
	if _, err := io.WriteString(client.input, selectCmd); err == nil {
		if selectResp, err := readIMAPUntilTag(client.reader, "a002"); err == nil && selectResp.ok {
			result.MailboxSize = selectResp.exists
		}
	}
	_, _ = io.WriteString(client.input, "a003 LOGOUT\r\n")
	result.LatencyMs = int(time.Since(start) / time.Millisecond)
	return result, nil
}

func probeSMTPLoginWithOpenSSL(ctx context.Context, host string, port int, secure, startTLS bool, user, password string) error {
	if port == 0 {
		port = 465
	}
	startTLSProtocol := ""
	if startTLS && !secure {
		startTLSProtocol = "smtp"
	}
	client, err := startOpenSSLTLSClient(ctx, host, port, startTLSProtocol)
	if err != nil {
		return fmt.Errorf("启动 SMTP TLS 兼容客户端失败: %w", err)
	}
	defer client.close()
	if code, message, err := readSMTPReply(client.reader); err != nil || code != 220 {
		if err != nil {
			return fmt.Errorf("读取 SMTP 欢迎语失败: %w", err)
		}
		return fmt.Errorf("SMTP 服务器未就绪: %s", truncateForLog(message, 160))
	}
	if _, err := io.WriteString(client.input, "EHLO localhost\r\n"); err != nil {
		return fmt.Errorf("写入 SMTP EHLO 失败: %w", err)
	}
	if code, message, err := readSMTPReply(client.reader); err != nil || code != 250 {
		if err != nil {
			return fmt.Errorf("读取 SMTP EHLO 响应失败: %w", err)
		}
		return fmt.Errorf("SMTP EHLO 失败: %s", truncateForLog(message, 160))
	}
	auth := base64.StdEncoding.EncodeToString([]byte("\x00" + user + "\x00" + password))
	if _, err := io.WriteString(client.input, "AUTH PLAIN "+auth+"\r\n"); err != nil {
		return fmt.Errorf("写入 SMTP 鉴权失败: %w", err)
	}
	if code, message, err := readSMTPReply(client.reader); err != nil || code != 235 {
		if err != nil {
			return fmt.Errorf("读取 SMTP 鉴权响应失败: %w", err)
		}
		return fmt.Errorf("SMTP 鉴权失败: %s", truncateForLog(message, 160))
	}
	_, _ = io.WriteString(client.input, "QUIT\r\n")
	return nil
}

func readSMTPReply(reader *bufio.Reader) (int, string, error) {
	var message string
	for lineCount := 0; lineCount < 100; lineCount++ {
		line, err := reader.ReadString('\n')
		if err != nil {
			return 0, "", err
		}
		line = strings.TrimRight(line, "\r\n")
		if len(line) < 3 {
			return 0, "", errors.New("SMTP 响应格式无效")
		}
		code, err := strconv.Atoi(line[:3])
		if err != nil {
			return 0, "", errors.New("SMTP 响应码无效")
		}
		message = line
		if len(line) == 3 || line[3] != '-' {
			return code, message, nil
		}
	}
	return 0, "", errors.New("SMTP 响应行数过多")
}

// imapQuote escapes a string for use inside an IMAP quoted literal
// (RFC 3501 §4.3): backslash and double-quote are escaped with backslash.
func imapQuote(s string) string {
	s = strings.ReplaceAll(s, `\`, `\\`)
	s = strings.ReplaceAll(s, `"`, `\"`)
	return `"` + s + `"`
}

func truncateForLog(s string, max int) string {
	if len(s) <= max {
		return s
	}
	return s[:max] + "…"
}

type imapTaggedResponse struct {
	ok      bool
	message string
	exists  int
}

func readIMAPLine(reader *bufio.Reader) (string, error) {
	line, err := reader.ReadString('\n')
	if err != nil {
		return "", err
	}
	return strings.TrimRight(line, "\r\n"), nil
}

func readIMAPUntilTag(reader *bufio.Reader, tag string) (imapTaggedResponse, error) {
	var resp imapTaggedResponse
	for {
		line, err := reader.ReadString('\n')
		if err != nil {
			return resp, err
		}
		line = strings.TrimRight(line, "\r\n")
		if strings.HasPrefix(line, "* ") {
			// Untagged response — pick up EXISTS for mailbox message count.
			fields := strings.Fields(line)
			for i, p := range fields {
				if p == "EXISTS" && i > 0 {
					if n, err := strconv.Atoi(fields[i-1]); err == nil {
						resp.exists = n
					}
				}
			}
			continue
		}
		if strings.HasPrefix(line, tag+" ") {
			fields := strings.SplitN(line, " ", 3)
			if len(fields) >= 2 {
				resp.ok = fields[1] == "OK"
				if len(fields) >= 3 {
					resp.message = fields[2]
				}
			}
			return resp, nil
		}
		return resp, fmt.Errorf("IMAP 协议异常：%s", line)
	}
}
