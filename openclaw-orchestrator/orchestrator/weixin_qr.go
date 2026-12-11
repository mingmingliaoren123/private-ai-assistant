package orchestrator

import (
	"bufio"
	"bytes"
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

type channelLoginSession struct {
	ID, Channel, Account, Output, QRURL, QRDataURL, Status, Message string
	ExpiresAt                                                       time.Time
	Finalizing                                                      bool
	bridge                                                          *weixinQRBridge
	runtimeCtx                                                      context.Context
}

const (
	weixinQRSessionLifetime = 8 * time.Minute
	weixinInitialQRTimeout  = 60 * time.Second
	// A clean ARM installation can need tens of seconds to copy the packaged
	// extension, reload configuration and register the channel with Gateway.
	// This wait belongs only to first QR preparation; an already-loaded channel
	// returns from its first status probe without delay.
	weixinGatewayRegistrationWait = 2 * time.Minute
	weixinGatewayMissingChecks    = 3
)

var errWeixinChannelDisabled = errors.New("Weixin channel was disabled while login was in progress")

//go:embed weixin_qr_bridge.mjs
var weixinQRBridgeSource []byte

type weixinQRBridge struct {
	cmd       *exec.Cmd
	input     io.WriteCloser
	output    *bufio.Scanner
	stderr    *lockedBuffer
	closeOnce sync.Once
}

type lockedBuffer struct {
	mu  sync.Mutex
	buf bytes.Buffer
}

func (b *lockedBuffer) Write(p []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.buf.Write(p)
}

func (b *lockedBuffer) String() string {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.buf.String()
}

type weixinQRBridgeReply struct {
	ID               string `json:"id"`
	Type             string `json:"type"`
	OK               bool   `json:"ok"`
	Message          string `json:"message"`
	QRURL            string `json:"qrUrl"`
	Connected        bool   `json:"connected"`
	AlreadyConnected bool   `json:"alreadyConnected"`
	AccountID        string `json:"accountId"`
}

// StartWeixinQR calls the official plugin's structured QR API directly. This
// avoids starting the full OpenClaw CLI, which is expensive on ARM devices.
func (s *Service) StartWeixinQR(ctx context.Context, account string) (map[string]any, error) {
	account = firstNonEmpty(strings.TrimSpace(account), "default")
	if !agentIDPattern.MatchString(account) {
		return nil, errors.New("invalid Weixin account id")
	}
	// Keep the reload marker stable for the complete mutation attempt. If 6.8
	// closes the old WebSocket with 1012 after persisting this patch, the
	// persistence check must reproduce the same desired document; generating a
	// fresh timestamp inside the closure made a committed first attempt look
	// uncommitted and forced users to click QR retry.
	channelConfigUpdatedAt := time.Now().UTC().Format(time.RFC3339Nano)
	// OpenClaw 6.8 activates an external channel only when both its plugin entry
	// and channel configuration are enabled. Persist those signals before QR
	// login, together with a channel-wide owner for the concrete identity the
	// plugin creates asynchronously. Avoid changing the reload marker when the
	// channel is already enabled: that marker intentionally causes a live
	// channel reload, which would interrupt an existing Weixin account before
	// the QR flow has even completed.
	if _, err := s.applyChannelConfigMutation(ctx, "A100 Private AI Assistant WeChat routing preparation", func(root map[string]any) error {
		plugins := ensureObject(root, "plugins")
		entries := ensureObject(plugins, "entries")
		plugin := ensureObject(entries, "openclaw-weixin")
		channels := ensureObject(root, "channels")
		weixin := ensureObject(channels, "openclaw-weixin")
		wasEnabled, _ := plugin["enabled"].(bool)
		channelWasEnabled, _ := weixin["enabled"].(bool)
		plugin["enabled"] = true
		weixin["enabled"] = true
		if !wasEnabled || !channelWasEnabled {
			// OpenClaw 6.8 does not count an enabled-only channel object as a
			// configured channel when building the Gateway startup plugin set.
			// This schema-supported reload marker is needed only for the first
			// enablement, not for every subsequent QR login.
			weixin["channelConfigUpdatedAt"] = channelConfigUpdatedAt
		}
		ensureChannelBindingInConfig(root, "openclaw-weixin", "*", "main")
		return nil
	}); err != nil {
		return nil, fmt.Errorf("准备微信 Agent 路由失败: %w", err)
	}
	// The QR bridge can operate directly from the packaged plugin, whereas
	// message delivery is handled by Gateway's separately loaded profile
	// extension. Confirm that Gateway has registered the channel before showing
	// a QR code; otherwise a successful scan can only fail later at account
	// startup with an opaque "unknown channel" response.
	if err := s.ensureWeixinGatewayRegistered(ctx); err != nil {
		return nil, err
	}
	id, err := randomSessionID()
	if err != nil {
		return nil, err
	}
	bridge, reply, err := s.startWeixinQRBridge(ctx, id, account, weixinInitialQRTimeout)
	if err != nil {
		return nil, err
	}
	sess := &channelLoginSession{
		ID: id, Channel: "openclaw-weixin", Account: account, Status: "pending",
		runtimeCtx: s.runtimeContext(),
		Message:    "请使用微信扫描二维码确认登录", QRURL: reply.QRURL,
		QRDataURL: renderQRDataURL(reply.QRURL), ExpiresAt: time.Now().Add(weixinQRSessionLifetime), bridge: bridge,
	}
	var replaced []*weixinQRBridge
	s.loginMu.Lock()
	for sessionID, existing := range s.loginSessions {
		if sessionID == id || existing == nil || existing.Channel != "openclaw-weixin" {
			continue
		}
		if existing.Status == "pending" || existing.Status == "connecting" || existing.Status == "finalizing" {
			existing.Status = "cancelled"
			existing.Message = "该微信绑定会话已被新的绑定操作替换"
			existing.Finalizing = false
			if existing.bridge != nil {
				replaced = append(replaced, existing.bridge)
			}
		}
	}
	s.loginSessions[id] = sess
	s.loginMu.Unlock()
	for _, previous := range replaced {
		previous.close()
	}
	response := s.weixinLoginResponse(sess)
	go s.runWeixinLogin(id, bridge)
	return response, nil
}

// ensureWeixinGatewayRegistered waits through an expected config-reload
// window, then performs at most one release-owned restart. The restart causes
// bootstrap-state.sh to verify and atomically restore the writable Weixin
// plugin copy before Gateway loads extensions again.
func (s *Service) ensureWeixinGatewayRegistered(ctx context.Context) error {
	if err := s.requireWeixinChannelEnabled(); err != nil {
		return err
	}
	err := s.waitForWeixinGatewayRegistration(ctx, weixinGatewayRegistrationWait)
	if err == nil {
		return nil
	}
	if !channelPluginMissingFromGateway(err) {
		if weixinGatewayRegistrationPending(err) {
			return fmt.Errorf("微信插件正在初始化: %w", err)
		}
		return fmt.Errorf("微信通道 Gateway 注册状态无法确认: %w", err)
	}
	// Do not restart while the first extension scan may still be converging.
	// Only a live RPC plane plus repeated missing-channel responses justifies
	// the one release-owned restart below.
	if err := s.WaitForGatewayRPC(ctx); err != nil {
		return fmt.Errorf("微信插件正在初始化，Gateway 控制连接尚未恢复: %w", err)
	}
	missing, err := s.confirmWeixinGatewayPluginMissing(ctx)
	if err != nil {
		return fmt.Errorf("微信通道 Gateway 注册状态无法确认: %w", err)
	}
	if !missing {
		return nil
	}
	if err := s.restartGatewayAfterWeixinConfig(ctx); err != nil {
		return err
	}
	if err := s.WaitForGatewayRPC(ctx); err != nil {
		return err
	}
	if err := s.waitForWeixinGatewayRegistration(ctx, weixinGatewayRegistrationWait); err != nil {
		if channelPluginMissingFromGateway(err) {
			return fmt.Errorf("微信通道插件加载失败：Gateway 重启后仍未注册 openclaw-weixin；请检查 OpenClaw 插件加载日志: %w", err)
		}
		return fmt.Errorf("微信通道 Gateway 注册状态无法确认: %w", err)
	}
	return nil
}

func (s *Service) waitForWeixinGatewayRegistration(ctx context.Context, wait time.Duration) error {
	deadline := time.NewTimer(wait)
	defer deadline.Stop()
	var lastErr error
	for {
		statusCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
		_, err := s.gatewayChannelStatus(statusCtx, "openclaw-weixin")
		cancel()
		if err == nil {
			return nil
		}
		lastErr = err
		if !weixinGatewayRegistrationPending(err) {
			return err
		}
		select {
		case <-ctx.Done():
			return fmt.Errorf("等待微信通道注册超时: %w", ctx.Err())
		case <-deadline.C:
			return lastErr
		case <-time.After(time.Second):
		}
	}
}

// confirmWeixinGatewayPluginMissing distinguishes a real missing extension
// from a registry that is still converging. It is called only once Gateway's
// RPC control plane has recovered, so repeated missing results are required
// before QR preparation is allowed to restart Gateway.
func (s *Service) confirmWeixinGatewayPluginMissing(ctx context.Context) (bool, error) {
	for attempt := 0; attempt < weixinGatewayMissingChecks; attempt++ {
		statusCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
		_, err := s.gatewayChannelStatus(statusCtx, "openclaw-weixin")
		cancel()
		if err == nil {
			return false, nil
		}
		if !channelPluginMissingFromGateway(err) {
			if weixinGatewayRegistrationPending(err) {
				return false, fmt.Errorf("微信插件正在初始化: %w", err)
			}
			return false, err
		}
		if attempt+1 < weixinGatewayMissingChecks {
			select {
			case <-ctx.Done():
				return false, ctx.Err()
			case <-time.After(time.Second):
			}
		}
	}
	return true, nil
}

// weixinGatewayRegistrationPending accepts only local, transient states from
// the registration probe. Authentication and plugin configuration errors keep
// their previous fail-fast behavior.
func weixinGatewayRegistrationPending(err error) bool {
	if err == nil {
		return false
	}
	if channelPluginMissingFromGateway(err) || channelGatewayRestarting(err) || errors.Is(err, context.DeadlineExceeded) {
		return true
	}
	lower := strings.ToLower(strings.TrimSpace(err.Error()))
	// OpenClaw explicitly marks this response retryable while its listening
	// socket is already available but internal channel registration is still
	// starting. It is common on slower ARM hosts immediately after deploy.
	if strings.Contains(lower, "openclaw gateway unavailable: gateway starting; retry shortly") {
		return true
	}
	if strings.Contains(lower, "openclaw gateway websocket connection failed") {
		return !strings.Contains(lower, "http 401") && !strings.Contains(lower, "http 403")
	}
	return strings.Contains(lower, "gateway response failed") && strings.Contains(lower, "i/o timeout")
}

func (s *Service) runWeixinLogin(id string, bridge *weixinQRBridge) {
	defer bridge.close()
	for {
		reply, err := bridge.next()
		if err != nil {
			s.finishLogin(id, "error", "微信登录失败："+err.Error())
			return
		}
		switch reply.Type {
		case "qr":
			if strings.TrimSpace(reply.QRURL) != "" {
				s.updateWeixinQR(id, reply.QRURL)
			}
			continue
		case "error":
			s.finishLogin(id, "error", "微信登录失败："+firstNonEmpty(strings.TrimSpace(reply.Message), "登录流程异常，请重试。"))
			return
		case "progress":
			// Plugin terminal output is not a reliable authorization proof: an
			// already-bound account can produce verification-looking output before
			// returning its idempotent result. Keep this session pending until the
			// structured completion explicitly confirms a new login.
			s.setLoginWaitingForConfirmation(id, firstNonEmpty(strings.TrimSpace(reply.Message), "正在等待微信扫码授权结果"))
			continue
		case "complete":
			if !reply.OK {
				s.finishLogin(id, "error", "微信登录失败："+firstNonEmpty(strings.TrimSpace(reply.Message), "登录未完成，请重新扫码。"))
				return
			}
			if !reply.Connected {
				if reply.AlreadyConnected || weixinAlreadyConnected(reply.Message) {
					// This is the plugin's binded_redirect/idempotent result, not
					// evidence that the QR code for this session was scanned. Retain
					// the existing account without changing bindings or restarting
					// the Gateway.
					s.finishLogin(id, "already-connected", "当前微信账号已绑定，本次未完成重新授权，原有绑定保持不变")
					return
				}
				if weixinQRExpiredRepeatedly(reply.Message) {
					// Keep the plugin's retry ceiling intact, but make its terminal
					// outcome actionable for users. This is presentation only: it
					// does not alter QR refreshes, credentials, or Gateway state.
					s.finishLogin(id, "error", "本次微信二维码已连续失效，绑定会话已停止。请重新生成二维码，并扫描最新二维码；如持续出现，请检查网络和系统时间。")
					return
				}
				s.finishLogin(id, "error", "微信登录失败："+firstNonEmpty(strings.TrimSpace(reply.Message), "登录未完成，请重新扫码。"))
				return
			}
		default:
			continue
		}
		break
	}
	if !s.weixinLoginSessionActive(id) {
		return
	}
	// The plugin persists QR-login identities in
	// data/openclaw-state/openclaw-weixin/accounts.json.  The requested
	// account (`default`) is only a CLI placeholder; inbound events carry the
	// concrete identity generated by the plugin.  Bind every persisted
	// identity to main so routing works when multiple agents are configured.
	accountIDs := s.weixinAccountIDs()
	if len(accountIDs) == 0 {
		s.finishLogin(id, "error", "微信登录失败：登录已完成但未读取到微信账号，请重试。")
		return
	}
	// QR confirmation is independent from Gateway/plugin readiness. Keep the
	// browser polling responsive and finish configuration plus account startup
	// in the background. This also prevents a slow ARM Gateway from making a
	// successful QR scan appear to hang for the full verification timeout.
	s.setLoginConnecting(id, "微信扫码已确认，正在后台启动账号连接")
	go s.finalizeWeixinLogin(id, accountIDs)
}

func (s *Service) finalizeWeixinLogin(id string, accountIDs []string) {
	s.loginMu.Lock()
	session := s.loginSessions[id]
	if session == nil {
		s.loginMu.Unlock()
		return
	}
	parent := sessionRuntimeContext(session.runtimeCtx)
	s.loginMu.Unlock()
	ctx, cancel := context.WithTimeout(parent, channelBindingFollowupTimeout)
	defer cancel()
	if err := s.requireActiveWeixinLogin(id); err != nil {
		return
	}
	if err := s.requireWeixinChannelEnabled(); err != nil {
		s.finishLogin(id, "cancelled", "微信通道已停用，本次绑定收尾已取消")
		return
	}
	// Hold the global mutation lease only while writing bindings. Account
	// startup and readiness checks can take minutes on constrained ARM hosts
	// and must not block unrelated model or channel operations.
	err := s.runDeferredChannelOperation(ctx, "qr-finalize", "openclaw-weixin", func() error {
		if err := s.requireActiveWeixinLogin(id); err != nil {
			return err
		}
		if err := s.requireWeixinChannelEnabled(); err != nil {
			return err
		}
		if _, err := s.applyChannelConfigMutation(ctx, "A100 Private AI Assistant WeChat account bindings", func(root map[string]any) error {
			for _, accountID := range accountIDs {
				ensureChannelBindingInConfig(root, "openclaw-weixin", accountID, "main")
			}
			return nil
		}); err != nil {
			return err
		}
		return nil
	})
	if err != nil {
		if errors.Is(err, errWeixinChannelDisabled) || !s.weixinLoginSessionActive(id) {
			s.finishLogin(id, "cancelled", "微信通道已停用或绑定会话已取消")
			return
		}
		s.finishLogin(id, "error", "微信授权和配置已保存，但账号连接未就绪，请检查 Gateway 和通道日志后重试: "+err.Error())
		return
	}
	if err := s.requireActiveWeixinLogin(id); err != nil {
		return
	}
	if err := s.requireWeixinChannelEnabled(); err != nil {
		s.finishLogin(id, "cancelled", "微信通道已停用，本次绑定收尾已取消")
		return
	}
	if err := s.activateWeixinAccounts(ctx, accountIDs, nil); err != nil {
		if errors.Is(err, errWeixinChannelDisabled) || !s.weixinLoginSessionActive(id) {
			s.finishLogin(id, "cancelled", "微信通道已停用或绑定会话已取消")
			return
		}
		if isChannelAccountReadinessPending(err) {
			s.setLoginConnecting(id, "微信授权和配置已保存，正在等待账号连接就绪")
			go s.continueWeixinAccountReadiness(id, accountIDs)
			return
		}
		s.finishLogin(id, "error", "微信授权和配置已保存，但账号连接未就绪，请检查 Gateway 和通道日志后重试: "+err.Error())
		return
	}
	s.finishLogin(id, "success", "微信已绑定，OpenClaw 账号连接已就绪")
}

func weixinAlreadyConnected(message string) bool {
	lower := strings.ToLower(strings.TrimSpace(message))
	return strings.Contains(lower, "already connected") || strings.Contains(message, "已连接过")
}

func weixinQRExpiredRepeatedly(message string) bool {
	lower := strings.ToLower(strings.TrimSpace(message))
	return strings.Contains(message, "二维码多次失效") ||
		(strings.Contains(lower, "qr") && strings.Contains(lower, "expired") && strings.Contains(lower, "repeated"))
}

func (s *Service) updateWeixinQR(id, qrURL string) {
	s.loginMu.Lock()
	defer s.loginMu.Unlock()
	if sess := s.loginSessions[id]; sess != nil && sess.Status == "pending" {
		sess.QRURL = qrURL
		sess.QRDataURL = renderQRDataURL(qrURL)
		sess.Message = "二维码已更新，请扫描最新二维码"
	}
}

func (s *Service) startWeixinQRBridge(ctx context.Context, id, account string, timeout time.Duration) (*weixinQRBridge, weixinQRBridgeReply, error) {
	if s.bin == "" || !isExecutable(s.bin) || s.stateDirPath == "" {
		return nil, weixinQRBridgeReply{}, ErrUnavailable
	}
	root := filepath.Clean(filepath.Join(filepath.Dir(s.bin), ".."))
	pluginRoot := filepath.Join(s.stateDirPath, "extensions", "openclaw-weixin")
	modulePath := filepath.Join(pluginRoot, "dist", "src", "channel.js")
	if _, err := os.Stat(modulePath); err != nil {
		return nil, weixinQRBridgeReply{}, fmt.Errorf("微信插件二维码接口不可用: %w", err)
	}
	if err := ensurePluginOpenClawResolution(pluginRoot, root); err != nil {
		return nil, weixinQRBridgeReply{}, err
	}
	bridgePath := filepath.Join(s.stateDirPath, "tmp", "sta100-weixin-qr-bridge.mjs")
	if err := writeFileAtomic(bridgePath, weixinQRBridgeSource, 0o700); err != nil {
		return nil, weixinQRBridgeReply{}, err
	}
	stderr := &lockedBuffer{}
	command := exec.Command("node", bridgePath)
	command.Dir = root
	command.Env = append(s.commandEnv(), "OPENCLAW_WEIXIN_CHANNEL_MODULE=file://"+modulePath)
	stdin, err := command.StdinPipe()
	if err != nil {
		return nil, weixinQRBridgeReply{}, err
	}
	stdout, err := command.StdoutPipe()
	if err != nil {
		return nil, weixinQRBridgeReply{}, err
	}
	command.Stderr = stderr
	if err := command.Start(); err != nil {
		return nil, weixinQRBridgeReply{}, fmt.Errorf("启动微信二维码服务失败: %w", err)
	}
	bridge := &weixinQRBridge{cmd: command, input: stdin, output: bufio.NewScanner(stdout), stderr: stderr}
	bridge.output.Buffer(make([]byte, 4096), 128*1024)
	request, _ := json.Marshal(map[string]any{"id": id, "account": account, "timeoutMs": int(weixinQRSessionLifetime.Milliseconds())})
	if _, err := stdin.Write(append(request, '\n')); err != nil {
		bridge.close()
		return nil, weixinQRBridgeReply{}, err
	}
	timer := time.NewTimer(timeout)
	defer timer.Stop()
	type initialResult struct {
		reply weixinQRBridgeReply
		err   error
	}
	result := make(chan initialResult, 1)
	go func() {
		reply, err := bridge.next()
		result <- initialResult{reply: reply, err: err}
	}()
	select {
	case <-ctx.Done():
		bridge.close()
		return nil, weixinQRBridgeReply{}, ctx.Err()
	case <-timer.C:
		bridge.close()
		return nil, weixinQRBridgeReply{}, fmt.Errorf("生成微信二维码超时，请检查设备资源和网络后重试")
	case initial := <-result:
		if initial.err != nil {
			bridge.close()
			return nil, weixinQRBridgeReply{}, initial.err
		}
		if !initial.reply.OK || initial.reply.Type != "qr" || strings.TrimSpace(initial.reply.QRURL) == "" {
			bridge.close()
			return nil, weixinQRBridgeReply{}, errors.New(firstNonEmpty(strings.TrimSpace(initial.reply.Message), "微信插件未返回可扫描二维码"))
		}
		return bridge, initial.reply, nil
	}
}

func ensurePluginOpenClawResolution(pluginRoot, openClawRoot string) error {
	link := filepath.Join(pluginRoot, "node_modules", "openclaw")
	if _, err := os.Lstat(link); err == nil {
		return nil
	} else if !os.IsNotExist(err) {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(link), 0o755); err != nil {
		return err
	}
	target, err := filepath.Rel(filepath.Dir(link), openClawRoot)
	if err != nil {
		return err
	}
	if err := os.Symlink(target, link); err != nil && !os.IsExist(err) {
		return fmt.Errorf("准备微信插件运行依赖失败: %w", err)
	}
	return nil
}

func (b *weixinQRBridge) next() (weixinQRBridgeReply, error) {
	if !b.output.Scan() {
		if err := b.output.Err(); err != nil {
			return weixinQRBridgeReply{}, err
		}
		message := tail(b.stderr.String(), 500)
		if message == "" {
			message = "微信二维码服务意外退出"
		}
		return weixinQRBridgeReply{}, errors.New(message)
	}
	var reply weixinQRBridgeReply
	if err := json.Unmarshal(b.output.Bytes(), &reply); err != nil {
		return weixinQRBridgeReply{}, fmt.Errorf("解析微信二维码服务响应失败: %w", err)
	}
	return reply, nil
}

func (b *weixinQRBridge) close() {
	if b == nil {
		return
	}
	b.closeOnce.Do(func() {
		_ = b.input.Close()
		if b.cmd != nil && b.cmd.Process != nil {
			_ = b.cmd.Process.Kill()
		}
		if b.cmd != nil {
			_ = b.cmd.Wait()
		}
	})
}

func (s *Service) ensureChannelBinding(channel, account, agent string) error {
	if s.configPath == "" {
		return nil
	}
	return s.applyChannelConfigMutationFile(func(root map[string]any) error {
		ensureChannelBindingInConfig(root, channel, account, agent)
		return nil
	})
}

func (s *Service) removeChannelBinding(channel, account string) error {
	if s.configPath == "" {
		return nil
	}
	return s.applyChannelConfigMutationFile(func(root map[string]any) error {
		removeChannelBindingFromConfig(root, channel, account)
		return nil
	})
}

func removeChannelBindingFromConfig(root map[string]any, channel, account string) {
	bindings, _ := root["bindings"].([]any)
	filtered := make([]any, 0, len(bindings))
	for _, item := range bindings {
		obj, _ := item.(map[string]any)
		match, _ := obj["match"].(map[string]any)
		if match != nil && match["channel"] == channel && match["accountId"] == account {
			continue
		}
		filtered = append(filtered, item)
	}
	root["bindings"] = filtered
}

func (s *Service) finishLogin(id, status, message string) {
	s.loginMu.Lock()
	defer s.loginMu.Unlock()
	if sess := s.loginSessions[id]; sess != nil {
		if sess.Status == "cancelled" && status != "cancelled" {
			return
		}
		if sess.Status == "expired" && status != "expired" {
			return
		}
		if status != "cancelled" && expireWeixinLoginSessionLocked(sess, time.Now()) {
			return
		}
		sess.Status = status
		sess.Message = message
		sess.Finalizing = false
	}
}

func (s *Service) weixinLoginSessionActive(id string) bool {
	s.loginMu.Lock()
	defer s.loginMu.Unlock()
	session := s.loginSessions[strings.TrimSpace(id)]
	if session == nil || session.Channel != "openclaw-weixin" {
		return false
	}
	if expireWeixinLoginSessionLocked(session, time.Now()) {
		return false
	}
	return session.Status == "pending" || session.Status == "connecting" || session.Status == "finalizing"
}

func expireWeixinLoginSessionLocked(session *channelLoginSession, now time.Time) bool {
	if session == nil || session.ExpiresAt.IsZero() || !now.After(session.ExpiresAt) {
		return false
	}
	if session.Status != "pending" && session.Status != "connecting" && session.Status != "finalizing" {
		return false
	}
	session.Status = "expired"
	session.Message = "二维码已过期，请重新生成"
	session.Finalizing = false
	return true
}

func (s *Service) requireActiveWeixinLogin(id string) error {
	if !s.weixinLoginSessionActive(id) {
		return context.Canceled
	}
	return nil
}

func (s *Service) weixinChannelEnabled() (bool, error) {
	if s.configPath == "" {
		return false, ErrUnavailable
	}
	raw, err := os.ReadFile(s.configPath)
	if err != nil {
		return false, err
	}
	var root map[string]any
	if err := json.Unmarshal(raw, &root); err != nil {
		return false, fmt.Errorf("%w: OpenClaw configuration is invalid", ErrInvalidResponse)
	}
	channels, _ := root["channels"].(map[string]any)
	weixin, _ := channels["openclaw-weixin"].(map[string]any)
	plugins, _ := root["plugins"].(map[string]any)
	entries, _ := plugins["entries"].(map[string]any)
	plugin, _ := entries["openclaw-weixin"].(map[string]any)
	channelEnabled, _ := weixin["enabled"].(bool)
	pluginEnabled, _ := plugin["enabled"].(bool)
	return channelEnabled && pluginEnabled, nil
}

func (s *Service) requireWeixinChannelEnabled() error {
	enabled, err := s.weixinChannelEnabled()
	if err != nil {
		return err
	}
	if !enabled {
		return errWeixinChannelDisabled
	}
	return nil
}

func (s *Service) setLoginPending(id, message string) {
	s.loginMu.Lock()
	defer s.loginMu.Unlock()
	if sess := s.loginSessions[id]; sess != nil {
		if weixinLoginSessionTerminal(sess.Status) || expireWeixinLoginSessionLocked(sess, time.Now()) {
			return
		}
		sess.Status = "pending"
		sess.Message = message
		sess.Finalizing = true
	}
}

func (s *Service) setLoginConnecting(id, message string) {
	s.loginMu.Lock()
	defer s.loginMu.Unlock()
	if sess := s.loginSessions[id]; sess != nil {
		if weixinLoginSessionTerminal(sess.Status) || expireWeixinLoginSessionLocked(sess, time.Now()) {
			return
		}
		sess.Status = "connecting"
		sess.Message = message
		sess.Finalizing = false
	}
}

func (s *Service) setLoginWaitingForConfirmation(id, message string) {
	s.loginMu.Lock()
	defer s.loginMu.Unlock()
	if sess := s.loginSessions[id]; sess != nil {
		if weixinLoginSessionTerminal(sess.Status) || expireWeixinLoginSessionLocked(sess, time.Now()) {
			return
		}
		sess.Status = "pending"
		sess.Message = message
		sess.Finalizing = false
	}
}

func weixinLoginSessionTerminal(status string) bool {
	switch status {
	case "cancelled", "expired", "error", "success", "already-connected":
		return true
	default:
		return false
	}
}

func (s *Service) continueWeixinAccountReadiness(id string, accountIDs []string) {
	s.loginMu.Lock()
	session := s.loginSessions[id]
	if session == nil {
		s.loginMu.Unlock()
		return
	}
	parent := sessionRuntimeContext(session.runtimeCtx)
	s.loginMu.Unlock()
	ctx, cancel := context.WithTimeout(parent, channelBindingFollowupTimeout)
	defer cancel()
	if err := s.requireActiveWeixinLogin(id); err != nil {
		return
	}
	if err := s.requireWeixinChannelEnabled(); err != nil {
		s.finishLogin(id, "cancelled", "微信通道已停用，本次绑定收尾已取消")
		return
	}
	// The initial connection check may time out on constrained ARM hosts.
	// Continue with start/readiness only; never stop an already running account.
	if err := s.activateWeixinAccounts(ctx, accountIDs, nil); err != nil {
		s.finishLogin(id, "error", "微信授权和配置已保存，但账号在等待时限内未连接就绪，请检查 Gateway 和通道日志后重试")
		return
	}
	s.loginMu.Lock()
	defer s.loginMu.Unlock()
	if sess := s.loginSessions[id]; sess != nil && sess.Status == "connecting" {
		sess.Status = "success"
		sess.Message = "微信已绑定，OpenClaw 账号连接已就绪"
	}
}

func weixinAccountIDsNeedingReload(accountIDs, existingAccountIDs []string, completedAccountID string) []string {
	existing := make(map[string]bool, len(existingAccountIDs))
	for _, accountID := range existingAccountIDs {
		if accountID = strings.TrimSpace(accountID); accountID != "" {
			existing[accountID] = true
		}
	}
	completedAccountID = strings.TrimSpace(completedAccountID)
	if completedAccountID != "" && existing[completedAccountID] {
		return []string{completedAccountID}
	}
	for _, accountID := range accountIDs {
		if accountID = strings.TrimSpace(accountID); accountID != "" && !existing[accountID] {
			return nil
		}
	}
	result := make([]string, 0, len(accountIDs))
	seen := make(map[string]bool, len(accountIDs))
	for _, accountID := range accountIDs {
		accountID = strings.TrimSpace(accountID)
		if accountID != "" && existing[accountID] && !seen[accountID] {
			result = append(result, accountID)
			seen[accountID] = true
		}
	}
	return result
}

// activateWeixinAccounts starts accounts without forcibly stopping accounts
// that are already running. A QR login updates the persisted account token;
// stopping the live monitor here creates the long gap during which inbound
// messages cannot be received. OpenClaw's start operation is idempotent for a
// running account; the explicit already-running response is handled below.
func (s *Service) activateWeixinAccounts(ctx context.Context, accountIDs, _ []string) error {
	if err := s.requireWeixinChannelEnabled(); err != nil {
		return err
	}
	if err := s.activateChannelAccounts(ctx, "openclaw-weixin", accountIDs); err != nil {
		return err
	}
	if !s.weixinAccountBindingsConfigured(accountIDs) {
		// The connector can become live a moment before OpenClaw persists and
		// reloads the concrete account bindings. Treat this as a pending
		// convergence state so the UI says "connecting" instead of reporting a
		// failed login even though the WeChat session is already online.
		return fmt.Errorf("%w: 微信账号已连接，正在同步 OpenClaw Agent 路由", errChannelAccountPending)
	}
	return nil
}

func (s *Service) CancelWeixinQR(sessionID string) (map[string]any, error) {
	sessionID = strings.TrimSpace(sessionID)
	if sessionID == "" {
		return nil, errors.New("Weixin login session id is required")
	}
	s.loginMu.Lock()
	session := s.loginSessions[sessionID]
	if session == nil || session.Channel != "openclaw-weixin" {
		s.loginMu.Unlock()
		return nil, errors.New("微信登录会话不存在或已失效")
	}
	if session.Status != "pending" && session.Status != "connecting" && session.Status != "finalizing" {
		response := s.weixinLoginResponse(session)
		s.loginMu.Unlock()
		return response, nil
	}
	session.Status = "cancelled"
	session.Message = "微信绑定会话已取消"
	session.Finalizing = false
	bridge := session.bridge
	response := s.weixinLoginResponse(session)
	s.loginMu.Unlock()
	if bridge != nil {
		bridge.close()
	}
	return response, nil
}

func (s *Service) CancelActiveWeixinLogins() {
	var bridges []*weixinQRBridge
	s.loginMu.Lock()
	for _, session := range s.loginSessions {
		if session == nil || session.Channel != "openclaw-weixin" {
			continue
		}
		if session.Status != "pending" && session.Status != "connecting" && session.Status != "finalizing" {
			continue
		}
		session.Status = "cancelled"
		session.Message = "微信通道已停用，本次绑定会话已取消"
		session.Finalizing = false
		if session.bridge != nil {
			bridges = append(bridges, session.bridge)
		}
	}
	s.loginMu.Unlock()
	for _, bridge := range bridges {
		bridge.close()
	}
}

func channelAccountAlreadyStopped(err error) bool {
	if err == nil {
		return false
	}
	lower := strings.ToLower(strings.TrimSpace(err.Error()))
	return strings.Contains(lower, "not running") ||
		strings.Contains(lower, "already stopped") ||
		strings.Contains(lower, "no active account")
}

func channelAccountAlreadyRunning(err error) bool {
	if err == nil {
		return false
	}
	lower := strings.ToLower(strings.TrimSpace(err.Error()))
	return strings.Contains(lower, "already running") ||
		strings.Contains(lower, "account is running") ||
		strings.Contains(lower, "channel is already started")
}

func (s *Service) weixinAccountBindingsConfigured(accountIDs []string) bool {
	if s.configPath == "" {
		return false
	}
	raw, err := os.ReadFile(s.configPath)
	if err != nil {
		return false
	}
	var root map[string]any
	if json.Unmarshal(raw, &root) != nil {
		return false
	}
	expected := make(map[string]bool, len(accountIDs))
	for _, accountID := range accountIDs {
		if accountID = strings.TrimSpace(accountID); accountID != "" {
			expected[accountID] = false
		}
	}
	if len(expected) == 0 {
		return false
	}
	wildcard := false
	bindings, _ := root["bindings"].([]any)
	for _, rawBinding := range bindings {
		binding, _ := rawBinding.(map[string]any)
		match, _ := binding["match"].(map[string]any)
		if strings.TrimSpace(jsonString(binding["agentId"])) != "main" ||
			strings.TrimSpace(jsonString(match["channel"])) != "openclaw-weixin" {
			continue
		}
		accountID := strings.TrimSpace(jsonString(match["accountId"]))
		if accountID == "*" {
			wildcard = true
		}
		if _, ok := expected[accountID]; ok {
			expected[accountID] = true
		}
	}
	if !wildcard {
		return false
	}
	for _, configured := range expected {
		if !configured {
			return false
		}
	}
	return true
}

func (s *Service) PollWeixinQR(id string) (map[string]any, error) {
	s.loginMu.Lock()
	sess, ok := s.loginSessions[strings.TrimSpace(id)]
	if !ok {
		s.loginMu.Unlock()
		return nil, fmt.Errorf("微信登录会话不存在或已失效")
	}
	var bridge *weixinQRBridge
	if expireWeixinLoginSessionLocked(sess, time.Now()) {
		bridge = sess.bridge
	}
	response := s.weixinLoginResponse(sess)
	s.loginMu.Unlock()
	// close waits for the bridge process. Do it after releasing loginMu so the
	// bridge goroutine can finish its own cancellation path without deadlocking.
	if bridge != nil {
		bridge.close()
	}
	return response, nil
}

func (s *Service) weixinLoginResponse(ses *channelLoginSession) map[string]any {
	return map[string]any{"status": ses.Status, "message": ses.Message, "sessionId": ses.ID, "channel": ses.Channel, "account": ses.Account, "qrUrl": ses.QRURL, "qrDataUrl": ses.QRDataURL, "output": ses.Output, "expiresAt": ses.ExpiresAt.Format(time.RFC3339), "interval": 1, "finalizing": ses.Finalizing}
}
