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

const whatsAppQRSessionLifetime = 8 * time.Minute

//go:embed whatsapp_qr_bridge.mjs
var whatsAppQRBridgeSource []byte

type whatsAppQRSession struct {
	ID, Account, Status, Message, QRDataURL string
	ExpiresAt                               time.Time
	bridge                                  *whatsAppQRBridge
	finalizing                              bool
}

type whatsAppQRBridge struct {
	cmd    *exec.Cmd
	input  io.WriteCloser
	output *bufio.Scanner
	mu     sync.Mutex
}

type whatsAppQRBridgeReply struct {
	ID        string `json:"id"`
	OK        bool   `json:"ok"`
	Message   string `json:"message"`
	QRDataURL string `json:"qrDataUrl"`
	Connected bool   `json:"connected"`
}

func (s *Service) StartWhatsAppQR(ctx context.Context, account string) (map[string]any, error) {
	account = firstNonEmpty(strings.TrimSpace(account), "default")
	if !agentIDPattern.MatchString(account) {
		return nil, errors.New("invalid WhatsApp account id")
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	id, err := randomSessionID()
	if err != nil {
		return nil, err
	}
	bridge, err := s.startWhatsAppQRBridge()
	if err != nil {
		return nil, err
	}
	reply, err := bridge.request(map[string]any{"id": id, "action": "start", "account": account, "timeoutMs": 30000})
	if err != nil {
		bridge.close()
		return nil, err
	}
	if !reply.OK || reply.QRDataURL == "" {
		bridge.close()
		message := strings.TrimSpace(reply.Message)
		if message == "" {
			message = "WhatsApp did not return a scannable QR code."
		}
		return nil, errors.New(message)
	}
	session := &whatsAppQRSession{
		ID: id, Account: account, Status: "pending",
		Message:   "WhatsApp QR is ready. Open WhatsApp > Linked Devices and scan it.",
		QRDataURL: reply.QRDataURL, ExpiresAt: time.Now().Add(whatsAppQRSessionLifetime), bridge: bridge,
	}
	s.whatsappMu.Lock()
	s.whatsappSessions[id] = session
	s.whatsappMu.Unlock()
	return s.whatsAppQRResponse(session), nil
}

func (s *Service) PollWhatsAppQR(sessionID string) (map[string]any, error) {
	s.whatsappMu.Lock()
	session := s.whatsappSessions[strings.TrimSpace(sessionID)]
	if session == nil {
		s.whatsappMu.Unlock()
		return nil, errors.New("WhatsApp login session does not exist or has expired")
	}
	if session.Status == "pending" && time.Now().After(session.ExpiresAt) {
		session.Status = "expired"
		session.Message = "The WhatsApp QR expired. Generate a new code and scan it promptly."
		session.bridge.close()
	}
	if session.Status != "pending" || session.finalizing {
		response := s.whatsAppQRResponse(session)
		s.whatsappMu.Unlock()
		return response, nil
	}
	bridge := session.bridge
	account, currentQR := session.Account, session.QRDataURL
	s.whatsappMu.Unlock()

	reply, err := bridge.request(map[string]any{"id": session.ID, "action": "wait", "account": account, "timeoutMs": 3000, "currentQrDataUrl": currentQR})
	s.whatsappMu.Lock()
	defer s.whatsappMu.Unlock()
	// The session can be replaced only through a new browser request; never
	// let a delayed bridge response overwrite that newer session.
	if s.whatsappSessions[session.ID] != session {
		return nil, errors.New("WhatsApp login session was replaced")
	}
	if err != nil || !reply.OK {
		session.Status = "error"
		if err != nil {
			session.Message = "WhatsApp login failed: " + err.Error()
		} else {
			session.Message = "WhatsApp login failed: " + firstNonEmpty(reply.Message, "unknown error")
		}
		session.bridge.close()
		return s.whatsAppQRResponse(session), nil
	}
	if reply.QRDataURL != "" && reply.QRDataURL != session.QRDataURL {
		session.QRDataURL = reply.QRDataURL
		session.Message = "The WhatsApp QR was refreshed. Scan the newest code in WhatsApp > Linked Devices."
	}
	if reply.Connected {
		session.finalizing = true
		session.Message = "WhatsApp scan confirmed. Authorization is retained while waiting for the OpenClaw Gateway, then account setup will continue automatically."
		go s.finalizeWhatsAppQR(session.ID)
	} else if strings.TrimSpace(reply.Message) != "" {
		session.Message = reply.Message
	}
	return s.whatsAppQRResponse(session), nil
}

func (s *Service) finalizeWhatsAppQR(sessionID string) {
	s.whatsappMu.Lock()
	session := s.whatsappSessions[sessionID]
	if session == nil {
		s.whatsappMu.Unlock()
		return
	}
	account := session.Account
	s.whatsappMu.Unlock()

	result := ""
	readinessPending := false
	ctx, cancel := context.WithTimeout(context.Background(), channelBindingVerificationTimeout)
	defer cancel()
	err := s.runDeferredChannelOperation(ctx, "qr-finalize", "whatsapp", func() error {
		if err := s.ensureWhatsAppAccountConfigWithContext(ctx, account); err != nil {
			return err
		}
		return s.activateChannelAccounts(ctx, "whatsapp", []string{account})
	})
	if err != nil {
		if isChannelAccountReadinessPending(err) {
			readinessPending = true
		} else {
			result = "WhatsApp is linked, but its OpenClaw account is not ready: " + err.Error()
		}
	}

	s.whatsappMu.Lock()
	session = s.whatsappSessions[sessionID]
	if session == nil {
		s.whatsappMu.Unlock()
		return
	}
	session.bridge.close()
	session.finalizing = false
	if result != "" {
		session.Status = "error"
		session.Message = result
		s.whatsappMu.Unlock()
		return
	}
	if readinessPending {
		session.Status = "connecting"
		session.Message = "Authorization and configuration are complete. The channel account is connecting. On slower devices or networks this can take longer; success will appear automatically when it is ready."
		s.whatsappMu.Unlock()
		go s.continueWhatsAppAccountReadiness(sessionID, account)
		return
	}
	session.Status = "success"
	session.Message = "WhatsApp is linked and the OpenClaw account connection is ready."
	s.whatsappMu.Unlock()
}

func (s *Service) continueWhatsAppAccountReadiness(sessionID, account string) {
	ctx, cancel := context.WithTimeout(context.Background(), channelBindingFollowupTimeout)
	defer cancel()
	if err := s.waitForChannelAccountsReady(ctx, "whatsapp", []string{account}); err != nil {
		s.whatsappMu.Lock()
		if session := s.whatsappSessions[sessionID]; session != nil && session.Status == "connecting" {
			session.Status = "error"
			session.Message = "WhatsApp authorization and configuration were saved, but the account did not become ready before the timeout. Check the Gateway and channel logs, then retry."
		}
		s.whatsappMu.Unlock()
		return
	}
	s.whatsappMu.Lock()
	defer s.whatsappMu.Unlock()
	if session := s.whatsappSessions[sessionID]; session != nil && session.Status == "connecting" {
		session.Status = "success"
		session.Message = "WhatsApp is linked and the OpenClaw account connection is ready."
	}
}

func (s *Service) ensureWhatsAppAccountConfig(account string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	return s.ensureWhatsAppAccountConfigWithContext(ctx, account)
}

func (s *Service) ensureWhatsAppAccountConfigWithContext(ctx context.Context, account string) error {
	account = firstNonEmpty(strings.TrimSpace(account), "default")
	_, err := s.applyChannelConfigMutation(ctx, "A100 Private AI Assistant WhatsApp account binding", func(root map[string]any) error {
		channels := ensureObject(root, "channels")
		whatsapp := ensureObject(channels, "whatsapp")
		whatsapp["enabled"] = true
		whatsapp["selfChatMode"] = true
		if account != "default" {
			accounts := ensureObject(whatsapp, "accounts")
			ensureObject(accounts, account)["enabled"] = true
		}
		ensureChannelBindingInConfig(root, "whatsapp", account, "main")
		return nil
	})
	return err
}

func (s *Service) startWhatsAppQRBridge() (*whatsAppQRBridge, error) {
	if s.bin == "" || !isExecutable(s.bin) || s.stateDirPath == "" {
		return nil, ErrUnavailable
	}
	root := filepath.Clean(filepath.Join(filepath.Dir(s.bin), ".."))
	// QR login must use the same trusted bundled plugin that the Gateway runs.
	// Loading the state-directory copy would make OpenClaw classify it as an
	// untrusted config plugin and reject its persistent state store.
	pluginRoot := filepath.Join(root, "dist", "extensions", "whatsapp")
	apiPath, err := findWhatsAppQRAPI(root, pluginRoot)
	if err != nil {
		return nil, err
	}
	if err := ensurePluginOpenClawResolution(pluginRoot, root); err != nil {
		return nil, fmt.Errorf("prepare WhatsApp plugin runtime: %w", err)
	}
	bridgePath := filepath.Join(s.stateDirPath, "tmp", "sta100-whatsapp-qr-bridge.mjs")
	if err := writeFileAtomic(bridgePath, whatsAppQRBridgeSource, 0o700); err != nil {
		return nil, err
	}
	stderr := &bytes.Buffer{}
	args := []string{bridgePath}
	if strings.HasSuffix(strings.ToLower(apiPath), ".ts") {
		args = []string{"--import", "tsx", bridgePath}
	}
	command := exec.Command("node", args...)
	command.Dir = root
	command.Env = append(s.commandEnv(), "OPENCLAW_WHATSAPP_LOGIN_API="+"file://"+apiPath)
	stdin, err := command.StdinPipe()
	if err != nil {
		return nil, err
	}
	stdout, err := command.StdoutPipe()
	if err != nil {
		return nil, err
	}
	command.Stderr = stderr
	if err := command.Start(); err != nil {
		return nil, fmt.Errorf("start WhatsApp QR bridge: %w: %s", err, tail(stderr.String(), 500))
	}
	scanner := bufio.NewScanner(stdout)
	scanner.Buffer(make([]byte, 4096), 128*1024)
	return &whatsAppQRBridge{cmd: command, input: stdin, output: scanner}, nil
}

// OpenClaw 2026.06.08 ships the WhatsApp QR API as compiled JavaScript in
// the deployed plugin. Keep the source TypeScript path as a development
// fallback, but resolve the packaged dist entry first so QR login works in
// release installations as well.
func findWhatsAppQRAPI(openClawRoot, pluginRoot string) (string, error) {
	candidates := []string{
		filepath.Join(pluginRoot, "dist", "login-qr-api.js"),
		filepath.Join(pluginRoot, "login-qr-api.ts"),
		filepath.Join(openClawRoot, "dist", "extensions", "whatsapp", "dist", "login-qr-api.js"),
	}
	for _, candidate := range candidates {
		if info, err := os.Stat(candidate); err == nil && !info.IsDir() {
			return candidate, nil
		}
	}
	return "", fmt.Errorf("WhatsApp QR API is unavailable in this OpenClaw installation (expected packaged dist/login-qr-api.js)")
}

func (b *whatsAppQRBridge) request(request map[string]any) (whatsAppQRBridgeReply, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	data, err := json.Marshal(request)
	if err != nil {
		return whatsAppQRBridgeReply{}, err
	}
	if _, err := b.input.Write(append(data, '\n')); err != nil {
		return whatsAppQRBridgeReply{}, err
	}
	if !b.output.Scan() {
		if err := b.output.Err(); err != nil {
			return whatsAppQRBridgeReply{}, err
		}
		return whatsAppQRBridgeReply{}, errors.New("WhatsApp QR bridge stopped unexpectedly")
	}
	var reply whatsAppQRBridgeReply
	if err := json.Unmarshal(b.output.Bytes(), &reply); err != nil {
		return whatsAppQRBridgeReply{}, fmt.Errorf("decode WhatsApp QR bridge response: %w", err)
	}
	return reply, nil
}

func (b *whatsAppQRBridge) close() {
	if b == nil || b.cmd == nil {
		return
	}
	_ = b.input.Close()
	if b.cmd.Process != nil {
		_ = b.cmd.Process.Kill()
	}
	_ = b.cmd.Wait()
	b.cmd = nil
}

func (s *Service) whatsAppQRResponse(session *whatsAppQRSession) map[string]any {
	return map[string]any{
		"status": session.Status, "message": session.Message, "sessionId": session.ID,
		"channel": "whatsapp", "account": session.Account, "qrDataUrl": session.QRDataURL,
		"expiresAt": session.ExpiresAt.Format(time.RFC3339), "interval": 3,
		"finalizing": session.finalizing,
	}
}
