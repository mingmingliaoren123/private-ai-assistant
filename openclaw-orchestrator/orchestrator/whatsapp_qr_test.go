package orchestrator

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestPollWhatsAppQRIsReadOnlyWhilePending(t *testing.T) {
	service := New(Config{})
	service.whatsappSessions["pending"] = &whatsAppQRSession{
		ID: "pending", Account: "default", Status: "pending",
		Message: "waiting", ExpiresAt: time.Now().Add(time.Minute),
	}

	response, err := service.PollWhatsAppQR("pending")
	if err != nil {
		t.Fatal(err)
	}
	if response["status"] != "pending" || response["message"] != "waiting" {
		t.Fatalf("unexpected pending response: %#v", response)
	}
	if response["interval"] != 1 {
		t.Fatalf("WhatsApp UI poll interval = %v, want 1", response["interval"])
	}
}

func TestWhatsAppQRBridgeStartTimeoutBudget(t *testing.T) {
	if whatsAppQRBridgeStartTimeout != 60*time.Second {
		t.Fatalf("WhatsApp QR bridge start timeout = %s, want 60s", whatsAppQRBridgeStartTimeout)
	}
	if whatsAppQRBridgeTimeoutGrace != 30*time.Second {
		t.Fatalf("WhatsApp QR bridge response grace = %s, want 30s", whatsAppQRBridgeTimeoutGrace)
	}
	if got := whatsAppQRBridgeRequestTimeout(map[string]any{}); got != 90*time.Second {
		t.Fatalf("default WhatsApp QR bridge request timeout = %s, want 90s", got)
	}
	if got := whatsAppQRBridgeRequestTimeout(map[string]any{"timeoutMs": 60000}); got != 90*time.Second {
		t.Fatalf("configured WhatsApp QR bridge request timeout = %s, want 90s", got)
	}
}

func TestMonitorWhatsAppQRExpiresWithoutBrowserPolling(t *testing.T) {
	service := New(Config{})
	requestReader, requestWriter := io.Pipe()
	replyReader, replyWriter := io.Pipe()
	bridge := &whatsAppQRBridge{input: requestWriter, output: bufio.NewScanner(replyReader)}
	service.whatsappSessions["background"] = &whatsAppQRSession{
		ID: "background", Account: "default", Status: "pending", Message: "waiting",
		QRDataURL: "data:image/png;base64,test", ExpiresAt: time.Now().Add(time.Minute), bridge: bridge,
	}

	requestResult := make(chan error, 1)
	go func() {
		scanner := bufio.NewScanner(requestReader)
		if !scanner.Scan() {
			requestResult <- scanner.Err()
			return
		}
		var request map[string]any
		if err := json.Unmarshal(scanner.Bytes(), &request); err != nil {
			requestResult <- err
			return
		}
		if request["action"] != "wait" {
			requestResult <- fmt.Errorf("unexpected WhatsApp bridge action: %v", request["action"])
			return
		}
		_, err := io.WriteString(replyWriter, whatsAppQRBridgeFramePrefix+"{\"id\":\"background\",\"ok\":true,\"message\":\"The login QR expired. Ask me to generate a new one.\"}\n")
		requestResult <- err
	}()

	go service.monitorWhatsAppQR("background")
	select {
	case err := <-requestResult:
		if err != nil {
			t.Fatal(err)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("background monitor did not query the WhatsApp bridge")
	}

	deadline := time.Now().Add(2 * time.Second)
	for {
		response, err := service.PollWhatsAppQR("background")
		if err != nil {
			t.Fatal(err)
		}
		if response["status"] == "expired" {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("background monitor left session in state %v", response["status"])
		}
		time.Sleep(10 * time.Millisecond)
	}
	_ = requestReader.Close()
	_ = replyWriter.Close()
	_ = replyReader.Close()
}

func TestWhatsAppQRBridgeIgnoresUnframedOutputAndWrongResponseID(t *testing.T) {
	requestReader, requestWriter := io.Pipe()
	replyReader, replyWriter := io.Pipe()
	bridge := &whatsAppQRBridge{
		input: requestWriter, output: bufio.NewScanner(replyReader), outputCloser: replyReader,
		responseTimeout: time.Second,
	}
	defer bridge.close()
	defer requestReader.Close()
	defer replyWriter.Close()

	go func() {
		scanner := bufio.NewScanner(requestReader)
		if !scanner.Scan() {
			return
		}
		_, _ = io.WriteString(replyWriter, "WhatsApp Web connected.\n")
		_, _ = io.WriteString(replyWriter, whatsAppQRBridgeFramePrefix+`{"id":"stale","ok":true}`+"\n")
		_, _ = io.WriteString(replyWriter, "WhatsApp status without a trailing newline "+whatsAppQRBridgeFramePrefix+`{"id":"current","ok":true,"connected":true}`+"\n")
	}()

	reply, err := bridge.request(map[string]any{"id": "current", "timeoutMs": 100})
	if err != nil {
		t.Fatal(err)
	}
	if reply.ID != "current" || !reply.OK || !reply.Connected {
		t.Fatalf("unexpected bridge reply: %#v", reply)
	}
}

func TestWhatsAppQRBridgeRejectsOversizedOutput(t *testing.T) {
	requestReader, requestWriter := io.Pipe()
	replyReader, replyWriter := io.Pipe()
	scanner := bufio.NewScanner(replyReader)
	scanner.Buffer(make([]byte, 4096), 128*1024)
	bridge := &whatsAppQRBridge{
		input: requestWriter, output: scanner, outputCloser: replyReader,
		responseTimeout: time.Second,
	}
	defer bridge.close()
	defer requestReader.Close()
	defer replyWriter.Close()

	go func() {
		requestScanner := bufio.NewScanner(requestReader)
		if requestScanner.Scan() {
			_, _ = io.WriteString(replyWriter, strings.Repeat("W", 128*1024+1)+"\n")
		}
	}()

	if _, err := bridge.request(map[string]any{"id": "oversized"}); err == nil {
		t.Fatal("oversized bridge output was accepted")
	}
}

func TestWhatsAppQRBridgeRejectsMalformedFramedResponse(t *testing.T) {
	requestReader, requestWriter := io.Pipe()
	replyReader, replyWriter := io.Pipe()
	bridge := &whatsAppQRBridge{
		input: requestWriter, output: bufio.NewScanner(replyReader), outputCloser: replyReader,
		responseTimeout: time.Second,
	}
	defer bridge.close()
	defer requestReader.Close()
	defer replyWriter.Close()

	go func() {
		scanner := bufio.NewScanner(requestReader)
		if scanner.Scan() {
			_, _ = io.WriteString(replyWriter, whatsAppQRBridgeFramePrefix+"not-json\n")
		}
	}()

	if _, err := bridge.request(map[string]any{"id": "malformed"}); err == nil {
		t.Fatal("malformed framed response was accepted")
	}
}

func TestWhatsAppQRBridgeTimesOutWithoutFramedResponse(t *testing.T) {
	requestReader, requestWriter := io.Pipe()
	replyReader, replyWriter := io.Pipe()
	bridge := &whatsAppQRBridge{
		input: requestWriter, output: bufio.NewScanner(replyReader), outputCloser: replyReader,
		responseTimeout: 50 * time.Millisecond,
	}
	defer bridge.close()
	defer requestReader.Close()
	defer replyWriter.Close()

	go func() {
		scanner := bufio.NewScanner(requestReader)
		if scanner.Scan() {
			_, _ = io.WriteString(replyWriter, "WhatsApp diagnostic without a bridge frame\n")
		}
	}()

	started := time.Now()
	if _, err := bridge.request(map[string]any{"id": "timeout"}); err == nil {
		t.Fatal("missing framed response did not time out")
	}
	if elapsed := time.Since(started); elapsed > time.Second {
		t.Fatalf("bridge timeout took too long: %s", elapsed)
	}
}

func TestWhatsAppLoginTerminalMessages(t *testing.T) {
	expired := []string{
		"No active WhatsApp login in progress.",
		"The login QR expired. Ask me to generate a new one.",
		"WhatsApp QR is no longer active.",
	}
	for _, message := range expired {
		if !whatsAppLoginExpired(message) {
			t.Fatalf("message was not classified as expired: %q", message)
		}
	}
	failed := []string{
		"WhatsApp login failed: network timeout",
		"Login ended without a connection.",
		"WhatsApp reported the session is logged out. Cleared cached web session; please scan a new QR.",
	}
	for _, message := range failed {
		if !whatsAppLoginFailed(message) {
			t.Fatalf("message was not classified as failed: %q", message)
		}
	}
	if whatsAppLoginExpired("Still waiting for the QR scan.") || whatsAppLoginFailed("Still waiting for the QR scan.") {
		t.Fatal("pending WhatsApp message was classified as terminal")
	}
}

func TestWhatsAppAlreadyLinkedMessage(t *testing.T) {
	message := `WhatsApp is already linked (+8619168782996). Say "relink" if you want a fresh QR.`
	if !whatsAppAlreadyLinked(message) {
		t.Fatalf("already-linked response was not recognized: %q", message)
	}
	for _, other := range []string{
		"WhatsApp did not return a scannable QR code.",
		"WhatsApp login failed: network timeout",
		"Still waiting for the QR scan.",
	} {
		if whatsAppAlreadyLinked(other) {
			t.Fatalf("unrelated response was classified as already linked: %q", other)
		}
	}
}

func TestWhatsAppReadinessTreatsGatewayStartupAsPending(t *testing.T) {
	if !isWhatsAppReadinessPending(fmt.Errorf("%w: context deadline exceeded", ErrGatewayStarting)) {
		t.Fatal("Gateway startup timeout must remain a pending WhatsApp connection")
	}
	if !isWhatsAppReadinessPending(fmt.Errorf("%w: context deadline exceeded", ErrGatewayRestarting)) {
		t.Fatal("Gateway restart timeout must remain a pending WhatsApp connection")
	}
	if isWhatsAppReadinessPending(errors.New("invalid WhatsApp credentials")) {
		t.Fatal("credential errors must remain terminal")
	}
}

func TestStartWhatsAppQRRejectsConcurrentDifferentAccountSession(t *testing.T) {
	service := New(Config{})
	service.whatsappSessions["existing"] = &whatsAppQRSession{
		ID: "existing", Account: "whatsapp-2", Status: "pending", ExpiresAt: time.Now().Add(time.Minute),
	}
	if _, err := service.StartWhatsAppQR(context.Background(), "whatsapp-3", false); err == nil || !strings.Contains(err.Error(), "another WhatsApp binding session") {
		t.Fatalf("concurrent WhatsApp binding was not rejected: %v", err)
	}
}

func TestStartWhatsAppQRReusesActiveSessionForSameAccount(t *testing.T) {
	service := New(Config{})
	service.whatsappSessions["existing"] = &whatsAppQRSession{
		ID: "existing", Account: "whatsapp-2", Status: "pending", Message: "waiting",
		QRDataURL: "data:image/png;base64,current", ExpiresAt: time.Now().Add(time.Minute),
	}

	response, err := service.StartWhatsAppQR(context.Background(), "whatsapp-2", false)
	if err != nil {
		t.Fatal(err)
	}
	if response["sessionId"] != "existing" || response["qrDataUrl"] != "data:image/png;base64,current" {
		t.Fatalf("same-account start did not reuse the active session: %#v", response)
	}
	if len(service.whatsappSessions) != 1 {
		t.Fatalf("same-account start created another session: %#v", service.whatsappSessions)
	}
}

func TestCancelWhatsAppQRClosesOnlyPendingSession(t *testing.T) {
	service := New(Config{})
	_, writer := io.Pipe()
	bridge := &whatsAppQRBridge{input: writer}
	service.whatsappSessions["pending"] = &whatsAppQRSession{
		ID: "pending", Account: "whatsapp-2", Status: "pending",
		ExpiresAt: time.Now().Add(time.Minute), bridge: bridge,
	}

	response, err := service.CancelWhatsAppQR("pending")
	if err != nil {
		t.Fatal(err)
	}
	if response["status"] != "cancelled" || bridge.input != nil {
		t.Fatalf("pending session was not cancelled cleanly: response=%#v bridge=%#v", response, bridge)
	}

	service.whatsappSessions["connecting"] = &whatsAppQRSession{
		ID: "connecting", Account: "whatsapp-3", Status: "connecting",
		ExpiresAt: time.Now().Add(time.Minute),
	}
	response, err = service.CancelWhatsAppQR("connecting")
	if err != nil {
		t.Fatal(err)
	}
	if response["status"] != "connecting" || service.whatsappSessions["connecting"].Status != "connecting" {
		t.Fatalf("connecting session must not be cancelled: %#v", response)
	}
}

func TestStartWhatsAppQRForceRebindReplacesPendingSessionBeforeLogout(t *testing.T) {
	stateDir := t.TempDir()
	authDir := filepath.Join(stateDir, "credentials", "whatsapp", "sales")
	if err := os.MkdirAll(authDir, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(authDir, "creds.json"), []byte(`{"me":{"id":"10002@s.whatsapp.net"}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	service := New(Config{StateDir: stateDir})
	_, writer := io.Pipe()
	bridge := &whatsAppQRBridge{input: writer}
	service.whatsappSessions["new-account"] = &whatsAppQRSession{
		ID: "new-account", Account: "whatsapp-3", Status: "pending",
		ExpiresAt: time.Now().Add(time.Minute), bridge: bridge,
	}
	logoutCalled := false
	service.whatsappLogout = func(_ context.Context, account string) (bool, error) {
		logoutCalled = true
		if account != "sales" {
			t.Fatalf("logout account = %q, want sales", account)
		}
		if service.whatsappSessions["new-account"].Status != "replaced" || bridge.input != nil {
			t.Fatal("pending session was not closed before target-account logout")
		}
		return true, nil
	}

	if _, err := service.StartWhatsAppQR(context.Background(), "sales", true); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("force rebind error = %v, want unavailable bridge after logout", err)
	}
	if !logoutCalled {
		t.Fatal("force rebind did not log out the selected account")
	}
}

func TestStartWhatsAppQRDoesNotInterruptFinalizingSession(t *testing.T) {
	service := New(Config{})
	service.whatsappSessions["finalizing"] = &whatsAppQRSession{
		ID: "finalizing", Account: "whatsapp-3", Status: "pending", finalizing: true,
		ExpiresAt: time.Now().Add(time.Minute),
	}
	service.whatsappLogout = func(context.Context, string) (bool, error) {
		t.Fatal("logout must not run while another WhatsApp session is finalizing")
		return false, nil
	}

	_, err := service.StartWhatsAppQR(context.Background(), "sales", true)
	if err == nil || !strings.Contains(err.Error(), "already being finalized") {
		t.Fatalf("finalizing WhatsApp session was not protected: %v", err)
	}
	if service.whatsappSessions["finalizing"].Status != "pending" || !service.whatsappSessions["finalizing"].finalizing {
		t.Fatal("finalizing WhatsApp session was modified")
	}
}

func TestHandleWhatsAppQRStartReplyTreatsAlreadyLinkedAsSuccess(t *testing.T) {
	service := New(Config{})
	_, input := io.Pipe()
	bridge := &whatsAppQRBridge{input: input}
	reply := whatsAppQRBridgeReply{
		OK:      true,
		Message: `WhatsApp is already linked (+8619168782996). Say "relink" if you want a fresh QR.`,
	}

	response, err := service.handleWhatsAppQRStartReply("linked", "default", bridge, reply)
	if err != nil {
		t.Fatal(err)
	}
	if response["status"] != "success" || response["qrDataUrl"] != "" || response["finalizing"] != false {
		t.Fatalf("unexpected already-linked response: %#v", response)
	}
	if bridge.input != nil {
		t.Fatal("already-linked bridge was not closed")
	}
	polled, err := service.PollWhatsAppQR("linked")
	if err != nil {
		t.Fatal(err)
	}
	if polled["status"] != "success" {
		t.Fatalf("already-linked session was not retained: %#v", polled)
	}
}

func TestHandleWhatsAppQRStartReplyRejectsMissingQRCode(t *testing.T) {
	service := New(Config{})
	_, input := io.Pipe()
	bridge := &whatsAppQRBridge{input: input}
	reply := whatsAppQRBridgeReply{OK: true, Message: "WhatsApp did not return a scannable QR code."}

	if _, err := service.handleWhatsAppQRStartReply("missing", "default", bridge, reply); err == nil {
		t.Fatal("ordinary missing-QR response was accepted")
	}
	if bridge.input != nil {
		t.Fatal("failed missing-QR bridge was not closed")
	}
	if _, err := service.PollWhatsAppQR("missing"); err == nil {
		t.Fatal("failed missing-QR response created a session")
	}
}

func TestPrepareWhatsAppRelinkUsesNativeAccountLogout(t *testing.T) {
	dir := t.TempDir()
	authDir := filepath.Join(dir, "credentials", "whatsapp", "sales")
	if err := os.MkdirAll(authDir, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(authDir, "creds.json"), []byte(`{"me":{"id":"10002@s.whatsapp.net"}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	service := New(Config{StateDir: dir})
	called := ""
	service.whatsappLogout = func(_ context.Context, account string) (bool, error) {
		called = account
		return true, nil
	}
	if err := service.prepareWhatsAppRelink(t.Context(), "sales"); err != nil {
		t.Fatal(err)
	}
	if called != "sales" {
		t.Fatalf("logout account = %q, want sales", called)
	}
}

func TestPrepareWhatsAppRelinkRequiresExistingCredentials(t *testing.T) {
	service := New(Config{StateDir: t.TempDir()})
	service.whatsappLogout = func(context.Context, string) (bool, error) {
		t.Fatal("logout must not run for an unlinked account")
		return false, nil
	}
	if err := service.prepareWhatsAppRelink(t.Context(), "missing"); err == nil {
		t.Fatal("unlinked account was accepted for relink")
	}
}

func TestWhatsAppCredentialsPersistedRequiresValidJSON(t *testing.T) {
	stateDir := t.TempDir()
	service := New(Config{StateDir: stateDir})
	authDir := filepath.Join(stateDir, "credentials", "whatsapp", "work")
	if err := os.MkdirAll(authDir, 0o700); err != nil {
		t.Fatal(err)
	}
	credentialsPath := filepath.Join(authDir, "creds.json")
	if err := os.WriteFile(credentialsPath, []byte("partial"), 0o600); err != nil {
		t.Fatal(err)
	}
	if service.whatsAppCredentialsPersisted("work") {
		t.Fatal("invalid partial credentials were accepted")
	}
	if err := os.WriteFile(credentialsPath, []byte(`{"me":{"id":"123@s.whatsapp.net"}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if !service.whatsAppCredentialsPersisted("work") {
		t.Fatal("valid account credentials were not detected")
	}
}

func TestWhatsAppCredentialIdentityDetectsSamePhoneAcrossDeviceJIDs(t *testing.T) {
	stateDir := t.TempDir()
	service := New(Config{StateDir: stateDir})
	for account, credentials := range map[string]string{
		"default": `{"me":{"id":"8619168782996:12@s.whatsapp.net"}}`,
		"sales":   `{"me":{"id":"+8619168782996:47@s.whatsapp.net"}}`,
		"support": `{"me":{"id":"8613800000000:5@s.whatsapp.net"}}`,
	} {
		dir := filepath.Join(stateDir, "credentials", "whatsapp", account)
		if err := os.MkdirAll(dir, 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(dir, "creds.json"), []byte(credentials), 0o600); err != nil {
			t.Fatal(err)
		}
	}

	if identity := service.whatsAppCredentialIdentity("sales"); identity != "8619168782996" {
		t.Fatalf("canonical WhatsApp identity = %q", identity)
	}
	if duplicate, ok := service.duplicateWhatsAppCredentialIdentity("sales"); !ok || duplicate != "default" {
		t.Fatalf("duplicate WhatsApp identity = (%q, %v), want (default, true)", duplicate, ok)
	}
	if duplicate, ok := service.duplicateWhatsAppCredentialIdentity("support"); ok || duplicate != "" {
		t.Fatalf("distinct WhatsApp identity was rejected as duplicate: (%q, %v)", duplicate, ok)
	}
	if err := service.removeManagedWhatsAppCredentials("sales"); err != nil {
		t.Fatal(err)
	}
	if service.whatsAppCredentialsPersisted("sales") {
		t.Fatal("duplicate managed credentials were not removed")
	}
	if !service.whatsAppCredentialsPersisted("default") {
		t.Fatal("existing WhatsApp credentials were removed with the duplicate")
	}
}
