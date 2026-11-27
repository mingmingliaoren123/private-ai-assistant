package orchestrator

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"syscall"
	"time"
)

// OpenAIOAuthSession is deliberately limited to device-code information that
// can safely be shown in the local UI. OAuth access and refresh tokens stay in
// OpenClaw's credential store and are never read by A100.
type OpenAIOAuthSession struct {
	ID              string    `json:"id,omitempty"`
	State           string    `json:"state"`
	VerificationURL string    `json:"verificationUrl,omitempty"`
	UserCode        string    `json:"userCode,omitempty"`
	StartedAt       time.Time `json:"startedAt,omitempty"`
	ExpiresAt       time.Time `json:"expiresAt,omitempty"`
	CompletedAt     time.Time `json:"completedAt,omitempty"`
	Message         string    `json:"message,omitempty"`
}

type openAIOAuthRuntime struct {
	OpenAIOAuthSession
	cmd        *exec.Cmd
	transcript string
	done       chan struct{}
	once       sync.Once
}

var (
	openAIDeviceURLPattern = regexp.MustCompile(`https://auth\.openai\.com/codex/device`)
	// The OpenClaw interactive renderer may wrap the line in Unicode box
	// drawing characters, so do not require Code: to occupy the full line.
	openAIDeviceCodePattern = regexp.MustCompile(`(?i)Code:\s*([A-Z0-9-]+)`)
	ansiEscapePattern       = regexp.MustCompile(`\x1b\[[0-?]*[ -/]*[@-~]`)
	openAIOAuthSavedPattern = regexp.MustCompile(`(?m)^\s*Auth profile:\s+\S+\s+\(openai/oauth\)\s*$`)
)

const openAIOAuthLifetime = 15 * time.Minute

const openAIOAuthUnsupportedRegionMessage = "当前网络出口地区不受 OpenAI OAuth 支持，请切换至 OpenAI 支持地区的网络或配置代理后重试"

func newOpenAIOAuthID() (string, error) {
	value := make([]byte, 16)
	if _, err := rand.Read(value); err != nil {
		return "", err
	}
	return hex.EncodeToString(value), nil
}

// StartOpenAIOAuth starts OpenClaw's documented headless device-code flow in
// a pseudo-terminal. OpenClaw intentionally rejects non-TTY logins, while
// util-linux script creates the required local PTY without exposing a shell
// or accepting user-controlled command arguments.
func (s *Service) StartOpenAIOAuth() (OpenAIOAuthSession, error) {
	s.openAIOAuthStartMu.Lock()
	defer s.openAIOAuthStartMu.Unlock()
	if s.bin == "" || !isExecutable(s.bin) {
		return OpenAIOAuthSession{}, ErrUnavailable
	}
	scriptPath, err := exec.LookPath("script")
	if err != nil {
		return OpenAIOAuthSession{}, fmt.Errorf("当前系统缺少设备码登录所需的 script 工具")
	}
	id, err := newOpenAIOAuthID()
	if err != nil {
		return OpenAIOAuthSession{}, fmt.Errorf("创建 OpenAI 登录会话失败")
	}
	transcript, err := os.CreateTemp("", "a100-openai-device-code-*.log")
	if err != nil {
		return OpenAIOAuthSession{}, fmt.Errorf("创建 OpenAI 登录会话失败")
	}
	transcriptPath := transcript.Name()
	if err := transcript.Close(); err != nil {
		_ = os.Remove(transcriptPath)
		return OpenAIOAuthSession{}, fmt.Errorf("创建 OpenAI 登录会话失败")
	}
	_ = os.Chmod(transcriptPath, 0o600)

	now := time.Now().UTC()
	runtime := &openAIOAuthRuntime{
		OpenAIOAuthSession: OpenAIOAuthSession{
			ID: id, State: "starting", StartedAt: now, ExpiresAt: now.Add(openAIOAuthLifetime),
			Message: "正在创建 ChatGPT/Codex 设备码登录",
		},
		transcript: transcriptPath,
		done:       make(chan struct{}),
	}

	// Both the executable and every argument are locally owned. shellQuote is
	// still used because script's -c option takes one command string.
	commandText := shellQuote(s.bin) + " models auth login --provider openai --device-code"
	cmd := exec.Command(scriptPath, "-q", "-e", "-f", "-c", commandText, transcriptPath)
	cmd.Env = s.openAIOAuthCommandEnv()
	cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
	if err := cmd.Start(); err != nil {
		_ = os.Remove(transcriptPath)
		return OpenAIOAuthSession{}, fmt.Errorf("启动 ChatGPT/Codex 设备码登录失败: %w", err)
	}
	runtime.cmd = cmd
	s.openAIOAuthMu.Lock()
	previous := s.openAIOAuth
	s.openAIOAuth = runtime
	s.openAIOAuthMu.Unlock()
	if previous != nil {
		s.cancelOpenAIOAuthRuntime(previous, "已被新的登录操作替换")
	}
	go s.watchOpenAIOAuth(runtime)
	return runtime.OpenAIOAuthSession, nil
}

// openAIOAuthCommandEnv limits Chromium selection to the device-code child
// process. Normal OpenClaw commands still use their original browser behavior.
func (s *Service) openAIOAuthCommandEnv() []string {
	env := removeEnv(s.commandEnv(), "A100_OPENAI_OAUTH_BROWSER")
	if strings.TrimSpace(s.bin) == "" {
		return env
	}
	launcher := filepath.Clean(filepath.Join(filepath.Dir(s.bin), "..", "..", "scripts", "openai-oauth-browser.sh"))
	info, err := os.Stat(launcher)
	if err != nil || info.IsDir() || info.Mode()&0o111 == 0 {
		return env
	}
	return append(env, "A100_OPENAI_OAUTH_BROWSER="+launcher)
}

func shellQuote(value string) string {
	return "'" + strings.ReplaceAll(value, "'", "'\\''") + "'"
}

func (s *Service) watchOpenAIOAuth(runtime *openAIOAuthRuntime) {
	ticker := time.NewTicker(250 * time.Millisecond)
	defer ticker.Stop()
	expiry := time.NewTimer(time.Until(runtime.ExpiresAt))
	defer expiry.Stop()
	processDone := make(chan error, 1)
	go func() { processDone <- runtime.cmd.Wait() }()
	for {
		select {
		case <-ticker.C:
			s.updateOpenAIOAuthDeviceCode(runtime)
		case err := <-processDone:
			s.finishOpenAIOAuth(runtime, err)
			return
		case <-expiry.C:
			s.cancelOpenAIOAuthRuntime(runtime, "设备码已过期，请重新登录")
			return
		}
	}
}

func (s *Service) updateOpenAIOAuthDeviceCode(runtime *openAIOAuthRuntime) {
	raw, err := os.ReadFile(runtime.transcript)
	if err != nil {
		return
	}
	text := ansiEscapePattern.ReplaceAllString(string(raw), "")
	code := openAIDeviceCodePattern.FindStringSubmatch(text)
	if !openAIDeviceURLPattern.MatchString(text) || len(code) != 2 {
		return
	}
	s.openAIOAuthMu.Lock()
	defer s.openAIOAuthMu.Unlock()
	if s.openAIOAuth != runtime || runtime.State != "starting" {
		return
	}
	runtime.State = "waiting"
	runtime.VerificationURL = "https://auth.openai.com/codex/device"
	runtime.UserCode = code[1]
	runtime.Message = "请在浏览器中打开链接并输入设备码完成登录"
}

func (s *Service) finishOpenAIOAuth(runtime *openAIOAuthRuntime, commandErr error) {
	s.openAIOAuthMu.Lock()
	if s.openAIOAuth != runtime || runtime.State == "cancelled" || runtime.State == "expired" {
		s.openAIOAuthMu.Unlock()
		runtime.once.Do(func() { close(runtime.done) })
		return
	}
	s.openAIOAuthMu.Unlock()

	verified := false
	// Require both the child exit status (script -e) and this login's saved
	// profile marker before checking the credential inventory.
	failureMessage := openAIOAuthFailureMessage(runtime.transcript)
	if commandErr == nil && openAIOAuthLoginSaved(runtime.transcript) {
		ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
		verified = s.openAIOAuthProfileAvailable(ctx)
		cancel()
	}
	s.openAIOAuthMu.Lock()
	if s.openAIOAuth == runtime && runtime.State != "cancelled" && runtime.State != "expired" {
		runtime.CompletedAt = time.Now().UTC()
		if time.Now().UTC().After(runtime.ExpiresAt) {
			runtime.State = "expired"
			runtime.Message = "设备码已过期，请重新登录"
		} else if verified {
			runtime.State = "succeeded"
			runtime.Message = "ChatGPT/Codex OAuth 登录已确认"
		} else {
			runtime.State = "failed"
			runtime.Message = failureMessage
		}
	}
	s.openAIOAuthMu.Unlock()
	runtime.once.Do(func() { close(runtime.done) })
	s.scheduleOpenAIOAuthCleanup(runtime)
}

func openAIOAuthLoginSaved(transcriptPath string) bool {
	raw, err := os.ReadFile(transcriptPath)
	if err != nil || strings.Contains(strings.ToLower(string(raw)), "unsupported_country_region_territory") {
		return false
	}
	// OpenClaw logs this only after saving this login's auth profile. An old
	// credential merely being present in `auth list` cannot confirm a new login.
	return openAIOAuthSavedPattern.MatchString(ansiEscapePattern.ReplaceAllString(string(raw), ""))
}

// openAIOAuthFailureMessage maps only known, non-sensitive OpenAI error codes.
// The OAuth transcript may contain terminal output and must never be exposed
// directly through the API.
func openAIOAuthFailureMessage(transcriptPath string) string {
	const fallback = "ChatGPT/Codex 登录未完成或未被 OpenClaw 确认"
	raw, err := os.ReadFile(transcriptPath)
	if err != nil {
		return fallback
	}
	if strings.Contains(strings.ToLower(string(raw)), "unsupported_country_region_territory") {
		return openAIOAuthUnsupportedRegionMessage
	}
	return fallback
}

func (s *Service) openAIOAuthProfileAvailable(ctx context.Context) bool {
	out, err := s.run(ctx, nil, "models", "auth", "list", "--provider", "openai", "--json")
	if err != nil {
		return false
	}
	var decoded any
	if json.Unmarshal(out, &decoded) != nil {
		return false
	}
	return containsOpenAIOAuthProfile(decoded)
}

func containsOpenAIOAuthProfile(value any) bool {
	switch item := value.(type) {
	case map[string]any:
		provider := strings.EqualFold(strings.TrimSpace(stringValue(item["provider"])), "openai")
		// `models auth list --json` exposes the stored credential kind as
		// `type`, whereas OpenClaw's configuration uses `mode`. Accept both
		// representations so a completed device-code login is confirmed against
		// the actual CLI output instead of being reported as a false failure.
		mode := strings.EqualFold(strings.TrimSpace(stringValue(item["mode"])), "oauth") ||
			strings.EqualFold(strings.TrimSpace(stringValue(item["type"])), "oauth")
		if provider && mode {
			return true
		}
		for _, child := range item {
			if containsOpenAIOAuthProfile(child) {
				return true
			}
		}
	case []any:
		for _, child := range item {
			if containsOpenAIOAuthProfile(child) {
				return true
			}
		}
	}
	return false
}

func (s *Service) OpenAIOAuthStatus() OpenAIOAuthSession {
	s.openAIOAuthMu.Lock()
	defer s.openAIOAuthMu.Unlock()
	if s.openAIOAuth == nil {
		return OpenAIOAuthSession{State: "idle"}
	}
	return s.openAIOAuth.OpenAIOAuthSession
}

func (s *Service) CancelOpenAIOAuth() OpenAIOAuthSession {
	s.openAIOAuthMu.Lock()
	runtime := s.openAIOAuth
	s.openAIOAuthMu.Unlock()
	if runtime == nil {
		return OpenAIOAuthSession{State: "idle"}
	}
	s.cancelOpenAIOAuthRuntime(runtime, "登录已取消")
	return s.OpenAIOAuthStatus()
}

func (s *Service) cancelOpenAIOAuthRuntime(runtime *openAIOAuthRuntime, message string) {
	if runtime == nil {
		return
	}
	s.openAIOAuthMu.Lock()
	if runtime.State == "starting" || runtime.State == "waiting" {
		if time.Now().UTC().After(runtime.ExpiresAt) {
			runtime.State = "expired"
			runtime.Message = "设备码已过期，请重新登录"
		} else {
			runtime.State = "cancelled"
			runtime.Message = message
		}
		runtime.CompletedAt = time.Now().UTC()
	}
	s.openAIOAuthMu.Unlock()
	if runtime.cmd != nil && runtime.cmd.Process != nil {
		_ = syscall.Kill(-runtime.cmd.Process.Pid, syscall.SIGKILL)
		_ = runtime.cmd.Process.Kill()
	}
	runtime.once.Do(func() { close(runtime.done) })
	s.scheduleOpenAIOAuthCleanup(runtime)
}

func (s *Service) scheduleOpenAIOAuthCleanup(runtime *openAIOAuthRuntime) {
	go func() {
		time.Sleep(10 * time.Minute)
		_ = os.Remove(runtime.transcript)
		s.openAIOAuthMu.Lock()
		if s.openAIOAuth == runtime && runtime.State != "starting" && runtime.State != "waiting" {
			s.openAIOAuth = nil
		}
		s.openAIOAuthMu.Unlock()
	}()
}
