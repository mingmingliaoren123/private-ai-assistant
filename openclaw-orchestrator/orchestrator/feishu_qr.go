package orchestrator

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

const (
	feishuQRDefaultInterval = 5
	feishuQRDefaultExpiry   = 600
	// ARM gateways can need materially longer than a desktop machine to reload
	// plugins after a QR authorization. Keep reporting a pending state until
	// the account is actually live instead of reporting a false failure.
	channelBindingVerificationTimeout = 5 * time.Minute
	channelBindingFollowupTimeout     = 30 * time.Minute
)

const channelAccountConnectingMessage = "授权已完成，通道账号已连接或正在连接；A100 正在同步 OpenClaw Agent 路由，完成后会自动显示绑定成功。"
const feishuAccountConnectingMessage = "授权和配置已保存，正在确认飞书连接…"
const feishuAccountUnconfirmedMessage = "授权和配置已保存，但尚未确认飞书连接。请稍后刷新通道状态。"

type feishuQRSession struct {
	connection *feishuBindingConnection
	ID         string
	Channel    string
	Account    string
	Domain     string
	DeviceCode string
	QRURL      string
	QRDataURL  string
	Interval   int
	ExpiresAt  time.Time
	NextPoll   time.Time
	Status     string
	Message    string
	Polling    bool
	Finalizing bool
	runtimeCtx context.Context
}

// StartFeishuQR begins the same device-code registration flow used by the
// pinned OpenClaw Feishu plugin. It intentionally does not run the interactive
// `channels login` wizard because that wizard requires a TTY.
func (s *Service) StartFeishuQR(ctx context.Context, channel, account, domain string) (map[string]any, error) {
	channel = strings.TrimSpace(strings.ToLower(channel))
	account = strings.TrimSpace(account)
	domain = strings.TrimSpace(strings.ToLower(domain))
	if channel != "feishu" {
		return nil, errors.New("当前仅支持飞书扫码绑定")
	}
	if account == "" {
		account = "default"
	}
	if domain != "lark" {
		domain = "feishu"
	}

	if _, err := s.feishuRegistrationRequest(ctx, domain, url.Values{"action": {"init"}}); err != nil {
		return nil, fmt.Errorf("飞书扫码环境检查失败: %w", err)
	}
	begin, err := s.feishuRegistrationRequest(ctx, domain, url.Values{
		"action":            {"begin"},
		"archetype":         {"PersonalAgent"},
		"auth_method":       {"client_secret"},
		"request_user_info": {"open_id"},
	})
	if err != nil {
		return nil, fmt.Errorf("飞书二维码生成失败: %w", err)
	}

	deviceCode := jsonString(begin["device_code"])
	verificationURI := jsonString(begin["verification_uri_complete"])
	if deviceCode == "" || verificationURI == "" {
		return nil, fmt.Errorf("%w: 飞书未返回 device_code 或二维码地址", ErrInvalidResponse)
	}
	qrURL, err := url.Parse(verificationURI)
	if err != nil {
		return nil, fmt.Errorf("%w: invalid Feishu QR URL", ErrInvalidResponse)
	}
	query := qrURL.Query()
	query.Set("from", "oc_onboard")
	query.Set("tp", "ob_cli_app")
	qrURL.RawQuery = query.Encode()

	interval := jsonInt(begin["interval"])
	if interval <= 0 {
		interval = feishuQRDefaultInterval
	}
	expireIn := jsonInt(begin["expires_in"])
	if expireIn <= 0 {
		expireIn = feishuQRDefaultExpiry
	}
	sessionID, err := randomSessionID()
	if err != nil {
		return nil, err
	}
	session := &feishuQRSession{
		ID:         sessionID,
		runtimeCtx: s.runtimeContext(),
		Channel:    channel,
		Account:    account,
		Domain:     domain,
		DeviceCode: deviceCode,
		QRURL:      qrURL.String(),
		QRDataURL:  renderQRDataURL(qrURL.String()),
		Interval:   interval,
		ExpiresAt:  time.Now().Add(time.Duration(expireIn) * time.Second),
		Status:     "pending",
		Message:    "请使用飞书移动端扫描二维码并确认授权",
	}
	s.qrMu.Lock()
	s.qrSessions[sessionID] = session
	s.qrMu.Unlock()

	return s.feishuQRResponse(session), nil
}

// PollFeishuQR performs one non-blocking poll. The browser owns the polling
// interval so a page request never blocks for the whole 10-minute QR lifetime.
func (s *Service) PollFeishuQR(ctx context.Context, channel, sessionID string) (map[string]any, error) {
	channel = strings.TrimSpace(strings.ToLower(channel))
	sessionID = strings.TrimSpace(sessionID)
	if channel != "feishu" || sessionID == "" {
		return nil, errors.New("invalid Feishu QR session")
	}
	s.qrMu.Lock()
	session, ok := s.qrSessions[sessionID]
	if !ok || session.Channel != channel {
		s.qrMu.Unlock()
		return nil, errors.New("飞书二维码会话不存在或已失效")
	}
	if session.Status != "pending" {
		result := s.feishuQRResponse(session)
		s.qrMu.Unlock()
		return result, nil
	}
	if session.Polling {
		result := s.feishuQRResponse(session)
		s.qrMu.Unlock()
		return result, nil
	}
	if time.Now().After(session.ExpiresAt) {
		session.Status = "expired"
		session.Message = "二维码已过期，请重新生成"
		result := s.feishuQRResponse(session)
		s.qrMu.Unlock()
		return result, nil
	}
	if !session.NextPoll.IsZero() && time.Now().Before(session.NextPoll) {
		result := s.feishuQRResponse(session)
		s.qrMu.Unlock()
		return result, nil
	}
	session.Polling = true
	deviceCode := session.DeviceCode
	domain := session.Domain
	interval := session.Interval
	account := session.Account
	s.qrMu.Unlock()

	result, err := s.feishuRegistrationRequest(ctx, domain, url.Values{
		"action":      {"poll"},
		"device_code": {deviceCode},
		"tp":          {"ob_cli_app"},
	})

	s.qrMu.Lock()
	if s.qrSessions[sessionID] != session {
		s.qrMu.Unlock()
		return nil, errors.New("Feishu binding session was discarded by OpenClaw recovery")
	}
	session.Polling = false
	session.NextPoll = time.Now().Add(time.Duration(interval) * time.Second)
	if err != nil {
		session.Message = "暂时无法连接飞书授权服务，将自动重试"
		response := s.feishuQRResponse(session)
		s.qrMu.Unlock()
		return response, nil
	}

	if tenant := nestedString(result, "user_info", "tenant_brand"); tenant == "lark" && session.Domain != "lark" {
		session.Domain = "lark"
		session.Message = "已识别为 Lark，正在切换授权区域"
		session.NextPoll = time.Now()
		response := s.feishuQRResponse(session)
		s.qrMu.Unlock()
		return response, nil
	}
	appID := jsonString(result["client_id"])
	appSecret := jsonString(result["client_secret"])
	if appID != "" && appSecret != "" {
		openID := nestedString(result, "user_info", "open_id")
		// Persisting the app credentials and starting the connector can take a
		// long time on ARM. Return a pending response immediately so the QR
		// dialog can show each binding stage instead of appearing frozen.
		session.Polling = true
		session.Finalizing = true
		session.Message = "飞书授权已确认，正在写入 OpenClaw 配置"
		domain := session.Domain
		response := s.feishuQRResponse(session)
		s.qrMu.Unlock()
		go s.completeFeishuRegistration(sessionID, account, domain, appID, appSecret, openID)
		return response, nil
	}

	switch jsonString(result["error"]) {
	case "access_denied":
		session.Status = "denied"
		session.Message = "用户拒绝了飞书授权"
	case "expired_token":
		session.Status = "expired"
		session.Message = "二维码已过期，请重新生成"
	case "slow_down":
		session.Interval += 5
		session.Message = "授权服务要求降低轮询频率，正在继续等待"
	case "", "authorization_pending":
		session.Message = "等待飞书扫码确认"
	default:
		session.Status = "error"
		session.Message = jsonString(result["error"]) + ": " + firstNonEmpty(jsonString(result["error_description"]), "飞书授权失败")
	}
	response := s.feishuQRResponse(session)
	s.qrMu.Unlock()
	return response, nil
}

func (s *Service) completeFeishuRegistration(sessionID, account, domain, appID, appSecret, openID string) {
	s.qrMu.Lock()
	session := s.qrSessions[sessionID]
	if session == nil {
		s.qrMu.Unlock()
		return
	}
	parent := sessionRuntimeContext(session.runtimeCtx)
	connection := newFeishuBindingConnection(account, appID, domain)
	session.connection = connection
	s.qrMu.Unlock()
	ctx, cancel := context.WithTimeout(parent, channelBindingVerificationTimeout)
	defer cancel()
	ctx = withFeishuBindingConnection(ctx, connection)
	progress := func(message string) {
		s.qrMu.Lock()
		defer s.qrMu.Unlock()
		if session := s.qrSessions[sessionID]; session != nil && session.Status == "pending" {
			session.Message = message
		}
	}
	progress("飞书授权已确认，正在等待 OpenClaw 网关就绪后继续")
	err := s.runDeferredChannelOperation(ctx, "qr-finalize", "feishu", func() error {
		return s.applyFeishuRegistrationWithProgress(ctx, account, domain, appID, appSecret, openID, progress)
	})

	s.qrMu.Lock()
	session = s.qrSessions[sessionID]
	if session == nil {
		s.qrMu.Unlock()
		return
	}
	session.Polling = false
	session.Finalizing = false
	if err != nil {
		if isChannelAccountReadinessPending(err) {
			session.Status = "connecting"
			session.Message = feishuAccountConnectingMessage
			s.qrMu.Unlock()
			go s.continueFeishuAccountReadiness(sessionID, account)
			return
		}
		session.Status = "error"
		session.Message = "授权成功，但写入 OpenClaw 配置或启动通道账号失败: " + err.Error()
		s.qrMu.Unlock()
		return
	}
	session.Status = "success"
	session.Message = "飞书已绑定，OpenClaw 账号连接已就绪"
	s.qrMu.Unlock()
}

func (s *Service) continueFeishuAccountReadiness(sessionID, account string) {
	s.qrMu.Lock()
	session := s.qrSessions[sessionID]
	if session == nil {
		s.qrMu.Unlock()
		return
	}
	parent := sessionRuntimeContext(session.runtimeCtx)
	parent = withFeishuBindingConnection(parent, session.connection)
	s.qrMu.Unlock()
	ctx, cancel := context.WithTimeout(parent, channelBindingFollowupTimeout)
	defer cancel()
	if err := s.waitForChannelAccountsReady(ctx, "feishu", []string{firstNonEmpty(account, "default")}); err != nil {
		s.qrMu.Lock()
		if session := s.qrSessions[sessionID]; session != nil && session.Status == "connecting" {
			session.Status = "error"
			if isChannelAccountReadinessPending(err) {
				session.Message = feishuAccountUnconfirmedMessage
			} else if errors.Is(err, ErrChannelAuth) {
				session.Message = "飞书认证失败，请检查应用凭据后重新绑定"
			} else {
				session.Message = "飞书授权和配置已保存，但账号在等待时限内未连接就绪，请检查 Gateway 和通道日志后重试"
			}
		}
		s.qrMu.Unlock()
		return
	}
	s.qrMu.Lock()
	defer s.qrMu.Unlock()
	if session := s.qrSessions[sessionID]; session != nil && session.Status == "connecting" {
		session.Status = "success"
		session.Message = "飞书已绑定，OpenClaw 账号连接已就绪"
	}
}

func (s *Service) feishuQRResponse(session *feishuQRSession) map[string]any {
	return map[string]any{
		"status":     session.Status,
		"message":    session.Message,
		"sessionId":  session.ID,
		"channel":    session.Channel,
		"account":    session.Account,
		"domain":     session.Domain,
		"qrUrl":      session.QRURL,
		"qrDataUrl":  session.QRDataURL,
		"expiresAt":  session.ExpiresAt.Format(time.RFC3339),
		"interval":   session.Interval,
		"finalizing": session.Finalizing,
	}
}

func (s *Service) feishuRegistrationRequest(ctx context.Context, domain string, values url.Values) (map[string]any, error) {
	base := "https://accounts.feishu.cn"
	if domain == "lark" {
		base = "https://accounts.larksuite.com"
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, base+"/oauth/v1/app/registration", strings.NewReader(values.Encode()))
	if err != nil {
		return nil, err
	}
	request.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	client := &http.Client{Timeout: 12 * time.Second}
	response, err := client.Do(request)
	if err != nil {
		return nil, err
	}
	defer response.Body.Close()
	body, err := io.ReadAll(io.LimitReader(response.Body, 1<<20))
	if err != nil {
		return nil, err
	}
	var result map[string]any
	if err := json.Unmarshal(body, &result); err != nil {
		return nil, fmt.Errorf("%w: 飞书返回无效 JSON", ErrInvalidResponse)
	}
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		if values.Get("action") == "poll" {
			return result, nil
		}
		return nil, fmt.Errorf("HTTP %d: %s", response.StatusCode, firstNonEmpty(jsonString(result["error_description"]), jsonString(result["message"]), "飞书请求失败"))
	}
	if supported, ok := result["supported_auth_methods"].([]any); ok && len(supported) > 0 {
		hasClientSecret := false
		for _, method := range supported {
			if jsonString(method) == "client_secret" {
				hasClientSecret = true
				break
			}
		}
		if !hasClientSecret {
			return nil, errors.New("当前飞书环境不支持 client_secret 扫码注册")
		}
	}
	return result, nil
}

func (s *Service) applyFeishuRegistration(ctx context.Context, account, domain, appID, appSecret, openID string) error {
	return s.applyFeishuRegistrationWithProgress(ctx, account, domain, appID, appSecret, openID, nil)
}

func (s *Service) applyFeishuRegistrationWithProgress(ctx context.Context, account, domain, appID, appSecret, openID string, progress func(string)) error {
	account = firstNonEmpty(strings.TrimSpace(account), "default")
	connection := feishuConnectionTarget(ctx, "feishu")
	if connection == nil {
		connection = newFeishuBindingConnection(account, appID, domain)
		ctx = withFeishuBindingConnection(ctx, connection)
	}
	_, err := s.applyChannelConfigMutation(ctx, "A100 Private AI Assistant Feishu account binding", func(config map[string]any) error {
		channels := ensureObject(config, "channels")
		feishu := ensureObject(channels, "feishu")
		feishu["enabled"] = true
		if domain != "" {
			feishu["domain"] = domain
		}
		target := feishu
		if account != "default" {
			accounts := ensureObject(feishu, "accounts")
			target = ensureObject(accounts, account)
			target["enabled"] = true
			target["appId"] = appID
			target["appSecret"] = appSecret
			target["domain"] = domain
		} else {
			target["appId"] = appID
			target["appSecret"] = appSecret
		}
		connection.webhook = firstNonEmpty(jsonString(target["connectionMode"]), jsonString(feishu["connectionMode"]), "websocket") == "webhook"
		if openID != "" {
			target["dmPolicy"] = "allowlist"
			target["allowFrom"] = []any{openID}
		}
		if _, exists := target["groupPolicy"]; !exists {
			target["groupPolicy"] = "allowlist"
		}
		ensureChannelBindingInConfig(config, "feishu", account, "main")
		return nil
	})
	if err != nil {
		return err
	}
	if s.bin != "" && isExecutable(s.bin) {
		if progress != nil {
			progress("飞书配置已写入，正在启动账号连接")
		}
		activationCtx, cancel := context.WithTimeout(ctx, channelBindingVerificationTimeout)
		defer cancel()
		if progress != nil {
			progress(feishuAccountConnectingMessage)
		}
		if err := s.activateChannelAccounts(activationCtx, "feishu", []string{account}); err != nil {
			return err
		}
	}
	return nil
}

// restartGatewayAfterChannelConfig uses the STA100 release launcher when the
// service is running from a portable release. OpenClaw's native `gateway
// restart` rejects that intentional non-default state directory.
func (s *Service) restartGatewayAfterChannelConfig(ctx context.Context) error {
	s.configMu.Lock()
	defer s.configMu.Unlock()
	s.gatewayRecoveryMu.Lock()
	defer s.gatewayRecoveryMu.Unlock()
	return s.restartGatewayAfterChannelConfigLocked(ctx)
}

func (s *Service) restartGatewayAfterWeComConfig(ctx context.Context) error {
	s.configMu.Lock()
	defer s.configMu.Unlock()
	s.gatewayRecoveryMu.Lock()
	defer s.gatewayRecoveryMu.Unlock()
	launcher := s.releaseGatewayLauncher()
	if launcher == "" {
		_, err := s.run(ctx, nil, "gateway", "restart")
		return err
	}
	command := exec.CommandContext(ctx, launcher, "restart-gateway-for-wecom-config")
	command.Env = s.commandEnv()
	output, err := command.CombinedOutput()
	if err != nil {
		return fmt.Errorf("A100 Private AI Assistant WeCom gateway restart failed: %v: %s", err, tail(string(output), 800))
	}
	return nil
}

func (s *Service) restartGatewayAfterWeixinConfig(ctx context.Context) error {
	s.configMu.Lock()
	defer s.configMu.Unlock()
	if err := s.requireWeixinChannelEnabled(); err != nil {
		return err
	}
	s.gatewayRecoveryMu.Lock()
	defer s.gatewayRecoveryMu.Unlock()
	return s.restartGatewayAfterChannelConfigLocked(ctx)
}

func (s *Service) restartGatewayAfterChannelConfigLocked(ctx context.Context) error {
	launcher := s.releaseGatewayLauncher()
	if launcher == "" {
		_, err := s.run(ctx, nil, "gateway", "restart")
		return err
	}
	command := exec.CommandContext(ctx, launcher, "restart-gateway")
	command.Env = s.commandEnv()
	output, err := command.CombinedOutput()
	if err != nil {
		return fmt.Errorf("A100 Private AI Assistant gateway restart failed: %v: %s", err, tail(string(output), 800))
	}
	return nil
}

// RestartGatewayForConfig applies an application-owned OpenClaw configuration
// change. Portable releases intentionally use a non-default state directory,
// so this must go through the release launcher instead of OpenClaw's native
// `gateway restart` command.
func (s *Service) RestartGatewayForConfig(ctx context.Context) error {
	return s.restartGatewayAfterChannelConfig(ctx)
}

// waitForChannelAccountsReady verifies the live connector state after a
// configuration change. A credential written to openclaw.json is not enough:
// the Gateway must have loaded that specific account before the UI tells an
// operator that incoming messages can be handled.
func (s *Service) waitForChannelAccountsReady(ctx context.Context, channel string, accountIDs []string) error {
	return s.waitForChannelAccountsReadyWithPluginCheck(ctx, channel, accountIDs, false)
}

// confirmFeishuMissing is used only after channels.start reports a missing
// Feishu plugin. Ordinary account readiness and other channels retain their
// original behavior.
func (s *Service) waitForChannelAccountsReadyWithPluginCheck(ctx context.Context, channel string, accountIDs []string, confirmFeishuMissing bool) error {
	channel = strings.TrimSpace(strings.ToLower(channel))
	binding := feishuConnectionTarget(ctx, channel)
	confirmFeishuMissing = confirmFeishuMissing && channel == "feishu"
	expected := make(map[string]bool, len(accountIDs))
	for _, accountID := range accountIDs {
		if accountID = strings.TrimSpace(accountID); accountID != "" {
			expected[accountID] = true
		}
	}
	if channel == "" || len(expected) == 0 {
		return errors.New("通道账号就绪校验缺少通道或账号标识")
	}

	var lastErr error
	startedAt := time.Now()
	delay := time.Second
	var provisionedEvidence channelProvisionedEvidence
	var readyEvidence channelProvisionedEvidence
	var missingEvidence channelMissingEvidence
	for {
		if channel == "openclaw-weixin" {
			enabled, configErr := s.weixinChannelEnabled()
			if configErr == nil && !enabled {
				return errWeixinChannelDisabled
			}
			if configErr != nil {
				lastErr = configErr
			}
		}
		identityBefore := ""
		if channel == "wecom" || confirmFeishuMissing || binding != nil {
			identityBefore = s.gatewayInstanceIdentity()
		}
		statusCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
		status, err := s.channelStatusSnapshot(statusCtx, channel)
		cancel()
		if err == nil {
			missingEvidence.observe(false, "", false)
			identity := s.gatewayInstanceIdentity()
			if (channel == "wecom" || binding != nil) && identity != identityBefore {
				// Do not attribute an old process's RPC snapshot to the replacement
				// Gateway when a restart occurs while that RPC is in flight.
				identity = ""
			}
			if failure := channelAccountFatalFailure(status, channel, expected); failure != "" {
				return fmt.Errorf("%w: %s", ErrChannelAuth, failure)
			}
			if binding != nil && identity != "" {
				account := binding.account(status)
				if jsonString(account["a100RecoveryState"]) == "blocked" && jsonString(account["a100RecoveryReason"]) == "credentials" {
					return fmt.Errorf("%w: 飞书认证失败，请检查应用凭据后重新绑定", ErrChannelAuth)
				}
			}
			if conflict := channelAccountConnectionConflict(status, channel, expected); conflict != "" {
				return fmt.Errorf("%w: %s", ErrChannelConflict, conflict)
			}
			ready := channelAccountsReady(status, channel, expected)
			if binding != nil {
				ready = binding.ready(status)
			}
			if ready && channel != "wecom" && binding == nil {
				return nil
			}
			// Require two stable snapshots from the same Gateway for WeCom's
			// authenticated connection and a QR-bound Feishu SDK connection.
			if (channel == "wecom" || binding != nil) && readyEvidence.observe(ready, identity) {
				return nil
			}
			// Configuration plus a running process is useful fallback evidence for
			// slow channels, but cannot replace authenticated connection evidence
			// for WeCom or a QR-bound Feishu account.
			provisioned := channel != "wecom" && binding == nil && time.Since(startedAt) >= 10*time.Second && channelAccountsProvisioned(status, channel, expected)
			if provisionedEvidence.observe(provisioned, identity) {
				return nil
			}
			lastErr = errors.New("网关已启动，但通道账号尚未就绪")
		} else {
			provisionedEvidence.observe(false, "")
			if channel == "wecom" || binding != nil {
				readyEvidence.observe(false, "")
			}
			lastErr = err
			if (channel == "openclaw-weixin" || confirmFeishuMissing) && channelPluginMissingFromGateway(err) {
				readiness := s.GatewayReadiness(ctx, true)
				identity := s.gatewayInstanceIdentity()
				if confirmFeishuMissing && identity != identityBefore {
					identity = ""
				}
				if missingEvidence.observe(readiness.Ready, identity, time.Since(startedAt) >= 10*time.Second) {
					if confirmFeishuMissing {
						return fmt.Errorf("飞书通道插件未在已就绪的 Gateway 中加载（连续确认 3 次）: %w", err)
					}
					return fmt.Errorf("微信通道插件未在已就绪的 Gateway 中加载（连续确认 3 次）: %w", err)
				}
			} else {
				missingEvidence.observe(false, "", false)
			}
		}

		select {
		case <-ctx.Done():
			if lastErr != nil {
				return fmt.Errorf("网关已启动，但通道账号尚未就绪（最后状态：%v）: %w", lastErr, ctx.Err())
			}
			return fmt.Errorf("网关已启动，但通道账号尚未就绪: %w", ctx.Err())
		case <-time.After(delay):
		}
		if delay < 5*time.Second {
			delay *= 2
			if delay > 5*time.Second {
				delay = 5 * time.Second
			}
		}
	}
}

func channelAccountFatalFailure(status map[string]any, channel string, expected map[string]bool) string {
	accounts, _ := status["channelAccounts"].(map[string]any)
	entries, _ := accounts[channel].([]any)
	for _, raw := range entries {
		account, _ := raw.(map[string]any)
		if account == nil {
			continue
		}
		accountID := firstNonEmpty(strings.TrimSpace(jsonString(account["accountId"])), strings.TrimSpace(jsonString(account["id"])))
		if len(expected) > 0 && accountID != "" && !expected[accountID] {
			continue
		}
		lastError := strings.TrimSpace(jsonString(account["lastError"]))
		lower := strings.ToLower(lastError)
		if lower == "" {
			continue
		}
		if channel == "wecom" && (strings.Contains(lower, "invalid bot_id or secret") ||
			strings.Contains(lower, "auth failure attempts exhausted") ||
			strings.Contains(lower, "authentication failed")) {
			return "企业微信认证失败：Bot ID 或 Secret 无效，请从企业微信管理后台重新复制后重试"
		}
	}
	return ""
}

const weComConnectionConflictMessage = "企业微信 Bot 已被另一实例连接，当前连接已被服务端断开。请停止其它设备、旧部署或测试环境中使用同一 Bot ID 的企业微信通道；仅保留一个实例后，再重启当前 OpenClaw Gateway。"

// channelAccountConnectionConflict is terminal for this save attempt but does
// not mean the newly saved credentials are invalid. Keep them so the account
// can authenticate after the other WeCom instance releases the Bot ID.
func channelAccountConnectionConflict(status map[string]any, channel string, expected map[string]bool) string {
	if channel != "wecom" {
		return ""
	}
	accounts, _ := status["channelAccounts"].(map[string]any)
	entries, _ := accounts[channel].([]any)
	for _, raw := range entries {
		account, _ := raw.(map[string]any)
		if account == nil {
			continue
		}
		accountID := firstNonEmpty(strings.TrimSpace(jsonString(account["accountId"])), strings.TrimSpace(jsonString(account["id"])))
		if len(expected) > 0 && accountID != "" && !expected[accountID] {
			continue
		}
		lastError := strings.ToLower(strings.TrimSpace(jsonString(account["lastError"])))
		if strings.Contains(lastError, "connected by another instance") ||
			strings.Contains(lastError, "new connection was established elsewhere") ||
			strings.Contains(lastError, "kicked by server") ||
			strings.Contains(lastError, "server closed the current connection") {
			return weComConnectionConflictMessage
		}
	}
	return ""
}

func (s *Service) channelStatusSnapshot(ctx context.Context, channel string) (map[string]any, error) {
	// Keep binding reconciliation RPC-only. Starting a complete Node.js CLI for
	// every poll can starve a constrained ARM Gateway while it is starting.
	return s.gatewayChannelStatus(ctx, channel)
}

func isChannelAccountReadinessPending(err error) bool {
	return errors.Is(err, context.DeadlineExceeded) || errors.Is(err, errChannelAccountPending)
}

func channelAccountsReady(status map[string]any, channel string, expected map[string]bool) bool {
	accounts, _ := status["channelAccounts"].(map[string]any)
	entries, _ := accounts[channel].([]any)
	ready := make(map[string]bool, len(expected))
	for _, raw := range entries {
		account, _ := raw.(map[string]any)
		if account == nil {
			continue
		}
		accountID := strings.TrimSpace(jsonString(account["accountId"]))
		if accountID == "" {
			accountID = strings.TrimSpace(jsonString(account["id"]))
		}
		if !expected[accountID] {
			continue
		}
		if channel == "wecom" {
			// The WeCom plugin sets connected only after its SDK emits the
			// authenticated event. `running` alone merely means the connection
			// task started and must never validate arbitrary credentials.
			connected, _ := account["connected"].(bool)
			if !connected {
				continue
			}
		}
		if channelAccountIsReady(account) {
			ready[accountID] = true
		}
	}
	for accountID := range expected {
		if !ready[accountID] {
			return false
		}
	}
	return true
}

func channelAccountIsReady(account map[string]any) bool {
	state := strings.ToLower(firstNonEmpty(
		jsonString(account["lifecycle"]), jsonString(account["statusState"]),
		jsonString(account["status"]), jsonString(account["state"]),
	))
	if state == "error" || state == "failed" || strings.TrimSpace(jsonString(account["lastError"])) != "" {
		return false
	}
	connected, _ := account["connected"].(bool)
	running, _ := account["running"].(bool)
	hasActivity := strings.TrimSpace(jsonString(account["lastInboundAt"])) != "" ||
		strings.TrimSpace(jsonString(account["lastOutboundAt"])) != ""
	return connected || running || hasActivity || state == "running" || state == "connected" || state == "ready"
}

// channelAccountsProvisioned is a conservative fallback for slow ARM
// gateways. Some plugin versions expose a configured account with lifecycle
// "starting" (or omit the concrete account id) even though the channel
// process is already running and able to receive messages. Only accept this
// fallback after the initial grace period (see waitForChannelAccountsReady),
// when the channel itself is running, the account is configured, and no
// explicit non-ready/error state is reported.
func channelAccountsProvisioned(status map[string]any, channel string, expected map[string]bool) bool {
	channels, _ := status["channels"].(map[string]any)
	channelState, _ := channels[channel].(map[string]any)
	configured, _ := channelState["configured"].(bool)
	if !configured {
		return false
	}
	accounts, _ := status["channelAccounts"].(map[string]any)
	entries, _ := accounts[channel].([]any)
	if len(entries) == 0 {
		return false
	}
	matched := 0
	for _, raw := range entries {
		account, _ := raw.(map[string]any)
		if account == nil {
			continue
		}
		accountID := strings.TrimSpace(jsonString(account["accountId"]))
		if accountID == "" {
			accountID = strings.TrimSpace(jsonString(account["id"]))
		}
		if accountID != "" && len(expected) > 0 && !expected[accountID] {
			// A generated/default id may differ from the requested alias. Keep
			// it eligible when the live status proves it is configured.
			accountID = ""
		}
		accountConfigured, _ := account["configured"].(bool)
		if !accountConfigured {
			continue
		}
		if strings.TrimSpace(jsonString(account["lastError"])) != "" {
			return false
		}
		state := strings.ToLower(firstNonEmpty(
			jsonString(account["lifecycle"]), jsonString(account["statusState"]),
			jsonString(account["status"]), jsonString(account["state"]),
		))
		if state == "error" || state == "failed" {
			return false
		}
		// A successful inbound/outbound event is stronger evidence than a
		// transient lifecycle label. On slow ARM devices some plugins keep
		// reporting "connecting" after the first message has already been
		// received and replied to.
		if strings.TrimSpace(jsonString(account["lastInboundAt"])) != "" ||
			strings.TrimSpace(jsonString(account["lastOutboundAt"])) != "" {
			matched++
			continue
		}
		if state == "starting" || state == "connecting" || state == "initializing" || state == "loading" {
			return false
		}
		// OpenClaw 6.8 can leave the channel-level running bit stale during
		// plugin startup. An otherwise configured account with no explicit
		// lifecycle/error is still valid evidence after two stable snapshots;
		// the caller has already required Gateway RPC readiness and a grace
		// period before reaching this fallback.
		matched++
	}
	return matched >= len(expected)
}

func (s *Service) releaseGatewayLauncher() string {
	if s.stateDirPath == "" || s.configPath == "" {
		return ""
	}
	stateDir := filepath.Clean(s.stateDirPath)
	configPath := filepath.Clean(s.configPath)
	if filepath.Base(stateDir) != "openclaw-state" ||
		filepath.Base(filepath.Dir(stateDir)) != "data" ||
		configPath != filepath.Join(stateDir, "openclaw.json") {
		return ""
	}
	releaseRoot := filepath.Dir(filepath.Dir(stateDir))
	launcher := filepath.Join(releaseRoot, "scripts", "sta100.sh")
	if !isExecutable(launcher) {
		return ""
	}
	return launcher
}

// ensureFeishuAccountBindings migrates configurations created before
// multi-account Feishu routing was added. ensureChannelBinding is idempotent,
// so this is safe to call whenever the installed channel inventory is read.
func (s *Service) ensureFeishuAccountBindings() {
	for _, account := range s.configuredChannelAccounts("feishu") {
		_ = s.ensureChannelBinding("feishu", account, "main")
	}
}

func randomSessionID() (string, error) {
	raw := make([]byte, 16)
	if _, err := rand.Read(raw); err != nil {
		return "", err
	}
	return hex.EncodeToString(raw), nil
}

func renderQRDataURL(value string) string {
	qrencode, err := exec.LookPath("qrencode")
	if err != nil {
		return ""
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	output, err := exec.CommandContext(ctx, qrencode, "-t", "PNG", "-o", "-", "-s", "6", "-m", "2", value).Output()
	if err != nil || len(output) == 0 {
		return ""
	}
	return "data:image/png;base64," + base64.StdEncoding.EncodeToString(output)
}

func jsonString(value any) string {
	switch typed := value.(type) {
	case string:
		return strings.TrimSpace(typed)
	case float64:
		return fmt.Sprintf("%v", typed)
	default:
		return ""
	}
}

func jsonInt(value any) int {
	switch typed := value.(type) {
	case float64:
		return int(typed)
	case int:
		return typed
	case json.Number:
		value, _ := typed.Int64()
		return int(value)
	default:
		return 0
	}
}

func nestedString(value map[string]any, keys ...string) string {
	var current any = value
	for _, key := range keys {
		object, ok := current.(map[string]any)
		if !ok {
			return ""
		}
		current = object[key]
	}
	return jsonString(current)
}
