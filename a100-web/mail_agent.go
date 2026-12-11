package main

import (
	"bufio"
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/tls"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"io"
	"mime"
	"mime/multipart"
	"mime/quotedprintable"
	"net"
	"net/http"
	"net/mail"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf16"
	"unicode/utf8"

	"golang.org/x/text/encoding/charmap"
	"golang.org/x/text/encoding/japanese"
	"golang.org/x/text/encoding/korean"
	"golang.org/x/text/encoding/simplifiedchinese"
	"golang.org/x/text/encoding/traditionalchinese"
	"golang.org/x/text/transform"
	"openclaw-orchestrator/orchestrator"
)

type MailAccount struct {
	ID           string `json:"id"`
	Label        string `json:"label"`
	Provider     string `json:"provider"`
	Address      string `json:"address"`
	Username     string `json:"username"`
	Protocol     string `json:"protocol"`
	Mailbox      string `json:"mailbox"`
	IMAPHost     string `json:"imapHost"`
	IMAPPort     int    `json:"imapPort"`
	IMAPSecurity string `json:"imapSecurity"`
	SMTPHost     string `json:"smtpHost"`
	SMTPPort     int    `json:"smtpPort"`
	SMTPSecurity string `json:"smtpSecurity"`
	AuthMethod   string `json:"authMethod"`
	Backend      string `json:"backend"`
	Source       string `json:"source,omitempty"`
	Enabled      bool   `json:"enabled"`
	HasSecret    bool   `json:"hasSecret"`
	Status       string `json:"status"`
	CreatedAt    string `json:"createdAt"`
	UpdatedAt    string `json:"updatedAt"`
}

type mailSecret struct {
	Password          string `json:"password"`
	AuthorizationCode string `json:"authorizationCode"`
}

type mailRAGStatus struct {
	State     string `json:"state"`
	Processed int    `json:"processed"`
	Pending   int    `json:"pending"`
	Threads   int    `json:"threads"`
	LastRun   string `json:"lastRun,omitempty"`
	LastError string `json:"lastError,omitempty"`
	Paused    bool   `json:"paused"`
	BatchSize int    `json:"batchSize"`
	Serial    bool   `json:"serial"`
}

type mailAgentService struct {
	store           *businessStore
	openClaw        *openClawService
	mu              sync.Mutex
	secretMu        sync.Mutex
	activeAccounts  map[string]int
	setupCandidates map[string]mailSetupCandidate
	rag             mailRAGStatus
	stop            chan struct{}
	drafts          map[string]mailDraft
	chatAttachments map[string]map[string]mailChatAttachment
}

type mailSetupCandidate struct {
	Account   MailAccount
	ExpiresAt time.Time
}

type mailDraft struct {
	From        string
	Sending     bool
	GroupID     string
	AccountID   string
	To, Cc      []string
	Attachments []emailAttachment
	Subject     string
	Body        string
	Hash        string
	Expires     time.Time
}

type mailChatAttachment struct {
	Attachment emailAttachment
	Expires    time.Time
}

type mailProviderPreset struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	NameEN       string `json:"nameEn"`
	Region       string `json:"region"`
	IMAPHost     string `json:"imapHost"`
	IMAPPort     int    `json:"imapPort"`
	IMAPSecurity string `json:"imapSecurity"`
	SMTPHost     string `json:"smtpHost"`
	SMTPPort     int    `json:"smtpPort"`
	SMTPSecurity string `json:"smtpSecurity"`
	Auth         string `json:"auth"`
	Note         string `json:"note"`
}

var mailProviderPresets = []mailProviderPreset{
	{ID: "qq", Name: "QQ 邮箱", NameEN: "QQ Mail", Region: "国内", IMAPHost: "imap.qq.com", IMAPPort: 993, IMAPSecurity: "tls", SMTPHost: "smtp.qq.com", SMTPPort: 465, SMTPSecurity: "tls", Auth: "authorization-code", Note: "需要在 QQ 邮箱设置中开启 IMAP/SMTP 并生成授权码。"},
	{ID: "163", Name: "网易 163", NameEN: "NetEase 163 Mail", Region: "国内", IMAPHost: "imap.163.com", IMAPPort: 993, IMAPSecurity: "tls", SMTPHost: "smtp.163.com", SMTPPort: 465, SMTPSecurity: "tls", Auth: "authorization-code", Note: "需要开启客户端授权并使用授权码。"},
	{ID: "126", Name: "网易 126", NameEN: "NetEase 126 Mail", Region: "国内", IMAPHost: "imap.126.com", IMAPPort: 993, IMAPSecurity: "tls", SMTPHost: "smtp.126.com", SMTPPort: 465, SMTPSecurity: "tls", Auth: "authorization-code", Note: "需要开启客户端授权并使用授权码。"},
	{ID: "sina", Name: "新浪邮箱", NameEN: "Sina Mail", Region: "国内", IMAPHost: "imap.sina.com", IMAPPort: 993, IMAPSecurity: "tls", SMTPHost: "smtp.sina.com", SMTPPort: 465, SMTPSecurity: "tls", Auth: "authorization-code", Note: "请在邮箱设置中开启 IMAP/SMTP。"},
	{ID: "aliyun-enterprise", Name: "阿里企业邮箱", NameEN: "Alibaba Cloud Enterprise Mail", Region: "国内", IMAPHost: "imap.qiye.aliyun.com", IMAPPort: 993, IMAPSecurity: "tls", SMTPHost: "smtp.qiye.aliyun.com", SMTPPort: 465, SMTPSecurity: "tls", Auth: "password", Note: "管理员可能需要开启客户端协议。"},
	{ID: "tencent-enterprise", Name: "腾讯企业邮箱", NameEN: "Tencent Exmail", Region: "国内", IMAPHost: "imap.exmail.qq.com", IMAPPort: 993, IMAPSecurity: "tls", SMTPHost: "smtp.exmail.qq.com", SMTPPort: 465, SMTPSecurity: "tls", Auth: "password", Note: "管理员可能需要开启 IMAP/SMTP。"},
	{ID: "netease-enterprise", Name: "网易企业邮箱", NameEN: "NetEase Enterprise Mail", Region: "国内", IMAPHost: "imap.qiye.163.com", IMAPPort: 993, IMAPSecurity: "tls", SMTPHost: "smtp.qiye.163.com", SMTPPort: 465, SMTPSecurity: "tls", Auth: "password", Note: "管理员可能需要开启客户端协议。"},
	{ID: "chinaemail", Name: "ChinaEmail", NameEN: "ChinaEmail", Region: "国内", Auth: "password", Note: "请按服务商提供的 IMAP/SMTP 主机和端口填写。"},
	{ID: "gmail", Name: "Gmail / Google Workspace", NameEN: "Gmail / Google Workspace", Region: "国际", IMAPHost: "imap.gmail.com", IMAPPort: 993, IMAPSecurity: "tls", SMTPHost: "smtp.gmail.com", SMTPPort: 465, SMTPSecurity: "tls", Auth: "authorization-code", Note: "通常需要启用 IMAP 并使用邮箱生成的授权码；Workspace OAuth-only 账号需管理员授权。"},
	{ID: "outlook", Name: "Outlook / Microsoft 365", NameEN: "Outlook / Microsoft 365", Region: "国际", IMAPHost: "outlook.office365.com", IMAPPort: 993, IMAPSecurity: "tls", SMTPHost: "smtp.office365.com", SMTPPort: 587, SMTPSecurity: "starttls", Auth: "oauth-or-password", Note: "租户禁用基本认证时，当前适配器不能用普通密码，请启用 OAuth 连接器或使用受支持的授权码。"},
	{ID: "exchange", Name: "Exchange", NameEN: "Exchange", Region: "国际", Auth: "oauth-or-password", Note: "Exchange Online 常为 OAuth-only；请向管理员申请 IMAP OAuth 或使用本地受控适配器。"},
	{ID: "yahoo", Name: "Yahoo Mail", NameEN: "Yahoo Mail", Region: "国际", IMAPHost: "imap.mail.yahoo.com", IMAPPort: 993, IMAPSecurity: "tls", SMTPHost: "smtp.mail.yahoo.com", SMTPPort: 465, SMTPSecurity: "tls", Auth: "authorization-code", Note: "需要在服务商处生成授权码。"},
	{ID: "icloud", Name: "iCloud Mail", NameEN: "iCloud Mail", Region: "国际", IMAPHost: "imap.mail.me.com", IMAPPort: 993, IMAPSecurity: "tls", SMTPHost: "smtp.mail.me.com", SMTPPort: 587, SMTPSecurity: "starttls", Auth: "authorization-code", Note: "需要使用 Apple 生成的授权码。"},
	{ID: "zoho", Name: "Zoho Mail", NameEN: "Zoho Mail", Region: "国际", IMAPHost: "imap.zoho.com", IMAPPort: 993, IMAPSecurity: "tls", SMTPHost: "smtp.zoho.com", SMTPPort: 465, SMTPSecurity: "tls", Auth: "authorization-code", Note: "组织策略可能要求使用授权码。"},
	{ID: "fastmail", Name: "Fastmail", NameEN: "Fastmail", Region: "国际", IMAPHost: "imap.fastmail.com", IMAPPort: 993, IMAPSecurity: "tls", SMTPHost: "smtp.fastmail.com", SMTPPort: 465, SMTPSecurity: "tls", Auth: "authorization-code", Note: "使用 Fastmail 生成的授权码。"},
	{ID: "proton-bridge", Name: "Proton Mail Bridge", NameEN: "Proton Mail Bridge", Region: "国际", Auth: "bridge", Note: "Proton Mail 必须先在本机运行 Bridge，再填写 Bridge 提供的本地 IMAP/SMTP 主机和凭据。"},
	{ID: "enterprise", Name: "国内通用企业邮箱", NameEN: "China Enterprise Mail (Generic)", Region: "国内", Auth: "password", Note: "使用企业管理员提供的 IMAP/SMTP 参数。"},
	{ID: "international", Name: "国际通用邮箱", NameEN: "International Mail (Generic)", Region: "国际", Auth: "password-or-oauth", Note: "使用服务商提供的标准 IMAP/SMTP 参数；OAuth-only 账号需先完成 OAuth 授权。"},
	{ID: "custom", Name: "自定义邮箱", NameEN: "Custom mail", Region: "自定义", Auth: "password-or-oauth", Note: "支持任意合法主机、端口、TLS/STARTTLS/无加密组合。"},
}

// mailAdapter is deliberately a fixed, server-side capability. The model can
// request mail work through its agent, but it never supplies a command,
// executable path, or arbitrary filesystem location to this adapter.
type mailAdapter struct{ service *mailAgentService }

func (m *mailAgentService) adapter() mailAdapter { return mailAdapter{service: m} }

func mailCredential(account MailAccount, secret mailSecret) string {
	if strings.EqualFold(strings.TrimSpace(account.AuthMethod), "authorization-code") {
		if secret.AuthorizationCode != "" {
			return secret.AuthorizationCode
		}
		return secret.Password
	}
	if secret.Password != "" {
		return secret.Password
	}
	return secret.AuthorizationCode
}

type mailConnectionResult struct {
	IMAP bool `json:"imap"`
	SMTP bool `json:"smtp"`
}

func (a mailAdapter) testConnection(ctx context.Context, account MailAccount, secret mailSecret) (mailConnectionResult, error) {
	if strings.TrimSpace(secret.Password) == "" && strings.TrimSpace(secret.AuthorizationCode) == "" {
		return mailConnectionResult{}, errors.New("邮箱安全凭据未设置")
	}
	credential := mailCredential(account, secret)
	if err := probeMailIMAP(ctx, account, credential); err != nil {
		return mailConnectionResult{}, err
	}
	if err := probeMailSMTP(ctx, account, credential); err != nil {
		return mailConnectionResult{IMAP: true}, err
	}
	return mailConnectionResult{IMAP: true, SMTP: true}, nil
}

// Some ChinaEmail/Bossmail deployments close the connection when a Go client
// offers TLS 1.3, even though they support TLS 1.2. Keep this compatibility
// exception scoped to that provider; modern mail services retain normal
// version negotiation.
func mailTLSConfig(host string) *tls.Config {
	cfg := &tls.Config{ServerName: host, MinVersion: tls.VersionTLS12}
	if strings.HasSuffix(strings.ToLower(strings.TrimSpace(host)), ".chinaemail.cn") {
		cfg.MaxVersion = tls.VersionTLS12
		// Bossmail deployments still advertise the legacy TLS 1.2 RSA suites
		// that Go 1.25 no longer includes in its default client list. These
		// numeric IDs are the standard TLS_RSA_WITH_AES_*_CBC_SHA256 and
		// TLS_DHE_RSA_WITH_AES_*_GCM_SHA* suites.
		cfg.CipherSuites = []uint16{0x003c, 0x003d, 0x009e, 0x009f}
	}
	return cfg
}

func probeMailIMAP(ctx context.Context, account MailAccount, credential string) error {
	address := net.JoinHostPort(account.IMAPHost, strconv.Itoa(account.IMAPPort))
	dialer := &net.Dialer{Timeout: 10 * time.Second}
	conn, err := dialer.DialContext(ctx, "tcp", address)
	if err != nil {
		return fmt.Errorf("IMAP 连接失败：%w", err)
	}
	defer conn.Close()
	deadline := time.Now().Add(12 * time.Second)
	if d, ok := ctx.Deadline(); ok && d.Before(deadline) {
		deadline = d
	}
	_ = conn.SetDeadline(deadline)
	if account.IMAPSecurity == "tls" {
		tlsConn := tls.Client(conn, mailTLSConfig(account.IMAPHost))
		if err := tlsConn.HandshakeContext(ctx); err != nil {
			return fmt.Errorf("IMAP TLS 握手失败：%w", err)
		}
		conn = tlsConn
	}
	reader := bufio.NewReader(conn)
	if line, err := reader.ReadString('\n'); err != nil || !strings.HasPrefix(line, "*") {
		if err != nil {
			return fmt.Errorf("读取 IMAP 欢迎语失败：%w", err)
		}
		return errors.New("IMAP 服务器未就绪")
	}
	if account.IMAPSecurity == "starttls" {
		if _, err := io.WriteString(conn, "a000 STARTTLS\r\n"); err != nil {
			return err
		}
		if err := readMailTagged(reader, "a000"); err != nil {
			return fmt.Errorf("IMAP STARTTLS 失败：%w", err)
		}
		tlsConn := tls.Client(conn, mailTLSConfig(account.IMAPHost))
		if err := tlsConn.HandshakeContext(ctx); err != nil {
			return fmt.Errorf("IMAP STARTTLS 握手失败：%w", err)
		}
		conn = tlsConn
		reader = bufio.NewReader(conn)
	}
	if strings.ContainsAny(account.Username+credential, "\r\n") {
		return errors.New("邮箱凭据格式无效")
	}
	if _, err := io.WriteString(conn, fmt.Sprintf("a001 LOGIN %s %s\r\n", imapQuoteMail(account.Username), imapQuoteMail(credential))); err != nil {
		return err
	}
	if err := readMailTagged(reader, "a001"); err != nil {
		return fmt.Errorf("IMAP 登录失败：%w", err)
	}
	if _, err := sendMailIMAPIdentity(conn, reader, "a002"); err != nil {
		return fmt.Errorf("IMAP 客户端身份声明失败：%w", err)
	}
	_, _ = io.WriteString(conn, "a003 LOGOUT\r\n")
	return nil
}

func probeMailSMTP(ctx context.Context, account MailAccount, credential string) error {
	address := net.JoinHostPort(account.SMTPHost, strconv.Itoa(account.SMTPPort))
	dialer := &net.Dialer{Timeout: 10 * time.Second}
	conn, err := dialer.DialContext(ctx, "tcp", address)
	if err != nil {
		return fmt.Errorf("SMTP 连接失败：%w", err)
	}
	defer conn.Close()
	deadline := time.Now().Add(12 * time.Second)
	if d, ok := ctx.Deadline(); ok && d.Before(deadline) {
		deadline = d
	}
	_ = conn.SetDeadline(deadline)
	if account.SMTPSecurity == "tls" {
		tlsConn := tls.Client(conn, mailTLSConfig(account.SMTPHost))
		if err := tlsConn.HandshakeContext(ctx); err != nil {
			return fmt.Errorf("SMTP TLS 握手失败：%w", err)
		}
		conn = tlsConn
	}
	reader := bufio.NewReader(conn)
	if err := readSMTPGreeting(reader); err != nil {
		return err
	}
	if _, err := io.WriteString(conn, "EHLO localhost\r\n"); err != nil {
		return err
	}
	if err := readSMTPCode(reader, 250); err != nil {
		return err
	}
	if account.SMTPSecurity == "starttls" {
		if _, err := io.WriteString(conn, "STARTTLS\r\n"); err != nil {
			return err
		}
		if err := readSMTPCode(reader, 220); err != nil {
			return fmt.Errorf("SMTP STARTTLS 失败：%w", err)
		}
		tlsConn := tls.Client(conn, mailTLSConfig(account.SMTPHost))
		if err := tlsConn.HandshakeContext(ctx); err != nil {
			return fmt.Errorf("SMTP STARTTLS 握手失败：%w", err)
		}
		conn = tlsConn
		reader = bufio.NewReader(conn)
		if _, err := io.WriteString(conn, "EHLO localhost\r\n"); err != nil {
			return err
		}
		if err := readSMTPCode(reader, 250); err != nil {
			return err
		}
	}
	if strings.ContainsAny(account.Username+credential, "\r\n") {
		return errors.New("邮箱凭据格式无效")
	}
	// AUTH PLAIN is a fixed protocol operation, never a model-supplied command.
	payload := "\x00" + account.Username + "\x00" + credential
	encoded := base64.StdEncoding.EncodeToString([]byte(payload))
	if _, err := io.WriteString(conn, "AUTH PLAIN "+encoded+"\r\n"); err != nil {
		return err
	}
	if err := readSMTPCode(reader, 235); err != nil {
		return fmt.Errorf("SMTP 鉴权失败：%w", err)
	}
	_, _ = io.WriteString(conn, "QUIT\r\n")
	return nil
}

func imapQuoteMail(value string) string {
	value = strings.ReplaceAll(value, `\`, `\\`)
	value = strings.ReplaceAll(value, `"`, `\"`)
	return `"` + value + `"`
}

func readMailTagged(reader *bufio.Reader, tag string) error {
	for {
		line, err := reader.ReadString('\n')
		if err != nil {
			return err
		}
		line = strings.TrimSpace(line)
		if strings.HasPrefix(line, tag+" ") {
			fields := strings.SplitN(line, " ", 3)
			if len(fields) < 2 || fields[1] != "OK" {
				if len(fields) >= 3 {
					return fmt.Errorf("服务器拒绝请求：%s", fields[2])
				}
				return errors.New("服务器拒绝请求")
			}
			return nil
		}
	}
}

const mailIMAPIdentity = `("name" "A100 Private AI Assistant" "version" "1.0.0" "vendor" "A100")`

// sendMailIMAPIdentity advertises a fixed application identity required by
// some IMAP providers (notably NetEase). IMAP ID is optional: servers that
// reject the extension are allowed to continue with the normal flow.
func sendMailIMAPIdentity(writer io.Writer, reader *bufio.Reader, tag string) (bool, error) {
	if _, err := fmt.Fprintf(writer, "%s ID %s\r\n", tag, mailIMAPIdentity); err != nil {
		return false, err
	}
	for {
		line, err := reader.ReadString('\n')
		if err != nil {
			return false, err
		}
		line = strings.TrimRight(line, "\r\n")
		if strings.HasPrefix(line, "* ") {
			continue
		}
		if !strings.HasPrefix(line, tag+" ") {
			return false, fmt.Errorf("IMAP 协议异常：%s", line)
		}
		fields := strings.SplitN(line, " ", 3)
		if len(fields) >= 2 && fields[1] == "OK" {
			return true, nil
		}
		// ID is an optional extension. BAD/NO responses are deliberately
		// ignored so servers without ID support keep their normal behavior.
		return false, nil
	}
}

func readSMTPGreeting(reader *bufio.Reader) error { return readSMTPCode(reader, 220) }

func readSMTPCode(reader *bufio.Reader, expected int) error {
	for {
		line, err := reader.ReadString('\n')
		if err != nil {
			return err
		}
		line = strings.TrimRight(line, "\r\n")
		if len(line) < 3 {
			return errors.New("SMTP 响应格式无效")
		}
		code, err := strconv.Atoi(line[:3])
		if err != nil {
			return errors.New("SMTP 响应码无效")
		}
		if len(line) < 4 || line[3] != '-' {
			if code != expected {
				return fmt.Errorf("SMTP 返回状态 %d", code)
			}
			return nil
		}
	}
}

func newMailAgentService(store *businessStore, openClaw *openClawService) *mailAgentService {
	return &mailAgentService{store: store, openClaw: openClaw, activeAccounts: make(map[string]int), setupCandidates: make(map[string]mailSetupCandidate), rag: mailRAGStatus{State: "idle", BatchSize: 20, Serial: true}, stop: make(chan struct{}), drafts: make(map[string]mailDraft), chatAttachments: make(map[string]map[string]mailChatAttachment)}
}

const mailChatAttachmentLifetime = 30 * time.Minute

// registerChatAttachments records only files that reached the Mail Agent via
// the authenticated chat endpoint. The model later supplies a path, but it is
// resolved against this registry rather than being allowed to open a path of
// its choosing.
func (m *mailAgentService) registerChatAttachments(sessionKey string, values []orchestrator.MessageAttachment) error {
	if len(values) > maxMailAttachmentCount {
		return fmt.Errorf("单条消息最多附加 %d 个文件", maxMailAttachmentCount)
	}
	registered := make([]emailAttachment, 0, len(values))
	for _, value := range values {
		attachment, err := m.inspectUploadedAttachment(value)
		if err != nil {
			return err
		}
		registered = append(registered, attachment)
	}
	now := time.Now()
	m.mu.Lock()
	defer m.mu.Unlock()
	m.cleanExpiredChatAttachmentsLocked(now)
	if len(registered) == 0 {
		return nil
	}
	if m.chatAttachments[sessionKey] == nil {
		m.chatAttachments[sessionKey] = make(map[string]mailChatAttachment)
	}
	for _, attachment := range registered {
		m.chatAttachments[sessionKey][attachment.Path] = mailChatAttachment{Attachment: attachment, Expires: now.Add(mailChatAttachmentLifetime)}
	}
	return nil
}

func (m *mailAgentService) resolveChatAttachments(sessionKey string, values []mailToolAttachment) ([]emailAttachment, error) {
	if len(values) > maxMailAttachmentCount {
		return nil, fmt.Errorf("邮件附件数量不能超过 %d 个", maxMailAttachmentCount)
	}
	now := time.Now()
	m.mu.Lock()
	m.cleanExpiredChatAttachmentsLocked(now)
	known := m.chatAttachments[sessionKey]
	attachments := make([]emailAttachment, 0, len(values))
	seen := make(map[string]bool, len(values))
	for _, value := range values {
		path := strings.TrimSpace(value.Path)
		entry, ok := known[path]
		if path == "" || !ok || entry.Expires.Before(now) {
			m.mu.Unlock()
			return nil, errors.New("邮件附件无效、已过期或不属于当前邮箱会话，请重新上传")
		}
		if seen[path] {
			m.mu.Unlock()
			return nil, errors.New("同一邮件附件不能重复添加")
		}
		seen[path] = true
		attachments = append(attachments, entry.Attachment)
	}
	m.mu.Unlock()
	if err := validateMailAttachmentSet(attachments); err != nil {
		return nil, err
	}
	for _, attachment := range attachments {
		if err := verifyMailAttachment(attachment); err != nil {
			return nil, err
		}
	}
	return attachments, nil
}

func (m *mailAgentService) cleanExpiredChatAttachmentsLocked(now time.Time) {
	for sessionKey, attachments := range m.chatAttachments {
		for path, attachment := range attachments {
			if !attachment.Expires.After(now) {
				delete(attachments, path)
			}
		}
		if len(attachments) == 0 {
			delete(m.chatAttachments, sessionKey)
		}
	}
}

func (m *mailAgentService) inspectUploadedAttachment(value orchestrator.MessageAttachment) (emailAttachment, error) {
	if m.store == nil || strings.TrimSpace(m.store.path) == "" {
		return emailAttachment{}, errors.New("邮件附件存储不可用")
	}
	root, err := filepath.Abs(filepath.Join(filepath.Dir(m.store.path), "attachments"))
	if err != nil {
		return emailAttachment{}, errors.New("邮件附件目录不可用")
	}
	path, err := filepath.Abs(strings.TrimSpace(value.Path))
	if err != nil || !pathWithin(root, path) {
		return emailAttachment{}, errors.New("邮件附件必须使用当前会话上传的文件")
	}
	name, err := safeMailAttachmentName(value.Name)
	if err != nil {
		return emailAttachment{}, err
	}
	info, err := os.Lstat(path)
	if err != nil || !info.Mode().IsRegular() || info.Mode()&os.ModeSymlink != 0 {
		return emailAttachment{}, errors.New("邮件附件文件不存在或无效")
	}
	attachment := emailAttachment{Name: name, Path: path, Mime: safeMailAttachmentMIME(value.Mime), Size: info.Size()}
	if err := validateMailAttachmentSet([]emailAttachment{attachment}); err != nil {
		return emailAttachment{}, err
	}
	digest, err := mailAttachmentSHA256(path, info.Size())
	if err != nil {
		return emailAttachment{}, err
	}
	attachment.SHA256 = digest
	return attachment, nil
}

func pathWithin(root, path string) bool {
	rel, err := filepath.Rel(root, path)
	return err == nil && rel != "." && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator)) && !filepath.IsAbs(rel)
}

func validateMailAttachmentSet(attachments []emailAttachment) error {
	if len(attachments) > maxMailAttachmentCount {
		return fmt.Errorf("邮件附件数量不能超过 %d 个", maxMailAttachmentCount)
	}
	var total int64
	for _, attachment := range attachments {
		if attachment.Size < 0 || attachment.Size > maxMailAttachmentSize || total > maxMailAttachmentsSize-attachment.Size {
			return fmt.Errorf("邮件附件总大小不能超过 %d MB", maxMailAttachmentsSize>>20)
		}
		total += attachment.Size
	}
	return nil
}

func verifyMailAttachment(attachment emailAttachment) error {
	info, err := os.Lstat(attachment.Path)
	if err != nil || !info.Mode().IsRegular() || info.Mode()&os.ModeSymlink != 0 || info.Size() != attachment.Size {
		return fmt.Errorf("邮件附件 %q 已变化或不存在，请重新创建草稿", attachment.Name)
	}
	digest, err := mailAttachmentSHA256(attachment.Path, attachment.Size)
	if err != nil || digest != attachment.SHA256 {
		return fmt.Errorf("邮件附件 %q 已变化或不存在，请重新创建草稿", attachment.Name)
	}
	return nil
}

func mailAttachmentSHA256(path string, size int64) (string, error) {
	file, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil || !info.Mode().IsRegular() || info.Size() != size {
		return "", errors.New("邮件附件文件已变化")
	}
	hash := sha256.New()
	if _, err := io.Copy(hash, io.LimitReader(file, maxMailAttachmentSize+1)); err != nil {
		return "", err
	}
	return hex.EncodeToString(hash.Sum(nil)), nil
}

func (m *mailAgentService) accountBusy(id string) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.activeAccounts[id] != 0
}

func (m *mailAgentService) beginAccountTask(id string) (func(), bool) {
	m.mu.Lock()
	if m.activeAccounts[id] < 0 {
		m.mu.Unlock()
		return func() {}, false
	}
	m.activeAccounts[id]++
	m.mu.Unlock()
	return func() {
		m.mu.Lock()
		defer m.mu.Unlock()
		if m.activeAccounts[id] <= 1 {
			delete(m.activeAccounts, id)
			return
		}
		m.activeAccounts[id]--
	}, true
}

func (m *mailAgentService) reserveAccountMutation(id string) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.activeAccounts[id] != 0 {
		return false
	}
	m.activeAccounts[id] = -1
	return true
}

func (m *mailAgentService) releaseAccountMutation(id string) {
	m.mu.Lock()
	delete(m.activeAccounts, id)
	m.mu.Unlock()
}

func (m *mailAgentService) start() { go m.ragLoop() }

func (m *mailAgentService) ragLoop() {
	ticker := time.NewTicker(2 * time.Minute)
	defer ticker.Stop()
	for {
		select {
		case <-ticker.C:
			m.runRAG(context.Background())
		case <-m.stop:
			return
		}
	}
}

func (m *mailAgentService) runRAG(ctx context.Context) {
	m.mu.Lock()
	if m.rag.Paused || m.rag.State == "running" {
		m.mu.Unlock()
		return
	}
	m.rag.State = "running"
	m.rag.LastError = ""
	m.mu.Unlock()
	defer func() {
		m.mu.Lock()
		if m.rag.State == "running" {
			m.rag.State = "idle"
			m.rag.LastRun = time.Now().UTC().Format(time.RFC3339)
		}
		m.mu.Unlock()
	}()
	accounts, err := m.accounts(ctx)
	if err != nil {
		m.mu.Lock()
		m.rag.State = "failed"
		m.rag.LastError = "邮箱索引读取失败"
		m.mu.Unlock()
		return
	}
	processed := 0
	pending := 0
	for _, account := range accounts {
		if account.Enabled && account.HasSecret {
			finishTask, started := m.beginAccountTask(account.ID)
			if !started {
				continue
			}
			secret := m.readSecrets()[account.ID]
			fetchCtx, cancel := context.WithTimeout(ctx, 30*time.Second)
			items, fetchErr := fetchMailIMAP(fetchCtx, account, secret, "ALL")
			cancel()
			finishTask()
			if fetchErr != nil {
				pending++
				continue
			}
			for _, item := range items {
				messageKey := account.ID + ":" + item.ID
				threadKey := normalizedMailThread(item.Subject)
				idSum := sha256.Sum256([]byte(messageKey))
				summary := strings.TrimSpace(item.Subject + " | " + item.From + " | " + item.Preview)
				_, err := m.store.db.ExecContext(ctx, `INSERT INTO mail_rag_items(id,account_id,message_key,thread_key,state,summary,updated_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(message_key) DO UPDATE SET thread_key=excluded.thread_key,state=excluded.state,summary=excluded.summary,updated_at=excluded.updated_at`, hex.EncodeToString(idSum[:]), account.ID, messageKey, threadKey, "indexed", summary, timeNowUTC())
				if err != nil {
					m.failRAG("邮箱索引写入失败")
					return
				}
			}
			var count int
			if err := m.store.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM mail_rag_items WHERE account_id=?`, account.ID).Scan(&count); err != nil {
				m.failRAG("邮箱索引状态读取失败")
				return
			}
			processed += count
			if count == 0 {
				pending++
			}
		}
	}
	m.mu.Lock()
	m.rag.Pending = pending
	m.rag.Processed = processed
	_ = m.store.db.QueryRowContext(ctx, `SELECT COUNT(DISTINCT thread_key) FROM mail_rag_items`).Scan(&m.rag.Threads)
	m.mu.Unlock()
}

func normalizedMailThread(subject string) string {
	v := strings.ToLower(strings.TrimSpace(subject))
	for {
		old := v
		for _, prefix := range []string{"re:", "fw:", "fwd:", "回复:", "转发:"} {
			v = strings.TrimSpace(strings.TrimPrefix(v, prefix))
		}
		if v == old {
			break
		}
	}
	if v == "" {
		v = "(no subject)"
	}
	return v
}

func (m *mailAgentService) failRAG(message string) {
	m.mu.Lock()
	m.rag.State = "failed"
	m.rag.LastError = message
	m.mu.Unlock()
}

func (m *mailAgentService) status() mailRAGStatus { m.mu.Lock(); defer m.mu.Unlock(); return m.rag }

func (m *mailAgentService) secretPath() string {
	root := strings.TrimSpace(os.Getenv("STA100_MAIL_SECRET_DIR"))
	if root == "" {
		root = filepath.Join(filepath.Dir(m.store.path), "mail-agent")
	}
	return filepath.Join(root, "secrets.json")
}

func (m *mailAgentService) readSecrets() map[string]mailSecret {
	m.secretMu.Lock()
	defer m.secretMu.Unlock()
	data, err := os.ReadFile(m.secretPath())
	if err != nil {
		return map[string]mailSecret{}
	}
	var out map[string]mailSecret
	if json.Unmarshal(data, &out) != nil || out == nil {
		return map[string]mailSecret{}
	}
	return out
}
func (m *mailAgentService) writeSecrets(secrets map[string]mailSecret) error {
	m.secretMu.Lock()
	defer m.secretMu.Unlock()
	dir := filepath.Dir(m.secretPath())
	if err := os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	data, err := json.Marshal(secrets)
	if err != nil {
		return err
	}
	tmp := m.secretPath() + ".tmp"
	if err = os.WriteFile(tmp, data, 0600); err != nil {
		return err
	}
	if err = os.Chmod(tmp, 0600); err != nil {
		return err
	}
	return os.Rename(tmp, m.secretPath())
}

func randomMailID() string {
	var b [12]byte
	if _, err := rand.Read(b[:]); err != nil {
		return "mail-" + fmt.Sprint(time.Now().UnixNano())
	}
	return "mail-" + hex.EncodeToString(b[:])
}

func (m *mailAgentService) accounts(ctx context.Context) ([]MailAccount, error) {
	var out []MailAccount
	err := m.store.listMailAccounts(ctx, &out)
	if err != nil {
		return nil, err
	}
	secrets := m.readSecrets()
	for i := range out {
		_, out[i].HasSecret = secrets[out[i].ID]
		if out[i].Enabled {
			if out[i].HasSecret {
				out[i].Status = "ready"
			} else {
				out[i].Status = "secret_required"
			}
		} else {
			out[i].Status = "disabled"
		}
	}
	out = mergeOpenClawMailAccounts(out)
	for i := range out {
		if out[i].Source == "openclaw" {
			out[i].HasSecret = false
			out[i].Status = "secret_required"
			if out[i].CreatedAt == "" {
				out[i].CreatedAt = timeNowUTC()
			}
			if out[i].UpdatedAt == "" {
				out[i].UpdatedAt = out[i].CreatedAt
			}
			_ = m.store.putMailAccount(ctx, out[i])
		}
	}
	syncMailAccountSnapshot(out)
	sort.Slice(out, func(i, j int) bool { return out[i].UpdatedAt < out[j].UpdatedAt })
	return out, nil
}

func mailSnapshotPath() string {
	root := strings.TrimSpace(os.Getenv("OPENCLAW_STATE_DIR"))
	if root == "" {
		return ""
	}
	return filepath.Join(root, "mail-accounts.json")
}
func syncMailAccountSnapshot(accounts []MailAccount) {
	p := mailSnapshotPath()
	if p == "" {
		return
	}
	_ = os.MkdirAll(filepath.Dir(p), 0700)
	data, _ := json.Marshal(accounts)
	tmp := p + ".tmp"
	if os.WriteFile(tmp, data, 0600) == nil {
		_ = os.Rename(tmp, p)
	}
}

func syncOpenClawMailAccount(account MailAccount) bool {
	p := strings.TrimSpace(os.Getenv("OPENCLAW_CONFIG_PATH"))
	if p == "" || account.ID == "" {
		return false
	}
	raw, err := os.ReadFile(p)
	if err != nil {
		return false
	}
	var cfg map[string]any
	if json.Unmarshal(raw, &cfg) != nil {
		return false
	}
	plugins := ensureMailObject(cfg, "plugins")
	entries := ensureMailObject(plugins, "entries")
	entry := ensureMailObject(entries, "a100-mail")
	config := ensureMailObject(entry, "config")
	accounts := ensureMailObject(config, "accounts")
	accounts[account.ID] = map[string]any{"id": account.ID, "label": account.Label, "address": account.Address, "username": account.Username, "provider": account.Provider, "protocol": account.Protocol, "mailbox": account.Mailbox, "imapHost": account.IMAPHost, "imapPort": account.IMAPPort, "imapSecurity": account.IMAPSecurity, "smtpHost": account.SMTPHost, "smtpPort": account.SMTPPort, "smtpSecurity": account.SMTPSecurity, "authMethod": account.AuthMethod, "backend": account.Backend, "enabled": account.Enabled}
	data, err := json.MarshalIndent(cfg, "", "  ")
	if err != nil {
		return false
	}
	tmp := p + ".mail.tmp"
	if err := os.WriteFile(tmp, append(data, '\n'), 0600); err != nil {
		return false
	}
	return os.Rename(tmp, p) == nil
}

func (m *mailAgentService) syncOpenClawMailAccount(account MailAccount) bool {
	if m != nil && m.openClaw != nil && m.openClaw.service != nil {
		return m.openClaw.service.WithConfigMutation(func() error {
			if !syncOpenClawMailAccount(account) {
				return errors.New("OpenClaw mail account config sync failed")
			}
			return nil
		}) == nil
	}
	return syncOpenClawMailAccount(account)
}

func removeOpenClawMailAccount(id string) {
	p := strings.TrimSpace(os.Getenv("OPENCLAW_CONFIG_PATH"))
	if p == "" || id == "" {
		return
	}
	raw, err := os.ReadFile(p)
	if err != nil {
		return
	}
	var cfg map[string]any
	if json.Unmarshal(raw, &cfg) != nil {
		return
	}
	plugins, _ := cfg["plugins"].(map[string]any)
	entries, _ := plugins["entries"].(map[string]any)
	for _, name := range []string{"a100-mail", "imap"} {
		entry, _ := entries[name].(map[string]any)
		conf, _ := entry["config"].(map[string]any)
		accounts, _ := conf["accounts"].(map[string]any)
		if accounts != nil {
			delete(accounts, id)
		}
	}
	data, err := json.MarshalIndent(cfg, "", "  ")
	if err == nil {
		tmp := p + ".mail.tmp"
		if os.WriteFile(tmp, append(data, '\n'), 0600) == nil {
			_ = os.Rename(tmp, p)
		}
	}
}

func (m *mailAgentService) removeOpenClawMailAccount(id string) {
	if m != nil && m.openClaw != nil && m.openClaw.service != nil {
		_ = m.openClaw.service.WithConfigMutation(func() error {
			removeOpenClawMailAccount(id)
			return nil
		})
		return
	}
	removeOpenClawMailAccount(id)
}

func ensureMailObject(parent map[string]any, key string) map[string]any {
	if value, ok := parent[key].(map[string]any); ok {
		return value
	}
	value := map[string]any{}
	parent[key] = value
	return value
}
func mergeOpenClawMailAccounts(local []MailAccount) []MailAccount {
	p := strings.TrimSpace(os.Getenv("OPENCLAW_CONFIG_PATH"))
	if p == "" {
		return local
	}
	raw, err := os.ReadFile(p)
	if err != nil {
		return local
	}
	var cfg map[string]any
	if json.Unmarshal(raw, &cfg) != nil {
		return local
	}
	plugins, _ := cfg["plugins"].(map[string]any)
	entries, _ := plugins["entries"].(map[string]any)
	imap, _ := entries["imap"].(map[string]any)
	conf, _ := imap["config"].(map[string]any)
	accounts, _ := conf["accounts"].(map[string]any)
	a100, _ := entries["a100-mail"].(map[string]any)
	a100conf, _ := a100["config"].(map[string]any)
	a100accounts, _ := a100conf["accounts"].(map[string]any)
	if len(a100accounts) > 0 {
		if accounts == nil {
			accounts = map[string]any{}
		}
		for id, v := range a100accounts {
			if _, exists := accounts[id]; !exists {
				accounts[id] = v
			}
		}
	}
	byID := map[string]int{}
	for i := range local {
		local[i].Source = "a100"
		byID[local[i].ID] = i
	}
	for id, v := range accounts {
		m, _ := v.(map[string]any)
		a := MailAccount{ID: id, Source: "openclaw", Protocol: "imap", Mailbox: "INBOX", Enabled: true, Provider: "generic", IMAPSecurity: "tls", SMTPSecurity: "tls"}
		if x, ok := m["address"].(string); ok {
			a.Address = x
		}
		if x, ok := m["username"].(string); ok {
			a.Username = x
		}
		if a.Username == "" {
			a.Username = a.Address
		}
		if x, ok := m["imapHost"].(string); ok {
			a.IMAPHost = x
		}
		if x, ok := m["smtpHost"].(string); ok {
			a.SMTPHost = x
		}
		if x, ok := m["imapPort"].(float64); ok {
			a.IMAPPort = int(x)
		}
		if x, ok := m["smtpPort"].(float64); ok {
			a.SMTPPort = int(x)
		}
		if i, ok := byID[id]; ok {
			if local[i].Address == a.Address {
				local[i].Source = "shared"
			}
		} else {
			local = append(local, a)
		}
	}
	return local
}

type mailAccountValidationError struct {
	Field   string
	Message string
}

func (e *mailAccountValidationError) Error() string { return e.Message }

func invalidMailAccount(field, message string) error {
	return &mailAccountValidationError{Field: field, Message: message}
}

func validateMailAccount(a MailAccount) error {
	if !utf8.ValidString(a.Label) || utf8.RuneCountInString(a.Label) > 99 {
		return invalidMailAccount("label", "邮箱账号名称不能超过 99 个字符")
	}
	if !utf8.ValidString(a.Address) || len(a.Address) > 254 {
		return invalidMailAccount("address", "邮箱地址长度不能超过 254 个字符")
	}
	if !utf8.ValidString(a.Username) || utf8.RuneCountInString(a.Username) > 254 {
		return invalidMailAccount("username", "邮箱用户名不能超过 254 个字符")
	}
	if !utf8.ValidString(a.IMAPHost) || len(a.IMAPHost) > 253 {
		return invalidMailAccount("imapHost", "IMAP 主机名不能超过 253 个字符")
	}
	if !utf8.ValidString(a.SMTPHost) || len(a.SMTPHost) > 253 {
		return invalidMailAccount("smtpHost", "SMTP 主机名不能超过 253 个字符")
	}
	a.Protocol = strings.ToLower(strings.TrimSpace(a.Protocol))
	if a.Address == "" || a.Username == "" || a.IMAPHost == "" || a.SMTPHost == "" {
		if a.Address == "" {
			return invalidMailAccount("address", "邮箱地址不能为空")
		}
		if !emailAddressPattern.MatchString(a.Address) {
			return invalidMailAccount("address", "邮箱地址格式无效")
		}
		if a.Username == "" {
			return invalidMailAccount("username", "用户名不能为空")
		}
		if a.IMAPHost == "" {
			return invalidMailAccount("imapHost", "IMAP 主机不能为空")
		}
		return invalidMailAccount("smtpHost", "SMTP 主机不能为空")
	}
	if !emailAddressPattern.MatchString(a.Address) {
		return invalidMailAccount("address", "邮箱地址格式无效")
	}
	if a.Protocol != "imap" {
		return invalidMailAccount("protocol", "邮箱智能体目前只支持 IMAP 收件")
	}
	if a.Backend != "" && a.Backend != "auto" && a.Backend != "himalaya" && a.Backend != "adapter" && a.Backend != "controlled-script" {
		return invalidMailAccount("backend", "邮箱后端仅支持 auto、himalaya、adapter 或 controlled-script")
	}
	if a.IMAPPort < 1 || a.IMAPPort > 65535 {
		return invalidMailAccount("imapPort", "IMAP 端口无效")
	}
	if a.SMTPPort < 1 || a.SMTPPort > 65535 {
		return invalidMailAccount("smtpPort", "SMTP 端口无效")
	}
	valid := func(v string) bool { return v == "tls" || v == "starttls" || v == "none" }
	if !valid(a.IMAPSecurity) {
		return invalidMailAccount("imapSecurity", "IMAP 安全方式仅支持 TLS、STARTTLS 或无加密")
	}
	if !valid(a.SMTPSecurity) {
		return invalidMailAccount("smtpSecurity", "SMTP 安全方式仅支持 TLS、STARTTLS 或无加密")
	}
	return nil
}

func normalizeMailAccount(a *MailAccount) {
	a.ID = strings.TrimSpace(a.ID)
	a.Label = strings.TrimSpace(a.Label)
	a.Provider = strings.TrimSpace(a.Provider)
	a.Address = strings.TrimSpace(a.Address)
	a.Username = strings.TrimSpace(a.Username)
	a.Protocol = strings.ToLower(strings.TrimSpace(a.Protocol))
	a.Mailbox = strings.TrimSpace(a.Mailbox)
	a.IMAPHost = strings.TrimSpace(a.IMAPHost)
	a.SMTPHost = strings.TrimSpace(a.SMTPHost)
	a.IMAPSecurity = strings.ToLower(strings.TrimSpace(a.IMAPSecurity))
	a.SMTPSecurity = strings.ToLower(strings.TrimSpace(a.SMTPSecurity))
	a.AuthMethod = strings.TrimSpace(a.AuthMethod)
	a.Backend = strings.TrimSpace(a.Backend)
	if strings.TrimSpace(a.Protocol) == "" {
		a.Protocol = "imap"
	}
	if a.IMAPPort == 0 {
		a.IMAPPort = 993
	}
	if a.SMTPPort == 0 {
		a.SMTPPort = 465
	}
	if strings.TrimSpace(a.IMAPSecurity) == "" {
		a.IMAPSecurity = "tls"
	}
	if strings.TrimSpace(a.SMTPSecurity) == "" {
		a.SMTPSecurity = "tls"
	}
}

func (m *mailAgentService) account(ctx context.Context, id string) (MailAccount, error) {
	account, err := m.store.getMailAccount(ctx, id)
	if err != nil {
		return MailAccount{}, err
	}
	_, account.HasSecret = m.readSecrets()[id]
	if !account.Enabled {
		account.Status = "disabled"
	} else if account.HasSecret {
		account.Status = "ready"
	} else {
		account.Status = "secret_required"
	}
	return account, nil
}

func (a *businessAPI) mailAgentRouter(w http.ResponseWriter, r *http.Request, parts []string) {
	if a.mailAgent == nil {
		writeAPIError(w, 500, "MAIL_AGENT_UNAVAILABLE", "邮箱智能体不可用")
		return
	}
	if len(parts) == 1 && parts[0] == "providers" {
		if !allowMethod(w, r, http.MethodGet) {
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"providers": mailProviderPresets, "customSupported": true})
		return
	}
	if len(parts) == 1 && parts[0] == "chat" {
		a.mailAgentChatRouter(w, r)
		return
	}
	if len(parts) > 0 && parts[0] == "drafts" {
		a.mailDraftRouter(w, r, parts[1:])
		return
	}
	if len(parts) == 1 && parts[0] == "history" {
		if !allowMethod(w, r, http.MethodGet) {
			return
		}
		if a.openClaw == nil || a.openClaw.service == nil {
			writeAPIError(w, 503, "OPENCLAW_UNAVAILABLE", "OpenClaw 不可用")
			return
		}
		history, err := a.openClaw.service.SessionHistory(r.Context(), "mail_reader", "a100-mail-reader", 200)
		if err != nil {
			writeOpenClawError(w, err)
			return
		}
		writeJSON(w, 200, map[string]any{"messages": history})
		return
	}
	if len(parts) == 1 && parts[0] == "tool" {
		a.mailToolRouter(w, r)
		return
	}
	if parts[0] == "accounts" && len(parts) == 1 && (r.Method == http.MethodPost) {
		if !allowMutation(w, r, http.MethodPost) {
			return
		}
		a.mailAgentSaveAccount(w, r, "", false)
		return
	}
	if len(parts) == 0 || parts[0] == "accounts" && len(parts) == 1 {
		if r.Method == http.MethodGet {
			accounts, err := a.mailAgent.accounts(r.Context())
			if err != nil {
				writeBusinessError(w, err)
				return
			}
			writeJSON(w, 200, map[string]any{"accounts": accounts})
			return
		}
		if !allowMutation(w, r, http.MethodPost) {
			return
		}
		a.mailAgentSaveAccount(w, r, "", false)
		return
	}
	if parts[0] == "accounts" && (len(parts) == 2 || len(parts) == 3) && (parts[len(parts)-1] == "test-save" || parts[len(parts)-1] == "save") {
		if !allowMutation(w, r, http.MethodPost) {
			return
		}
		id := ""
		if len(parts) == 3 {
			id = strings.TrimSpace(parts[1])
		}
		test := parts[len(parts)-1] == "test-save"
		a.mailAgentSaveAccount(w, r, id, test)
		return
	}
	if parts[0] == "rag" {
		a.mailAgentRAGRouter(w, r, parts[1:])
		return
	}
	if parts[0] != "accounts" || len(parts) < 2 {
		writeAPIError(w, 404, "MAIL_AGENT_ENDPOINT_NOT_FOUND", "邮箱智能体接口不存在")
		return
	}
	id := strings.TrimSpace(parts[1])
	if id == "" {
		writeAPIError(w, 400, "MAIL_ACCOUNT_ID_REQUIRED", "邮箱账号标识不能为空")
		return
	}
	if len(parts) == 3 && parts[2] == "activity" {
		if !allowMethod(w, r, http.MethodGet) {
			return
		}
		busy := a.mailAgent.accountBusy(id)
		writeJSON(w, 200, map[string]any{"accountId": id, "active": busy})
		return
	}
	if len(parts) == 3 && parts[2] == "secret" {
		if !allowMutation(w, r, http.MethodPost) {
			return
		}
		var req mailSecret
		if decodeJSONBody(w, r, &req) != nil {
			return
		}
		if req.Password == "" && req.AuthorizationCode == "" {
			writeAPIError(w, 400, "MAIL_SECRET_REQUIRED", "请输入密码或授权码")
			return
		}
		if len(req.Password) > 4096 || len(req.AuthorizationCode) > 4096 {
			writeAPIError(w, 400, "MAIL_SECRET_TOO_LARGE", "邮箱安全凭据长度无效")
			return
		}
		if _, err := a.store.getMailAccount(r.Context(), id); err != nil {
			writeAPIError(w, 404, "MAIL_ACCOUNT_NOT_FOUND", "邮箱账号不存在")
			return
		}
		if !a.mailAgent.reserveAccountMutation(id) {
			writeAPIError(w, http.StatusConflict, "MAIL_ACCOUNT_BUSY", "该邮箱账号仍有邮件任务正在运行，请等待任务完成后重试")
			return
		}
		defer a.mailAgent.releaseAccountMutation(id)
		secrets := a.mailAgent.readSecrets()
		secrets[id] = req
		if err := a.mailAgent.writeSecrets(secrets); err != nil {
			writeAPIError(w, 500, "MAIL_SECRET_STORE_FAILED", "邮箱安全凭据保存失败")
			return
		}
		writeJSON(w, 200, map[string]any{"saved": true, "accountId": id})
		return
	}
	if len(parts) == 3 && parts[2] == "test" {
		if !allowMutation(w, r, http.MethodPost) {
			return
		}
		account, err := a.store.getMailAccount(r.Context(), id)
		if err != nil {
			writeAPIError(w, 404, "MAIL_ACCOUNT_NOT_FOUND", "邮箱账号不存在")
			return
		}
		secret, ok := a.mailAgent.readSecrets()[id]
		if !ok {
			writeAPIError(w, 400, "MAIL_SECRET_REQUIRED", "请先通过安全弹窗保存密码或授权码")
			return
		}
		done, ok := a.mailAgent.beginAccountTask(id)
		if !ok {
			writeAPIError(w, http.StatusConflict, "MAIL_ACCOUNT_BUSY", "该邮箱账号正在修改，请稍后重试")
			return
		}
		defer done()
		ctx, cancel := context.WithTimeout(r.Context(), 25*time.Second)
		defer cancel()
		result, err := a.mailAgent.adapter().testConnection(ctx, account, secret)
		if err != nil {
			writeAPIError(w, 502, "MAIL_CONNECTION_FAILED", err.Error())
			return
		}
		writeJSON(w, 200, map[string]any{"ok": true, "backend": "a100-mail-adapter", "connections": result})
		return
	}
	if len(parts) != 2 {
		writeAPIError(w, 404, "MAIL_ACCOUNT_ENDPOINT_NOT_FOUND", "邮箱账号接口不存在")
		return
	}
	switch r.Method {
	case http.MethodGet:
		account, err := a.mailAgent.account(r.Context(), id)
		if err != nil {
			writeAPIError(w, 404, "MAIL_ACCOUNT_NOT_FOUND", "邮箱账号不存在")
			return
		}
		writeJSON(w, 200, map[string]any{"account": account})
	case http.MethodDelete:
		if !a.mailAgent.reserveAccountMutation(id) {
			writeAPIError(w, http.StatusConflict, "MAIL_ACCOUNT_BUSY", "该邮箱账号仍有邮件任务正在运行，请等待任务完成后重试")
			return
		}
		defer a.mailAgent.releaseAccountMutation(id)
		if _, err := a.store.deleteMailAccount(r.Context(), id); err != nil {
			writeBusinessError(w, err)
			return
		}
		a.mailAgent.removeOpenClawMailAccount(id)
		_, _ = a.store.db.ExecContext(r.Context(), `DELETE FROM mail_rag_items WHERE account_id=?`, id)
		secrets := a.mailAgent.readSecrets()
		delete(secrets, id)
		_ = a.mailAgent.writeSecrets(secrets)
		writeJSON(w, 200, map[string]any{"deleted": true, "accountId": id})
	case http.MethodPut, http.MethodPost:
		a.mailAgentSaveAccount(w, r, id, false)
	default:
		w.Header().Set("Allow", "GET, PUT, POST, DELETE")
		writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "请求方法不受支持")
	}
}

func (a *businessAPI) appsRouter(w http.ResponseWriter, r *http.Request, parts []string) {
	if len(parts) == 0 || parts[0] == "" {
		writeJSON(w, http.StatusOK, map[string]any{"apps": []any{map[string]any{"id": "mail-agent", "name": "邮箱智能体", "nameEn": "Mail Agent"}}})
		return
	}
	if parts[0] != "mail" || len(parts) != 1 || !allowMethod(w, r, http.MethodGet) {
		return
	}
	accounts, _ := a.mailAgent.accounts(r.Context())
	writeJSON(w, http.StatusOK, map[string]any{"id": "mail-agent", "name": "邮箱智能体", "nameEn": "Mail Agent", "installed": true, "running": true, "agentId": "mail_reader", "accounts": len(accounts)})
}

type mailAccountSaveRequest struct {
	MailAccount
	Password          string `json:"password"`
	AuthorizationCode string `json:"authorizationCode"`
}

var mailChatAddressPattern = regexp.MustCompile(`(?i)[a-z0-9.!#$%&'*+/=?^_` + "`" + `{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+`)
var mailChatCredentialPattern = regexp.MustCompile(`(?i)((密码|授权码|password|passcode|authorization[[:space:]]+code|mot[[:space:]]+de[[:space:]]+passe|code[[:space:]]+d[’']autorisation)[[:space:]]*(是|为|[:：=])[[:space:]]*)[^[:space:],，。；;]+`)
var mailChatUsernamePattern = regexp.MustCompile(`(?i)(?:用户名|登录名|username|login|nom[[:space:]]+d[’']utilisateur)[[:space:]]*(?:是|为|[:：=])?[[:space:]]*([a-z0-9.!#$%&'*+/=?^_` + "`" + `{|}~@-]+)`)

const mailSetupCandidateTTL = 20 * time.Minute

func redactMailChatMessage(message string) string {
	return mailChatCredentialPattern.ReplaceAllString(message, `${1}[已隐藏]`)
}

type mailChatIntent struct {
	Requested  bool
	ProviderID string
	Address    string
}

// mailChatSetupIntent deliberately separates setup intent from address
// extraction. Users commonly start with "添加 QQ 邮箱" and provide the
// address in the form or in a follow-up message. Requiring an address here
// caused those messages to bypass the prefilled account form and go straight
// to the general OpenClaw conversation.
func mailChatSetupIntent(message string, draft *MailAccount) mailChatIntent {
	value := strings.ToLower(strings.TrimSpace(message))
	address := strings.ToLower(strings.TrimSpace(mailChatAddressPattern.FindString(message)))
	if draft != nil && strings.TrimSpace(draft.ID) != "" {
		return mailChatIntent{Requested: true, ProviderID: strings.TrimSpace(draft.Provider), Address: address}
	}
	hasSetupWord := false
	for _, word := range []string{"配置", "新增", "添加", "设置", "绑定", "修改", "configure", "setup", "set up", "add account", "mail account", "imap", "smtp", "ajouter", "ajoutez", "configurer", "configurez", "paramétrer", "paramétrez", "associer", "associez"} {
		if strings.Contains(value, word) {
			hasSetupWord = true
			break
		}
	}
	if strings.HasPrefix(value, "add ") || strings.Contains(value, " add ") {
		hasSetupWord = true
	}
	providerID := mailChatProviderIDFromText(value)
	if !hasSetupWord || (address == "" && providerID == "") {
		return mailChatIntent{}
	}
	return mailChatIntent{Requested: true, ProviderID: providerID, Address: address}
}

func mailChatProviderIDFromText(value string) string {
	value = strings.ToLower(strings.TrimSpace(value))
	aliases := []struct {
		id    string
		words []string
	}{
		{id: "qq", words: []string{"qq邮箱", "qq 邮箱", "qq mail", "腾讯邮箱", "tencent mail"}},
		{id: "163", words: []string{"163邮箱", "163 邮箱", "网易163", "网易邮箱", "163 mail"}},
		{id: "126", words: []string{"126邮箱", "126 邮箱", "网易126", "126 mail"}},
		{id: "sina", words: []string{"新浪邮箱", "sina mail"}},
		{id: "gmail", words: []string{"gmail", "google workspace", "谷歌邮箱"}},
		{id: "outlook", words: []string{"outlook", "hotmail", "microsoft 365", "微软邮箱"}},
		{id: "chinaemail", words: []string{"chinaemail", "china email"}},
		{id: "enterprise", words: []string{"企业邮箱", "企业邮件", "公司邮箱", "公司邮件", "enterprise mail", "business email"}},
		{id: "custom", words: []string{"自定义邮箱", "自定义邮件", "custom mail", "custom email"}},
	}
	for _, alias := range aliases {
		for _, word := range alias.words {
			if strings.Contains(value, word) {
				return alias.id
			}
		}
	}
	return ""
}

func mailChatConfirmationIntent(message string) bool {
	value := strings.ToLower(strings.TrimSpace(message))
	value = strings.Trim(value, " ,，。.!！?？;；")
	for _, phrase := range []string{"confirmer l’ajout", "confirmer l'ajout", "confirmez l’ajout", "confirmez l'ajout", "ajoutez ce compte", "oui"} {
		if value == phrase {
			return true
		}
	}
	for _, negative := range []string{"不添加", "不要添加", "取消添加", "暂不添加", "don't add", "do not add", "cancel", "ne pas ajouter", "n’ajoute pas", "n'ajoute pas", "annuler", "annulez", "ne confirme pas", "ne confirmez pas"} {
		if strings.Contains(value, negative) {
			return false
		}
	}
	for _, phrase := range []string{
		"确定添加", "确认添加", "可以添加", "按上面的配置", "按以上配置", "就这样配置", "添加这个邮箱", "添加这个账号",
		"confirm setup", "add it", "set it up", "go ahead",
	} {
		if strings.Contains(value, phrase) {
			return true
		}
	}
	for _, phrase := range []string{"确定", "确认", "可以", "好的", "是的", "yes"} {
		if value == phrase {
			return true
		}
	}
	return false
}

func mailChatSetupEvidence(message string) bool {
	value := strings.ToLower(strings.TrimSpace(message))
	strongEvidence := false
	for _, word := range []string{
		"配置", "新增", "添加", "设置", "绑定", "邮箱信息", "邮箱账号", "我的邮箱", "用户名", "登录名",
		"imap", "smtp", "授权码", "密码", "configure", "setup", "set up", "mail account", "username", "login",
		"authorization code", "password", "passcode", "ajouter", "ajoutez", "configurer", "configurez", "paramétrer", "nom d’utilisateur", "nom d'utilisateur", "mot de passe", "code d’autorisation", "code d'autorisation",
	} {
		if strings.Contains(value, word) {
			strongEvidence = true
			break
		}
	}
	if !strongEvidence {
		strongEvidence = mailChatProviderIDFromText(value) != "" && mailChatAddressPattern.MatchString(message)
		if !strongEvidence {
			return false
		}
	}
	for _, sendPhrase := range []string{"发邮件", "发送邮件", "写邮件", "寄邮件", "send mail", "send email", "email to"} {
		if strings.Contains(value, sendPhrase) &&
			!strings.Contains(value, "imap") && !strings.Contains(value, "smtp") &&
			!strings.Contains(value, "配置") && !strings.Contains(value, "新增") &&
			!strings.Contains(value, "添加") && !strings.Contains(value, "绑定") {
			return false
		}
	}
	return true
}

func mailChatCandidateFields(message string) MailAccount {
	value := strings.ToLower(strings.TrimSpace(message))
	account := MailAccount{}
	account.Address = strings.ToLower(strings.TrimSpace(mailChatAddressPattern.FindString(message)))
	account.IMAPHost, account.IMAPPort, _ = mailChatExtractEndpoint(message, "imap")
	account.SMTPHost, account.SMTPPort, _ = mailChatExtractEndpoint(message, "smtp")
	account.Provider = mailChatProviderIDFromText(value)
	if account.Address == "" && (account.IMAPHost != "" || account.SMTPHost != "") &&
		!strings.Contains(value, "邮箱") && !strings.Contains(value, "邮件") &&
		!strings.Contains(value, "服务商") && !strings.Contains(value, "provider") {
		// Provider-like text inside a server hostname describes the current
		// account's endpoint; it is not an instruction to switch accounts.
		account.Provider = ""
	}
	if account.Provider == "" && account.Address != "" {
		provider := mailChatProvider(account.Address, "")
		if provider.ID != "custom" {
			account.Provider = provider.ID
		}
	}
	if match := mailChatUsernamePattern.FindStringSubmatch(message); len(match) > 1 {
		account.Username = strings.TrimSpace(match[1])
	}
	if account.IMAPPort == 143 || strings.Contains(value, "imap starttls") {
		account.IMAPSecurity = "starttls"
	} else if account.IMAPPort != 0 || strings.Contains(value, "imap tls") {
		account.IMAPSecurity = "tls"
	}
	if account.SMTPPort == 587 || strings.Contains(value, "smtp starttls") {
		account.SMTPSecurity = "starttls"
	} else if account.SMTPPort != 0 || strings.Contains(value, "smtp tls") {
		account.SMTPSecurity = "tls"
	}
	return account
}

func mailSetupCandidateHasFields(account MailAccount) bool {
	return account.Provider != "" || account.Address != "" || account.Username != "" ||
		account.IMAPHost != "" || account.IMAPPort != 0 || account.IMAPSecurity != "" ||
		account.SMTPHost != "" || account.SMTPPort != 0 || account.SMTPSecurity != ""
}

func mergeMailSetupCandidate(current, update MailAccount) MailAccount {
	providerChanged := current.Provider != "" && update.Provider != "" && current.Provider != update.Provider
	addressChanged := current.Address != "" && update.Address != "" && !strings.EqualFold(current.Address, update.Address)
	if providerChanged || addressChanged {
		current = MailAccount{}
	}
	if update.Provider != "" {
		current.Provider = update.Provider
	}
	if update.Address != "" {
		current.Address = update.Address
	}
	if update.Username != "" {
		current.Username = update.Username
	}
	if update.IMAPHost != "" {
		current.IMAPHost = update.IMAPHost
	}
	if update.IMAPPort != 0 {
		current.IMAPPort = update.IMAPPort
	}
	if update.IMAPSecurity != "" {
		current.IMAPSecurity = update.IMAPSecurity
	}
	if update.SMTPHost != "" {
		current.SMTPHost = update.SMTPHost
	}
	if update.SMTPPort != 0 {
		current.SMTPPort = update.SMTPPort
	}
	if update.SMTPSecurity != "" {
		current.SMTPSecurity = update.SMTPSecurity
	}
	return current
}

func mailSetupSessionKey(sessionKey string) string {
	if value := strings.TrimSpace(sessionKey); value != "" {
		return value
	}
	return "a100-mail-reader"
}

func (m *mailAgentService) rememberMailSetupCandidate(sessionKey, message string) {
	if !mailChatSetupEvidence(message) {
		return
	}
	update := mailChatCandidateFields(message)
	if !mailSetupCandidateHasFields(update) {
		return
	}
	key := mailSetupSessionKey(sessionKey)
	now := time.Now()
	m.mu.Lock()
	defer m.mu.Unlock()
	current := MailAccount{}
	if candidate, ok := m.setupCandidates[key]; ok && candidate.ExpiresAt.After(now) {
		current = candidate.Account
	}
	m.setupCandidates[key] = mailSetupCandidate{
		Account:   mergeMailSetupCandidate(current, update),
		ExpiresAt: now.Add(mailSetupCandidateTTL),
	}
}

func (m *mailAgentService) confirmedMailSetupCandidate(sessionKey, message string) (*MailAccount, bool) {
	if !mailChatConfirmationIntent(message) {
		return nil, false
	}
	return m.mailSetupCandidate(sessionKey)
}

func (m *mailAgentService) mailSetupCandidate(sessionKey string) (*MailAccount, bool) {
	key := mailSetupSessionKey(sessionKey)
	m.mu.Lock()
	defer m.mu.Unlock()
	candidate, ok := m.setupCandidates[key]
	if !ok {
		return nil, false
	}
	if !candidate.ExpiresAt.After(time.Now()) {
		delete(m.setupCandidates, key)
		return nil, false
	}
	account := candidate.Account
	account.ID = randomMailID()
	return &account, true
}

func (m *mailAgentService) clearMailSetupCandidate(sessionKey string) {
	m.mu.Lock()
	delete(m.setupCandidates, mailSetupSessionKey(sessionKey))
	m.mu.Unlock()
}

func mailChatExtractEndpoint(message, protocol string) (string, int, string) {
	pattern := regexp.MustCompile(`(?i)` + protocol + `(?:\s*(?:host|server|服务器|主机))?\s*[:：=]?\s*([a-z0-9.-]+)(?::([0-9]{2,5}))?`)
	match := pattern.FindStringSubmatch(message)
	if len(match) == 0 {
		return "", 0, ""
	}
	port := 0
	if len(match) > 2 {
		port, _ = strconv.Atoi(match[2])
	}
	return strings.TrimSpace(match[1]), port, ""
}

func mailChatProvider(address, imapHost string) mailProviderPreset {
	domain := strings.ToLower(address[strings.LastIndex(address, "@")+1:])
	host := strings.ToLower(imapHost)
	for _, preset := range mailProviderPresets {
		if (preset.ID == "163" && (strings.HasSuffix(domain, "163.com") || strings.Contains(host, "163.com"))) ||
			(preset.ID == "126" && (strings.HasSuffix(domain, "126.com") || strings.Contains(host, "126.com"))) ||
			(preset.ID == "sina" && (strings.HasSuffix(domain, "sina.com") || strings.Contains(host, "sina.com"))) ||
			(preset.ID == "qq" && (strings.HasSuffix(domain, "qq.com") || strings.Contains(host, "qq.com"))) ||
			(preset.ID == "gmail" && (strings.HasSuffix(domain, "gmail.com") || strings.Contains(host, "gmail.com"))) ||
			(preset.ID == "outlook" && (strings.Contains(domain, "outlook.") || strings.Contains(domain, "hotmail.") || strings.Contains(host, "office365.com"))) ||
			(preset.ID == "yahoo" && (strings.HasSuffix(domain, "yahoo.com") || strings.Contains(host, "yahoo.com"))) ||
			(preset.ID == "icloud" && (strings.HasSuffix(domain, "icloud.com") || strings.Contains(host, "me.com"))) ||
			(preset.ID == "zoho" && (strings.HasSuffix(domain, "zoho.com") || strings.Contains(host, "zoho.com"))) ||
			(preset.ID == "fastmail" && (strings.HasSuffix(domain, "fastmail.com") || strings.Contains(host, "fastmail.com"))) ||
			(preset.ID == "chinaemail" && strings.Contains(host, "chinaemail")) {
			return preset
		}
	}
	return mailProviderPreset{ID: "custom", Name: "自定义邮箱", NameEN: "Custom mail", Auth: "password-or-oauth"}
}

func mailProviderByID(id string) mailProviderPreset {
	for _, preset := range mailProviderPresets {
		if preset.ID == strings.TrimSpace(id) {
			return preset
		}
	}
	return mailProviderPreset{}
}

func (a *businessAPI) prepareMailChatAccount(ctx context.Context, message string, draft *MailAccount) (map[string]any, bool, error) {
	intent := mailChatSetupIntent(message, draft)
	if !intent.Requested {
		return nil, false, nil
	}
	address := intent.Address
	imapHost, imapPort, _ := mailChatExtractEndpoint(message, "imap")
	smtpHost, smtpPort, _ := mailChatExtractEndpoint(message, "smtp")
	preset := mailProviderByID(intent.ProviderID)
	if preset.ID == "" {
		preset = mailChatProvider(address, imapHost)
	}
	if draft != nil {
		if address == "" {
			address = strings.ToLower(strings.TrimSpace(draft.Address))
		}
		if imapHost == "" {
			imapHost = strings.TrimSpace(draft.IMAPHost)
			imapPort = draft.IMAPPort
		}
		if smtpHost == "" {
			smtpHost = strings.TrimSpace(draft.SMTPHost)
			smtpPort = draft.SMTPPort
		}
		if preset.ID == "" {
			preset = mailProviderByID(draft.Provider)
		}
	}
	if preset.ID == "" {
		preset = mailChatProvider(address, imapHost)
	}
	if imapHost == "" {
		imapHost, imapPort = preset.IMAPHost, preset.IMAPPort
	}
	if smtpHost == "" {
		smtpHost, smtpPort = preset.SMTPHost, preset.SMTPPort
	}
	if imapPort == 0 {
		imapPort = 993
		if strings.Contains(strings.ToLower(message), "143") {
			imapPort = 143
		}
	}
	if smtpPort == 0 {
		smtpPort = 465
		if strings.Contains(strings.ToLower(message), "587") {
			smtpPort = 587
		}
	}
	imapSecurity, smtpSecurity := "tls", "tls"
	if imapPort == 143 || strings.Contains(strings.ToLower(message), "imap starttls") {
		imapSecurity = "starttls"
	}
	if smtpPort == 587 || strings.Contains(strings.ToLower(message), "smtp starttls") {
		smtpSecurity = "starttls"
	}
	accounts, err := a.mailAgent.accounts(ctx)
	if err != nil {
		return nil, true, err
	}
	id := randomMailID()
	if draft != nil && strings.TrimSpace(draft.ID) != "" {
		id = strings.TrimSpace(draft.ID)
	}
	for _, existing := range accounts {
		if strings.EqualFold(existing.Address, address) {
			id = existing.ID
			break
		}
	}
	account := MailAccount{ID: id, Label: address, Provider: preset.ID, Address: address, Username: address, Protocol: "imap", Mailbox: "INBOX", IMAPHost: imapHost, IMAPPort: imapPort, IMAPSecurity: imapSecurity, SMTPHost: smtpHost, SMTPPort: smtpPort, SMTPSecurity: smtpSecurity, AuthMethod: preset.Auth, Backend: "auto", Enabled: true}
	if draft != nil {
		account = *draft
		account.ID = id
		account.Address = address
		account.Provider = preset.ID
		account.IMAPHost, account.IMAPPort = imapHost, imapPort
		account.SMTPHost, account.SMTPPort = smtpHost, smtpPort
		account.IMAPSecurity, account.SMTPSecurity = imapSecurity, smtpSecurity
		if account.AuthMethod == "" {
			account.AuthMethod = preset.Auth
		}
	}
	if account.Provider == "custom" {
		account.AuthMethod = "password"
	}
	if account.Label == "" {
		account.Label = address
		if account.Label == "" {
			account.Label = preset.Name
		}
	}
	if account.Username == "" {
		account.Username = address
	}
	normalizeMailAccount(&account)
	if existing, existingErr := a.store.getMailAccount(ctx, id); existingErr == nil {
		account.CreatedAt = existing.CreatedAt
	}
	if account.CreatedAt == "" {
		account.CreatedAt = timeNowUTC()
	}
	account.UpdatedAt = timeNowUTC()
	missing := make([]string, 0, 3)
	if account.IMAPHost == "" {
		missing = append(missing, "IMAP 主机")
	}
	if account.SMTPHost == "" {
		missing = append(missing, "SMTP 主机")
	}
	if account.Address == "" {
		missing = append(missing, "邮箱地址")
	}
	if account.Username == "" {
		missing = append(missing, "用户名")
	}
	openClawSynced := false
	if len(missing) == 0 {
		if err := a.store.putMailAccount(ctx, account); err != nil {
			return nil, true, err
		}
		openClawSynced = a.mailAgent.syncOpenClawMailAccount(account)
	}
	text := "已识别邮箱账号信息。"
	if len(missing) == 0 {
		if openClawSynced {
			text += "账号非敏感配置已同步到 A100 和 OpenClaw；请在安全凭据弹窗中填写密码或授权码，然后测试并保存。"
		} else {
			text += "账号非敏感配置已保存到 A100；OpenClaw 当前未完成同步，恢复后会自动读取该账号。请在安全凭据弹窗中填写密码或授权码，然后测试并保存。"
		}
	} else {
		text += "已预填已识别的信息；还缺少 " + strings.Join(missing, "、") + "，请在账号配置卡片或聊天中补充。"
	}
	return map[string]any{"account": account, "saved": len(missing) == 0, "openClawSynced": openClawSynced, "provider": preset.ID, "missing": missing, "credentialRequired": !account.HasSecret, "text": text, "fallbackAvailable": true}, true, nil
}

func (a *businessAPI) mailAgentSaveAccount(w http.ResponseWriter, r *http.Request, id string, test bool) {
	var req mailAccountSaveRequest
	if decodeJSONBody(w, r, &req) != nil {
		return
	}
	account := req.MailAccount
	if id == "" {
		if strings.TrimSpace(account.ID) != "" {
			id = strings.TrimSpace(account.ID)
		} else {
			id = randomMailID()
		}
	}
	if !a.mailAgent.reserveAccountMutation(id) {
		writeAPIError(w, http.StatusConflict, "MAIL_ACCOUNT_BUSY", "该邮箱账号仍有邮件任务正在运行，请等待任务完成后重试")
		return
	}
	defer a.mailAgent.releaseAccountMutation(id)
	account.ID = id
	normalizeMailAccount(&account)
	// Existing API callers may omit the display name. Preserve that behavior,
	// but validate the generated label by assigning it before validation.
	if account.Label == "" {
		account.Label = account.Address
	}
	if err := validateMailAccount(account); err != nil {
		details := map[string]any{}
		var validation *mailAccountValidationError
		if errors.As(err, &validation) {
			details["field"] = validation.Field
		}
		writeAPIErrorDetails(w, http.StatusBadRequest, "MAIL_ACCOUNT_INVALID", err.Error(), details)
		return
	}
	if account.Mailbox == "" {
		account.Mailbox = "INBOX"
	}
	if account.Provider == "" {
		account.Provider = "generic"
	}
	if account.Backend == "" {
		account.Backend = "auto"
	}
	if account.AuthMethod == "" {
		account.AuthMethod = "password"
	}
	account.Enabled = true
	account.Status = ""
	old, oldErr := a.store.getMailAccount(r.Context(), id)
	if oldErr == nil {
		account.CreatedAt = old.CreatedAt
	}
	now := time.Now().UTC().Format(time.RFC3339)
	if account.CreatedAt == "" {
		account.CreatedAt = now
	}
	account.UpdatedAt = now

	secrets := a.mailAgent.readSecrets()
	secret := mailSecret{Password: req.Password, AuthorizationCode: req.AuthorizationCode}
	provided := secret.Password != "" || secret.AuthorizationCode != ""
	if len(secret.Password) > 4096 || len(secret.AuthorizationCode) > 4096 {
		writeAPIError(w, http.StatusBadRequest, "MAIL_SECRET_TOO_LARGE", "邮箱安全凭据长度无效")
		return
	}
	if !provided {
		secret = secrets[id]
	}
	secretMissing := secret.Password == "" && secret.AuthorizationCode == ""
	if secretMissing {
		delete(secrets, id)
	}
	var testErr error
	if test {
		ctx, cancel := context.WithTimeout(r.Context(), 25*time.Second)
		_, err := a.mailAgent.adapter().testConnection(ctx, account, secret)
		cancel()
		if err != nil {
			testErr = err
		}
	}
	if provided {
		secrets[id] = secret
		if err := a.mailAgent.writeSecrets(secrets); err != nil {
			writeAPIError(w, http.StatusInternalServerError, "MAIL_SECRET_STORE_FAILED", "邮箱安全凭据保存失败")
			return
		}
	}
	account.HasSecret = secret.Password != "" || secret.AuthorizationCode != ""
	if !account.HasSecret {
		account.Status = "secret_required"
	}
	if err := a.store.putMailAccount(r.Context(), account); err != nil {
		writeBusinessError(w, err)
		return
	}
	a.mailAgent.syncOpenClawMailAccount(account)
	status := http.StatusOK
	if oldErr != nil && r.Method == http.MethodPost && !test {
		status = http.StatusCreated
	}
	response := map[string]any{"account": account, "tested": test, "testPassed": !test || testErr == nil, "saved": true}
	if testErr != nil {
		response["testError"] = testErr.Error()
	}
	writeJSON(w, status, response)
}

func (a *businessAPI) mailAgentRAGRouter(w http.ResponseWriter, r *http.Request, parts []string) {
	if len(parts) == 0 {
		if !allowMethod(w, r, http.MethodGet) {
			return
		}
		writeJSON(w, 200, a.mailAgent.status())
		return
	}
	if !allowMutation(w, r, http.MethodPost) {
		return
	}
	switch parts[0] {
	case "sync", "resume":
		a.mailAgent.mu.Lock()
		a.mailAgent.rag.Paused = false
		a.mailAgent.rag.State = "idle"
		a.mailAgent.mu.Unlock()
		go a.mailAgent.runRAG(context.Background())
	case "pause":
		a.mailAgent.mu.Lock()
		a.mailAgent.rag.Paused = true
		a.mailAgent.rag.State = "paused"
		a.mailAgent.mu.Unlock()
	case "cleanup":
		result, err := a.store.db.ExecContext(r.Context(), `DELETE FROM mail_rag_items`)
		if err != nil {
			writeBusinessError(w, err)
			return
		}
		deleted, _ := result.RowsAffected()
		a.mailAgent.mu.Lock()
		a.mailAgent.rag.Processed = 0
		a.mailAgent.rag.Pending = 0
		a.mailAgent.rag.Threads = 0
		a.mailAgent.mu.Unlock()
		writeJSON(w, 200, map[string]any{"status": a.mailAgent.status(), "deleted": deleted})
		return
	default:
		writeAPIError(w, 404, "MAIL_RAG_ENDPOINT_NOT_FOUND", "邮箱 RAG 操作不存在")
		return
	}
	writeJSON(w, 200, a.mailAgent.status())
}

func (a *businessAPI) mailAgentChatRouter(w http.ResponseWriter, r *http.Request) {
	if !allowMutation(w, r, http.MethodPost) {
		return
	}
	var req struct {
		Message        string                           `json:"message"`
		Model          string                           `json:"model"`
		SessionKey     string                           `json:"sessionKey"`
		Lang           string                           `json:"lang"`
		InternetSearch bool                             `json:"internetSearch"`
		Allowlist      []string                         `json:"allowlist"`
		AccountDraft   *MailAccount                     `json:"accountDraft,omitempty"`
		Attachments    []orchestrator.MessageAttachment `json:"attachments"`
	}
	if decodeJSONBody(w, r, &req) != nil {
		return
	}
	if strings.TrimSpace(req.SessionKey) != "" && strings.TrimSpace(req.SessionKey) != "a100-mail-reader" {
		writeAPIError(w, 400, "MAIL_SESSION_INVALID", "邮箱智能体会话标识固定为 a100-mail-reader")
		return
	}
	safeMessage := redactMailChatMessage(req.Message)
	a.mailAgent.rememberMailSetupCandidate(req.SessionKey, safeMessage)
	accountDraft := req.AccountDraft
	if accountDraft == nil {
		if candidate, confirmed := a.mailAgent.confirmedMailSetupCandidate(req.SessionKey, safeMessage); confirmed {
			accountDraft = candidate
		} else if mailChatSetupIntent(safeMessage, nil).Requested {
			accountDraft, _ = a.mailAgent.mailSetupCandidate(req.SessionKey)
		}
	}
	setup, requested, err := a.prepareMailChatAccount(r.Context(), safeMessage, accountDraft)
	if err != nil {
		writeBusinessError(w, err)
		return
	}
	if requested {
		a.mailAgent.clearMailSetupCandidate(req.SessionKey)
		if safeMessage != req.Message {
			setup["credentialRedacted"] = true
			setup["text"] = setup["text"].(string) + " 安全凭据不会通过聊天处理，请在账号配置框的安全凭据区域填写。"
		}
		if mailChatLanguage(req.Lang) == "fr" {
			setup["text"] = frenchMailSetupText(setup, safeMessage != req.Message)
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"agentId":      "mail_reader",
			"sessionKey":   "a100-mail-reader",
			"status":       "account_setup",
			"text":         setup["text"],
			"accountSetup": setup,
		})
		return
	}
	if a.openClaw == nil || a.openClaw.service == nil {
		writeAPIError(w, 503, "OPENCLAW_UNAVAILABLE", "OpenClaw 不可用")
		return
	}
	if len(req.Attachments) > 10 {
		writeAPIError(w, http.StatusBadRequest, "MAIL_ATTACHMENTS_INVALID", "单条消息最多附加 10 个文件")
		return
	}
	if err := a.mailAgent.registerChatAttachments("a100-mail-reader", req.Attachments); err != nil {
		writeAPIError(w, http.StatusBadRequest, "MAIL_ATTACHMENTS_INVALID", err.Error())
		return
	}
	sources := []string{"邮箱"}
	var allowlist []string
	if req.InternetSearch {
		// Source values are protocol fields; translate only the rendered prompt.
		sources = append(sources, "联网检索")
		allowlist = req.Allowlist
	}
	result, err := a.openClaw.service.SendAgentMessage(r.Context(), orchestrator.AgentMessageInput{AgentID: "mail_reader", Language: mailChatLanguage(req.Lang), Model: req.Model, Message: safeMessage, SessionKey: "a100-mail-reader", Sources: sources, Allowlist: allowlist, Attachments: req.Attachments})
	if err != nil {
		writeOpenClawError(w, err)
		return
	}
	writeJSON(w, 200, result)
}

type mailToolRequest struct {
	Action            string               `json:"action"`
	AccountID         string               `json:"accountId"`
	Query             string               `json:"query"`
	Mailbox           string               `json:"mailbox"`
	MessageID         string               `json:"messageId"`
	To                []string             `json:"to"`
	Cc                []string             `json:"cc"`
	Subject           string               `json:"subject"`
	Body              string               `json:"body"`
	Attachments       []mailToolAttachment `json:"attachments"`
	ConfirmationToken string               `json:"confirmationToken"`
}

type mailToolAttachment struct {
	Path string `json:"path"`
	Name string `json:"name"`
	Mime string `json:"mime"`
	Size int64  `json:"size"`
}

func (a *businessAPI) mailToolRouter(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		allowMethod(w, r, http.MethodPost)
		return
	}
	// The OpenClaw plugin is local-only. A deployment may additionally set a
	// random token; no browser request can use this endpoint accidentally.
	token := strings.TrimSpace(os.Getenv("STA100_MAIL_TOOL_TOKEN"))
	if token != "" && r.Header.Get("X-A100-Mail-Tool") != token {
		writeAPIError(w, 403, "MAIL_TOOL_FORBIDDEN", "邮箱工具请求未通过内部鉴权")
		return
	}
	if token == "" && !strings.HasPrefix(r.RemoteAddr, "127.0.0.1:") && !strings.HasPrefix(r.RemoteAddr, "[::1]:") {
		writeAPIError(w, 403, "MAIL_TOOL_FORBIDDEN", "邮箱工具仅允许本机调用")
		return
	}
	var req mailToolRequest
	if decodeJSONBody(w, r, &req) != nil {
		return
	}
	// A model-generated confirmation token is not user consent. Sending is
	// reserved for the application's explicit draft confirmation endpoint.
	if strings.EqualFold(strings.TrimSpace(req.Action), "send_confirmed") {
		writeAPIError(w, http.StatusConflict, "MAIL_USER_CONFIRMATION_REQUIRED", "邮件尚未发送，请在邮箱智能体中查看草稿并点击“确认发送”")
		return
	}
	if req.Mailbox != "" {
		mailbox, err := normalizeMailToolMailbox(req.Mailbox)
		if err != nil {
			writeAPIError(w, 400, "MAIL_MAILBOX_INVALID", err.Error())
			return
		}
		req.Mailbox = mailbox
	}
	switch strings.ToLower(strings.TrimSpace(req.Action)) {
	case "capabilities":
		writeJSON(w, 200, map[string]any{"actions": []string{"accounts", "unread", "search", "message", "draft", "capabilities"}, "mailboxes": []string{"inbox", "sent", "drafts", "junk", "trash"}, "mailboxUsage": "search、message 和显式 mailbox 的 unread 支持 inbox、sent、drafts、junk 或 trash；unread 未指定 mailbox 时只查询收件箱。特殊目录按 IMAP special-use 标记自动定位。", "sendFeatures": map[string]any{"confirmation": "Review the draft and click Confirm send in A100 Email Agent", "cc": true, "attachments": "仅支持当前邮箱智能体会话中用户上传的附件；单个及总大小均不超过 25 MB，最多 10 个"}, "backends": []string{"a100-mail-adapter", "himalaya"}, "note": "邮箱快捷能力由 A100 提供；OpenClaw 仍可使用自身已配置的通用能力进行诊断和处理。"})
		return
	case "accounts":
		accounts, err := a.mailAgent.accounts(r.Context())
		if err != nil {
			writeBusinessError(w, err)
			return
		}
		writeJSON(w, 200, map[string]any{"accounts": accounts})
		return
	}
	if req.AccountID == "" {
		writeAPIError(w, 400, "MAIL_ACCOUNT_REQUIRED", "请指定邮箱账号")
		return
	}
	account, err := a.mailAgent.account(r.Context(), req.AccountID)
	if err != nil {
		writeAPIError(w, 404, "MAIL_ACCOUNT_NOT_FOUND", "邮箱账号不存在")
		return
	}
	secret, ok := a.mailAgent.readSecrets()[account.ID]
	if !ok {
		writeAPIError(w, 400, "MAIL_SECRET_REQUIRED", "请先在安全凭据弹窗保存密码或授权码")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 25*time.Second)
	defer cancel()
	var finishTask func()
	switch strings.ToLower(strings.TrimSpace(req.Action)) {
	case "unread", "search", "message":
		var started bool
		finishTask, started = a.mailAgent.beginAccountTask(account.ID)
		if !started {
			writeAPIError(w, http.StatusConflict, "MAIL_ACCOUNT_BUSY", "该邮箱账号正在修改，请稍后重试")
			return
		}
		defer finishTask()
	}
	switch strings.ToLower(strings.TrimSpace(req.Action)) {
	case "unread":
		items, err := fetchMailIMAPMailbox(ctx, account, secret, `UNSEEN`, req.Mailbox)
		if err != nil {
			writeMailCapabilityError(w, err, account)
			return
		}
		writeJSON(w, 200, map[string]any{"accountId": account.ID, "messages": items})
	case "search":
		if len(req.Query) > 256 {
			writeAPIError(w, 400, "MAIL_QUERY_INVALID", "搜索条件过长")
			return
		}
		items, err := fetchMailIMAPMailbox(ctx, account, secret, req.Query, req.Mailbox)
		if err != nil {
			writeMailCapabilityError(w, err, account)
			return
		}
		writeJSON(w, 200, map[string]any{"accountId": account.ID, "messages": items})
	case "message":
		if req.MessageID == "" {
			writeAPIError(w, 400, "MAIL_MESSAGE_REQUIRED", "请指定邮件标识")
			return
		}
		items, err := fetchMailIMAPMessage(ctx, account, secret, req.MessageID, req.Mailbox)
		if err != nil {
			writeMailCapabilityError(w, err, account)
			return
		}
		writeJSON(w, 200, map[string]any{"accountId": account.ID, "messages": items})
	case "draft":
		if err := validateMailDraft(&req); err != nil {
			writeAPIError(w, 400, "MAIL_DRAFT_INVALID", err.Error())
			return
		}
		attachments, err := a.mailAgent.resolveChatAttachments("a100-mail-reader", req.Attachments)
		if err != nil {
			writeAPIError(w, 400, "MAIL_ATTACHMENT_INVALID", err.Error())
			return
		}
		hash := mailDraftHash(account.ID, req.To, req.Cc, req.Subject, req.Body, attachments)
		id := randomMailID()
		draft := mailDraft{From: account.Address, AccountID: account.ID, To: req.To, Cc: req.Cc, Subject: req.Subject, Body: req.Body, Attachments: attachments, Hash: hash, Expires: time.Now().Add(10 * time.Minute)}
		a.mailAgent.mu.Lock()
		a.mailAgent.pruneMailDraftsLocked()
		draft.GroupID = id
		// Only an explicit reference links revisions. Matching recipients or
		// subjects must never cause unrelated pending mail to be removed.
		if previousID := strings.TrimSpace(req.ConfirmationToken); previousID != "" {
			previous, found := a.mailAgent.drafts[previousID]
			if !found || previous.AccountID != account.ID {
				a.mailAgent.mu.Unlock()
				writeAPIError(w, 400, "MAIL_CONFIRMATION_INVALID", "发送确认已过期或无效，请重新生成草稿")
				return
			}
			draft.GroupID = mailDraftGroup(previousID, previous)
			if a.mailAgent.mailDraftGroupSendingLocked(draft.GroupID) {
				a.mailAgent.mu.Unlock()
				writeAPIError(w, 409, "MAIL_SEND_IN_PROGRESS", "邮件正在发送，请勿重复操作")
				return
			}
		}
		a.mailAgent.drafts[id] = draft
		a.mailAgent.mu.Unlock()
		writeJSON(w, 200, map[string]any{"confirmationToken": id, "expiresAt": draft.Expires.UTC().Format(time.RFC3339), "accountId": account.ID, "to": req.To, "cc": req.Cc, "subject": req.Subject, "bodyPreview": truncateMailText(req.Body, 500), "attachments": mailDraftAttachmentSummary(attachments), "status": "awaiting_user_confirmation", "sent": false, "message": "Draft created, not sent. Ask the user to review the full draft in A100 Email Agent and click Confirm send. Do not call send_confirmed or use another tool to send."})
	default:
		writeAPIError(w, 400, "MAIL_ACTION_UNSUPPORTED", "邮箱工具动作不受支持")
	}
}

// normalizeMailToolMailbox keeps the plugin contract independent of IMAP
// provider folder names. The server resolves the sent alias after LIST.
func normalizeMailToolMailbox(mailbox string) (string, error) {
	switch strings.ToLower(strings.TrimSpace(mailbox)) {
	case "", "inbox":
		return "inbox", nil
	case "sent":
		return "sent", nil
	case "drafts":
		return "drafts", nil
	case "junk":
		return "junk", nil
	case "trash":
		return "trash", nil
	default:
		return "", errors.New("邮箱目录仅支持 inbox、sent、drafts、junk 或 trash")
	}
}

func validateMailDraft(req *mailToolRequest) error {
	to, err := normalizeMailRecipients(req.To, "收件人", true)
	if err != nil {
		return err
	}
	cc, err := normalizeMailRecipients(req.Cc, "抄送人", false)
	if err != nil {
		return err
	}
	if len(to)+len(cc) > 20 {
		return errors.New("收件人和抄送人总数不能超过 20 个")
	}
	seen := make(map[string]bool, len(to)+len(cc))
	for _, address := range append(append([]string{}, to...), cc...) {
		key := strings.ToLower(address)
		if seen[key] {
			return errors.New("收件人和抄送人不能重复")
		}
		seen[key] = true
	}
	if strings.TrimSpace(req.Subject) == "" || len(req.Subject) > 512 {
		return errors.New("邮件主题无效")
	}
	if len(req.Body) > 1<<20 {
		return errors.New("邮件正文过大")
	}
	req.To = to
	req.Cc = cc
	return nil
}

func normalizeMailRecipients(values []string, label string, required bool) ([]string, error) {
	if len(values) == 0 {
		if required {
			return nil, fmt.Errorf("%s数量无效", label)
		}
		return nil, nil
	}
	if len(values) > 20 {
		return nil, fmt.Errorf("%s数量无效", label)
	}
	result := make([]string, 0, len(values))
	for _, value := range values {
		address := strings.TrimSpace(value)
		if !emailAddressPattern.MatchString(address) {
			return nil, fmt.Errorf("%s地址无效", label)
		}
		result = append(result, address)
	}
	return result, nil
}

func mailDraftHash(accountID string, to, cc []string, subject, body string, attachments []emailAttachment) string {
	payload, _ := json.Marshal(struct {
		AccountID   string            `json:"accountId"`
		To          []string          `json:"to"`
		Cc          []string          `json:"cc"`
		Subject     string            `json:"subject"`
		Body        string            `json:"body"`
		Attachments []emailAttachment `json:"attachments"`
	}{AccountID: accountID, To: to, Cc: cc, Subject: subject, Body: body, Attachments: attachments})
	return fmt.Sprintf("%x", sha256.Sum256(payload))
}

func mailDraftAttachmentSummary(attachments []emailAttachment) []map[string]any {
	result := make([]map[string]any, 0, len(attachments))
	for _, attachment := range attachments {
		result = append(result, map[string]any{"name": attachment.Name, "mime": attachment.Mime, "size": attachment.Size})
	}
	return result
}
func truncateMailText(v string, n int) string {
	r := []rune(v)
	if len(r) > n {
		return string(r[:n]) + "…"
	}
	return v
}
func writeMailCapabilityError(w http.ResponseWriter, err error, account MailAccount) {
	msg := err.Error()
	low := strings.ToLower(msg)
	if strings.Contains(low, "oauth") || strings.Contains(low, "authentication") || strings.Contains(low, "auth") {
		msg += "；如果服务商已禁用普通密码，请启用 IMAP/SMTP 授权码，或完成 OAuth/Bridge 配置后重试。"
	}
	if account.Provider == "proton-bridge" {
		msg += "；Proton Mail 需要先启动本机 Proton Mail Bridge。"
	}
	writeAPIError(w, 502, "MAIL_CAPABILITY_FAILED", msg)
}

type mailMessage struct {
	ID      string `json:"id"`
	Subject string `json:"subject,omitempty"`
	From    string `json:"from,omitempty"`
	Date    string `json:"date,omitempty"`
	Preview string `json:"preview,omitempty"`
	Body    string `json:"body,omitempty"`
}

const (
	mailListFetchBytes   = 32 << 10
	mailDetailFetchBytes = 1 << 20
	mailDetailTextRunes  = 256 << 10
)

var (
	imapLiteralPattern   = regexp.MustCompile(`\{([0-9]+)\}\r?\n$`)
	mailHTMLBlockPattern = regexp.MustCompile(`(?is)<(script|style)[^>]*>.*?</(script|style)>`)
	mailHTMLBreakPattern = regexp.MustCompile(`(?i)<br\s*/?>|</(?:p|div|li|tr|h[1-6])\s*>`)
	mailHTMLTagPattern   = regexp.MustCompile(`(?s)<[^>]+>`)
)

// fetchMailIMAP is intentionally a small, bounded IMAP client. It implements
// only fixed commands and never accepts a command string from the model.
func fetchMailIMAP(ctx context.Context, account MailAccount, secret mailSecret, query string) ([]mailMessage, error) {
	return fetchMailIMAPMailbox(ctx, account, secret, query, "")
}

func fetchMailIMAPMessage(ctx context.Context, account MailAccount, secret mailSecret, messageID, mailbox string) ([]mailMessage, error) {
	return fetchMailIMAPMailboxWithBody(ctx, account, secret, `UID `+messageID, mailbox, true)
}

func isSentMailQuery(query string) bool {
	q := strings.ToLower(strings.TrimSpace(query))
	for _, marker := range []string{"sent", "已发送", "已发邮件", "发件箱", "发出的邮件", "outgoing"} {
		if strings.Contains(q, marker) {
			return true
		}
	}
	return false
}

type imapMailbox struct {
	Name       string
	Attributes map[string]bool
}

func (m imapMailbox) hasAnyAttribute(attributes ...string) bool {
	for _, attribute := range attributes {
		if m.Attributes[strings.ToLower(attribute)] {
			return true
		}
	}
	return false
}

func selectLogicalMailbox(mailboxes []imapMailbox, role string) string {
	attributes := map[string][]string{
		"sent":   {`\sent`},
		"drafts": {`\drafts`},
		"junk":   {`\junk`, `\spam`},
		"trash":  {`\trash`, `\deleted`},
	}[role]
	if len(attributes) > 0 {
		for _, mailbox := range mailboxes {
			if mailbox.Name != "" && !mailbox.hasAnyAttribute(`\noselect`) && mailbox.hasAnyAttribute(attributes...) {
				return mailbox.Name
			}
		}
	}

	// Older IMAP servers do not always expose RFC 6154 special-use flags. The
	// fallback decodes modified UTF-7 for comparison only; SELECT still uses
	// the exact server-provided name so non-ASCII folders remain valid.
	for _, mailbox := range mailboxes {
		if mailbox.Name == "" || mailbox.hasAnyAttribute(`\noselect`) {
			continue
		}
		name := mailbox.Name
		if decoded, err := decodeModifiedUTF7Mailbox(name); err == nil {
			name = decoded
		}
		if logicalMailboxNameMatches(role, name) {
			return mailbox.Name
		}
	}
	return ""
}

func logicalMailboxNameMatches(role, name string) bool {
	name = strings.ToLower(strings.TrimSpace(name))
	exact := map[string][]string{
		"sent":   {"已发送", "已发送邮件", "发件箱", "sent", "sent items", "sent messages", "sent mail", "inbox.sent", "inbox/已发送"},
		"drafts": {"草稿", "草稿箱", "draft", "drafts", "inbox.drafts", "inbox/草稿"},
		"junk":   {"垃圾邮件", "junk", "junk e-mail", "spam", "bulk mail", "inbox.junk"},
		"trash":  {"废纸篓", "已删除", "已删除邮件", "已删除项目", "trash", "deleted items", "deleted messages", "recycle bin", "bin", "inbox.trash"},
	}
	for _, candidate := range exact[role] {
		if name == strings.ToLower(candidate) {
			return true
		}
	}
	contains := map[string][]string{
		"sent":   {"sent", "已发送", "发件"},
		"drafts": {"draft", "草稿"},
		"junk":   {"junk", "spam", "垃圾邮件"},
		"trash":  {"trash", "deleted", "recycle", "废纸篓", "已删除"},
	}
	for _, marker := range contains[role] {
		if strings.Contains(name, marker) {
			return true
		}
	}
	return false
}

func logicalMailboxLabel(role string) string {
	switch role {
	case "sent":
		return "已发送"
	case "drafts":
		return "草稿"
	case "junk":
		return "垃圾邮件"
	case "trash":
		return "废纸篓"
	default:
		return "指定"
	}
}

func listMailIMAPMailboxes(conn net.Conn, reader *bufio.Reader) ([]imapMailbox, error) {
	if _, err := io.WriteString(conn, `a003 LIST "" "*"`+"\r\n"); err != nil {
		return nil, err
	}
	var mailboxes []imapMailbox
	for {
		line, err := reader.ReadString('\n')
		if err != nil {
			return nil, err
		}
		trimmed := strings.TrimSpace(line)
		if strings.HasPrefix(trimmed, "* LIST ") {
			mailbox, literalBytes, parseErr := parseIMAPListMailbox(trimmed)
			if parseErr != nil {
				return nil, fmt.Errorf("解析 IMAP LIST 响应失败：%w", parseErr)
			}
			if literalBytes >= 0 {
				if literalBytes > 4096 {
					return nil, errors.New("IMAP 文件夹名称过长")
				}
				literal := make([]byte, literalBytes)
				if _, err := io.ReadFull(reader, literal); err != nil {
					return nil, fmt.Errorf("读取 IMAP 文件夹名称失败：%w", err)
				}
				if _, err := reader.ReadString('\n'); err != nil {
					return nil, fmt.Errorf("读取 IMAP 文件夹名称结束符失败：%w", err)
				}
				mailbox.Name = string(literal)
			}
			if mailbox.Name != "" {
				mailboxes = append(mailboxes, mailbox)
			}
		}
		if strings.HasPrefix(trimmed, "a003 ") {
			if !strings.Contains(trimmed, " OK ") {
				return nil, fmt.Errorf("IMAP LIST failed: %s", trimmed)
			}
			return mailboxes, nil
		}
	}
}

func parseIMAPListMailbox(line string) (imapMailbox, int, error) {
	const prefix = "* LIST "
	if !strings.HasPrefix(line, prefix) {
		return imapMailbox{}, -1, errors.New("不是 LIST 响应")
	}
	rest := strings.TrimSpace(strings.TrimPrefix(line, prefix))
	if !strings.HasPrefix(rest, "(") {
		return imapMailbox{}, -1, errors.New("缺少 LIST 属性")
	}
	end := strings.IndexByte(rest, ')')
	if end < 0 {
		return imapMailbox{}, -1, errors.New("LIST 属性未结束")
	}
	attributes := make(map[string]bool)
	for _, value := range strings.Fields(rest[1:end]) {
		attributes[strings.ToLower(value)] = true
	}
	_, rest, literalBytes, err := readIMAPAString(rest[end+1:]) // hierarchy delimiter
	if err != nil || literalBytes >= 0 {
		if err == nil {
			err = errors.New("不支持 literal hierarchy delimiter")
		}
		return imapMailbox{}, -1, err
	}
	name, _, literalBytes, err := readIMAPAString(rest)
	if err != nil {
		return imapMailbox{}, -1, err
	}
	return imapMailbox{Name: name, Attributes: attributes}, literalBytes, nil
}

// readIMAPAString handles the bounded atom and quoted forms used in LIST
// responses. A literal result is returned to the caller so it can read the
// exact byte count from the connection instead of treating it as text.
func readIMAPAString(value string) (string, string, int, error) {
	value = strings.TrimLeft(value, " \t")
	if value == "" {
		return "", "", -1, errors.New("缺少 IMAP 字符串")
	}
	if value[0] == '"' {
		var out strings.Builder
		index := 1
		for index < len(value) {
			switch value[index] {
			case '\\':
				if index+1 >= len(value) {
					return "", "", -1, errors.New("IMAP 转义字符串无效")
				}
				index++
				out.WriteByte(value[index])
				index++
			case '"':
				return out.String(), value[index+1:], -1, nil
			default:
				out.WriteByte(value[index])
				index++
			}
		}
		return "", "", -1, errors.New("IMAP 引号字符串未结束")
	}
	if value[0] == '{' {
		end := strings.IndexByte(value, '}')
		if end < 2 {
			return "", "", -1, errors.New("IMAP literal 无效")
		}
		count, err := strconv.Atoi(strings.TrimSuffix(value[1:end], "+"))
		if err != nil || count < 0 || strings.TrimSpace(value[end+1:]) != "" {
			return "", "", -1, errors.New("IMAP literal 无效")
		}
		return "", "", count, nil
	}
	end := strings.IndexAny(value, " \t")
	if end < 0 {
		end = len(value)
	}
	atom := value[:end]
	if strings.EqualFold(atom, "NIL") {
		atom = ""
	}
	return atom, value[end:], -1, nil
}

func decodeModifiedUTF7Mailbox(value string) (string, error) {
	if !strings.Contains(value, "&") {
		return value, nil
	}
	var out strings.Builder
	for index := 0; index < len(value); {
		if value[index] != '&' {
			out.WriteByte(value[index])
			index++
			continue
		}
		end := strings.IndexByte(value[index:], '-')
		if end <= 0 {
			return "", errors.New("modified UTF-7 序列未结束")
		}
		end += index
		encoded := value[index+1 : end]
		if encoded == "" {
			out.WriteByte('&')
			index = end + 1
			continue
		}
		encoded = strings.ReplaceAll(encoded, ",", "/")
		switch len(encoded) % 4 {
		case 2:
			encoded += "=="
		case 3:
			encoded += "="
		case 1:
			return "", errors.New("modified UTF-7 Base64 无效")
		}
		bytes, err := base64.StdEncoding.DecodeString(encoded)
		if err != nil || len(bytes) == 0 || len(bytes)%2 != 0 {
			return "", errors.New("modified UTF-7 Base64 无效")
		}
		units := make([]uint16, 0, len(bytes)/2)
		for offset := 0; offset < len(bytes); offset += 2 {
			units = append(units, uint16(bytes[offset])<<8|uint16(bytes[offset+1]))
		}
		out.WriteString(string(utf16.Decode(units)))
		index = end + 1
	}
	return out.String(), nil
}

func fetchMailIMAPMailbox(ctx context.Context, account MailAccount, secret mailSecret, query, requestedMailbox string) ([]mailMessage, error) {
	return fetchMailIMAPMailboxWithBody(ctx, account, secret, query, requestedMailbox, false)
}

func fetchMailIMAPMailboxWithBody(ctx context.Context, account MailAccount, secret mailSecret, query, requestedMailbox string, includeBody bool) ([]mailMessage, error) {
	credential := mailCredential(account, secret)
	if credential == "" {
		return nil, errors.New("邮箱凭据未设置")
	}
	address := net.JoinHostPort(account.IMAPHost, strconv.Itoa(account.IMAPPort))
	d := &net.Dialer{Timeout: 10 * time.Second}
	conn, err := d.DialContext(ctx, "tcp", address)
	if err != nil {
		return nil, fmt.Errorf("IMAP 连接失败：%w", err)
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(20 * time.Second))
	if account.IMAPSecurity == "tls" {
		tc := tls.Client(conn, mailTLSConfig(account.IMAPHost))
		if err := tc.HandshakeContext(ctx); err != nil {
			return nil, fmt.Errorf("IMAP TLS 握手失败：%w", err)
		}
		conn = tc
	}
	br := bufio.NewReader(conn)
	if _, err := br.ReadString('\n'); err != nil {
		return nil, err
	}
	if account.IMAPSecurity == "starttls" {
		if _, err := fmt.Fprintf(conn, "a000 STARTTLS\r\n"); err != nil {
			return nil, err
		}
		if err := readMailTagged(br, "a000"); err != nil {
			return nil, fmt.Errorf("IMAP STARTTLS 失败：%w", err)
		}
		tc := tls.Client(conn, mailTLSConfig(account.IMAPHost))
		if err := tc.HandshakeContext(ctx); err != nil {
			return nil, err
		}
		conn = tc
		br = bufio.NewReader(conn)
	}
	if _, err := fmt.Fprintf(conn, "a001 LOGIN %s %s\r\n", imapQuoteMail(account.Username), imapQuoteMail(credential)); err != nil {
		return nil, err
	}
	if err := readMailTagged(br, "a001"); err != nil {
		return nil, fmt.Errorf("IMAP 登录失败：%w", err)
	}
	if _, err := sendMailIMAPIdentity(conn, br, "a002"); err != nil {
		return nil, fmt.Errorf("IMAP 客户端身份声明失败：%w", err)
	}
	requestedMailbox = strings.TrimSpace(requestedMailbox)
	logicalMailbox := strings.ToLower(requestedMailbox)
	implicitSentMailbox := logicalMailbox == "" && isSentMailQuery(query)
	if implicitSentMailbox {
		// Preserve the existing natural-language compatibility for sent-mail
		// searches while keeping all other special folders explicit.
		logicalMailbox = "sent"
	}
	mailbox := requestedMailbox
	if logicalMailbox == "inbox" {
		mailbox = ""
	}
	if logicalMailbox != "" && logicalMailbox != "inbox" {
		mailboxes, err := listMailIMAPMailboxes(conn, br)
		if err != nil {
			return nil, fmt.Errorf("读取邮箱文件夹失败：%w", err)
		}
		mailbox = selectLogicalMailbox(mailboxes, logicalMailbox)
		if mailbox == "" {
			return nil, fmt.Errorf("未在该邮箱中发现%s目录，无法查询该目录邮件", logicalMailboxLabel(logicalMailbox))
		}
	}
	if mailbox == "" {
		mailbox = account.Mailbox
	}
	if mailbox == "" {
		mailbox = "INBOX"
	}
	if _, err := fmt.Fprintf(conn, "a004 SELECT %s\r\n", imapQuoteMail(mailbox)); err != nil {
		return nil, err
	}
	if err := readMailTagged(br, "a004"); err != nil {
		return nil, fmt.Errorf("邮箱文件夹不可用：%w", err)
	}
	criterion := strings.TrimSpace(query)
	if implicitSentMailbox {
		criterion = "ALL"
	}
	if criterion == "" {
		criterion = "UNSEEN"
	}
	if strings.EqualFold(criterion, "UNSEEN") || strings.EqualFold(criterion, "ALL") || strings.HasPrefix(strings.ToUpper(criterion), "UID ") {
		criterion = strings.ToUpper(criterion)
	} else {
		criterion = "OR SUBJECT " + imapQuoteMail(criterion) + " TEXT " + imapQuoteMail(criterion)
	}
	if _, err := fmt.Fprintf(conn, "a005 UID SEARCH %s\r\n", criterion); err != nil {
		return nil, err
	}
	ids := []string{}
	for {
		line, e := br.ReadString('\n')
		if e != nil {
			return nil, e
		}
		line = strings.TrimSpace(line)
		if strings.HasPrefix(line, "* SEARCH ") {
			ids = strings.Fields(strings.TrimPrefix(line, "* SEARCH "))
		}
		if strings.HasPrefix(line, "a005 ") {
			if !strings.Contains(line, " OK ") {
				return nil, fmt.Errorf("IMAP 搜索失败：%s", line)
			}
			break
		}
	}
	if len(ids) > 20 {
		ids = ids[len(ids)-20:]
	}
	out := make([]mailMessage, 0, len(ids))
	for i, id := range ids {
		tag := fmt.Sprintf("a%03d", 6+i)
		fetchLimit := mailListFetchBytes
		if includeBody {
			fetchLimit = mailDetailFetchBytes
		}
		if _, err := fmt.Fprintf(conn, "%s UID FETCH %s (UID BODY.PEEK[]<0.%d>)\r\n", tag, id, fetchLimit); err != nil {
			return nil, err
		}
		raw, err := readIMAPFetchLiteral(br, tag, fetchLimit)
		if err != nil {
			return nil, err
		}
		msg := parseMailMessage(id, raw, includeBody)
		out = append(out, msg)
	}
	_, _ = io.WriteString(conn, "a999 LOGOUT\r\n")
	return out, nil
}

func readIMAPFetchLiteral(reader *bufio.Reader, tag string, maxBytes int) ([]byte, error) {
	var payload []byte
	for {
		line, err := reader.ReadString('\n')
		if err != nil {
			return nil, err
		}
		if strings.HasPrefix(line, tag+" ") {
			if !strings.Contains(line, " OK ") {
				return nil, errors.New("IMAP 邮件读取失败")
			}
			if payload == nil {
				return nil, errors.New("IMAP 响应未包含邮件内容")
			}
			return payload, nil
		}
		match := imapLiteralPattern.FindStringSubmatch(line)
		if len(match) != 2 {
			continue
		}
		size, err := strconv.Atoi(match[1])
		if err != nil || size < 0 || size > maxBytes {
			return nil, errors.New("IMAP 邮件内容长度无效")
		}
		literal := make([]byte, size)
		if _, err := io.ReadFull(reader, literal); err != nil {
			return nil, fmt.Errorf("读取 IMAP 邮件内容失败：%w", err)
		}
		if payload == nil {
			payload = literal
		}
	}
}

var mailHeaderDecoder = &mime.WordDecoder{CharsetReader: mailCharsetReader}

func mailCharsetReader(charset string, input io.Reader) (io.Reader, error) {
	name := strings.ToLower(strings.TrimSpace(charset))
	var transformer transform.Transformer
	switch name {
	case "gb2312", "gbk", "x-gbk":
		transformer = simplifiedchinese.GBK.NewDecoder()
	case "gb18030":
		transformer = simplifiedchinese.GB18030.NewDecoder()
	case "big5", "big-5":
		transformer = traditionalchinese.Big5.NewDecoder()
	case "shift_jis", "shift-jis", "sjis":
		transformer = japanese.ShiftJIS.NewDecoder()
	case "euc-jp":
		transformer = japanese.EUCJP.NewDecoder()
	case "iso-2022-jp":
		transformer = japanese.ISO2022JP.NewDecoder()
	case "euc-kr", "ks_c_5601-1987":
		transformer = korean.EUCKR.NewDecoder()
	case "windows-1252", "cp1252":
		transformer = charmap.Windows1252.NewDecoder()
	default:
		return input, nil
	}
	return transform.NewReader(input, transformer), nil
}

func decodeMailHeader(value string) string {
	decoded, err := mailHeaderDecoder.DecodeHeader(strings.TrimSpace(value))
	if err != nil {
		return strings.TrimSpace(value)
	}
	return strings.TrimSpace(decoded)
}

func decodeMailTransfer(body io.Reader, encoding string) io.Reader {
	switch strings.ToLower(strings.TrimSpace(encoding)) {
	case "base64":
		return base64.NewDecoder(base64.StdEncoding, body)
	case "quoted-printable":
		return quotedprintable.NewReader(body)
	default:
		return body
	}
}

func readDecodedMailText(body io.Reader, header mail.Header, charset string) string {
	decoded := decodeMailTransfer(body, header.Get("Content-Transfer-Encoding"))
	if charset != "" && !strings.EqualFold(charset, "utf-8") && !strings.EqualFold(charset, "us-ascii") {
		if converted, err := mailCharsetReader(charset, decoded); err == nil {
			decoded = converted
		}
	}
	data, err := io.ReadAll(decoded)
	if err != nil && len(data) == 0 {
		return ""
	}
	return strings.TrimSpace(strings.ReplaceAll(string(data), "\x00", ""))
}

func mailHTMLToText(value string) string {
	value = mailHTMLBlockPattern.ReplaceAllString(value, "")
	value = mailHTMLBreakPattern.ReplaceAllString(value, "\n")
	value = mailHTMLTagPattern.ReplaceAllString(value, " ")
	value = html.UnescapeString(value)
	lines := strings.Split(strings.ReplaceAll(value, "\r", ""), "\n")
	out := make([]string, 0, len(lines))
	for _, line := range lines {
		line = strings.Join(strings.Fields(line), " ")
		if line != "" {
			out = append(out, line)
		}
	}
	return strings.Join(out, "\n")
}

func extractMailBody(header mail.Header, body io.Reader, depth int) (plain, htmlText string) {
	if depth > 8 {
		return "", ""
	}
	mediaType, params, err := mime.ParseMediaType(header.Get("Content-Type"))
	if err != nil || mediaType == "" {
		mediaType = "text/plain"
	}
	disposition, _, _ := mime.ParseMediaType(header.Get("Content-Disposition"))
	if strings.EqualFold(disposition, "attachment") {
		return "", ""
	}
	if strings.HasPrefix(strings.ToLower(mediaType), "multipart/") {
		boundary := params["boundary"]
		if boundary == "" {
			return "", ""
		}
		reader := multipart.NewReader(body, boundary)
		for {
			part, partErr := reader.NextPart()
			if partErr == io.EOF {
				break
			}
			if partErr != nil {
				break
			}
			partPlain, partHTML := extractMailBody(mail.Header(part.Header), part, depth+1)
			if plain == "" && partPlain != "" {
				plain = partPlain
			}
			if htmlText == "" && partHTML != "" {
				htmlText = partHTML
			}
		}
		return plain, htmlText
	}
	if strings.EqualFold(mediaType, "message/rfc822") {
		nested, err := mail.ReadMessage(decodeMailTransfer(body, header.Get("Content-Transfer-Encoding")))
		if err != nil {
			return "", ""
		}
		return extractMailBody(nested.Header, nested.Body, depth+1)
	}
	if strings.EqualFold(mediaType, "text/plain") {
		return readDecodedMailText(body, header, params["charset"]), ""
	}
	if strings.EqualFold(mediaType, "text/html") {
		return "", mailHTMLToText(readDecodedMailText(body, header, params["charset"]))
	}
	return "", ""
}

func parseMailMessage(id string, raw []byte, includeBody bool) mailMessage {
	result := mailMessage{ID: id}
	message, err := mail.ReadMessage(bytes.NewReader(raw))
	if err != nil {
		result.Preview = truncateMailText(strings.Join(strings.Fields(string(raw)), " "), 240)
		return result
	}
	result.Subject = decodeMailHeader(message.Header.Get("Subject"))
	result.From = decodeMailHeader(message.Header.Get("From"))
	result.Date = strings.TrimSpace(message.Header.Get("Date"))
	plain, htmlText := extractMailBody(message.Header, message.Body, 0)
	body := plain
	if body == "" {
		body = htmlText
	}
	body = strings.TrimSpace(body)
	result.Preview = truncateMailText(strings.Join(strings.Fields(body), " "), 240)
	if includeBody {
		result.Body = truncateMailText(body, mailDetailTextRunes)
	}
	return result
}

func (a *businessAPI) assistantRouter(w http.ResponseWriter, r *http.Request, parts []string) {
	if len(parts) == 1 && parts[0] == "attachments" {
		a.uploadAssistantAttachment(w, r)
		return
	}
	if len(parts) == 1 && parts[0] == "history" {
		if !allowMethod(w, r, http.MethodGet) {
			return
		}
		agent := r.URL.Query().Get("agentId")
		session := r.URL.Query().Get("sessionKey")
		history, err := a.openClaw.service.SessionHistory(r.Context(), agent, session, 200)
		if err != nil {
			writeOpenClawError(w, err)
			return
		}
		writeJSON(w, 200, map[string]any{"messages": history})
		return
	}
	if len(parts) != 1 || parts[0] != "query" || !allowMutation(w, r, http.MethodPost) {
		if len(parts) == 1 && parts[0] == "query" {
			return
		}
		writeAPIError(w, 404, "ASSISTANT_ENDPOINT_NOT_FOUND", "Assistant 接口不存在")
		return
	}
	var req struct {
		Message    string         `json:"message"`
		Model      string         `json:"model"`
		SessionKey string         `json:"sessionKey"`
		Context    map[string]any `json:"context"`
	}
	if decodeJSONBody(w, r, &req) != nil {
		return
	}
	agent := "main"
	if value, ok := req.Context["targetAgent"].(string); ok && value != "" {
		agent = value
	}
	if req.SessionKey == "" {
		req.SessionKey = "sta100-" + agent
	}
	result, err := a.openClaw.service.SendAgentMessage(r.Context(), orchestrator.AgentMessageInput{AgentID: agent, Model: req.Model, Message: req.Message, SessionKey: req.SessionKey})
	if err != nil {
		writeOpenClawError(w, err)
		return
	}
	writeJSON(w, 200, result)
}

func (a *businessAPI) businessOpenClawRouter(w http.ResponseWriter, r *http.Request, parts []string) {
	if len(parts) == 1 && parts[0] == "agents" {
		if !allowMethod(w, r, http.MethodGet) {
			return
		}
		agents, err := a.openClaw.service.ListAgents(r.Context())
		if err != nil {
			writeOpenClawError(w, err)
			return
		}
		writeJSON(w, 200, map[string]any{"agents": agents})
		return
	}
	if len(parts) == 2 && parts[0] == "agents" && parts[1] == "sync" {
		if !allowMutation(w, r, http.MethodPost) {
			return
		}
		agents, err := a.openClaw.service.SyncAgents(r.Context())
		if err != nil {
			writeOpenClawError(w, err)
			return
		}
		writeJSON(w, 200, map[string]any{"agents": agents, "count": len(agents)})
		return
	}
	writeAPIError(w, 404, "OPENCLAW_ENDPOINT_NOT_FOUND", "OpenClaw 接口不存在")
}

// Only local system instructions and setup notices are translated. User text,
// attachment names, account fields and the mail confirmation protocol stay intact.
func mailChatLanguage(value string) string {
	value = strings.ToLower(strings.TrimSpace(value))
	if value == "fr" || strings.HasPrefix(value, "fr-") {
		return "fr"
	}
	return ""
}

func frenchMailSetupText(setup map[string]any, redacted bool) string {
	text := "Les informations du compte e-mail ont été reconnues. "
	missing, _ := setup["missing"].([]string)
	if len(missing) > 0 {
		labels := map[string]string{"IMAP 主机": "serveur IMAP", "SMTP 主机": "serveur SMTP", "邮箱地址": "adresse e-mail", "用户名": "nom d’utilisateur"}
		translated := make([]string, 0, len(missing))
		for _, field := range missing {
			if label, ok := labels[field]; ok {
				translated = append(translated, label)
			} else {
				translated = append(translated, field)
			}
		}
		text += "Les champs reconnus sont préremplis. Informations manquantes : " + strings.Join(translated, ", ") + ". Complétez-les dans le formulaire du compte ou dans le chat."
	} else if synced, _ := setup["openClawSynced"].(bool); synced {
		text += "Les paramètres non sensibles sont synchronisés avec A100 et OpenClaw. Saisissez le mot de passe ou le code d’autorisation dans la fenêtre sécurisée, puis testez et enregistrez."
	} else {
		text += "Les paramètres non sensibles sont enregistrés dans A100. OpenClaw les lira automatiquement après son rétablissement. Saisissez le mot de passe ou le code d’autorisation dans la fenêtre sécurisée, puis testez et enregistrez."
	}
	if redacted {
		text += " Les identifiants sensibles ne sont pas traités dans le chat. Saisissez-les dans la zone sécurisée du formulaire du compte."
	}
	return text
}
