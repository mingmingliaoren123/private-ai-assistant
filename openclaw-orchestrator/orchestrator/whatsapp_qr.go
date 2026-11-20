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
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

const (
	whatsAppQRSessionLifetime     = 8 * time.Minute
	whatsAppQRWaitTimeout         = 3 * time.Second
	whatsAppCredentialSaveTimeout = 15 * time.Second
	// Starting a fresh WhatsApp QR bridge can take longer on resource-limited
	// ARM devices because the plugin and WhatsApp Web protocol must initialize.
	// Keep this separate from the eight-minute user pairing window.
	whatsAppQRBridgeStartTimeout = 60 * time.Second
	whatsAppQRBridgeTimeoutGrace = 30 * time.Second
	whatsAppQRBridgeFramePrefix  = "A100_WHATSAPP_BRIDGE:"
)

//go:embed whatsapp_qr_bridge.mjs
var whatsAppQRBridgeSource []byte

type whatsAppQRSession struct {
	ID, Account, Status, Message, QRDataURL string
	ExpiresAt                               time.Time
	bridge                                  *whatsAppQRBridge
	finalizing                              bool
	pairingConfirmed                        bool
	runtimeCtx                              context.Context
}

type whatsAppQRBridge struct {
	cmd             *exec.Cmd
	input           io.WriteCloser
	output          *bufio.Scanner
	outputCloser    io.Closer
	responseTimeout time.Duration
	mu              sync.Mutex
}

type whatsAppQRBridgeReply struct {
	ID        string `json:"id"`
	OK        bool   `json:"ok"`
	Message   string `json:"message"`
	QRDataURL string `json:"qrDataUrl"`
	Connected bool   `json:"connected"`
}

func (s *Service) StartWhatsAppQR(ctx context.Context, account string, force bool) (map[string]any, error) {
	account = firstNonEmpty(strings.TrimSpace(account), "default")
	if !agentIDPattern.MatchString(account) {
		return nil, errors.New("invalid WhatsApp account id")
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	s.whatsappStartMu.Lock()
	defer s.whatsappStartMu.Unlock()

	var replaced []*whatsAppQRBridge
	s.whatsappMu.Lock()
	for id, existing := range s.whatsappSessions {
		if existing == nil {
			delete(s.whatsappSessions, id)
			continue
		}
		if whatsAppSessionTerminal(existing) && time.Now().After(existing.ExpiresAt) {
			delete(s.whatsappSessions, id)
			continue
		}
		if existing.Status == "pending" && !existing.finalizing && time.Now().After(existing.ExpiresAt) {
			existing.Status = "expired"
			existing.Message = "The WhatsApp QR expired. Generate a new code and scan it promptly."
			replaced = append(replaced, existing.bridge)
		}
	}
	for _, existing := range s.whatsappSessions {
		if !whatsAppSessionActive(existing) {
			continue
		}
		if existing.Account == account && !force {
			response := s.whatsAppQRResponse(existing)
			s.whatsappMu.Unlock()
			closeWhatsAppQRBridges(replaced)
			return response, nil
		}
		if !force {
			s.whatsappMu.Unlock()
			closeWhatsAppQRBridges(replaced)
			return nil, errors.New("another WhatsApp binding session is already in progress; finish or close it before starting another account")
		}
		if existing.Status != "pending" || existing.finalizing {
			s.whatsappMu.Unlock()
			closeWhatsAppQRBridges(replaced)
			return nil, errors.New("a WhatsApp binding is already being finalized; wait for it to finish before rebinding an account")
		}
		existing.Status = "replaced"
		existing.Message = "This WhatsApp login was replaced by a newer binding session."
		replaced = append(replaced, existing.bridge)
	}
	s.whatsappMu.Unlock()
	closeWhatsAppQRBridges(replaced)

	if force {
		if err := s.prepareWhatsAppRelink(ctx, account); err != nil {
			return nil, err
		}
	}
	id, err := randomSessionID()
	if err != nil {
		return nil, err
	}

	bridge, err := s.startWhatsAppQRBridge()
	if err != nil {
		return nil, err
	}
	reply, err := bridge.request(map[string]any{
		"id": id, "action": "start", "account": account,
		"timeoutMs": int(whatsAppQRBridgeStartTimeout.Milliseconds()), "force": force,
	})
	if err != nil {
		bridge.close()
		return nil, err
	}
	return s.handleWhatsAppQRStartReply(id, account, bridge, reply)
}

func whatsAppSessionActive(session *whatsAppQRSession) bool {
	if session == nil {
		return false
	}
	return session.Status == "pending" || session.Status == "connecting" || session.Status == "finalizing" || session.finalizing
}

func whatsAppSessionTerminal(session *whatsAppQRSession) bool {
	return session != nil && !whatsAppSessionActive(session)
}

func closeWhatsAppQRBridges(bridges []*whatsAppQRBridge) {
	for _, bridge := range bridges {
		bridge.close()
	}
}

func (s *Service) CancelWhatsAppQR(sessionID string) (map[string]any, error) {
	sessionID = strings.TrimSpace(sessionID)
	if sessionID == "" {
		return nil, errors.New("WhatsApp login session id is required")
	}

	// Serialize cancellation with session creation so a close/reopen sequence
	// cannot cancel a newly-created bridge for the same account.
	s.whatsappStartMu.Lock()
	defer s.whatsappStartMu.Unlock()

	s.whatsappMu.Lock()
	session := s.whatsappSessions[sessionID]
	if session == nil {
		s.whatsappMu.Unlock()
		return nil, errors.New("WhatsApp login session does not exist or has expired")
	}
	if session.Status != "pending" || session.finalizing {
		response := s.whatsAppQRResponse(session)
		s.whatsappMu.Unlock()
		return response, nil
	}
	session.Status = "cancelled"
	session.Message = "The WhatsApp binding session was closed before the QR code was scanned."
	bridge := session.bridge
	response := s.whatsAppQRResponse(session)
	s.whatsappMu.Unlock()
	bridge.close()
	return response, nil
}

func (s *Service) prepareWhatsAppRelink(ctx context.Context, account string) error {
	if !s.whatsAppCredentialsPersisted(account) {
		return errors.New("WhatsApp account is not linked; start a new account binding instead")
	}
	logoutCtx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	cleared, err := s.logoutWhatsAppAccount(logoutCtx, account)
	if err != nil {
		return fmt.Errorf("WhatsApp relink could not log out the existing account: %w", err)
	}
	if !cleared {
		return errors.New("WhatsApp relink could not clear the existing account credentials")
	}
	return nil
}

func (s *Service) logoutWhatsAppAccount(ctx context.Context, account string) (bool, error) {
	if s.whatsappLogout != nil {
		return s.whatsappLogout(ctx, account)
	}
	raw, err := s.gatewayCall(ctx, "channels.logout", map[string]any{
		"channel": "whatsapp", "accountId": account,
	})
	if err != nil {
		return false, err
	}
	var result struct {
		Cleared   bool `json:"cleared"`
		LoggedOut bool `json:"loggedOut"`
	}
	if err := json.Unmarshal(raw, &result); err != nil {
		return false, fmt.Errorf("decode OpenClaw WhatsApp logout response: %w", err)
	}
	return result.Cleared || result.LoggedOut, nil
}

func (s *Service) handleWhatsAppQRStartReply(id, account string, bridge *whatsAppQRBridge, reply whatsAppQRBridgeReply) (map[string]any, error) {
	if whatsAppAlreadyLinked(reply.Message) {
		bridge.close()
		session := &whatsAppQRSession{
			ID: id, Account: account, Status: "success",
			Message:   "WhatsApp is already linked and the existing connection is retained.",
			ExpiresAt: time.Now().Add(whatsAppQRSessionLifetime), runtimeCtx: s.runtimeContext(),
		}
		s.whatsappMu.Lock()
		s.whatsappSessions[id] = session
		response := s.whatsAppQRResponse(session)
		s.whatsappMu.Unlock()
		return response, nil
	}
	if !reply.OK || (!reply.Connected && reply.QRDataURL == "") {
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
		QRDataURL: reply.QRDataURL, ExpiresAt: time.Now().Add(whatsAppQRSessionLifetime), bridge: bridge, runtimeCtx: s.runtimeContext(),
	}
	if reply.Connected {
		session.finalizing = true
		session.Message = "WhatsApp authorization is present. Account setup will continue automatically."
	}
	s.whatsappMu.Lock()
	s.whatsappSessions[id] = session
	response := s.whatsAppQRResponse(session)
	s.whatsappMu.Unlock()
	if session.finalizing {
		bridge.close()
		go s.finalizeWhatsAppQR(id)
	} else {
		go s.monitorWhatsAppQR(id)
	}
	return response, nil
}

func (s *Service) PollWhatsAppQR(sessionID string) (map[string]any, error) {
	s.whatsappMu.Lock()
	session := s.whatsappSessions[strings.TrimSpace(sessionID)]
	if session == nil {
		s.whatsappMu.Unlock()
		return nil, errors.New("WhatsApp login session does not exist or has expired")
	}
	var expiredBridge *whatsAppQRBridge
	if session.Status == "pending" && !session.finalizing && time.Now().After(session.ExpiresAt) {
		session.Status = "expired"
		session.Message = "The WhatsApp QR expired. Generate a new code and scan it promptly."
		expiredBridge = session.bridge
	}
	response := s.whatsAppQRResponse(session)
	s.whatsappMu.Unlock()
	if expiredBridge != nil {
		expiredBridge.close()
	}
	return response, nil
}

// monitorWhatsAppQR owns the blocking OpenClaw login wait. Browser polling is
// deliberately read-only so closing the modal cannot abandon a completed scan
// before credentials, routing, and the channel account are finalized.
func (s *Service) monitorWhatsAppQR(sessionID string) {
	for {
		s.whatsappMu.Lock()
		session := s.whatsappSessions[sessionID]
		if session == nil || session.Status != "pending" || session.finalizing {
			s.whatsappMu.Unlock()
			return
		}
		if time.Now().After(session.ExpiresAt) {
			session.Status = "expired"
			session.Message = "The WhatsApp QR expired. Generate a new code and scan it promptly."
			bridge := session.bridge
			s.whatsappMu.Unlock()
			bridge.close()
			return
		}
		bridge, account, currentQR := session.bridge, session.Account, session.QRDataURL
		s.whatsappMu.Unlock()

		reply, err := bridge.request(map[string]any{
			"id": sessionID, "action": "wait", "account": account,
			"timeoutMs": int(whatsAppQRWaitTimeout.Milliseconds()), "currentQrDataUrl": currentQR,
		})

		credentialsReady := s.whatsAppCredentialIdentity(account) != ""
		closeBridge, finalize := false, false
		s.whatsappMu.Lock()
		session = s.whatsappSessions[sessionID]
		if session == nil || session.Status != "pending" || session.finalizing || session.bridge != bridge {
			s.whatsappMu.Unlock()
			return
		}
		switch {
		case err != nil || !reply.OK:
			session.Status = "error"
			if err != nil {
				session.Message = "WhatsApp login failed: " + err.Error()
			} else {
				session.Message = "WhatsApp login failed: " + firstNonEmpty(reply.Message, "unknown error")
			}
			closeBridge = true
		case whatsAppLoginExpired(reply.Message):
			session.Status = "expired"
			session.Message = "The WhatsApp QR expired. Generate a new code and scan it promptly."
			closeBridge = true
		case whatsAppLoginFailed(reply.Message):
			session.Status = "error"
			session.Message = firstNonEmpty(strings.TrimSpace(reply.Message), "WhatsApp login ended without a connection.")
			closeBridge = true
		case reply.Connected:
			session.finalizing = true
			session.Message = "WhatsApp scan confirmed. Authorization is retained while waiting for the OpenClaw Gateway, then account setup will continue automatically."
			finalize = true
		case credentialsReady:
			session.pairingConfirmed = true
			session.QRDataURL = ""
			session.Message = "WhatsApp pairing was confirmed on the phone. Credentials are being saved and the account connection will continue automatically; do not scan again."
		default:
			if reply.QRDataURL != "" && reply.QRDataURL != session.QRDataURL {
				session.QRDataURL = reply.QRDataURL
				session.Message = "The WhatsApp QR was refreshed. Scan the newest code in WhatsApp > Linked Devices."
			} else if strings.TrimSpace(reply.Message) != "" {
				session.Message = reply.Message
			}
		}
		s.whatsappMu.Unlock()

		if closeBridge {
			bridge.close()
			return
		}
		if finalize {
			bridge.close()
			go s.finalizeWhatsAppQR(sessionID)
			return
		}
	}
}

func whatsAppLoginExpired(message string) bool {
	message = strings.ToLower(strings.TrimSpace(message))
	return strings.Contains(message, "no active whatsapp login") ||
		(strings.Contains(message, "qr") && strings.Contains(message, "expired")) ||
		strings.Contains(message, "qr is no longer active")
}

func whatsAppLoginFailed(message string) bool {
	message = strings.ToLower(strings.TrimSpace(message))
	return strings.Contains(message, "whatsapp login failed") ||
		strings.Contains(message, "login ended without a connection") ||
		strings.Contains(message, "session is logged out")
}

func whatsAppAlreadyLinked(message string) bool {
	message = strings.ToLower(strings.TrimSpace(message))
	return strings.Contains(message, "whatsapp is already linked")
}

func (s *Service) finalizeWhatsAppQR(sessionID string) {
	s.whatsappMu.Lock()
	session := s.whatsappSessions[sessionID]
	if session == nil {
		s.whatsappMu.Unlock()
		return
	}
	account := session.Account
	parent := sessionRuntimeContext(session.runtimeCtx)
	s.whatsappMu.Unlock()

	result := ""
	readinessPending := false
	ctx, cancel := context.WithTimeout(parent, channelBindingVerificationTimeout)
	defer cancel()
	err := s.waitForWhatsAppCredentials(ctx, account)
	if err == nil {
		if existingAccount, duplicate := s.duplicateWhatsAppCredentialIdentity(account); duplicate {
			if cleanupErr := s.removeManagedWhatsAppCredentials(account); cleanupErr != nil {
				err = fmt.Errorf("WhatsApp account is already linked as %s, and the duplicate credentials could not be cleared: %w", existingAccount, cleanupErr)
			} else {
				err = fmt.Errorf("WhatsApp account is already linked as %s; use rebind existing account instead of adding it again", existingAccount)
			}
		}
	}
	if err == nil {
		err = s.runDeferredChannelOperation(ctx, "qr-finalize", "whatsapp", func() error {
			if err := s.ensureWhatsAppAccountConfigWithContext(ctx, account); err != nil {
				return err
			}
			return s.activateChannelAccounts(ctx, "whatsapp", []string{account})
		})
	}
	if err != nil {
		// A successful WhatsApp scan can race the Gateway cold start. The
		// deferred operation wraps that transient state as ErrGatewayStarting;
		// keep the session in a reconnecting state instead of reporting a
		// failed binding after the phone has already confirmed the link.
		if isWhatsAppReadinessPending(err) {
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

func isWhatsAppReadinessPending(err error) bool {
	return isChannelAccountReadinessPending(err) || errors.Is(err, ErrGatewayStarting) || errors.Is(err, ErrGatewayRestarting)
}

func (s *Service) waitForWhatsAppCredentials(ctx context.Context, account string) error {
	deadline := time.NewTimer(whatsAppCredentialSaveTimeout)
	defer deadline.Stop()
	ticker := time.NewTicker(200 * time.Millisecond)
	defer ticker.Stop()
	for {
		if s.whatsAppCredentialsPersisted(account) {
			return nil
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-deadline.C:
			return errors.New("WhatsApp reported a linked account, but its credentials were not saved")
		case <-ticker.C:
		}
	}
}

func (s *Service) whatsAppCredentialsPersisted(account string) bool {
	account = firstNonEmpty(strings.TrimSpace(account), "default")
	credentialsRoot := filepath.Join(s.stateDirPath, "credentials")
	candidates := []string{filepath.Join(credentialsRoot, "whatsapp", account, "creds.json")}
	if account == "default" {
		candidates = append(candidates, filepath.Join(credentialsRoot, "creds.json"))
	}
	for _, candidate := range candidates {
		raw, err := os.ReadFile(candidate)
		if err != nil || len(bytes.TrimSpace(raw)) == 0 {
			continue
		}
		var credentials map[string]any
		if json.Unmarshal(raw, &credentials) == nil && len(credentials) > 0 {
			return true
		}
	}
	return false
}

func (s *Service) whatsAppCredentialIdentity(account string) string {
	account = firstNonEmpty(strings.TrimSpace(account), "default")
	credentialsRoot := filepath.Join(s.stateDirPath, "credentials")
	candidates := []string{filepath.Join(credentialsRoot, "whatsapp", account, "creds.json")}
	if account == "default" {
		candidates = append(candidates, filepath.Join(credentialsRoot, "creds.json"))
	}
	for _, candidate := range candidates {
		raw, err := os.ReadFile(candidate)
		if err != nil {
			continue
		}
		var credentials struct {
			Me struct {
				ID  string `json:"id"`
				LID string `json:"lid"`
			} `json:"me"`
		}
		if json.Unmarshal(raw, &credentials) != nil {
			continue
		}
		if identity := canonicalWhatsAppIdentity(firstNonEmpty(credentials.Me.ID, credentials.Me.LID)); identity != "" {
			return identity
		}
	}
	return ""
}

func canonicalWhatsAppIdentity(value string) string {
	value = strings.ToLower(strings.TrimSpace(value))
	if value == "" {
		return ""
	}
	local := strings.SplitN(value, "@", 2)[0]
	local = strings.SplitN(local, ":", 2)[0]
	return strings.TrimPrefix(local, "+")
}

func (s *Service) duplicateWhatsAppCredentialIdentity(account string) (string, bool) {
	identity := s.whatsAppCredentialIdentity(account)
	if identity == "" {
		return "", false
	}
	for _, candidate := range s.whatsAppCredentialAccountIDs() {
		if candidate == account {
			continue
		}
		if s.whatsAppCredentialIdentity(candidate) == identity {
			return candidate, true
		}
	}
	return "", false
}

func (s *Service) removeManagedWhatsAppCredentials(account string) error {
	account = firstNonEmpty(strings.TrimSpace(account), "default")
	if !agentIDPattern.MatchString(account) || s.stateDirPath == "" {
		return errors.New("invalid WhatsApp credential account")
	}
	return os.RemoveAll(filepath.Join(s.stateDirPath, "credentials", "whatsapp", account))
}

func (s *Service) whatsAppCredentialAccountIDs() []string {
	if s.stateDirPath == "" {
		return nil
	}
	ids := make([]string, 0, 2)
	if s.whatsAppCredentialsPersisted("default") {
		ids = append(ids, "default")
	}
	root := filepath.Join(s.stateDirPath, "credentials", "whatsapp")
	entries, err := os.ReadDir(root)
	if err != nil {
		return ids
	}
	for _, entry := range entries {
		id := strings.TrimSpace(entry.Name())
		if !entry.IsDir() || id == "default" || !agentIDPattern.MatchString(id) {
			continue
		}
		if s.whatsAppCredentialsPersisted(id) {
			ids = append(ids, id)
		}
	}
	sort.Strings(ids)
	return ids
}

func (s *Service) continueWhatsAppAccountReadiness(sessionID, account string) {
	s.whatsappMu.Lock()
	session := s.whatsappSessions[sessionID]
	if session == nil {
		s.whatsappMu.Unlock()
		return
	}
	parent := sessionRuntimeContext(session.runtimeCtx)
	s.whatsappMu.Unlock()
	ctx, cancel := context.WithTimeout(parent, channelBindingFollowupTimeout)
	defer cancel()
	err := s.runDeferredChannelOperation(ctx, "qr-recover", "whatsapp", func() error {
		if err := s.ensureWhatsAppAccountConfigWithContext(ctx, account); err != nil {
			return err
		}
		return s.activateChannelAccounts(ctx, "whatsapp", []string{account})
	})
	if err == nil {
		err = s.waitForChannelAccountsReady(ctx, "whatsapp", []string{account})
	}
	if err != nil {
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
	return &whatsAppQRBridge{
		cmd: command, input: stdin, output: scanner, outputCloser: stdout,
	}, nil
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
	if b.input == nil || b.output == nil {
		return whatsAppQRBridgeReply{}, errors.New("WhatsApp QR bridge is closed")
	}
	data, err := json.Marshal(request)
	if err != nil {
		return whatsAppQRBridgeReply{}, err
	}
	if _, err := b.input.Write(append(data, '\n')); err != nil {
		return whatsAppQRBridgeReply{}, err
	}
	expectedID, _ := request["id"].(string)
	timeout := b.responseTimeout
	if timeout <= 0 {
		timeout = whatsAppQRBridgeRequestTimeout(request)
	}
	deadline := time.Now().Add(timeout)
	for {
		line, err := b.scanLine(time.Until(deadline))
		if err != nil {
			return whatsAppQRBridgeReply{}, err
		}
		frameOffset := bytes.Index(line, []byte(whatsAppQRBridgeFramePrefix))
		if frameOffset < 0 {
			logWhatsAppQRBridgeDiagnostic(line)
			continue
		}
		if frameOffset > 0 {
			logWhatsAppQRBridgeDiagnostic(line[:frameOffset])
		}
		payload := line[frameOffset+len(whatsAppQRBridgeFramePrefix):]
		var reply whatsAppQRBridgeReply
		if err := json.Unmarshal(payload, &reply); err != nil {
			return whatsAppQRBridgeReply{}, fmt.Errorf("decode framed WhatsApp QR bridge response: %w", err)
		}
		if expectedID != "" && reply.ID != expectedID {
			log.Printf("WhatsApp QR bridge ignored response for a different request id")
			continue
		}
		return reply, nil
	}
}

type whatsAppQRBridgeScanResult struct {
	line []byte
	err  error
}

func (b *whatsAppQRBridge) scanLine(timeout time.Duration) ([]byte, error) {
	if timeout <= 0 {
		b.closeLocked()
		return nil, errors.New("WhatsApp QR bridge response timed out")
	}
	result := make(chan whatsAppQRBridgeScanResult, 1)
	go func() {
		if b.output.Scan() {
			result <- whatsAppQRBridgeScanResult{line: bytes.Clone(b.output.Bytes())}
			return
		}
		if err := b.output.Err(); err != nil {
			result <- whatsAppQRBridgeScanResult{err: err}
			return
		}
		result <- whatsAppQRBridgeScanResult{err: errors.New("WhatsApp QR bridge stopped unexpectedly")}
	}()
	timer := time.NewTimer(timeout)
	defer timer.Stop()
	select {
	case scan := <-result:
		return scan.line, scan.err
	case <-timer.C:
		b.closeLocked()
		return nil, errors.New("WhatsApp QR bridge response timed out")
	}
}

func whatsAppQRBridgeRequestTimeout(request map[string]any) time.Duration {
	timeout := whatsAppQRBridgeStartTimeout
	switch value := request["timeoutMs"].(type) {
	case int:
		if value > 0 {
			timeout = time.Duration(value) * time.Millisecond
		}
	case int64:
		if value > 0 {
			timeout = time.Duration(value) * time.Millisecond
		}
	case float64:
		if value > 0 {
			timeout = time.Duration(value * float64(time.Millisecond))
		}
	}
	return timeout + whatsAppQRBridgeTimeoutGrace
}

func logWhatsAppQRBridgeDiagnostic(line []byte) {
	trimmed := strings.TrimSpace(string(line))
	lower := strings.ToLower(trimmed)
	kind := "suppressed"
	switch {
	case strings.Contains(lower, "whatsapp web connected"):
		kind = "connected-status"
	case strings.Contains(lower, "open the whatsapp app"):
		kind = "scan-instruction"
	case strings.Contains(lower, "warning"):
		kind = "warning"
	}
	first := ""
	if len(trimmed) > 0 {
		first = string([]rune(trimmed)[0])
	}
	log.Printf("WhatsApp QR bridge ignored non-protocol stdout (kind=%s bytes=%d first=%q)", kind, len(line), first)
}

func (b *whatsAppQRBridge) close() {
	if b == nil {
		return
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	b.closeLocked()
}

func (b *whatsAppQRBridge) closeLocked() {
	if b.input != nil {
		_ = b.input.Close()
		b.input = nil
	}
	if b.outputCloser != nil {
		_ = b.outputCloser.Close()
		b.outputCloser = nil
	}
	if b.cmd != nil {
		if b.cmd.Process != nil {
			_ = b.cmd.Process.Kill()
		}
		_ = b.cmd.Wait()
		b.cmd = nil
	}
}

func (s *Service) whatsAppQRResponse(session *whatsAppQRSession) map[string]any {
	return map[string]any{
		"status": session.Status, "message": session.Message, "sessionId": session.ID,
		"channel": "whatsapp", "account": session.Account, "qrDataUrl": session.QRDataURL,
		"expiresAt": session.ExpiresAt.Format(time.RFC3339), "interval": 1,
		"finalizing":       session.finalizing,
		"pairingConfirmed": session.pairingConfirmed,
	}
}
