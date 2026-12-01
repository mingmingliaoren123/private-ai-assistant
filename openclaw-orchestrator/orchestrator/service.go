package orchestrator

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"

	_ "modernc.org/sqlite"
)

var (
	ErrUnavailable      = errors.New("openclaw unavailable")
	ErrInvalidResponse  = errors.New("invalid openclaw response")
	ErrModelUnavailable = errors.New("model unavailable")
	ErrInvalidModel     = errors.New("invalid model id")
	ErrInvalidProvider  = errors.New("invalid provider id")
	ErrInvalidAPIKey    = errors.New("invalid api key")
	ErrManifestMissing  = errors.New("agent manifest unavailable")
	ErrInvalidAgent     = errors.New("invalid agent id")
	ErrAgentUnavailable = errors.New("agent unavailable")
	ErrInvalidMessage   = errors.New("invalid agent message")
	ErrInvalidSession   = errors.New("invalid session key")
	ErrInvalidSource    = errors.New("invalid source policy")
	ErrInvalidChannel   = errors.New("invalid channel installation")
	ErrChannelAuth      = errors.New("channel authentication failed")
	ErrChannelConflict  = errors.New("channel connection is owned by another instance")
	ErrInvalidPairing   = errors.New("invalid or expired pairing request")
	// Provider-capacity errors are deliberately distinct from Gateway and
	// configuration errors. The web layer turns these sentinels into fixed,
	// actionable messages instead of exposing a raw provider diagnostic.
	ErrProviderTokenPlanLimit = errors.New("provider token plan usage limit reached")
	ErrProviderQuotaExceeded  = errors.New("provider quota exceeded")
)

var (
	modelIDPattern  = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}/[A-Za-z0-9][A-Za-z0-9._:-]{0,127}(?:/[A-Za-z0-9][A-Za-z0-9._:-]{0,127}){0,3}$`)
	providerPattern = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,39}$`)
	agentIDPattern  = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,63}$`)
	sessionPattern  = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$`)
	domainPattern   = regexp.MustCompile(`^(?i:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+)$`)
)

type Config struct {
	BinaryPath string
	ConfigPath string
	StateDir   string
	Manifest   string
	PluginDir  string
}

const agentMessageTimeoutSeconds = 300
const mailAgentMessageTimeoutSeconds = 600

type Service struct {
	bin                      string
	configPath               string
	stateDirPath             string
	manifestPath             string
	pluginDir                string
	qrMu                     sync.Mutex
	qrSessions               map[string]*feishuQRSession
	loginMu                  sync.Mutex
	loginSessions            map[string]*channelLoginSession
	whatsappStartMu          sync.Mutex
	whatsappMu               sync.Mutex
	whatsappSessions         map[string]*whatsAppQRSession
	whatsappLogout           func(context.Context, string) (bool, error)
	configMu                 sync.Mutex
	gatewayRecoveryMu        sync.Mutex
	modelSyncMu              sync.Mutex
	modelSyncCancel          context.CancelFunc
	modelSyncSequence        uint64
	modelSyncStatus          ModelSyncStatus
	modelSyncTarget          string
	modelGatewayCall         func(context.Context, string, any) (json.RawMessage, error)
	channelStatusGatewayCall func(context.Context, string) (map[string]any, error)
	gatewayIdentity          func() string
	pluginMu                 sync.Mutex
	pluginCache              []pluginInventoryEntry
	pluginAt                 time.Time
	messageGate              chan struct{}
	// Read-only CLI commands start a complete Node/OpenClaw process. Keep them
	// separate from mutations and coalesce identical reads so browser reloads
	// cannot exhaust small ARM appliances with many status processes.
	readOnlyMu        sync.Mutex
	readOnlyEntries   map[string]*readOnlyCLIEntry
	readOnlyEpoch     map[string]uint64
	readOnlySlots     chan struct{}
	versionMu         sync.Mutex
	bundledVersion    string
	versionResolved   bool
	readinessMu       sync.Mutex
	readinessCached   GatewayReadiness
	readinessAt       time.Time
	readinessInFlight chan struct{}
	readinessEpoch    uint64
	// gatewayControlUnavailableAt starts only after the Gateway has completed
	// startup but its RPC control plane is still unavailable. It keeps normal
	// ARM startup transient while allowing the UI to report a real stuck
	// control plane instead of showing "starting" indefinitely.
	gatewayControlUnavailableAt time.Time
	systemctlProbe              func(context.Context) ([]byte, error)
	startupProbe                func(context.Context) bool
	readyProbe                  func(context.Context) bool
	gatewayRPCProbe             func(context.Context) bool
	operationMu                 sync.Mutex
	currentOperation            *OpenClawOperation
	restartRun                  *gatewayRestartRun
	lastRestart                 *OpenClawOperation
	runtimeMu                   sync.Mutex
	runtimeCtx                  context.Context
	runtimeCancel               context.CancelFunc
	// The OpenAI device-code login is intentionally independent of Gateway
	// lifecycle operations. It writes only through OpenClaw's native auth flow.
	openAIOAuthStartMu sync.Mutex
	openAIOAuthMu      sync.Mutex
	openAIOAuth        *openAIOAuthRuntime
}

// WithConfigMutation serializes application-owned file updates with native
// model and channel config transactions.
func (s *Service) WithConfigMutation(fn func() error) error {
	if fn == nil {
		return nil
	}
	s.configMu.Lock()
	defer s.configMu.Unlock()
	return fn()
}

type AuditIssue struct {
	Code    string `json:"code"`
	Message string `json:"message"`
	Level   string `json:"level"`
}

type GatewayStatus struct {
	Available     bool         `json:"available"`
	Version       string       `json:"version"`
	ServiceLoaded bool         `json:"serviceLoaded"`
	ServiceStatus string       `json:"serviceStatus"`
	ServiceState  string       `json:"serviceState"`
	ServiceDetail string       `json:"serviceDetail"`
	RPCOK         bool         `json:"rpcOK"`
	BindHost      string       `json:"bindHost"`
	Port          int          `json:"port"`
	DashboardURL  string       `json:"dashboardUrl,omitempty"`
	Error         string       `json:"error,omitempty"`
	AuditOK       bool         `json:"auditOK"`
	AuditIssues   []AuditIssue `json:"auditIssues"`
}

type DashboardURL struct {
	OK                          bool   `json:"ok"`
	URL                         string `json:"url"`
	HTTPURL                     string `json:"httpUrl"`
	WSURL                       string `json:"wsUrl"`
	Port                        int    `json:"port"`
	TokenIncluded               bool   `json:"tokenIncluded"`
	BrowserURL                  string `json:"browserUrl"`
	BrowserBootstrapExpiresAtMs int64  `json:"browserBootstrapExpiresAtMs"`
	// ModelConfigurationRequired is set by the STA-100 adapter when its model
	// selection is empty. It affects only the initial dashboard route; it does
	// not turn OpenClaw's built-in fallback into an application model.
	ModelConfigurationRequired bool `json:"modelConfigurationRequired,omitempty"`
}

type CredentialTypes struct {
	APIKey int `json:"apiKey"`
	OAuth  int `json:"oauth"`
	Token  int `json:"token"`
}

type ProviderStatus struct {
	Provider         string          `json:"provider"`
	Configured       bool            `json:"configured"`
	APIKeyConfigured bool            `json:"apiKeyConfigured"`
	APIKeySupported  bool            `json:"apiKeySupported"`
	ProfileCount     int             `json:"profileCount"`
	CredentialTypes  CredentialTypes `json:"credentialTypes"`
}

type Model struct {
	// Native transport metadata for added providers; never exposed as state.
	Reasoning        bool           `json:"-"`
	Compat           map[string]any `json:"-"`
	ThinkingLevelMap map[string]any `json:"-"`
	Key              string         `json:"key"`
	Name             string         `json:"name"`
	Input            string         `json:"input"`
	ContextWindow    int            `json:"contextWindow"`
	MaxTokens        int            `json:"maxTokens,omitempty"`
	Local            bool           `json:"local"`
	Available        bool           `json:"available"`
	Source           string         `json:"source,omitempty"`
	Tags             []string       `json:"tags"`
	Missing          bool           `json:"missing"`
	LastTestStatus   string         `json:"lastTestStatus,omitempty"`
	LastTestMessage  string         `json:"lastTestMessage,omitempty"`
	LastTestAt       string         `json:"lastTestAt,omitempty"`
}

type Models struct {
	CatalogVersion   string            `json:"catalogVersion"`
	DefaultModel     string            `json:"defaultModel"`
	ResolvedDefault  string            `json:"resolvedDefault"`
	Fallbacks        []string          `json:"fallbacks"`
	Configured       bool              `json:"configured"`
	MissingProviders []string          `json:"missingProviders"`
	Providers        []ProviderStatus  `json:"providers"`
	Models           []Model           `json:"models"`
	ConfiguredModels []Model           `json:"configuredModels,omitempty"`
	CatalogModels    []Model           `json:"catalogModels,omitempty"`
	ProviderBaseURLs map[string]string `json:"providerBaseUrls,omitempty"`
	GatewaySyncState string            `json:"gatewaySyncState,omitempty"`
	GatewaySyncError string            `json:"gatewaySyncError,omitempty"`
	GatewaySyncedAt  string            `json:"gatewaySyncedAt,omitempty"`
}

type ModelSyncStatus struct {
	State    string `json:"state"`
	Error    string `json:"error,omitempty"`
	SyncedAt string `json:"syncedAt,omitempty"`
}

func (m *Models) LimitToConfiguredSelection() {
	if len(m.CatalogModels) == 0 {
		m.CatalogModels = append([]Model(nil), m.Models...)
	}
	selected := map[string]bool{}
	if strings.TrimSpace(m.ResolvedDefault) != "" {
		selected[strings.TrimSpace(m.ResolvedDefault)] = true
	}
	if strings.TrimSpace(m.DefaultModel) != "" {
		selected[strings.TrimSpace(m.DefaultModel)] = true
	}
	if len(selected) == 0 && len(m.ConfiguredModels) > 0 {
		for _, model := range m.ConfiguredModels {
			selected[model.Key] = true
		}
	}
	if len(selected) == 0 {
		m.ConfiguredModels = nil
		return
	}
	filtered := make([]Model, 0, len(selected))
	seen := map[string]bool{}
	for _, model := range m.Models {
		if selected[model.Key] && !seen[model.Key] {
			filtered = append(filtered, model)
			seen[model.Key] = true
		}
	}
	m.ConfiguredModels = filtered
}

type Plugin struct {
	ID           string   `json:"id"`
	Name         string   `json:"name,omitempty"`
	Description  string   `json:"description,omitempty"`
	Version      string   `json:"version,omitempty"`
	Enabled      bool     `json:"enabled"`
	Status       string   `json:"status"`
	Source       string   `json:"source"`
	Providers    []string `json:"providers,omitempty"`
	Channels     []string `json:"channels,omitempty"`
	Capabilities []string `json:"capabilities,omitempty"`
	Configurable bool     `json:"configurable"`
}

type Channel struct {
	ID           string   `json:"id"`
	Name         string   `json:"name"`
	Description  string   `json:"description,omitempty"`
	PluginID     string   `json:"pluginId,omitempty"`
	InstallSpec  string   `json:"installSpec,omitempty"`
	BindingMode  string   `json:"bindingMode,omitempty"`
	CanInstall   bool     `json:"canInstall"`
	CanUninstall bool     `json:"canUninstall"`
	Installed    bool     `json:"installed"`
	Enabled      bool     `json:"enabled"`
	Configured   bool     `json:"configured"`
	Running      bool     `json:"running"`
	LastError    string   `json:"lastError,omitempty"`
	Origin       string   `json:"origin"`
	AccountCount int      `json:"accountCount"`
	Accounts     []string `json:"accounts,omitempty"`
	Status       string   `json:"status"`
}

type ChannelAccountRequest struct {
	Channel  string         `json:"channel"`
	Account  string         `json:"account,omitempty"`
	Name     string         `json:"name,omitempty"`
	Token    string         `json:"token,omitempty"`
	Secret   string         `json:"secret,omitempty"`
	URL      string         `json:"url,omitempty"`
	BaseURL  string         `json:"baseUrl,omitempty"`
	HTTPURL  string         `json:"httpUrl,omitempty"`
	CLIPath  string         `json:"cliPath,omitempty"`
	DBPath   string         `json:"dbPath,omitempty"`
	Service  string         `json:"service,omitempty"`
	Region   string         `json:"region,omitempty"`
	Password string         `json:"password,omitempty"`
	UseEnv   bool           `json:"useEnv,omitempty"`
	Config   map[string]any `json:"config,omitempty"`
}

// ChannelMessageInput deliberately requires an explicit target. A bound
// channel account identifies the sender, not the recipient; guessing a target
// would risk delivering business content to the wrong contact.
type ChannelMessageInput struct {
	Channel string `json:"channel"`
	Account string `json:"account,omitempty"`
	Target  string `json:"target"`
	Message string `json:"message"`
	Media   string `json:"media,omitempty"`
}

type Agent struct {
	ID            string `json:"id"`
	Name          string `json:"name"`
	IdentityName  string `json:"identityName"`
	IdentityEmoji string `json:"identityEmoji"`
	Model         string `json:"model"`
	Bindings      int    `json:"bindings"`
	IsDefault     bool   `json:"isDefault"`
	Role          string `json:"role,omitempty"`
	Visibility    string `json:"visibility,omitempty"`
}

type AgentMessageInput struct {
	AgentID     string
	Model       string
	Message     string
	SessionKey  string
	Sources     []string
	Allowlist   []string
	Attachments []MessageAttachment
}

type MessageAttachment struct {
	Name string `json:"name"`
	Path string `json:"path"`
	Mime string `json:"mime,omitempty"`
	Size int64  `json:"size,omitempty"`
}

type AgentMessageResult struct {
	AgentID    string     `json:"agentId"`
	SessionKey string     `json:"sessionKey"`
	Text       string     `json:"text"`
	RunID      string     `json:"runId,omitempty"`
	Status     string     `json:"status"`
	Usage      TokenUsage `json:"usage"`
}

// SessionHistoryMessage is the user-facing subset of an OpenClaw session.
// Internal prompts, tool calls and thinking events are intentionally omitted.
type SessionHistoryMessage struct {
	Role      string `json:"role"`
	Text      string `json:"text"`
	CreatedAt string `json:"createdAt,omitempty"`
	Model     string `json:"model,omitempty"`
	Provider  string `json:"provider,omitempty"`
	RunID     string `json:"runId,omitempty"`
	Error     string `json:"error,omitempty"`
}

type TokenUsage struct {
	Input      int64 `json:"input"`
	Output     int64 `json:"output"`
	CacheRead  int64 `json:"cacheRead"`
	CacheWrite int64 `json:"cacheWrite"`
	Total      int64 `json:"total"`
}

func (u TokenUsage) Available() bool {
	return u.Input > 0 || u.Output > 0 || u.CacheRead > 0 || u.CacheWrite > 0 || u.Total > 0
}

type commandError struct {
	args   []string
	stderr string
	err    error
}

func (e *commandError) Error() string {
	return fmt.Sprintf("openclaw %s failed: %v: %s", strings.Join(e.args, " "), e.err, e.stderr)
}

func (e *commandError) Unwrap() error { return e.err }

// providerCapacityError intentionally does not retain the upstream text. A
// provider response can contain account-specific diagnostics; A100 exposes
// only a stable category and keeps the detailed provider output out of the
// application error path.
type providerCapacityError struct{ kind error }

func (e *providerCapacityError) Error() string { return e.kind.Error() }
func (e *providerCapacityError) Unwrap() error { return e.kind }

func New(config Config) *Service {
	config.BinaryPath = strings.TrimSpace(config.BinaryPath)
	config.ConfigPath = strings.TrimSpace(config.ConfigPath)
	config.StateDir = strings.TrimSpace(config.StateDir)
	config.Manifest = strings.TrimSpace(config.Manifest)
	config.PluginDir = strings.TrimSpace(config.PluginDir)
	if config.PluginDir == "" && config.BinaryPath != "" {
		config.PluginDir = filepath.Clean(filepath.Join(filepath.Dir(config.BinaryPath), "..", "dist", "extensions"))
	}
	if config.StateDir == "" && config.ConfigPath != "" {
		config.StateDir = filepath.Clean(filepath.Dir(config.ConfigPath))
	}
	service := &Service{
		bin:              config.BinaryPath,
		configPath:       config.ConfigPath,
		stateDirPath:     config.StateDir,
		manifestPath:     config.Manifest,
		pluginDir:        config.PluginDir,
		qrSessions:       make(map[string]*feishuQRSession),
		loginSessions:    make(map[string]*channelLoginSession),
		whatsappSessions: make(map[string]*whatsAppQRSession),
		messageGate:      make(chan struct{}, 2),
		readOnlyEntries:  make(map[string]*readOnlyCLIEntry),
		readOnlyEpoch:    make(map[string]uint64),
		readOnlySlots:    make(chan struct{}, 1),
	}
	// Feishu changed from bundled to explicitly installed. Remove only the
	// obsolete plugin-enable entry; channel accounts and bindings are retained.
	_ = service.normalizeExternalizedFeishuState()
	return service
}

func Discover(manifestPath string) *Service {
	bin := strings.TrimSpace(os.Getenv("OPENCLAW_BIN"))
	if bin == "" {
		for _, root := range rootCandidates() {
			candidate := filepath.Clean(filepath.Join(root, "bin", "openclaw"))
			if isExecutable(candidate) {
				bin = candidate
				break
			}
		}
	}
	configPath := strings.TrimSpace(os.Getenv("OPENCLAW_CONFIG_PATH"))
	stateDir := strings.TrimSpace(os.Getenv("OPENCLAW_STATE_DIR"))
	if configPath == "" {
		if stateDir != "" {
			configPath = filepath.Join(expandUserPath(stateDir), "openclaw.json")
		} else if home, err := os.UserHomeDir(); err == nil {
			configPath = filepath.Join(home, ".openclaw", "openclaw.json")
		}
	}
	if stateDir == "" && configPath != "" {
		stateDir = filepath.Clean(filepath.Dir(configPath))
	}
	if envManifest := strings.TrimSpace(os.Getenv("OPENCLAW_AGENT_MANIFEST")); envManifest != "" {
		manifestPath = envManifest
	}
	pluginDir := ""
	if bin != "" {
		pluginDir = filepath.Clean(filepath.Join(filepath.Dir(bin), "..", "dist", "extensions"))
	}
	return New(Config{BinaryPath: bin, ConfigPath: configPath, StateDir: stateDir, Manifest: manifestPath, PluginDir: pluginDir})
}

func (s *Service) BinaryPath() string { return s.bin }

func (s *Service) ManifestPath() string { return s.manifestPath }

func (s *Service) Dashboard(ctx context.Context) (DashboardURL, error) {
	port := s.gatewayPort()
	url := gatewayDashboardURL("loopback", port)
	if strings.EqualFold(s.gatewayAuthModeFromConfig(), "none") {
		return DashboardURL{
			OK:            httpControlUIReady(url, 650*time.Millisecond),
			URL:           url,
			HTTPURL:       url,
			Port:          port,
			TokenIncluded: false,
			BrowserURL:    url,
		}, nil
	}
	dashboardCtx, cancel := context.WithTimeout(ctx, 25*time.Second)
	defer cancel()
	out, err := s.run(dashboardCtx, nil, "dashboard", "--json", "--no-open")
	if err == nil {
		var dashboard DashboardURL
		if json.Unmarshal(out, &dashboard) != nil {
			return DashboardURL{}, ErrInvalidResponse
		}
		if dashboard.Port <= 0 {
			dashboard.Port = port
		}
		if strings.TrimSpace(dashboard.HTTPURL) == "" {
			dashboard.HTTPURL = gatewayDashboardURL("loopback", dashboard.Port)
		}
		if strings.TrimSpace(dashboard.URL) == "" {
			dashboard.URL = dashboard.HTTPURL
		}
		if strings.TrimSpace(dashboard.BrowserURL) == "" {
			dashboard.BrowserURL = dashboard.URL
		}
		return dashboard, nil
	}
	return DashboardURL{
		OK:            false,
		URL:           url,
		HTTPURL:       url,
		Port:          port,
		TokenIncluded: false,
		BrowserURL:    "",
	}, err
}

func (s *Service) Status(ctx context.Context) (GatewayStatus, error) {
	// Do not invoke `openclaw gateway status` here. It starts a complete CLI
	// process for what is a high-frequency browser status request. The running
	// Gateway and systemd already expose the lifecycle/control signals needed by
	// the UI, and GatewayReadiness coalesces those probes across requests.
	readiness := s.GatewayReadiness(ctx, false)
	port := s.gatewayPort()
	active := readiness.ActiveState == "active" && readiness.SubState == "running"
	result := GatewayStatus{
		Available:     active || readiness.State == "ready" || readiness.State == "degraded",
		Version:       s.bundledOpenClawVersion(),
		ServiceLoaded: readiness.ActiveState != "",
		ServiceStatus: map[bool]string{true: "running"}[active],
		ServiceState:  readiness.ActiveState,
		ServiceDetail: readiness.SubState,
		RPCOK:         readiness.Ready,
		BindHost:      "127.0.0.1",
		Port:          port,
		DashboardURL:  gatewayDashboardURL("loopback", port),
	}
	if result.ServiceStatus == "" {
		if readiness.State == "ready" || readiness.State == "degraded" {
			result.ServiceStatus, result.ServiceState = "running", "active"
		} else if readiness.State == "failed" {
			result.ServiceStatus, result.ServiceState = "stopped", "inactive"
		}
	}
	switch readiness.State {
	case "failed":
		result.Error = "OpenClaw Gateway is not running"
	case "degraded":
		result.Error = "Gateway control connection is unavailable"
	case "starting", "restarting":
		result.Error = "OpenClaw Gateway is starting"
	}
	return result, nil
}

type gatewayRestartRun struct {
	done      chan struct{}
	output    []byte
	err       error
	operation *OpenClawOperation
}

// RunGatewayRestart exposes full process recovery to the Settings UI. Channel
// configuration continues to use its separate, less disruptive reload path.
func (s *Service) RunGatewayRestart(ctx context.Context) ([]byte, error) {
	output, _, err := s.RunGatewayRestartWithResult(ctx)
	return output, err
}

func (s *Service) RunGatewayRestartWithResult(ctx context.Context) (output []byte, operation *OpenClawOperation, restartErr error) {
	s.operationMu.Lock()
	if current := s.currentOperation; current != nil {
		if current.Kind != "gateway-restart" || s.restartRun == nil {
			copy := *current
			s.operationMu.Unlock()
			return nil, nil, &ChannelOperationBusyError{Operation: copy}
		}
		run := s.restartRun
		s.operationMu.Unlock()
		select {
		case <-ctx.Done():
			return nil, nil, ctx.Err()
		case <-run.done:
			s.operationMu.Lock()
			output := append([]byte(nil), run.output...)
			err := run.err
			s.operationMu.Unlock()
			return output, run.operation, err
		}
	}
	id := gatewayRequestID()
	s.currentOperation = &OpenClawOperation{
		ID: id, Kind: "gateway-restart", Phase: "running", StartedAt: time.Now().Format(time.RFC3339Nano),
	}
	run := &gatewayRestartRun{done: make(chan struct{})}
	s.restartRun = run
	s.operationMu.Unlock()
	s.invalidateGatewayReadiness()

	defer func() {
		s.operationMu.Lock()
		run.output = append([]byte(nil), output...)
		run.err = restartErr
		if s.currentOperation != nil && s.currentOperation.ID == id {
			terminal := *s.currentOperation
			terminal.Phase = "completed"
			terminal.CompletedAt = time.Now().Format(time.RFC3339Nano)
			if restartErr != nil {
				terminal.Phase = "failed"
				terminal.Error = restartErr.Error()
				terminal.ErrorCode = "restart_failed"
				switch {
				case errors.Is(restartErr, ErrGatewayControlUnavailable):
					terminal.ErrorCode = "rpc_unavailable"
				case errors.Is(restartErr, ErrGatewayFailed):
					terminal.ErrorCode = "gateway_failed"
				case errors.Is(restartErr, context.DeadlineExceeded):
					terminal.ErrorCode = "timeout"
				case errors.Is(restartErr, ErrGatewayRestartUnconfirmed) && strings.Contains(restartErr.Error(), "A100_GATEWAY_RESTART_NOT_APPLIED:"):
					terminal.ErrorCode = "restart_not_applied"
				case errors.Is(restartErr, ErrGatewayRestartUnconfirmed) && strings.Contains(restartErr.Error(), "A100_GATEWAY_FULL_RESTART_DENIED:"):
					terminal.ErrorCode = "full_restart_denied"
				}
			}
			s.lastRestart = &terminal
			run.operation = &terminal
			operation = &terminal
			s.currentOperation = nil
		}
		close(run.done)
		s.operationMu.Unlock()
		s.invalidateGatewayReadiness()
	}()

	s.configMu.Lock()
	defer s.configMu.Unlock()
	s.gatewayRecoveryMu.Lock()
	defer s.gatewayRecoveryMu.Unlock()
	if launcher := s.releaseGatewayLauncher(); launcher != "" {
		command := exec.CommandContext(ctx, launcher, "restart-gateway-full")
		command.Env = s.commandEnv()
		output, restartErr = command.CombinedOutput()
		if restartErr != nil {
			if ctx.Err() != nil {
				restartErr = ctx.Err()
			} else {
				restartErr = fmt.Errorf("%w: %v: %s", ErrGatewayRestartUnconfirmed, restartErr, tail(string(output), 800))
			}
			return output, operation, restartErr
		}
		s.markGatewayRestartVerifying(id)
		restartErr = s.waitForGatewayReadyDuringRestart(ctx)
		return output, operation, restartErr
	}
	// Only the A100 owner can guarantee process replacement. Do not silently
	// fall back to a native command that may perform an in-process restart.
	restartErr = fmt.Errorf("%w: A100 full-process restart launcher is unavailable", ErrGatewayRestartUnconfirmed)
	return output, operation, restartErr
}

func (s *Service) parseGatewayStatus(out []byte) (GatewayStatus, error) {
	var result GatewayStatus
	var raw struct {
		CLI struct {
			Version string `json:"version"`
		} `json:"cli"`
		Service struct {
			Loaded  bool `json:"loaded"`
			Runtime struct {
				Status   string `json:"status"`
				State    string `json:"state"`
				SubState string `json:"subState"`
			} `json:"runtime"`
			ConfigAudit struct {
				OK     bool         `json:"ok"`
				Issues []AuditIssue `json:"issues"`
			} `json:"configAudit"`
		} `json:"service"`
		Gateway struct {
			BindHost string `json:"bindHost"`
			Port     int    `json:"port"`
			Version  string `json:"version"`
		} `json:"gateway"`
		RPC struct {
			OK      bool   `json:"ok"`
			Version string `json:"version"`
		} `json:"rpc"`
	}
	if err := json.Unmarshal(out, &raw); err != nil {
		return result, fmt.Errorf("%w: gateway status: %v", ErrInvalidResponse, err)
	}
	port := raw.Gateway.Port
	if port <= 0 {
		port = s.gatewayPort()
	}
	result = GatewayStatus{
		Available:     true,
		Version:       firstNonEmpty(raw.Gateway.Version, raw.RPC.Version, raw.CLI.Version),
		ServiceLoaded: raw.Service.Loaded,
		ServiceStatus: raw.Service.Runtime.Status,
		ServiceState:  raw.Service.Runtime.State,
		ServiceDetail: raw.Service.Runtime.SubState,
		RPCOK:         raw.RPC.OK,
		BindHost:      raw.Gateway.BindHost,
		Port:          port,
		DashboardURL:  gatewayDashboardURL(raw.Gateway.BindHost, port),
		AuditOK:       raw.Service.ConfigAudit.OK,
		AuditIssues:   raw.Service.ConfigAudit.Issues,
	}
	return result, nil
}

func (s *Service) Models(ctx context.Context) (Models, error) {
	local, localOK := s.modelsFromConfig()
	if localOK {
		s.decorateModelSyncStatus(&local)
	}
	statusContext, cancel := context.WithTimeout(ctx, 1500*time.Millisecond)
	defer cancel()
	statusOutput, statusErr := s.runReadOnlyCLI(statusContext, "models-status", 4*time.Second, "models", "status", "--json")
	if statusErr != nil {
		if localOK {
			return local, nil
		}
		return Models{}, statusErr
	}
	var status struct {
		DefaultModel    string   `json:"defaultModel"`
		ResolvedDefault string   `json:"resolvedDefault"`
		Fallbacks       []string `json:"fallbacks"`
		Auth            struct {
			MissingProvidersInUse []string `json:"missingProvidersInUse"`
			Providers             []struct {
				Provider string `json:"provider"`
				Profiles struct {
					Count  int `json:"count"`
					APIKey int `json:"apiKey"`
					OAuth  int `json:"oauth"`
					Token  int `json:"token"`
				} `json:"profiles"`
			} `json:"providers"`
		} `json:"auth"`
	}
	if json.Unmarshal(statusOutput, &status) != nil {
		return Models{}, ErrInvalidResponse
	}
	if localOK && strings.TrimSpace(local.DefaultModel) != "" {
		s.modelSyncMu.Lock()
		pendingState := s.modelSyncStatus.State
		s.modelSyncMu.Unlock()
		if pendingState == "failed" {
			defaultModel := strings.TrimSpace(local.DefaultModel)
			reconcileCtx, reconcileCancel := context.WithTimeout(ctx, 3*time.Second)
			ready, _ := s.configuredModelsReadyWithRefresh(
				reconcileCtx,
				defaultModel,
				map[string]bool{defaultModel: true},
				nil,
				false,
			)
			reconcileCancel()
			if ready {
				s.modelSyncMu.Lock()
				s.modelSyncStatus = ModelSyncStatus{State: "ready", SyncedAt: time.Now().UTC().Format(time.RFC3339)}
				s.modelSyncTarget = defaultModel
				s.modelSyncMu.Unlock()
			}
		}
	}
	list := struct {
		Models []Model `json:"models"`
	}{Models: fixedModels()}
	if localOK {
		known := make(map[string]bool, len(list.Models))
		for _, model := range list.Models {
			known[model.Key] = true
		}
		for _, model := range local.Models {
			if !known[model.Key] {
				list.Models = append(list.Models, model)
				known[model.Key] = true
			}
		}
	}
	providerStatuses := make(map[string]ProviderStatus, len(status.Auth.Providers))
	for _, provider := range status.Auth.Providers {
		providerStatuses[provider.Provider] = ProviderStatus{
			Provider:         provider.Provider,
			Configured:       provider.Profiles.Count > 0,
			APIKeyConfigured: provider.Profiles.APIKey > 0,
			APIKeySupported:  fixedAPIKeyProvider(provider.Provider),
			ProfileCount:     provider.Profiles.Count,
			CredentialTypes: CredentialTypes{
				APIKey: provider.Profiles.APIKey,
				OAuth:  provider.Profiles.OAuth,
				Token:  provider.Profiles.Token,
			},
		}
	}
	for _, model := range list.Models {
		provider, _, ok := strings.Cut(model.Key, "/")
		if ok && providerPattern.MatchString(provider) {
			if _, exists := providerStatuses[provider]; !exists {
				providerStatuses[provider] = ProviderStatus{Provider: provider, APIKeySupported: supportsAPIKeyProvider(provider)}
			}
		}
	}
	for index := range list.Models {
		provider, _, _ := strings.Cut(list.Models[index].Key, "/")
		configured := providerStatuses[provider].Configured
		if !configured && localOK {
			for _, localModel := range local.Models {
				if localModel.Key == list.Models[index].Key {
					configured = localModel.Available
					break
				}
			}
		}
		list.Models[index].Available = configured
		if list.Models[index].Source == "" {
			list.Models[index].Source = "fixed_catalog"
		}
		list.Models[index].Missing = !configured
	}
	providers := make([]ProviderStatus, 0, len(providerStatuses))
	for _, provider := range providerStatuses {
		providers = append(providers, provider)
	}
	sort.Slice(providers, func(i, j int) bool { return providers[i].Provider < providers[j].Provider })
	result := Models{
		CatalogVersion:   ModelCatalogVersion,
		DefaultModel:     status.DefaultModel,
		ResolvedDefault:  status.ResolvedDefault,
		Fallbacks:        status.Fallbacks,
		Configured:       status.ResolvedDefault != "" && len(status.Auth.MissingProvidersInUse) == 0,
		MissingProviders: status.Auth.MissingProvidersInUse,
		Providers:        providers,
		Models:           list.Models,
		CatalogModels:    append([]Model(nil), list.Models...),
	}
	if localOK {
		result.ProviderBaseURLs = local.ProviderBaseURLs
		// STA-100 owns the application model selection. Do not surface a
		// CLI/browser remembered model when the local configuration has no
		// selected default.
		result.DefaultModel = local.DefaultModel
		result.ResolvedDefault = local.ResolvedDefault
		if local.Configured {
			result.Configured = true
		}
		selected := map[string]bool{}
		if result.ResolvedDefault != "" {
			selected[result.ResolvedDefault] = true
		}
		if result.DefaultModel != "" {
			selected[result.DefaultModel] = true
		}
		for _, model := range local.Models {
			selected[model.Key] = true
		}
		filtered := make([]Model, 0, len(selected))
		for _, model := range result.CatalogModels {
			if selected[model.Key] {
				filtered = append(filtered, model)
			}
		}
		result.Models = filtered
	} else {
		result.LimitToConfiguredSelection()
	}
	s.decorateModelSyncStatus(&result)
	return result, nil
}

func (s *Service) ModelSnapshot() Models {
	if local, ok := s.modelsFromConfig(); ok {
		s.decorateModelSyncStatus(&local)
		return local
	}
	models := fixedModels()
	providers := make([]ProviderStatus, 0)
	seen := map[string]bool{}
	for _, model := range models {
		provider, _, _ := strings.Cut(model.Key, "/")
		if seen[provider] {
			continue
		}
		seen[provider] = true
		providers = append(providers, ProviderStatus{Provider: provider, APIKeySupported: fixedAPIKeyProvider(provider)})
	}
	sort.Slice(providers, func(i, j int) bool { return providers[i].Provider < providers[j].Provider })
	result := Models{
		CatalogVersion: ModelCatalogVersion,
		Providers:      providers,
		Models:         models,
	}
	s.decorateModelSyncStatus(&result)
	return result
}

func (s *Service) decorateModelSyncStatus(models *Models) {
	if models == nil {
		return
	}
	s.modelSyncMu.Lock()
	status := s.modelSyncStatus
	// OpenClaw's own UI can change the default model without going through
	// A100. In that case any in-flight A100 operation targets an obsolete model;
	// keep the stale failure/spinner from being shown as the current state.
	if s.modelSyncTarget != "" && strings.TrimSpace(models.DefaultModel) != "" &&
		strings.TrimSpace(models.DefaultModel) != s.modelSyncTarget &&
		(status.State == "syncing" || status.State == "failed") {
		if s.modelSyncCancel != nil {
			s.modelSyncCancel()
			s.modelSyncCancel = nil
		}
		s.modelSyncSequence++
		status = ModelSyncStatus{State: "ready", SyncedAt: time.Now().UTC().Format(time.RFC3339)}
		s.modelSyncStatus = status
		s.modelSyncTarget = strings.TrimSpace(models.DefaultModel)
	}
	s.modelSyncMu.Unlock()
	models.GatewaySyncState = status.State
	models.GatewaySyncError = status.Error
	models.GatewaySyncedAt = status.SyncedAt
}

// BeginConfiguredModelSync performs one short, lightweight Gateway check and
// moves the remaining convergence work to the background. This keeps model
// CRUD responsive on constrained ARM systems while still distinguishing a
// persisted config from one the live Gateway has actually applied.
func (s *Service) BeginConfiguredModelSync(testedModel string) ModelSyncStatus {
	defaultModel, selected, required := s.modelActivationTargets(testedModel)
	s.modelSyncMu.Lock()
	if s.modelSyncCancel != nil {
		s.modelSyncCancel()
	}
	s.modelSyncSequence++
	sequence := s.modelSyncSequence
	ctx, cancel := context.WithTimeout(s.runtimeContext(), 3*time.Minute)
	s.modelSyncCancel = cancel
	s.modelSyncStatus = ModelSyncStatus{State: "syncing"}
	s.modelSyncTarget = defaultModel
	s.modelSyncMu.Unlock()

	quickCtx, quickCancel := context.WithTimeout(ctx, 5*time.Second)
	ready, _ := s.configuredModelsReadyWithRefresh(quickCtx, defaultModel, selected, required, false)
	quickCancel()
	if ready {
		s.finishModelSync(sequence, nil)
		cancel()
		return s.ModelSyncStatus()
	}

	go func() {
		// The configuration is already persisted. Keep the live convergence work
		// exclusive so a slow ARM model reload cannot overlap a channel install,
		// QR finalization, or another configuration change.
		err := s.runDeferredOpenClawOperation(ctx, "model-sync", "", func() error {
			_, err := s.activateConfiguredModelsForChange(ctx, false, required, 45*time.Second)
			return err
		})
		s.finishModelSync(sequence, err)
		cancel()
	}()
	return s.ModelSyncStatus()
}

func (s *Service) ModelSyncStatus() ModelSyncStatus {
	s.modelSyncMu.Lock()
	defer s.modelSyncMu.Unlock()
	return s.modelSyncStatus
}

// WaitForModelSync serializes a subsequent model mutation behind the previous
// background Gateway activation. Without this wait, a second model save can
// patch the config while the first activation is still refreshing the live
// catalog, which is especially visible on constrained ARM systems.
func (s *Service) WaitForModelSync(ctx context.Context) error {
	ticker := time.NewTicker(500 * time.Millisecond)
	defer ticker.Stop()
	for {
		if s.ModelSyncStatus().State != "syncing" {
			return nil
		}
		select {
		case <-ctx.Done():
			return fmt.Errorf("等待 OpenClaw 模型同步完成超时: %w", ctx.Err())
		case <-ticker.C:
		}
	}
}

func (s *Service) finishModelSync(sequence uint64, err error) {
	s.modelSyncMu.Lock()
	defer s.modelSyncMu.Unlock()
	if sequence != s.modelSyncSequence {
		return
	}
	if err != nil {
		s.modelSyncStatus = ModelSyncStatus{State: "failed", Error: tail(err.Error(), 500)}
		return
	}
	s.modelSyncStatus = ModelSyncStatus{State: "ready", SyncedAt: time.Now().UTC().Format(time.RFC3339)}
}

func (s *Service) modelActivationTargets(testedModel string) (string, map[string]bool, map[string]bool) {
	snapshot := s.ModelSnapshot()
	// Gateway model catalogs can lag behind a config patch, especially on ARM.
	// The default model is the user-visible activation contract; requiring every
	// optional allow-list entry here caused false sync failures after a switch.
	selected := make(map[string]bool, 1)
	if model := strings.TrimSpace(snapshot.DefaultModel); model != "" {
		selected[model] = true
	}
	required := map[string]bool{}
	if testedModel = strings.TrimSpace(testedModel); testedModel != "" {
		required[testedModel] = true
	}
	return strings.TrimSpace(snapshot.DefaultModel), selected, required
}

// ActivateConfiguredModels first accepts OpenClaw's model-config hot reload
// and falls back to a portable Gateway restart only when the live runtime does
// not apply it. This keeps ordinary model CRUD fast without weakening the
// readiness guarantee needed on slower ARM systems.
func (s *Service) ActivateConfiguredModels(ctx context.Context) error {
	_, err := s.ActivateConfiguredModelsForChange(ctx, false)
	return err
}

// ActivateConfiguredModelsForChange forces a restart when an external
// provider plugin was installed or enabled. It reports whether a restart was
// performed so callers do not claim that a successful hot reload restarted
// the Gateway.
func (s *Service) ActivateConfiguredModelsForChange(ctx context.Context, restartRequired bool) (bool, error) {
	return s.activateConfiguredModelsForChange(ctx, restartRequired, nil, 20*time.Second)
}

// ActivateTestedModel applies model configuration while additionally requiring
// the model that just passed the provider probe to be available in OpenClaw.
// Other selected models must remain visible but do not block this test merely
// because their separate credentials are currently unavailable.
func (s *Service) ActivateTestedModel(ctx context.Context, restartRequired bool, modelID string) (bool, error) {
	requiredAvailable := map[string]bool{}
	if modelID = strings.TrimSpace(modelID); modelID != "" {
		requiredAvailable[modelID] = true
	}
	return s.activateConfiguredModelsForChange(ctx, restartRequired, requiredAvailable, 20*time.Second)
}

func (s *Service) activateConfiguredModelsForChange(ctx context.Context, restartRequired bool, requiredAvailable map[string]bool, hotReloadTimeout time.Duration) (bool, error) {
	snapshot := s.ModelSnapshot()
	// The selected-model allow-list is intentionally not used as the readiness
	// gate. OpenClaw 6.8 may expose optional models lazily, while the default
	// model can already serve chat traffic. Requiring every optional entry made
	// a normal model switch report a false synchronization failure.
	selected := make([]string, 0, 1)
	if defaultModel := strings.TrimSpace(snapshot.DefaultModel); defaultModel != "" {
		selected = append(selected, defaultModel)
	}
	if !restartRequired {
		hotReloadCtx, cancel := context.WithTimeout(ctx, hotReloadTimeout)
		err := s.waitForConfiguredModels(hotReloadCtx, snapshot.DefaultModel, selected, requiredAvailable, false)
		cancel()
		if err == nil {
			return false, nil
		}
		if ctx.Err() != nil {
			return false, err
		}
	}
	if err := s.RestartGatewayForConfig(ctx); err != nil {
		return false, err
	}
	return true, s.waitForConfiguredModels(ctx, snapshot.DefaultModel, selected, requiredAvailable, true)
}

func (s *Service) waitForConfiguredModels(ctx context.Context, defaultModel string, selectedModels []string, requiredAvailable map[string]bool, refresh bool) error {
	defaultModel = strings.TrimSpace(defaultModel)
	expected := make(map[string]bool, len(selectedModels))
	for _, modelID := range selectedModels {
		if modelID = strings.TrimSpace(modelID); modelID != "" {
			expected[modelID] = true
		}
	}
	var lastErr error
	for {
		ready, err := s.configuredModelsReadyWithRefresh(ctx, defaultModel, expected, requiredAvailable, refresh)
		if ready {
			return nil
		}
		if err != nil {
			lastErr = err
		}
		select {
		case <-ctx.Done():
			if lastErr != nil {
				return fmt.Errorf("OpenClaw 模型激活超时: %v: %w", lastErr, ctx.Err())
			}
			return fmt.Errorf("OpenClaw 模型激活超时: %w", ctx.Err())
		case <-time.After(2 * time.Second):
		}
	}
}

func (s *Service) configuredModelsReady(ctx context.Context, defaultModel string, expected map[string]bool) (bool, error) {
	return s.configuredModelsReadyWithRefresh(ctx, defaultModel, expected, expected, true)
}

func (s *Service) configuredModelsReadyWithRefresh(ctx context.Context, defaultModel string, expected, requiredAvailable map[string]bool, refresh bool) (bool, error) {
	configCtx, cancelConfig := context.WithTimeout(ctx, 5*time.Second)
	configOutput, err := s.modelActivationGatewayCall(configCtx, "config.get", map[string]any{})
	cancelConfig()
	if err != nil {
		return false, err
	}
	var liveConfig struct {
		ConfigRevisionHash string `json:"configRevisionHash"`
		AppliedConfigHash  string `json:"appliedConfigHash"`
		// OpenClaw 2026.6.8 exposes the authoritative applied snapshot as a
		// single `hash`; the revision pair belongs to newer Gateway builds.
		Hash   string `json:"hash"`
		Config struct {
			Agents struct {
				Defaults struct {
					Model json.RawMessage `json:"model"`
				} `json:"defaults"`
			} `json:"agents"`
		} `json:"config"`
	}
	if err := json.Unmarshal(configOutput, &liveConfig); err != nil {
		return false, fmt.Errorf("%w: gateway config.get: %v", ErrInvalidResponse, err)
	}
	if liveConfig.ConfigRevisionHash != "" || liveConfig.AppliedConfigHash != "" {
		if liveConfig.ConfigRevisionHash == "" || liveConfig.ConfigRevisionHash != liveConfig.AppliedConfigHash {
			return false, nil
		}
	} else if strings.TrimSpace(liveConfig.Hash) == "" {
		return false, nil
	}
	if activeDefault := strings.TrimSpace(parseModelReference(liveConfig.Config.Agents.Defaults.Model)); activeDefault != defaultModel {
		return false, nil
	}
	if len(expected) == 0 {
		return true, nil
	}
	modelsCtx, cancelModels := context.WithTimeout(ctx, 8*time.Second)
	// OpenClaw 2026.6.8 exposes models.list without the newer view/refresh/
	// agentId parameters. Passing those fields makes an otherwise healthy
	// Gateway reject the request with INVALID_REQUEST, which used to surface as
	// a false "OpenClaw sync failed" state after a model switch.
	_ = refresh
	modelsOutput, err := s.modelActivationGatewayCall(modelsCtx, "models.list", map[string]any{})
	cancelModels()
	if err != nil {
		return false, err
	}
	var liveModels struct {
		Models []struct {
			ID        string `json:"id"`
			Provider  string `json:"provider"`
			Available *bool  `json:"available"`
		} `json:"models"`
	}
	if err := json.Unmarshal(modelsOutput, &liveModels); err != nil {
		return false, fmt.Errorf("%w: gateway models.list: %v", ErrInvalidResponse, err)
	}
	found := make(map[string]bool, len(liveModels.Models))
	available := make(map[string]bool, len(liveModels.Models))
	for _, model := range liveModels.Models {
		id := strings.TrimSpace(model.ID)
		provider := strings.TrimSpace(model.Provider)
		key := id
		if !strings.Contains(id, "/") && provider != "" {
			key = provider + "/" + id
		}
		found[key] = true
		available[key] = model.Available == nil || *model.Available
	}
	for modelID := range expected {
		if !found[modelID] {
			return false, nil
		}
	}
	for modelID := range requiredAvailable {
		if !available[modelID] {
			return false, nil
		}
	}
	return true, nil
}

func (s *Service) modelActivationGatewayCall(ctx context.Context, method string, params any) (json.RawMessage, error) {
	if s.modelGatewayCall != nil {
		return s.modelGatewayCall(ctx, method, params)
	}
	return s.gatewayCall(ctx, method, params)
}

func (s *Service) modelsFromConfig() (Models, bool) {
	if s.configPath == "" {
		return Models{}, false
	}
	contents, err := os.ReadFile(s.configPath)
	if err != nil {
		return Models{}, false
	}
	var config struct {
		Agents struct {
			Defaults struct {
				Model  json.RawMessage        `json:"model"`
				Models map[string]interface{} `json:"models"`
			} `json:"defaults"`
		} `json:"agents"`
		Models struct {
			Providers map[string]struct {
				BaseURL string          `json:"baseUrl"`
				APIKey  json.RawMessage `json:"apiKey"`
				Models  []struct {
					ID            string   `json:"id"`
					Name          string   `json:"name"`
					Input         []string `json:"input"`
					ContextWindow int      `json:"contextWindow"`
				} `json:"models"`
			} `json:"providers"`
		} `json:"models"`
		Auth struct {
			Profiles map[string]struct {
				Provider string `json:"provider"`
				Mode     string `json:"mode"`
			} `json:"profiles"`
		} `json:"auth"`
	}
	if err := json.Unmarshal(contents, &config); err != nil {
		return Models{}, false
	}
	models := fixedModels()
	known := make(map[string]bool, len(models))
	for _, model := range models {
		known[model.Key] = true
	}
	providerConfigured := map[string]ProviderStatus{}
	providerBaseURLs := map[string]string{}
	for _, model := range models {
		provider, _, _ := strings.Cut(model.Key, "/")
		if _, exists := providerConfigured[provider]; !exists {
			providerConfigured[provider] = ProviderStatus{Provider: provider, APIKeySupported: supportsAPIKeyProvider(provider)}
		}
	}
	for provider, definition := range config.Models.Providers {
		status := providerConfigured[provider]
		status.Provider = provider
		status.APIKeySupported = supportsAPIKeyProvider(provider)
		if rawAPIKeyConfigured(definition.APIKey) {
			status.Configured = true
			status.APIKeyConfigured = true
			status.CredentialTypes.APIKey = 1
			status.ProfileCount = 1
		}
		providerConfigured[provider] = status
		if baseURL := strings.TrimSpace(definition.BaseURL); baseURL != "" {
			providerBaseURLs[provider] = baseURL
		}
		for _, item := range definition.Models {
			key := configuredCatalogModelKey(provider, strings.TrimSpace(item.ID))
			if item.ID == "" || known[key] {
				continue
			}
			input := strings.Join(item.Input, "+")
			if input == "" {
				input = "text"
			}
			models = append(models, Model{Key: key, Name: firstNonEmpty(item.Name, item.ID), Input: input, ContextWindow: item.ContextWindow, Source: "configured", Available: true})
			known[key] = true
		}
	}
	for profileID, profile := range config.Auth.Profiles {
		provider := strings.TrimSpace(profile.Provider)
		if provider == "" {
			provider = strings.SplitN(profileID, ":", 2)[0]
		}
		if provider == "" {
			continue
		}
		status := providerConfigured[provider]
		status.Provider = provider
		status.Configured = true
		switch strings.ToLower(strings.TrimSpace(profile.Mode)) {
		case "oauth":
			status.CredentialTypes.OAuth++
		case "token":
			status.CredentialTypes.Token++
		default:
			status.APIKeyConfigured = true
			status.CredentialTypes.APIKey++
		}
		status.ProfileCount++
		status.APIKeySupported = supportsAPIKeyProvider(provider)
		providerConfigured[provider] = status
	}
	for index := range models {
		provider, _, _ := strings.Cut(models[index].Key, "/")
		status := providerConfigured[provider]
		models[index].Available = status.Configured
		models[index].Missing = !models[index].Available
		if models[index].Source == "" {
			models[index].Source = "fixed_catalog"
		}
	}
	providers := make([]ProviderStatus, 0, len(providerConfigured))
	for _, status := range providerConfigured {
		providers = append(providers, status)
	}
	sort.Slice(providers, func(i, j int) bool { return providers[i].Provider < providers[j].Provider })
	defaultModel := parseModelReference(config.Agents.Defaults.Model)
	// `agents.defaults.models` is an allow-list, not a default-model setting.
	// Selecting its first map item made a default-less configuration report a
	// random stale model after refresh.
	selectedModels := map[string]bool{}
	if defaultModel != "" {
		selectedModels[defaultModel] = true
	}
	for model := range config.Agents.Defaults.Models {
		if strings.TrimSpace(model) != "" {
			selectedModels[strings.TrimSpace(model)] = true
		}
	}
	configuredModels := make([]Model, 0, len(selectedModels))
	for _, model := range models {
		if selectedModels[model.Key] {
			configuredModels = append(configuredModels, model)
		}
	}
	configured := false
	for _, provider := range providerConfigured {
		if provider.Configured {
			configured = true
			break
		}
	}
	return Models{
		CatalogVersion:   ModelCatalogVersion,
		DefaultModel:     defaultModel,
		ResolvedDefault:  defaultModel,
		Configured:       configured,
		Providers:        providers,
		Models:           append([]Model(nil), models...),
		ConfiguredModels: configuredModels,
		CatalogModels:    append([]Model(nil), models...),
		ProviderBaseURLs: providerBaseURLs,
	}, true
}

// ProbeProviderAuth asks the bundled OpenClaw runtime to probe a provider's
// native credential path. It is intentionally explicit because it starts a
// CLI process only when the operator clicks the model test action; normal
// status polling remains read-only and does not invoke a probe.
func (s *Service) ProbeProviderAuth(ctx context.Context, provider, modelID string) error {
	provider = strings.TrimSpace(strings.ToLower(provider))
	if !providerPattern.MatchString(provider) {
		return ErrInvalidProvider
	}
	if provider != "openai" {
		return ErrInvalidProvider
	}
	if !modelIDPattern.MatchString(modelID) || !strings.HasPrefix(modelID, provider+"/") {
		return ErrInvalidModel
	}
	// OpenClaw 2026.6.8 probes the first configured model for a provider and
	// has no --probe-model option. Use a private, short-lived config snapshot
	// to select this model, leaving the live default, channels and auth untouched.
	raw, err := os.ReadFile(s.configPath)
	if err != nil {
		return fmt.Errorf("读取模型测试配置失败: %w", err)
	}
	var config map[string]any
	if json.Unmarshal(raw, &config) != nil || config == nil {
		return ErrInvalidResponse
	}
	agents := ensureObject(config, "agents")
	defaults := ensureObject(agents, "defaults")
	defaults["model"] = map[string]any{"primary": modelID}
	ensureObject(defaults, "models")[modelID] = map[string]any{}
	clearMainAgentModelOverride(agents)
	// Terra is newer than the pinned runtime's catalog. A test before Save
	// needs its definition too, but only inside this disposable snapshot.
	if modelID == "openai/gpt-6.1-terra" {
		providers := ensureObject(ensureObject(config, "models"), "providers")
		providerConfig := ensureObject(providers, provider)
		ensureFixedProviderConfig(providerConfig, provider)
		rows, _ := providerConfig["models"].([]any)
		found := false
		for _, row := range rows {
			entry, _ := row.(map[string]any)
			if stringValue(entry["id"]) == ModelRequestID(modelID) {
				found = true
			}
		}
		if !found {
			providerConfig["models"] = append(rows, configuredCatalogModel(modelID))
		}
	}
	data, err := json.Marshal(config)
	if err != nil {
		return ErrInvalidResponse
	}
	file, err := os.CreateTemp(filepath.Dir(s.configPath), ".a100-model-probe-*.json")
	if err != nil {
		return fmt.Errorf("创建模型测试配置失败: %w", err)
	}
	defer os.Remove(file.Name())
	_, writeErr := file.Write(data)
	closeErr := file.Close()
	if writeErr != nil || closeErr != nil {
		return fmt.Errorf("创建模型测试配置失败")
	}
	output, err := s.runWithCommandEnv(ctx, nil, map[string]string{"OPENCLAW_CONFIG_PATH": file.Name()},
		"models", "status", "--json", "--probe", "--probe-provider", provider,
		"--probe-timeout", "30000", "--probe-max-tokens", "32", "--probe-concurrency", "1")
	if err != nil {
		return fmt.Errorf("验证 OpenClaw %s OAuth 凭据失败: %w", provider, err)
	}
	return validateNativeModelAuthProbe(output, provider, modelID)
}

// validateOpenAIAuthProbe inspects the structured result returned by
// `models status --probe`. That command reports provider failures in JSON and
// can still exit successfully, so its process exit status is not evidence that
// a ChatGPT/Codex credential can actually run a model.
func validateOpenAIAuthProbe(output []byte) error {
	return validateNativeModelAuthProbe(output, "openai", "")
}

func validateNativeModelAuthProbe(output []byte, provider, modelID string) error {
	var report struct {
		Auth struct {
			Probes struct {
				Results []struct {
					Provider string `json:"provider"`
					Model    string `json:"model"`
					Status   string `json:"status"`
				} `json:"results"`
			} `json:"probes"`
		} `json:"auth"`
	}
	if err := json.Unmarshal(output, &report); err != nil {
		return fmt.Errorf("OpenAI OAuth 探测结果无法解析: %w", err)
	}
	seen := false
	failure := ""
	for _, result := range report.Auth.Probes.Results {
		if !strings.EqualFold(strings.TrimSpace(result.Provider), provider) || (modelID != "" && result.Model != modelID) {
			continue
		}
		seen = true
		switch strings.ToLower(strings.TrimSpace(result.Status)) {
		case "ok":
			return nil
		case "auth":
			failure = "OpenAI OAuth 认证失败，请重新登录 ChatGPT/Codex"
		case "rate_limit":
			failure = "模型提供商当前触发限流，请稍后重试或检查账户并发限制"
		case "billing":
			failure = "模型提供商账户余额或额度不足，请充值或更换有额度的凭据"
		case "timeout":
			failure = "真实模型调用超时，请检查网络、提供商服务或模型响应状态"
		case "format", "no_model":
			failure = "当前凭据无权使用所选模型，或模型 ID 已失效"
		default:
			if failure == "" {
				failure = "OpenAI/Codex OAuth 凭据验证失败"
			}
		}
	}
	if !seen {
		return fmt.Errorf("OpenAI OAuth 探测未返回可用结果")
	}
	return fmt.Errorf("%s", failure)
}

func supportsAPIKeyProvider(provider string) bool {
	provider = strings.ToLower(strings.TrimSpace(provider))
	return fixedAPIKeyProvider(provider)
}

func (s *Service) SetDefaultModel(ctx context.Context, modelID string) error {
	modelID = strings.TrimSpace(modelID)
	if !modelIDPattern.MatchString(modelID) {
		return ErrInvalidModel
	}
	if !s.modelAvailable(ctx, modelID) {
		return ErrModelUnavailable
	}
	_, err := s.run(ctx, nil, "models", "set", modelID)
	return err
}

func (s *Service) SetConfiguredDefaultModel(modelID string) error {
	modelID = strings.TrimSpace(modelID)
	if !modelIDPattern.MatchString(modelID) {
		return ErrInvalidModel
	}
	if !s.configuredModelAvailable(modelID) {
		return ErrModelUnavailable
	}
	return s.applyDefaultModelConfig(modelID)
}

func (s *Service) SetConfiguredModelSelection(defaultModel string, selectedModels []string) error {
	defaultModel = strings.TrimSpace(defaultModel)
	if !modelIDPattern.MatchString(defaultModel) {
		return ErrInvalidModel
	}
	seen := map[string]bool{}
	models := make([]string, 0, len(selectedModels)+1)
	for _, modelID := range append([]string{defaultModel}, selectedModels...) {
		modelID = strings.TrimSpace(modelID)
		if modelID == "" || seen[modelID] {
			continue
		}
		if !modelIDPattern.MatchString(modelID) {
			return ErrInvalidModel
		}
		if !s.configuredModelAvailable(modelID) {
			return ErrModelUnavailable
		}
		seen[modelID] = true
		models = append(models, modelID)
	}
	if len(models) == 0 {
		return ErrInvalidModel
	}
	return s.applyModelSelectionConfig(defaultModel, models)
}

// SetConfiguredModels persists model records without selecting a default.
// This is used for API keys that are saved before their real connectivity test
// has passed. Agents will remain unavailable until a tested model is selected.
func (s *Service) SetConfiguredModels(selectedModels []string) error {
	seen := map[string]bool{}
	models := make([]string, 0, len(selectedModels))
	for _, modelID := range selectedModels {
		modelID = strings.TrimSpace(modelID)
		if modelID == "" || seen[modelID] {
			continue
		}
		if !modelIDPattern.MatchString(modelID) || !s.configuredModelAvailable(modelID) {
			return ErrModelUnavailable
		}
		seen[modelID] = true
		models = append(models, modelID)
	}
	if len(models) == 0 {
		return ErrInvalidModel
	}
	// Do not erase a default that was configured before STA-100 started
	// recording probe states. A later successful probe can still replace it
	// explicitly, while a failed save remains non-destructive.
	defaultModel := s.configuredDefaultModel()
	if defaultModel != "" {
		if !s.configuredModelAvailable(defaultModel) {
			defaultModel = ""
		} else if !seen[defaultModel] {
			models = append([]string{defaultModel}, models...)
		}
	}
	return s.applyModelSelectionConfig(defaultModel, models)
}

func (s *Service) configuredDefaultModel() string {
	if s.configPath == "" {
		return ""
	}
	raw, err := os.ReadFile(s.configPath)
	if err != nil {
		return ""
	}
	var config struct {
		Agents struct {
			Defaults struct {
				Model json.RawMessage `json:"model"`
			} `json:"defaults"`
		} `json:"agents"`
	}
	if json.Unmarshal(raw, &config) != nil {
		return ""
	}
	return strings.TrimSpace(parseModelReference(config.Agents.Defaults.Model))
}

// RepairConfiguredProviderModels upgrades selections written by older A100
// releases so plugin-backed models resolve in the embedded agent immediately.
func (s *Service) RepairConfiguredProviderModels() error {
	if s.configPath == "" {
		return nil
	}
	raw, err := os.ReadFile(s.configPath)
	if err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return err
	}
	var config map[string]any
	if err := json.Unmarshal(raw, &config); err != nil {
		return fmt.Errorf("%w: openclaw config: %v", ErrInvalidResponse, err)
	}
	selected := configuredModelSelections(config)
	before, _ := json.Marshal(config)
	ensureConfiguredProviderModels(config, selected)
	if len(selected) > 0 {
		syncConfiguredModelPolicy(config, selected)
	}
	after, _ := json.Marshal(config)
	if bytes.Equal(before, after) {
		return nil
	}
	data, err := json.MarshalIndent(config, "", "  ")
	if err != nil {
		return err
	}
	return writeFileAtomic(s.configPath, append(data, '\n'), 0o600)
}

func configuredModelSelections(config map[string]any) []string {
	agents, _ := config["agents"].(map[string]any)
	defaults, _ := agents["defaults"].(map[string]any)
	configured, _ := defaults["models"].(map[string]any)
	selected := make([]string, 0, len(configured)+1)
	seen := map[string]bool{}
	for modelID := range configured {
		modelID = strings.TrimSpace(modelID)
		if !modelIDPattern.MatchString(modelID) {
			continue
		}
		selected = append(selected, modelID)
		seen[modelID] = true
	}
	defaultModel := strings.TrimSpace(parseModelReferenceValue(defaults["model"]))
	if modelIDPattern.MatchString(defaultModel) && !seen[defaultModel] {
		selected = append(selected, defaultModel)
	}
	sort.Strings(selected)
	return selected
}

func parseModelReferenceValue(value any) string {
	raw, err := json.Marshal(value)
	if err != nil {
		return ""
	}
	return parseModelReference(raw)
}

func (s *Service) ClearConfiguredModelSelection() error {
	if s.configPath == "" {
		return ErrUnavailable
	}
	raw, err := os.ReadFile(s.configPath)
	if err != nil {
		if !os.IsNotExist(err) {
			return err
		}
		raw = []byte("{}")
	}
	var config map[string]any
	if len(strings.TrimSpace(string(raw))) == 0 {
		config = map[string]any{}
	} else if err := json.Unmarshal(raw, &config); err != nil {
		return fmt.Errorf("%w: openclaw config: %v", ErrInvalidResponse, err)
	}
	agents := ensureObject(config, "agents")
	defaults := ensureObject(agents, "defaults")
	delete(defaults, "model")
	defaults["models"] = map[string]any{}
	delete(defaults, "modelPolicy")
	clearMainAgentModelOverride(agents)
	// Remove provider-side catalog rows created by A100 as well. Otherwise
	// providers such as MiniMax can restore a removed model during reload.
	ensureConfiguredProviderModels(config, nil)
	data, err := json.MarshalIndent(config, "", "  ")
	if err != nil {
		return err
	}
	return writeFileAtomic(s.configPath, append(data, '\n'), 0o600)
}

func (s *Service) SetProviderBaseURL(provider, baseURL string) error {
	provider = strings.TrimSpace(strings.ToLower(provider))
	baseURL = strings.TrimSpace(baseURL)
	if !providerPattern.MatchString(provider) {
		return ErrInvalidProvider
	}
	if baseURL != "" {
		parsed, err := url.Parse(baseURL)
		if err != nil || parsed.Scheme != "https" || parsed.Host == "" {
			return ErrInvalidResponse
		}
	}
	return s.applyProviderBaseURLConfig(provider, baseURL)
}

// ConfigureIMAPAccount writes the native OpenClaw 6.8 IMAP trigger
// configuration. OpenClaw treats the mailbox password as an authorization
// code/app password and requires an agentId; allowedSenders is intentionally
// explicit because an empty allowlist disables inbound dispatch.
func (s *Service) ConfigureIMAPAccount(ctx context.Context, accountID string, account map[string]any) error {
	accountID = strings.TrimSpace(accountID)
	if accountID == "" || !agentIDPattern.MatchString(accountID) {
		return ErrInvalidResponse
	}
	if s.configPath == "" {
		return ErrUnavailable
	}
	raw, err := os.ReadFile(s.configPath)
	if err != nil {
		return err
	}
	var config map[string]any
	if len(strings.TrimSpace(string(raw))) == 0 {
		config = map[string]any{}
	} else if err := json.Unmarshal(raw, &config); err != nil {
		return fmt.Errorf("%w: openclaw config: %v", ErrInvalidResponse, err)
	}
	plugins := ensureObject(config, "plugins")
	entries := ensureObject(plugins, "entries")
	imap := ensureObject(entries, "imap")
	imap["enabled"] = true
	imapConfig := ensureObject(imap, "config")
	accounts := ensureObject(imapConfig, "accounts")
	accounts[accountID] = account
	data, err := json.MarshalIndent(config, "", "  ")
	if err != nil {
		return err
	}
	if err := writeFileAtomic(s.configPath, append(data, '\n'), 0o600); err != nil {
		return err
	}
	// Use the native CLI so plugin activation follows OpenClaw's own config
	// migration and validation path. The command is idempotent.
	if _, err := s.run(ctx, nil, "plugins", "enable", "imap"); err != nil {
		return err
	}
	return nil
}

// RemoveIMAPAccount removes one native IMAP account. It leaves other mailbox
// accounts untouched and disables the bundled plugin only after the last one
// has been removed.
func (s *Service) RemoveIMAPAccount(ctx context.Context, accountID string) error {
	accountID = strings.TrimSpace(accountID)
	if accountID == "" || !agentIDPattern.MatchString(accountID) {
		return ErrInvalidResponse
	}
	if s.configPath == "" {
		return ErrUnavailable
	}
	raw, err := os.ReadFile(s.configPath)
	if err != nil {
		return err
	}
	var config map[string]any
	if len(strings.TrimSpace(string(raw))) == 0 {
		config = map[string]any{}
	} else if err := json.Unmarshal(raw, &config); err != nil {
		return fmt.Errorf("%w: openclaw config: %v", ErrInvalidResponse, err)
	}
	plugins := ensureObject(config, "plugins")
	entries := ensureObject(plugins, "entries")
	imap := ensureObject(entries, "imap")
	imapConfig := ensureObject(imap, "config")
	accounts := ensureObject(imapConfig, "accounts")
	delete(accounts, accountID)
	lastAccount := len(accounts) == 0
	if lastAccount {
		imap["enabled"] = false
	}
	data, err := json.MarshalIndent(config, "", "  ")
	if err != nil {
		return err
	}
	if err := writeFileAtomic(s.configPath, append(data, '\n'), 0o600); err != nil {
		return err
	}
	if lastAccount {
		if _, err := s.run(ctx, nil, "plugins", "disable", "imap"); err != nil {
			return err
		}
	}
	return nil
}

// StoreSecret writes a secret into OpenClaw's SQLite secret store without
// placing its value on the process command line or in openclaw.json.
func (s *Service) StoreSecret(ctx context.Context, name, value string) error {
	name = strings.TrimSpace(name)
	if name == "" || strings.TrimSpace(value) == "" || s.bin == "" {
		return ErrInvalidResponse
	}
	dir := s.stateDirPath
	if dir == "" {
		dir = os.TempDir()
	}
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	file, err := os.CreateTemp(dir, ".openclaw-secret-")
	if err != nil {
		return err
	}
	path := file.Name()
	defer os.Remove(path)
	if err := file.Chmod(0o600); err != nil {
		file.Close()
		return err
	}
	if _, err := file.WriteString(value); err != nil {
		file.Close()
		return err
	}
	if err := file.Close(); err != nil {
		return err
	}
	_, err = s.run(ctx, nil, "secrets", "store", "set", name, "--kind", "secret", "--value-file", path)
	return err
}

func (s *Service) modelAvailable(ctx context.Context, modelID string) bool {
	if provider, _, ok := strings.Cut(modelID, "/"); ok && s.providerConfigured(provider) {
		for _, model := range fixedModelCatalog {
			if model.Key == modelID {
				return true
			}
		}
	}
	models, err := s.Models(ctx)
	if err == nil {
		for _, model := range append(append([]Model(nil), models.Models...), models.CatalogModels...) {
			if model.Key == modelID {
				return model.Available
			}
		}
	}
	return s.configuredModel(modelID)
}

func (s *Service) configuredModelAvailable(modelID string) bool {
	_, _, ok := strings.Cut(modelID, "/")
	if !ok {
		return false
	}
	for _, model := range fixedModelCatalog {
		if model.Key == modelID {
			return true
		}
	}
	return s.configuredModel(modelID)
}

func (s *Service) providerConfigured(provider string) bool {
	if s.configPath == "" {
		return false
	}
	raw, err := os.ReadFile(s.configPath)
	if err != nil {
		return false
	}
	var config struct {
		Models struct {
			Providers map[string]struct {
				APIKey json.RawMessage `json:"apiKey"`
			} `json:"providers"`
		} `json:"models"`
		Auth struct {
			Profiles map[string]struct {
				Provider string `json:"provider"`
			} `json:"profiles"`
		} `json:"auth"`
	}
	if json.Unmarshal(raw, &config) != nil {
		return false
	}
	if rawAPIKeyConfigured(config.Models.Providers[provider].APIKey) {
		return true
	}
	for profileID, profile := range config.Auth.Profiles {
		value := strings.TrimSpace(profile.Provider)
		if value == "" {
			value = strings.SplitN(profileID, ":", 2)[0]
		}
		if value == provider {
			return true
		}
	}
	return false
}

func (s *Service) configuredModel(modelID string) bool {
	raw, err := os.ReadFile(s.configPath)
	if err != nil {
		return false
	}
	var config struct {
		Models struct {
			Providers map[string]struct {
				Models []struct {
					ID string `json:"id"`
				} `json:"models"`
			} `json:"providers"`
		} `json:"models"`
	}
	if json.Unmarshal(raw, &config) != nil {
		return false
	}
	provider, model, ok := strings.Cut(modelID, "/")
	if !ok {
		return false
	}
	for _, entry := range config.Models.Providers[provider].Models {
		if entry.ID == model {
			return true
		}
	}
	return false
}

func (s *Service) SaveAPIKey(ctx context.Context, provider, apiKey string) (string, error) {
	provider = strings.TrimSpace(strings.ToLower(provider))
	apiKey = strings.TrimSpace(apiKey)
	if !providerPattern.MatchString(provider) {
		return "", ErrInvalidProvider
	}
	if !supportsAPIKeyProvider(provider) {
		return "", ErrInvalidProvider
	}
	if len(apiKey) < 8 || len(apiKey) > 8192 || strings.ContainsAny(apiKey, "\r\n\x00") {
		return "", ErrInvalidAPIKey
	}
	if err := s.EnsureProviderPlugin(ctx, provider); err != nil {
		return "", err
	}
	profileID := provider + ":default"
	if err := s.saveAPIKeyProfile(ctx, provider, profileID, apiKey); err != nil {
		return "", err
	}
	// Verify through OpenClaw itself rather than treating a JSON config entry as
	// proof that the running agent can read the credential database.
	if err := s.verifyAPIKeyProfile(ctx, provider); err != nil {
		return "", err
	}
	return profileID, nil
}

func (s *Service) verifyAPIKeyProfile(ctx context.Context, provider string) error {
	out, err := s.runReadOnlyCLI(ctx, "models-status", 4*time.Second, "models", "status", "--json")
	if err != nil {
		return fmt.Errorf("验证 OpenClaw API Key 失败: %w", err)
	}
	var status struct {
		Auth struct {
			Providers []struct {
				Provider string `json:"provider"`
				Profiles struct {
					APIKey int `json:"apiKey"`
				} `json:"profiles"`
			} `json:"providers"`
		} `json:"auth"`
	}
	if err := json.Unmarshal(out, &status); err != nil {
		return fmt.Errorf("验证 OpenClaw API Key 失败: %w", err)
	}
	for _, entry := range status.Auth.Providers {
		if strings.EqualFold(strings.TrimSpace(entry.Provider), provider) && entry.Profiles.APIKey > 0 {
			return nil
		}
	}
	return fmt.Errorf("验证 OpenClaw API Key 失败: provider %q 未在主 Agent 认证库中生效", provider)
}

func (s *Service) ConfigureWebSearchForModelProvider(ctx context.Context, provider, apiKey string) error {
	provider = strings.TrimSpace(strings.ToLower(provider))
	webSearchProvider, ok := webSearchProviderForModelProvider(provider)
	if !ok {
		return nil
	}
	if !providerPattern.MatchString(provider) {
		return ErrInvalidProvider
	}
	apiKey = strings.TrimSpace(apiKey)
	if apiKey == "" {
		savedAPIKey, err := s.LoadAPIKey(ctx, provider)
		if err != nil {
			return err
		}
		apiKey = savedAPIKey
	}
	if len(apiKey) < 8 || len(apiKey) > 8192 || strings.ContainsAny(apiKey, "\r\n\x00") {
		return ErrInvalidAPIKey
	}
	return s.applyWebSearchProviderConfig(provider, webSearchProvider, apiKey)
}

func (s *Service) LoadAPIKey(ctx context.Context, provider string) (string, error) {
	provider = strings.TrimSpace(strings.ToLower(provider))
	if !providerPattern.MatchString(provider) {
		return "", ErrInvalidProvider
	}
	if apiKey, err := s.loadProviderAPIKeyFromConfig(provider); err == nil {
		return apiKey, nil
	}
	store, err := s.authProfileStoreLocation(ctx)
	if err != nil {
		return "", err
	}
	return readAuthProfileAPIKey(ctx, store, provider, provider+":default")
}

func (s *Service) loadProviderAPIKeyFromConfig(provider string) (string, error) {
	raw, err := os.ReadFile(s.configPath)
	if err != nil {
		return "", err
	}
	var config struct {
		Models struct {
			Providers map[string]struct {
				APIKey string `json:"apiKey"`
			} `json:"providers"`
		} `json:"models"`
	}
	if err := json.Unmarshal(raw, &config); err != nil {
		return "", err
	}
	apiKey := strings.TrimSpace(config.Models.Providers[provider].APIKey)
	if apiKey == "" {
		return "", ErrInvalidAPIKey
	}
	return apiKey, nil
}

func rawAPIKeyConfigured(raw json.RawMessage) bool {
	if len(raw) == 0 || string(raw) == "null" {
		return false
	}
	var value string
	return json.Unmarshal(raw, &value) == nil && strings.TrimSpace(value) != ""
}

// DeleteAPIKey removes the default API-key profile for a provider from the
// same OpenClaw credential store used by SaveAPIKey. It is intentionally
// provider-scoped so deleting one model cannot invalidate other providers.
func (s *Service) DeleteAPIKey(ctx context.Context, provider string) error {
	provider = strings.TrimSpace(strings.ToLower(provider))
	if !providerPattern.MatchString(provider) {
		return ErrInvalidProvider
	}
	storeTarget, err := s.authProfileStoreLocation(ctx)
	if err != nil {
		return err
	}
	store, found, err := readAuthProfileStore(ctx, storeTarget)
	if err != nil {
		return err
	}
	if !found {
		return s.deleteAuthProfileConfig(provider + ":default")
	}
	// Remove every profile belonging to this provider. OpenClaw may create
	// non-default profile ids (for example provider:manual or provider:oauth),
	// and leaving any of them behind makes the UI report stale credentials when
	// a model is deleted and recreated.
	for profileID, profile := range store.Profiles {
		profileProvider := ""
		if value, ok := profile["provider"].(string); ok {
			profileProvider = strings.TrimSpace(strings.ToLower(value))
		}
		if profileProvider == provider || strings.HasPrefix(strings.ToLower(profileID), provider+":") {
			delete(store.Profiles, profileID)
		}
	}
	if err := writeAuthProfileStoreValue(ctx, storeTarget, store); err != nil {
		return err
	}
	if err := s.deleteAuthProfileConfig(provider + ":*"); err != nil {
		return err
	}
	// The gateway keeps an in-memory auth snapshot. Refresh it so the next
	// models/status request cannot report the deleted provider from stale state.
	s.refreshGatewayAuthState(context.Background())
	return nil
}

func (s *Service) deleteAuthProfileConfig(profileID string) error {
	if s.configPath == "" {
		return ErrUnavailable
	}
	raw, err := os.ReadFile(s.configPath)
	if err != nil {
		return err
	}
	var config map[string]any
	if err := json.Unmarshal(raw, &config); err != nil {
		return fmt.Errorf("%w: openclaw config: %v", ErrInvalidResponse, err)
	}
	if auth, ok := config["auth"].(map[string]any); ok {
		if profiles, ok := auth["profiles"].(map[string]any); ok {
			if strings.HasSuffix(profileID, ":*") {
				prefix := strings.TrimSuffix(profileID, "*")
				for id, value := range profiles {
					provider := ""
					if entry, ok := value.(map[string]any); ok {
						provider, _ = entry["provider"].(string)
					}
					if strings.HasPrefix(strings.ToLower(id), strings.ToLower(prefix)) || strings.EqualFold(strings.TrimSpace(provider), strings.TrimSuffix(prefix, ":")) {
						delete(profiles, id)
					}
				}
			} else {
				delete(profiles, profileID)
			}
		}
	}
	data, err := json.MarshalIndent(config, "", "  ")
	if err != nil {
		return err
	}
	return writeFileAtomic(s.configPath, append(data, '\n'), 0o600)
}

func (s *Service) saveAPIKeyProfile(ctx context.Context, provider, profileID, apiKey string) error {
	store, err := s.authProfileStoreLocation(ctx)
	if err != nil {
		return err
	}
	if err := writeAuthProfileStore(ctx, store, provider, profileID, apiKey); err != nil {
		return err
	}
	if err := s.applyAuthProfileConfig(provider, profileID, "api_key"); err != nil {
		return err
	}
	if err := s.propagateMainAuthToSubagents(); err != nil {
		return err
	}
	// Refresh the live Gateway auth snapshot before releasing the enclosing
	// OpenClaw operation lease.  Running this in a goroutine allowed the next
	// model save to overlap the refresh and intermittently fail on slower ARM
	// systems even though the first save had already returned successfully.
	s.refreshGatewayAuthState(ctx)
	s.invalidateReadOnlyCLI("models-status")
	return nil
}

// authProfileStoreLocation follows OpenClaw's shared-credential ownership.
// After `openclaw doctor --fix`, the shared store is in state/openclaw.sqlite
// (config_machine_state/authProfiles.store). Before that migration it remains
// in the main agent database. This compatibility layer must support both; a
// write to the retired location is invisible to current OpenClaw runtimes.
type authProfileStoreLocation struct {
	databasePath string
	sharedState  bool
	sharedTable  string
}

const (
	sharedAuthOwnershipKey = "auth.sharedStore"
	sharedAuthStoreKey     = "authProfiles.store"
)

func (s *Service) authProfileStoreLocation(ctx context.Context) (authProfileStoreLocation, error) {
	stateDir, err := s.stateDir()
	if err != nil {
		return authProfileStoreLocation{}, err
	}
	sharedPath := filepath.Join(stateDir, "state", "openclaw.sqlite")
	if _, err := os.Stat(sharedPath); err == nil {
		db, err := sql.Open("sqlite", sharedPath)
		if err != nil {
			return authProfileStoreLocation{}, err
		}
		defer db.Close()
		var hasConfigMachineState, hasAuthProfileStores bool
		_ = db.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='config_machine_state')`).Scan(&hasConfigMachineState)
		_ = db.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='auth_profile_stores')`).Scan(&hasAuthProfileStores)
		if hasConfigMachineState {
			var raw string
			err = db.QueryRowContext(ctx, `SELECT value_json FROM config_machine_state WHERE state_key = ?`, sharedAuthOwnershipKey).Scan(&raw)
			if err == nil {
				var owner struct {
					Location string `json:"location"`
				}
				if json.Unmarshal([]byte(raw), &owner) == nil && owner.Location == "state-db" {
					return authProfileStoreLocation{databasePath: sharedPath, sharedState: true, sharedTable: "config_machine_state"}, nil
				}
			} else if !errors.Is(err, sql.ErrNoRows) && !strings.Contains(strings.ToLower(err.Error()), "no such table") {
				// Do not redirect credential writes on an unreadable state database.
				return authProfileStoreLocation{}, err
			}
		}
		// OpenClaw 2026.06.08 stores the shared credential JSON directly in
		// auth_profile_stores. This is the native location for fresh installs.
		if hasAuthProfileStores {
			return authProfileStoreLocation{databasePath: sharedPath, sharedState: true, sharedTable: "auth_profile_stores"}, nil
		}
	} else if !os.IsNotExist(err) {
		return authProfileStoreLocation{}, err
	}
	agentDir, err := s.defaultAgentDir()
	if err != nil {
		return authProfileStoreLocation{}, err
	}
	return authProfileStoreLocation{databasePath: filepath.Join(agentDir, "openclaw-agent.sqlite")}, nil
}

func writeAuthProfileStore(ctx context.Context, location authProfileStoreLocation, provider, profileID, apiKey string) error {
	store, found, err := readAuthProfileStore(ctx, location)
	if err != nil {
		return err
	}
	if !found {
		store = authProfileStore{Version: 1, Profiles: map[string]map[string]any{}}
	}
	if store.Version == 0 {
		store.Version = 1
	}
	if store.Profiles == nil {
		store.Profiles = map[string]map[string]any{}
	}
	store.Profiles[profileID] = map[string]any{"type": "api_key", "provider": provider, "key": apiKey}
	return writeAuthProfileStoreValue(ctx, location, store)
}

func readAuthProfileStore(ctx context.Context, location authProfileStoreLocation) (authProfileStore, bool, error) {
	db, err := sql.Open("sqlite", location.databasePath)
	if err != nil {
		return authProfileStore{}, false, err
	}
	defer db.Close()
	if _, err := db.ExecContext(ctx, "PRAGMA busy_timeout = 5000"); err != nil {
		return authProfileStore{}, false, err
	}
	var raw string
	if location.sharedState {
		if location.sharedTable == "auth_profile_stores" {
			err = db.QueryRowContext(ctx, `SELECT store_json FROM auth_profile_stores WHERE store_key = 'primary'`).Scan(&raw)
		} else {
			err = db.QueryRowContext(ctx, `SELECT value_json FROM config_machine_state WHERE state_key = ?`, sharedAuthStoreKey).Scan(&raw)
		}
	} else {
		err = db.QueryRowContext(ctx, `SELECT store_json FROM auth_profile_store WHERE store_key = 'primary'`).Scan(&raw)
	}
	if errors.Is(err, sql.ErrNoRows) {
		return authProfileStore{}, false, nil
	}
	if err != nil {
		return authProfileStore{}, false, err
	}
	var store authProfileStore
	if err := json.Unmarshal([]byte(raw), &store); err != nil {
		return authProfileStore{}, false, fmt.Errorf("%w: auth profile store: %v", ErrInvalidResponse, err)
	}
	if store.Version == 0 {
		store.Version = 1
	}
	if store.Profiles == nil {
		store.Profiles = map[string]map[string]any{}
	}
	return store, true, nil
}

func writeAuthProfileStoreValue(ctx context.Context, location authProfileStoreLocation, store authProfileStore) error {
	if !location.sharedState {
		if err := os.MkdirAll(filepath.Dir(location.databasePath), 0o700); err != nil {
			return err
		}
	}
	db, err := sql.Open("sqlite", location.databasePath)
	if err != nil {
		return err
	}
	defer db.Close()
	if _, err := db.ExecContext(ctx, "PRAGMA busy_timeout = 5000"); err != nil {
		return err
	}
	if !location.sharedState {
		if _, err := db.ExecContext(ctx, `CREATE TABLE IF NOT EXISTS auth_profile_store (
  store_key TEXT NOT NULL PRIMARY KEY,
  store_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
)`); err != nil {
			return err
		}
		if _, err := db.ExecContext(ctx, `CREATE TABLE IF NOT EXISTS auth_profile_state (
  state_key TEXT NOT NULL PRIMARY KEY,
  state_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
)`); err != nil {
			return err
		}
	}
	payload, err := json.Marshal(store)
	if err != nil {
		return err
	}
	updatedAt := time.Now().UnixMilli()
	if location.sharedState {
		if location.sharedTable == "auth_profile_stores" {
			_, err = db.ExecContext(ctx, `INSERT INTO auth_profile_stores (store_key, store_json, updated_at)
VALUES ('primary', ?, ?)
ON CONFLICT(store_key) DO UPDATE SET store_json = excluded.store_json, updated_at = excluded.updated_at`, string(payload), updatedAt)
		} else {
			_, err = db.ExecContext(ctx, `INSERT INTO config_machine_state (state_key, value_json, updated_at_ms)
VALUES (?, ?, ?)
	ON CONFLICT(state_key) DO UPDATE SET value_json = excluded.value_json, updated_at_ms = excluded.updated_at_ms`, sharedAuthStoreKey, string(payload), updatedAt)
		}
	} else {
		_, err = db.ExecContext(ctx, `INSERT INTO auth_profile_store (store_key, store_json, updated_at)
VALUES ('primary', ?, ?)
ON CONFLICT(store_key) DO UPDATE SET store_json = excluded.store_json, updated_at = excluded.updated_at`, string(payload), updatedAt)
	}
	if err != nil {
		return err
	}
	_ = os.Chmod(location.databasePath, 0o600)
	return nil
}

type authProfileStore struct {
	Version    int                       `json:"version"`
	Profiles   map[string]map[string]any `json:"profiles"`
	Order      map[string][]string       `json:"order,omitempty"`
	LastGood   map[string]string         `json:"lastGood,omitempty"`
	UsageStats map[string]any            `json:"usageStats,omitempty"`
}

func (s *Service) applyAuthProfileConfig(provider, profileID, mode string) error {
	if s.configPath == "" {
		return ErrUnavailable
	}
	raw, err := os.ReadFile(s.configPath)
	if err != nil {
		if !os.IsNotExist(err) {
			return err
		}
		raw = []byte("{}")
	}
	var config map[string]any
	if len(strings.TrimSpace(string(raw))) == 0 {
		config = map[string]any{}
	} else if err := json.Unmarshal(raw, &config); err != nil {
		return fmt.Errorf("%w: openclaw config: %v", ErrInvalidResponse, err)
	}
	auth := ensureObject(config, "auth")
	profiles := ensureObject(auth, "profiles")
	profiles[profileID] = map[string]any{"provider": provider, "mode": mode}
	if strings.EqualFold(strings.TrimSpace(provider), "openai") {
		ensureOpenAIAuthOrder(config)
	}
	data, err := json.MarshalIndent(config, "", "  ")
	if err != nil {
		return err
	}
	return writeFileAtomic(s.configPath, append(data, '\n'), 0o600)
}

// removeOpenAIAPIKeyProfile is deliberately narrower than DeleteAPIKey: an
// OpenAI provider may also contain a subscription OAuth profile, which must
// remain valid when the user removes the final A100 API-key model.
func (s *Service) removeOpenAIAPIKeyProfile(ctx context.Context) error {
	storeTarget, err := s.authProfileStoreLocation(ctx)
	if err != nil {
		return err
	}
	store, found, err := readAuthProfileStore(ctx, storeTarget)
	if err != nil && !strings.Contains(strings.ToLower(err.Error()), "no such table") {
		return err
	}
	if err == nil && found {
		changed := false
		for profileID, profile := range store.Profiles {
			provider := strings.ToLower(strings.TrimSpace(stringValue(profile["provider"])))
			if (provider == "openai" || strings.HasPrefix(strings.ToLower(profileID), "openai:")) && isAPIKeyAuthStoreProfile(profile) {
				delete(store.Profiles, profileID)
				changed = true
			}
		}
		if changed {
			if err := writeAuthProfileStoreValue(ctx, storeTarget, store); err != nil {
				return err
			}
		}
	}
	if s.configPath == "" {
		return ErrUnavailable
	}
	raw, err := os.ReadFile(s.configPath)
	if err != nil {
		return err
	}
	var config map[string]any
	if err := json.Unmarshal(raw, &config); err != nil {
		return fmt.Errorf("%w: openclaw config: %v", ErrInvalidResponse, err)
	}
	auth := ensureObject(config, "auth")
	profiles := ensureObject(auth, "profiles")
	for profileID, rawProfile := range profiles {
		profile, _ := rawProfile.(map[string]any)
		provider := strings.ToLower(strings.TrimSpace(stringValue(profile["provider"])))
		if provider == "" {
			provider = strings.SplitN(strings.ToLower(profileID), ":", 2)[0]
		}
		if provider == "openai" && !strings.EqualFold(strings.TrimSpace(stringValue(profile["mode"])), "oauth") {
			delete(profiles, profileID)
		}
	}
	ensureOpenAIAuthOrder(config)
	data, err := json.MarshalIndent(config, "", "  ")
	if err != nil {
		return err
	}
	if err := writeFileAtomic(s.configPath, append(data, '\n'), 0o600); err != nil {
		return err
	}
	s.refreshGatewayAuthState(context.Background())
	s.invalidateReadOnlyCLI("models-status")
	return nil
}

func webSearchProviderForModelProvider(provider string) (string, bool) {
	switch strings.TrimSpace(strings.ToLower(provider)) {
	case "minimax":
		return "minimax", true
	case "xai":
		return "grok", true
	case "google":
		return "gemini", true
	default:
		return "", false
	}
}

func (s *Service) applyWebSearchProviderConfig(provider, webSearchProvider, apiKey string) error {
	if s.configPath == "" {
		return ErrUnavailable
	}
	raw, err := os.ReadFile(s.configPath)
	if err != nil {
		return err
	}
	var config map[string]any
	if len(strings.TrimSpace(string(raw))) == 0 {
		config = map[string]any{}
	} else if err := json.Unmarshal(raw, &config); err != nil {
		return fmt.Errorf("%w: openclaw config: %v", ErrInvalidResponse, err)
	}
	tools := ensureObject(config, "tools")
	web := ensureObject(tools, "web")
	search := ensureObject(web, "search")
	search["enabled"] = true
	search["provider"] = webSearchProvider
	if _, ok := search["maxResults"]; !ok {
		search["maxResults"] = 10
	}
	if _, ok := search["timeoutSeconds"]; !ok {
		search["timeoutSeconds"] = 30
	}

	plugins := ensureObject(config, "plugins")
	entries := ensureObject(plugins, "entries")
	plugin := ensureObject(entries, provider)
	plugin["enabled"] = true
	pluginConfig := ensureObject(plugin, "config")
	webSearch := ensureObject(pluginConfig, "webSearch")
	webSearch["apiKey"] = apiKey
	data, err := json.MarshalIndent(config, "", "  ")
	if err != nil {
		return err
	}
	if err := writeFileAtomic(s.configPath, append(data, '\n'), 0o600); err != nil {
		return err
	}
	go s.refreshGatewayAuthState(context.Background())
	return nil
}

func (s *Service) applyDefaultModelConfig(modelID string) error {
	if s.configPath == "" {
		return ErrUnavailable
	}
	raw, err := os.ReadFile(s.configPath)
	if err != nil {
		return err
	}
	var config map[string]any
	if len(strings.TrimSpace(string(raw))) == 0 {
		config = map[string]any{}
	} else if err := json.Unmarshal(raw, &config); err != nil {
		return fmt.Errorf("%w: openclaw config: %v", ErrInvalidResponse, err)
	}
	agents := ensureObject(config, "agents")
	defaults := ensureObject(agents, "defaults")
	defaults["model"] = map[string]any{"primary": modelID}
	clearMainAgentModelOverride(agents)
	defaultModels := ensureObject(defaults, "models")
	if _, ok := defaultModels[modelID]; !ok {
		defaultModels[modelID] = map[string]any{}
	}
	syncConfiguredModelPolicy(config, configuredModelSelections(config))
	data, err := json.MarshalIndent(config, "", "  ")
	if err != nil {
		return err
	}
	return writeFileAtomic(s.configPath, append(data, '\n'), 0o600)
}

func (s *Service) applyModelSelectionConfig(defaultModel string, selectedModels []string) error {
	if s.configPath == "" {
		return ErrUnavailable
	}
	raw, err := os.ReadFile(s.configPath)
	if err != nil {
		return err
	}
	var config map[string]any
	if len(strings.TrimSpace(string(raw))) == 0 {
		config = map[string]any{}
	} else if err := json.Unmarshal(raw, &config); err != nil {
		return fmt.Errorf("%w: openclaw config: %v", ErrInvalidResponse, err)
	}
	agents := ensureObject(config, "agents")
	defaults := ensureObject(agents, "defaults")
	if defaultModel == "" {
		// A saved-but-unverified model must not become an empty/default model.
		delete(defaults, "model")
	} else {
		defaults["model"] = map[string]any{"primary": defaultModel}
	}
	// The native UI opens as main. An old entry-level choice wins over
	// agents.defaults.model, so it must not outlive an application selection.
	clearMainAgentModelOverride(agents)
	defaultModels := make(map[string]any, len(selectedModels))
	for _, modelID := range selectedModels {
		modelID = strings.TrimSpace(modelID)
		if modelID != "" {
			defaultModels[modelID] = map[string]any{}
		}
	}
	if defaultModel != "" {
		defaultModels[defaultModel] = map[string]any{}
	}
	defaults["models"] = defaultModels
	syncConfiguredModelPolicy(config, configuredModelSelections(config))
	ensureConfiguredProviderModels(config, selectedModels)
	data, err := json.MarshalIndent(config, "", "  ")
	if err != nil {
		return err
	}
	return writeFileAtomic(s.configPath, append(data, '\n'), 0o600)
}

func (s *Service) ensureAgentDefaultsTimeout(seconds int) error {
	if s.configPath == "" || seconds <= 0 {
		return nil
	}
	raw, err := os.ReadFile(s.configPath)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	var config map[string]any
	if len(strings.TrimSpace(string(raw))) == 0 {
		config = map[string]any{}
	} else if err := json.Unmarshal(raw, &config); err != nil {
		return fmt.Errorf("%w: openclaw config: %v", ErrInvalidResponse, err)
	}
	agents := ensureObject(config, "agents")
	defaults := ensureObject(agents, "defaults")
	if configuredAgentTimeoutSeconds(defaults["timeoutSeconds"]) >= seconds {
		return nil
	}
	defaults["timeoutSeconds"] = seconds
	data, err := json.MarshalIndent(config, "", "  ")
	if err != nil {
		return err
	}
	return writeFileAtomic(s.configPath, append(data, '\n'), 0o600)
}

func configuredAgentTimeoutSeconds(value any) int {
	switch typed := value.(type) {
	case int:
		return typed
	case int64:
		return int(typed)
	case float64:
		return int(typed)
	case json.Number:
		parsed, _ := typed.Int64()
		return int(parsed)
	case string:
		parsed, _ := strconv.Atoi(strings.TrimSpace(typed))
		return parsed
	default:
		return 0
	}
}

// ensureConfiguredProviderModels bridges the application catalog and OpenClaw's
// provider configuration. Plugin-backed providers require a matching model row
// here before the embedded agent can resolve a model selected by the app.
func ensureConfiguredProviderModels(config map[string]any, selectedModels []string) {
	modelsObject := ensureObject(config, "models")
	providers := ensureObject(modelsObject, "providers")
	selected := map[string]bool{}
	for _, modelID := range selectedModels {
		modelID = strings.TrimSpace(modelID)
		if _, found := fixedCatalogModel(modelID); found {
			selected[modelID] = true
		}
	}

	// Remove only rows owned by A100. The legacy MiniMax fingerprint predates
	// the ownership marker and is migrated here without touching custom rows.
	for provider, rawProvider := range providers {
		providerObject, ok := rawProvider.(map[string]any)
		if !ok {
			continue
		}
		existing, _ := providerObject["models"].([]any)
		pruned := make([]any, 0, len(existing))
		for _, item := range existing {
			entry, _ := item.(map[string]any)
			id := strings.TrimSpace(stringValue(entry["id"]))
			modelID := configuredCatalogModelKey(provider, id)
			owned := stringValue(entry["metadataSource"]) == "models-add"
			managed := owned || isLegacyManagedMiniMaxModel(provider, entry)
			if managed {
				if selected[modelID] {
					if owned {
						// Preserve already-saved model metadata. In particular, the
						// reasoning default applies when A100 creates a new row, not
						// when it merely synchronizes an existing selection.
						pruned = append(pruned, entry)
					} else {
						// Legacy MiniMax rows have no ownership marker. Continue the
						// established migration path before applying later updates, while
						// retaining their existing reasoning state.
						migrated := configuredCatalogModel(modelID)
						if reasoning, present := entry["reasoning"]; present {
							migrated["reasoning"] = reasoning
						} else {
							delete(migrated, "reasoning")
						}
						pruned = append(pruned, migrated)
					}
				}
				continue
			}
			pruned = append(pruned, item)
		}
		providerObject["models"] = pruned
	}

	for _, modelID := range selectedModels {
		provider, _, ok := strings.Cut(strings.TrimSpace(modelID), "/")
		if !ok {
			continue
		}
		if _, found := fixedCatalogModel(modelID); !found {
			continue
		}
		modelName := ModelRequestID(modelID)
		providerObject := ensureObject(providers, provider)
		ensureFixedProviderConfig(providerObject, provider)
		existing, _ := providerObject["models"].([]any)
		alreadyPresent := false
		for _, item := range existing {
			entry, _ := item.(map[string]any)
			if strings.TrimSpace(stringValue(entry["id"])) == modelName {
				// OpenClaw's Anthropic transport rejects a missing or zero
				// maxTokens value. Repair selected catalog rows in-place while
				// preserving operator-owned metadata on custom rows.
				if model, found := fixedCatalogModel(modelID); found && positiveInt(entry["maxTokens"]) <= 0 {
					entry["maxTokens"] = modelMaxTokens(model)
				}
				alreadyPresent = true
				break
			}
		}
		if alreadyPresent {
			providerObject["models"] = existing
			continue
		}
		existing = append(existing, configuredCatalogModel(modelID))
		providerObject["models"] = existing
	}
}

// syncConfiguredModelPolicy keeps OpenClaw 2026.6.8's legacy model map aligned
// with the application-owned selection. Newer modelPolicy/meta.migrations keys
// are rejected by 6.8 and must never be written into its configuration.
func syncConfiguredModelPolicy(config map[string]any, selectedModels []string) {
	seen := map[string]bool{}
	models := make([]string, 0, len(selectedModels))
	for _, modelID := range selectedModels {
		modelID = strings.TrimSpace(modelID)
		if !modelIDPattern.MatchString(modelID) || seen[modelID] {
			continue
		}
		seen[modelID] = true
		models = append(models, modelID)
	}
	agents := ensureObject(config, "agents")
	defaults := ensureObject(agents, "defaults")
	legacy := map[string]any{}
	for _, modelID := range models {
		legacy[modelID] = map[string]any{}
	}
	defaults["models"] = legacy
	delete(defaults, "modelPolicy")
	if meta, ok := config["meta"].(map[string]any); ok {
		delete(meta, "migrations")
	}
}

func ensureFixedProviderConfig(providerObject map[string]any, provider string) {
	defaults, found := fixedProviderConfigs[provider]
	if !found {
		return
	}
	if strings.TrimSpace(stringValue(providerObject["baseUrl"])) == "" {
		providerObject["baseUrl"] = defaults.BaseURL
	}
	if strings.TrimSpace(stringValue(providerObject["api"])) == "" {
		providerObject["api"] = defaults.API
	}
}

func configuredCatalogModel(modelID string) map[string]any {
	model, _ := fixedCatalogModel(modelID)
	modelName := ModelRequestID(modelID)
	entry := map[string]any{
		"id":             modelName,
		"name":           model.Name,
		"metadataSource": "models-add",
		"maxTokens":      modelMaxTokens(model),
		// OpenClaw treats an omitted value as disabled. A100-managed model
		// entries default to reasoning enabled when they are added.
		"reasoning": true,
	}
	provider, _, _ := strings.Cut(modelID, "/")
	if fixedProviderConfigs[provider].NativeModelMetadata {
		entry["input"] = strings.Split(model.Input, "+")
		entry["contextWindow"] = model.ContextWindow
		if model.ThinkingLevelMap != nil {
			entry["thinkingLevelMap"] = model.ThinkingLevelMap
		}
		if model.Compat != nil {
			entry["compat"] = model.Compat
		}
	}
	return entry
}

func modelMaxTokens(model Model) int {
	if model.MaxTokens > 0 {
		return model.MaxTokens
	}
	// OpenClaw 2026.6.8 defaults some model entries lazily, but the
	// Anthropic Messages transport requires this value to be explicit for
	// MiniMax and other provider-compatible entries.
	return 16384
}

func positiveInt(value any) int {
	switch typed := value.(type) {
	case int:
		return typed
	case int64:
		return int(typed)
	case float64:
		return int(typed)
	case json.Number:
		parsed, _ := typed.Int64()
		return int(parsed)
	case string:
		parsed, _ := strconv.Atoi(strings.TrimSpace(typed))
		return parsed
	default:
		return 0
	}
}

func isLegacyManagedMiniMaxModel(provider string, entry map[string]any) bool {
	if provider != "minimax" || stringValue(entry["api"]) != "anthropic-messages" {
		return false
	}
	id := strings.TrimSpace(stringValue(entry["id"]))
	model, found := fixedCatalogModel(provider + "/" + id)
	return found && stringValue(entry["name"]) == model.Name
}

func fixedCatalogModel(modelID string) (Model, bool) {
	for _, model := range fixedModelCatalog {
		if model.Key == modelID {
			return model, true
		}
	}
	return Model{}, false
}

func stringValue(value any) string {
	text, _ := value.(string)
	return text
}

func (s *Service) applyProviderBaseURLConfig(provider, baseURL string) error {
	if s.configPath == "" {
		return ErrUnavailable
	}
	raw, err := os.ReadFile(s.configPath)
	if err != nil {
		return err
	}
	var config map[string]any
	if len(strings.TrimSpace(string(raw))) == 0 {
		config = map[string]any{}
	} else if err := json.Unmarshal(raw, &config); err != nil {
		return fmt.Errorf("%w: openclaw config: %v", ErrInvalidResponse, err)
	}
	models := ensureObject(config, "models")
	providers := ensureObject(models, "providers")
	entry := ensureObject(providers, provider)
	if baseURL == "" {
		delete(entry, "baseUrl")
	} else {
		entry["baseUrl"] = baseURL
	}
	data, err := json.MarshalIndent(config, "", "  ")
	if err != nil {
		return err
	}
	return writeFileAtomic(s.configPath, append(data, '\n'), 0o600)
}

func readAuthProfileAPIKey(ctx context.Context, location authProfileStoreLocation, provider, profileID string) (string, error) {
	store, found, err := readAuthProfileStore(ctx, location)
	if err != nil {
		return "", err
	}
	if !found {
		return "", ErrInvalidAPIKey
	}
	profile, ok := store.Profiles[profileID]
	if !ok {
		return "", ErrInvalidAPIKey
	}
	if storedProvider, _ := profile["provider"].(string); strings.TrimSpace(storedProvider) != "" && strings.TrimSpace(storedProvider) != provider {
		return "", ErrInvalidProvider
	}
	apiKey, _ := profile["key"].(string)
	apiKey = strings.TrimSpace(apiKey)
	if apiKey == "" {
		return "", ErrInvalidAPIKey
	}
	return apiKey, nil
}

func ensureObject(parent map[string]any, key string) map[string]any {
	if existing, ok := parent[key].(map[string]any); ok {
		return existing
	}
	next := map[string]any{}
	parent[key] = next
	return next
}

func clearMainAgentModelOverride(agents map[string]any) {
	entries, _ := agents["entries"].(map[string]any)
	main, _ := entries["main"].(map[string]any)
	delete(main, "model")
	// OpenClaw 2026.6.8 stores per-agent settings in agents.list instead of
	// agents.entries. Clear the same override there without changing unrelated
	// agent metadata.
	list, _ := agents["list"].([]any)
	for _, raw := range list {
		agent, _ := raw.(map[string]any)
		if strings.TrimSpace(stringValue(agent["id"])) == "main" {
			delete(agent, "model")
		}
	}
}

func writeFileAtomic(path string, data []byte, mode os.FileMode) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Dir(path), "."+filepath.Base(path)+"-*")
	if err != nil {
		return err
	}
	tmpName := tmp.Name()
	defer os.Remove(tmpName)
	if err := tmp.Chmod(mode); err != nil {
		tmp.Close()
		return err
	}
	if _, err := tmp.Write(data); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmpName, path)
}

func (s *Service) refreshGatewayAuthState(ctx context.Context) {
	if s.bin == "" || !isExecutable(s.bin) {
		return
	}
	refreshCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	_, _ = s.run(refreshCtx, nil, "gateway", "call", "models.authStatus", "--params", `{"refresh":true}`)
}

func (s *Service) defaultAgentDir() (string, error) {
	stateDir, err := s.stateDir()
	if err != nil {
		return "", err
	}
	if s.configPath == "" {
		return filepath.Join(stateDir, "agents", "main", "agent"), nil
	}
	raw, err := os.ReadFile(s.configPath)
	if err != nil {
		if os.IsNotExist(err) {
			return filepath.Join(stateDir, "agents", "main", "agent"), nil
		}
		return "", err
	}
	var config struct {
		Agents struct {
			Entries map[string]struct {
				AgentDir string `json:"agentDir"`
			} `json:"entries"`
		} `json:"agents"`
	}
	if err := json.Unmarshal(raw, &config); err != nil {
		return "", fmt.Errorf("%w: openclaw config: %v", ErrInvalidResponse, err)
	}
	if len(config.Agents.Entries) == 0 {
		return filepath.Join(stateDir, "agents", "main", "agent"), nil
	}
	if chosen, ok := config.Agents.Entries["main"]; ok && strings.TrimSpace(chosen.AgentDir) != "" {
		return expandUserPath(strings.TrimSpace(chosen.AgentDir)), nil
	}
	return filepath.Join(stateDir, "agents", "main", "agent"), nil
}

func (s *Service) stateDir() (string, error) {
	if value := strings.TrimSpace(os.Getenv("OPENCLAW_STATE_DIR")); value != "" {
		return expandUserPath(value), nil
	}
	if s.configPath != "" {
		return filepath.Dir(s.configPath), nil
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(home, ".openclaw"), nil
}

func expandUserPath(path string) string {
	if path == "~" {
		if home, err := os.UserHomeDir(); err == nil {
			return home
		}
	}
	if strings.HasPrefix(path, "~/") {
		if home, err := os.UserHomeDir(); err == nil {
			return filepath.Join(home, strings.TrimPrefix(path, "~/"))
		}
	}
	return path
}

func (s *Service) ListAgents(ctx context.Context) ([]Agent, error) {
	if agents, err := s.listConfiguredAgents(); err == nil {
		return s.decorateAgents(agents), nil
	}
	out, err := s.runReadOnlyCLI(ctx, "agents-list", 3*time.Second, "agents", "list", "--json")
	if err != nil {
		return nil, err
	}
	var agents []Agent
	if err := json.Unmarshal(out, &agents); err != nil {
		return nil, fmt.Errorf("%w: agents list: %v", ErrInvalidResponse, err)
	}
	return s.decorateAgents(agents), nil
}

func (s *Service) SendAgentMessage(ctx context.Context, input AgentMessageInput) (AgentMessageResult, error) {
	input.AgentID = strings.TrimSpace(strings.ToLower(input.AgentID))
	input.Message = strings.TrimSpace(input.Message)
	input.SessionKey = strings.TrimSpace(input.SessionKey)
	if !agentIDPattern.MatchString(input.AgentID) {
		return AgentMessageResult{}, ErrInvalidAgent
	}
	if input.Message == "" || len(input.Message) > 32<<10 || strings.ContainsRune(input.Message, '\x00') {
		return AgentMessageResult{}, ErrInvalidMessage
	}
	if !sessionPattern.MatchString(input.SessionKey) {
		return AgentMessageResult{}, ErrInvalidSession
	}
	agents, err := s.ListAgents(ctx)
	if err != nil {
		return AgentMessageResult{}, err
	}
	available := false
	for _, agent := range agents {
		if agent.ID == input.AgentID {
			available = true
			break
		}
	}
	if !available && s.manifestPath != "" {
		// 自愈：当 OpenClaw 当前 Agent 列表缺少目标 Agent 时，主动重新同步应用侧
		// 编排清单（manifest）。常见原因：manifest 已更新但启动时同步失败/超时，
		// 或 OpenClaw state 与清单不一致。同步成功后立即重检一次目标 Agent，
		// 仍找不到再返回 ErrAgentUnavailable，保证这一路径不会被静默回填。
		syncCtx, syncCancel := context.WithTimeout(context.Background(), 60*time.Second)
		_, syncErr := s.SyncAgents(syncCtx)
		syncCancel()
		if syncErr == nil {
			if refreshed, listErr := s.ListAgents(ctx); listErr == nil {
				agents = refreshed
				for _, agent := range agents {
					if agent.ID == input.AgentID {
						available = true
						break
					}
				}
			}
		}
	}
	if !available {
		return AgentMessageResult{}, ErrAgentUnavailable
	}
	// A fresh STA-100 deployment often creates subagents before the user saves
	// model credentials. Copy the main agent's portable API-key profiles before
	// each real message so overview/system agents and the 24 domain agents see
	// the same model configuration.
	_ = s.propagateMainAuthToSubagents()
	if len(input.Sources) == 0 || len(input.Sources) > 8 || len(input.Allowlist) > 50 {
		return AgentMessageResult{}, ErrInvalidSource
	}
	for _, source := range input.Sources {
		if source != "本地业务数据库" && source != "客户私有知识库" && source != "Agent 知识库" && source != "联网检索" && source != "邮箱" {
			return AgentMessageResult{}, ErrInvalidSource
		}
	}
	for _, domain := range input.Allowlist {
		if !domainPattern.MatchString(strings.TrimSpace(domain)) {
			return AgentMessageResult{}, ErrInvalidSource
		}
	}
	if err := s.ensureAgentDefaultsTimeout(agentMessageTimeoutSeconds); err != nil {
		return AgentMessageResult{}, err
	}
	release, err := s.acquireMessageSlot(ctx)
	if err != nil {
		return AgentMessageResult{}, err
	}
	defer release()

	contents := buildAgentMessage(input)
	model := s.agentMessageModelOverride(input.Model)
	if model != "" {
		if !modelIDPattern.MatchString(model) {
			return AgentMessageResult{}, ErrInvalidModel
		}
	}
	args := agentMessageArgs(input.AgentID, model, contents, input.SessionKey)
	out, err := s.run(ctx, nil, args...)
	if err != nil {
		return AgentMessageResult{}, err
	}
	result, err := parseAgentMessageResult(out)
	if err != nil {
		return AgentMessageResult{}, err
	}
	result.AgentID = input.AgentID
	result.SessionKey = input.SessionKey
	return result, nil
}

func agentMessageArgs(agentID, model, contents, sessionKey string) []string {
	args := []string{"agent", "--agent", agentID}
	timeoutSeconds := agentMessageTimeoutSeconds
	if agentID == mailReaderAgentID {
		// Override only this run, without changing the shared Gateway timeout.
		timeoutSeconds = mailAgentMessageTimeoutSeconds
	}
	if model != "" {
		args = append(args, "--model", model)
	}
	// OpenClaw 2026.6.8 accepts messages through -m/--message and does not
	// implement the previously assumed --message-file option.
	return append(args, "--message", contents, "--session-key", sessionKey, "--json", "--timeout", strconv.Itoa(timeoutSeconds))
}

func (s *Service) SendChannelMessage(ctx context.Context, input ChannelMessageInput) (map[string]any, error) {
	input.Channel = strings.TrimSpace(strings.ToLower(input.Channel))
	input.Account = strings.TrimSpace(input.Account)
	input.Target = strings.TrimSpace(input.Target)
	input.Message = strings.TrimSpace(input.Message)
	if !supportedChannel(input.Channel) {
		return nil, fmt.Errorf("%w: %s is not enabled in the A100 Private AI Assistant channel catalog", ErrInvalidChannel, input.Channel)
	}
	if !providerPattern.MatchString(input.Channel) || input.Target == "" || (input.Message == "" && strings.TrimSpace(input.Media) == "") {
		return nil, ErrInvalidMessage
	}
	status, err := s.ChannelStatus(ctx, input.Channel)
	if err != nil {
		return nil, err
	}
	if configured := channelStatusConfigured(status, input.Channel); !configured {
		return nil, fmt.Errorf("channel %s is not configured", input.Channel)
	}
	args := []string{"message", "send", "--channel", input.Channel, "--target", input.Target, "--message", input.Message, "--json"}
	if input.Account != "" {
		args = append(args, "--account", input.Account)
	}
	if strings.TrimSpace(input.Media) != "" {
		args = append(args, "--media", strings.TrimSpace(input.Media))
	}
	out, err := s.run(ctx, nil, args...)
	if err != nil {
		return nil, err
	}
	result := map[string]any{"sent": true, "channel": input.Channel, "target": input.Target}
	if len(out) > 0 {
		var parsed any
		if json.Unmarshal(out, &parsed) == nil {
			result["openclaw"] = parsed
		} else {
			result["output"] = strings.TrimSpace(string(out))
		}
	}
	return result, nil
}

func channelStatusConfigured(status map[string]any, channel string) bool {
	if configured, _ := status["configured"].(bool); configured {
		return true
	}
	channels, _ := status["channels"].(map[string]any)
	entry, _ := channels[strings.TrimSpace(strings.ToLower(channel))].(map[string]any)
	if configured, _ := entry["configured"].(bool); configured {
		return true
	}
	if accounts, _ := status["accounts"].([]map[string]any); len(accounts) > 0 {
		for _, account := range accounts {
			if configured, _ := account["configured"].(bool); configured {
				return true
			}
		}
	}
	channelAccounts, _ := status["channelAccounts"].(map[string]any)
	values, _ := channelAccounts[strings.TrimSpace(strings.ToLower(channel))].([]any)
	for _, raw := range values {
		account, _ := raw.(map[string]any)
		if configured, _ := account["configured"].(bool); configured {
			return true
		}
	}
	return false
}

func (s *Service) acquireMessageSlot(ctx context.Context) (func(), error) {
	if s == nil || s.messageGate == nil {
		return func() {}, nil
	}
	select {
	case s.messageGate <- struct{}{}:
		return func() { <-s.messageGate }, nil
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

// SessionHistory reads persisted messages from OpenClaw's JSONL session store.
// sessionKey is the application session key, for example
// "sta100-export-agent". The caller may pass the stage-specific key as well.
func (s *Service) SessionHistory(ctx context.Context, agentID, sessionKey string, limit int) ([]SessionHistoryMessage, error) {
	agentID = strings.TrimSpace(strings.ToLower(agentID))
	sessionKey = strings.TrimSpace(sessionKey)
	if !agentIDPattern.MatchString(agentID) {
		return nil, ErrInvalidAgent
	}
	if !sessionPattern.MatchString(sessionKey) {
		return nil, ErrInvalidSession
	}
	if limit <= 0 {
		limit = 100
	}
	if limit > 500 {
		limit = 500
	}

	records, err := s.listSessionRecords(ctx, agentID)
	if err != nil {
		return nil, err
	}
	targets := map[string]bool{
		sessionKey: true,
		strings.TrimSuffix(sessionKey, "-coordinator") + "-coordinator": true,
	}
	var selected sessionRecord
	found := false
	for _, record := range records {
		if sessionRecordMatches(record.Key, agentID, targets) {
			if !found || record.UpdatedAt > selected.UpdatedAt {
				selected = record
				found = true
			}
		}
	}
	if !found {
		return []SessionHistoryMessage{}, nil
	}
	path, err := s.safeSessionFilePath(agentID, selected.SessionFile)
	if err != nil {
		return nil, err
	}
	messages, err := readSessionHistoryFile(path, limit)
	if err != nil {
		return nil, err
	}
	return messages, nil
}

type sessionRecord struct {
	Key         string `json:"key"`
	UpdatedAt   int64  `json:"updatedAt"`
	SessionFile string `json:"sessionFile"`
}

func (s *Service) listSessionRecords(ctx context.Context, agentID string) ([]sessionRecord, error) {
	if stateDir, stateErr := s.stateDir(); stateErr == nil {
		indexPath := filepath.Join(stateDir, "agents", agentID, "sessions", "sessions.json")
		if data, readErr := os.ReadFile(indexPath); readErr == nil {
			if records, parseErr := parseSessionIndex(data); parseErr == nil {
				return records, nil
			}
		}
	}
	select {
	case <-ctx.Done():
		return nil, ctx.Err()
	default:
	}
	out, err := s.run(ctx, nil, "sessions", "--agent", agentID, "--json", "--limit", "500")
	if err != nil {
		return nil, err
	}
	var response struct {
		Sessions []sessionRecord `json:"sessions"`
	}
	if err := json.Unmarshal(out, &response); err != nil {
		return nil, fmt.Errorf("%w: sessions list: %v", ErrInvalidResponse, err)
	}
	return response.Sessions, nil
}

func parseSessionIndex(data []byte) ([]sessionRecord, error) {
	var response struct {
		Sessions []sessionRecord `json:"sessions"`
	}
	if err := json.Unmarshal(data, &response); err == nil && response.Sessions != nil {
		return response.Sessions, nil
	}
	var entries map[string]sessionRecord
	if err := json.Unmarshal(data, &entries); err != nil {
		return nil, err
	}
	records := make([]sessionRecord, 0, len(entries))
	for key, record := range entries {
		record.Key = key
		records = append(records, record)
	}
	return records, nil
}

func sessionRecordMatches(key, agentID string, targets map[string]bool) bool {
	key = strings.TrimSpace(key)
	prefix := "agent:" + agentID + ":"
	if strings.HasPrefix(key, prefix) {
		key = strings.TrimPrefix(key, prefix)
	}
	return targets[key]
}

func (s *Service) safeSessionFilePath(agentID, sessionFile string) (string, error) {
	sessionFile = expandUserPath(strings.TrimSpace(sessionFile))
	if sessionFile == "" {
		return "", fmt.Errorf("%w: session file is empty", ErrInvalidResponse)
	}
	root, err := s.stateDir()
	if err != nil {
		return "", err
	}
	root, err = filepath.Abs(root)
	if err != nil {
		return "", err
	}
	path, err := filepath.Abs(sessionFile)
	if err != nil {
		return "", err
	}
	relative, err := filepath.Rel(root, path)
	if err != nil || relative == ".." || strings.HasPrefix(relative, ".."+string(filepath.Separator)) {
		return "", fmt.Errorf("%w: session file is outside OpenClaw state directory", ErrInvalidResponse)
	}
	expectedPrefix := filepath.Join("agents", agentID, "sessions") + string(filepath.Separator)
	if !strings.HasPrefix(relative, expectedPrefix) {
		return "", fmt.Errorf("%w: session file is outside the agent session directory", ErrInvalidResponse)
	}
	return path, nil
}

func readSessionHistoryFile(path string, limit int) ([]SessionHistoryMessage, error) {
	file, err := os.Open(path)
	if err != nil {
		return nil, fmt.Errorf("read OpenClaw session: %w", err)
	}
	defer file.Close()

	decoder := json.NewDecoder(file)
	messages := make([]SessionHistoryMessage, 0, limit)
	for {
		var event struct {
			Type      string `json:"type"`
			Timestamp string `json:"timestamp"`
			Message   struct {
				Role         string          `json:"role"`
				Content      json.RawMessage `json:"content"`
				Provider     string          `json:"provider"`
				Model        string          `json:"model"`
				RunID        string          `json:"runId"`
				StopReason   string          `json:"stopReason"`
				ErrorMessage string          `json:"errorMessage"`
			} `json:"message"`
		}
		if err := decoder.Decode(&event); err != nil {
			if errors.Is(err, io.EOF) {
				break
			}
			return nil, fmt.Errorf("%w: session JSONL: %v", ErrInvalidResponse, err)
		}
		if event.Type != "message" {
			continue
		}
		role := strings.TrimSpace(event.Message.Role)
		if role != "user" && role != "assistant" {
			continue
		}
		text := extractSessionText(event.Message.Content)
		if role == "user" {
			text = extractOriginalUserMessage(text)
		}
		if text == "" && event.Message.ErrorMessage != "" {
			text = "OpenClaw 调用失败：" + strings.TrimSpace(event.Message.ErrorMessage)
		}
		if text == "" {
			continue
		}
		item := SessionHistoryMessage{
			Role: role, Text: text, CreatedAt: event.Timestamp,
			Model: event.Message.Model, Provider: event.Message.Provider,
			RunID: event.Message.RunID, Error: event.Message.ErrorMessage,
		}
		if role == "assistant" && item.Error != "" {
			item.Text = "OpenClaw 调用失败：" + strings.TrimSpace(item.Error)
		}
		messages = append(messages, item)
	}
	if len(messages) > limit {
		messages = append([]SessionHistoryMessage(nil), messages[len(messages)-limit:]...)
	}
	return messages, nil
}

func extractSessionText(raw json.RawMessage) string {
	if len(raw) == 0 || string(raw) == "null" {
		return ""
	}
	var text string
	if json.Unmarshal(raw, &text) == nil {
		return strings.TrimSpace(text)
	}
	var blocks []struct {
		Type string `json:"type"`
		Text string `json:"text"`
	}
	if json.Unmarshal(raw, &blocks) == nil {
		parts := make([]string, 0, len(blocks))
		for _, block := range blocks {
			if block.Type == "" || block.Type == "text" {
				if value := strings.TrimSpace(block.Text); value != "" {
					parts = append(parts, value)
				}
			}
		}
		return strings.TrimSpace(strings.Join(parts, "\n"))
	}
	var object struct {
		Text string `json:"text"`
	}
	if json.Unmarshal(raw, &object) == nil {
		return strings.TrimSpace(object.Text)
	}
	return ""
}

func extractOriginalUserMessage(text string) string {
	text = strings.TrimSpace(text)
	if text == "" {
		return ""
	}
	const marker = "[用户消息]"
	if index := strings.Index(text, marker); index >= 0 {
		candidate := strings.TrimSpace(text[index+len(marker):])
		if jsonStart := strings.Index(candidate, "{"); jsonStart >= 0 {
			var envelope struct {
				UserMessage string `json:"userMessage"`
			}
			if err := json.Unmarshal([]byte(candidate[jsonStart:]), &envelope); err == nil && strings.TrimSpace(envelope.UserMessage) != "" {
				return strings.TrimSpace(envelope.UserMessage)
			}
		}
		return candidate
	}
	return text
}

func (s *Service) agentMessageModelOverride(model string) string {
	model = strings.TrimSpace(model)
	if model == "" {
		return ""
	}
	snapshot := s.ModelSnapshot()
	defaultModel := strings.TrimSpace(firstNonEmpty(snapshot.ResolvedDefault, snapshot.DefaultModel))
	if defaultModel != "" && model == defaultModel {
		return ""
	}
	return model
}

func buildAgentMessage(input AgentMessageInput) string {
	var builder strings.Builder
	builder.WriteString("[A100 Private AI Assistant 本次来源约束]\n允许来源类别：")
	builder.WriteString(strings.Join(input.Sources, "、"))
	if len(input.Allowlist) > 0 {
		builder.WriteString("\n联网检索仅允许以下域名：")
		builder.WriteString(strings.Join(input.Allowlist, "、"))
	}
	if len(input.Attachments) > 0 {
		builder.WriteString("\n本次附件（由 Go 应用保存于本机临时目录，Agent 需要使用可用文件读取能力读取；如无法读取必须明确说明，不得假设已查看）：")
		for _, attachment := range input.Attachments {
			builder.WriteString("\n- ")
			builder.WriteString(attachment.Name)
			builder.WriteString(" | ")
			builder.WriteString(attachment.Path)
			if attachment.Mime != "" {
				builder.WriteString(" | ")
				builder.WriteString(attachment.Mime)
			}
		}
	}
	builder.WriteString("\n回答时请区分事实来源；无法访问所选来源时必须明确说明，不得假设已检索。\n\n[用户消息]\n")
	builder.WriteString(input.Message)
	return builder.String()
}

func parseAgentMessageResult(out []byte) (AgentMessageResult, error) {
	type rawUsage struct {
		Input       int64 `json:"input"`
		Output      int64 `json:"output"`
		CacheRead   int64 `json:"cacheRead"`
		CacheWrite  int64 `json:"cacheWrite"`
		Total       int64 `json:"total"`
		TotalTokens int64 `json:"totalTokens"`
	}
	type rawMeta struct {
		AgentMeta struct {
			Usage rawUsage `json:"usage"`
		} `json:"agentMeta"`
	}
	var raw struct {
		RunID   string `json:"runId"`
		Status  string `json:"status"`
		Summary string `json:"summary"`
		Result  struct {
			Payloads []struct {
				Text string `json:"text"`
			} `json:"payloads"`
			Meta rawMeta `json:"meta"`
		} `json:"result"`
		Payloads []struct {
			Text string `json:"text"`
		} `json:"payloads"`
		Meta rawMeta `json:"meta"`
	}
	if err := json.Unmarshal(out, &raw); err != nil {
		return AgentMessageResult{}, fmt.Errorf("%w: agent result: %v", ErrInvalidResponse, err)
	}
	texts := make([]string, 0, len(raw.Result.Payloads)+len(raw.Payloads))
	for _, payload := range append(raw.Result.Payloads, raw.Payloads...) {
		if text := strings.TrimSpace(payload.Text); text != "" {
			texts = append(texts, text)
		}
	}
	text := strings.Join(texts, "\n\n")
	if text == "" {
		text = strings.TrimSpace(raw.Summary)
	}
	if text == "" {
		return AgentMessageResult{}, fmt.Errorf("%w: agent result has no text", ErrInvalidResponse)
	}
	status := strings.TrimSpace(raw.Status)
	if status == "" {
		status = "ok"
	}
	usage := raw.Result.Meta.AgentMeta.Usage
	if usage.Input == 0 && usage.Output == 0 && usage.CacheRead == 0 && usage.CacheWrite == 0 && usage.Total == 0 && usage.TotalTokens == 0 {
		usage = raw.Meta.AgentMeta.Usage
	}
	total := usage.Total
	if total == 0 {
		total = usage.TotalTokens
	}
	if total == 0 {
		total = usage.Input + usage.Output + usage.CacheRead + usage.CacheWrite
	}
	return AgentMessageResult{
		Text: text, RunID: raw.RunID, Status: status,
		Usage: TokenUsage{Input: usage.Input, Output: usage.Output, CacheRead: usage.CacheRead, CacheWrite: usage.CacheWrite, Total: total},
	}, nil
}

func (s *Service) listConfiguredAgents() ([]Agent, error) {
	if s.configPath == "" {
		return nil, errors.New("openclaw config path unavailable")
	}
	contents, err := os.ReadFile(s.configPath)
	if err != nil {
		return nil, fmt.Errorf("read openclaw config: %w", err)
	}
	var config struct {
		Agents struct {
			Defaults struct {
				Model json.RawMessage `json:"model"`
			} `json:"defaults"`
			List []struct {
				ID       string          `json:"id"`
				Name     string          `json:"name"`
				Model    json.RawMessage `json:"model"`
				Default  bool            `json:"default"`
				Identity struct {
					Name  string `json:"name"`
					Emoji string `json:"emoji"`
				} `json:"identity"`
			} `json:"list"`
			Entries map[string]struct {
				Name     string          `json:"name"`
				Model    json.RawMessage `json:"model"`
				Identity struct {
					Name  string `json:"name"`
					Emoji string `json:"emoji"`
				} `json:"identity"`
			} `json:"entries"`
		} `json:"agents"`
	}
	if err := json.Unmarshal(contents, &config); err != nil {
		return nil, fmt.Errorf("parse openclaw config: %w", err)
	}
	type configuredAgent struct {
		ID            string
		Name          string
		Model         json.RawMessage
		Default       bool
		IdentityName  string
		IdentityEmoji string
	}
	configuredAgents := make([]configuredAgent, 0, len(config.Agents.List)+len(config.Agents.Entries))
	modernList := len(config.Agents.List) > 0
	if modernList {
		for _, agent := range config.Agents.List {
			configuredAgents = append(configuredAgents, configuredAgent{
				ID: agent.ID, Name: agent.Name, Model: agent.Model, Default: agent.Default,
				IdentityName: agent.Identity.Name, IdentityEmoji: agent.Identity.Emoji,
			})
		}
	} else {
		ids := make([]string, 0, len(config.Agents.Entries))
		for id := range config.Agents.Entries {
			ids = append(ids, id)
		}
		sort.Strings(ids)
		for _, id := range ids {
			agent := config.Agents.Entries[id]
			configuredAgents = append(configuredAgents, configuredAgent{
				ID: id, Name: agent.Name, Model: agent.Model,
				IdentityName: agent.Identity.Name, IdentityEmoji: agent.Identity.Emoji,
			})
		}
	}
	if len(configuredAgents) == 0 {
		return nil, errors.New("openclaw agent list is empty")
	}
	defaultModel := parseModelReference(config.Agents.Defaults.Model)
	modernDefaultID := ""
	if modernList {
		for _, configured := range configuredAgents {
			if configured.Default && strings.TrimSpace(configured.ID) != "" {
				modernDefaultID = strings.TrimSpace(configured.ID)
				break
			}
		}
		if modernDefaultID == "" {
			for _, configured := range configuredAgents {
				if strings.TrimSpace(configured.ID) != "" {
					modernDefaultID = strings.TrimSpace(configured.ID)
					break
				}
			}
		}
	}
	hasMain := false
	for _, configured := range configuredAgents {
		if strings.TrimSpace(configured.ID) == "main" {
			hasMain = true
			break
		}
	}
	agents := make([]Agent, 0, len(configuredAgents))
	for _, configured := range configuredAgents {
		id := strings.TrimSpace(configured.ID)
		if id == "" {
			continue
		}
		model := parseModelReference(configured.Model)
		if model == "" {
			model = defaultModel
		}
		agents = append(agents, Agent{
			ID:            id,
			Name:          configured.Name,
			IdentityName:  configured.IdentityName,
			IdentityEmoji: configured.IdentityEmoji,
			Model:         model,
			IsDefault:     modernList && id == modernDefaultID || !modernList && (id == "main" || !hasMain && len(agents) == 0),
		})
	}
	if len(agents) == 0 {
		return nil, errors.New("openclaw agent list is empty")
	}
	return agents, nil
}

func parseModelReference(raw json.RawMessage) string {
	if len(raw) == 0 || string(raw) == "null" {
		return ""
	}
	var value string
	if json.Unmarshal(raw, &value) == nil {
		return value
	}
	var reference struct {
		Primary string `json:"primary"`
	}
	if json.Unmarshal(raw, &reference) == nil {
		return reference.Primary
	}
	return ""
}

func (s *Service) run(ctx context.Context, stdin io.Reader, args ...string) ([]byte, error) {
	return s.runWithCommandEnv(ctx, stdin, nil, args...)
}

func (s *Service) runWithCommandEnv(ctx context.Context, stdin io.Reader, overrides map[string]string, args ...string) ([]byte, error) {
	if s.bin == "" || !isExecutable(s.bin) {
		return nil, ErrUnavailable
	}
	command := exec.CommandContext(ctx, s.bin, args...)
	command.Stdin = stdin
	command.Env = s.commandEnv()
	for key, value := range overrides {
		command.Env = append(removeEnv(command.Env, key), key+"="+value)
	}
	command.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
	var stdout, stderr bytes.Buffer
	command.Stdout = &stdout
	command.Stderr = &stderr
	if err := command.Start(); err != nil {
		return nil, classifyCommandFailure(args, stdout.String(), stderr.String(), err)
	}
	done := make(chan error, 1)
	go func() { done <- command.Wait() }()
	var err error
	select {
	case err = <-done:
	case <-ctx.Done():
		if command.Process != nil {
			_ = syscall.Kill(-command.Process.Pid, syscall.SIGKILL)
			_ = command.Process.Kill()
		}
		<-done
		err = ctx.Err()
	}
	if err != nil {
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		return nil, classifyCommandFailure(args, stdout.String(), stderr.String(), err)
	}
	return stdout.Bytes(), nil
}

// classifyCommandFailure keeps provider output private while preserving the
// few capacity conditions for which the UI can give a safe, useful action.
// Some OpenClaw providers print JSON failures to stdout and others use stderr,
// so both streams are considered only in-process. No raw diagnostic becomes
// part of the public API response.
func classifyCommandFailure(args []string, stdout, stderr string, err error) error {
	commandErr := &commandError{
		args:   append([]string(nil), args...),
		stderr: tail(stderr, 800),
		err:    err,
	}
	if !isAgentMessageCommand(args) {
		return commandErr
	}
	diagnostic := strings.ToLower(stdout + "\n" + stderr)
	if strings.Contains(diagnostic, "token plan") && strings.Contains(diagnostic, "2056") {
		return &providerCapacityError{kind: ErrProviderTokenPlanLimit}
	}
	for _, marker := range []string{
		"quota exceeded", "quota_exceeded", "insufficient quota", "insufficient balance", "insufficient_balance", "余额不足", "额度不足",
	} {
		if strings.Contains(diagnostic, marker) {
			return &providerCapacityError{kind: ErrProviderQuotaExceeded}
		}
	}
	return commandErr
}

func isAgentMessageCommand(args []string) bool {
	return len(args) > 0 && strings.TrimSpace(strings.ToLower(args[0])) == "agent"
}

func (s *Service) commandEnv() []string {
	env := os.Environ()
	env = removeEnv(env, "OPENCLAW_NO_AUTO_UPDATE")
	env = append(env, "OPENCLAW_NO_AUTO_UPDATE=1")
	if os.Getenv("OPENCLAW_PROFILE") == "" {
		env = append(env, "OPENCLAW_PROFILE=a100")
	}
	if s.stateDirPath != "" && os.Getenv("OPENCLAW_HOME") == "" {
		env = append(env, "OPENCLAW_HOME="+filepath.Dir(s.stateDirPath))
	}
	if s.configPath != "" && os.Getenv("OPENCLAW_CONFIG_PATH") == "" {
		env = append(env, "OPENCLAW_CONFIG_PATH="+s.configPath)
	}
	if s.stateDirPath != "" && os.Getenv("OPENCLAW_STATE_DIR") == "" {
		env = append(env, "OPENCLAW_STATE_DIR="+s.stateDirPath)
	}
	if os.Getenv("OPENCLAW_GATEWAY_TOKEN") == "" {
		if token := s.gatewayTokenFromConfig(); token != "" {
			env = append(env, "OPENCLAW_GATEWAY_TOKEN="+token)
		}
	}
	// 当 OPENCLAW_GATEWAY_PORT 未设置（被设为空字符串也算未设置）时，
	// 从 openclaw.json.gateway.port 推导并注入，避免子进程用默认 19011
	// 错连到不在跑的 gateway。同时清理已经存在的空值条目。
	portStr := strings.TrimSpace(os.Getenv("OPENCLAW_GATEWAY_PORT"))
	if portStr == "" {
		env = removeEnv(env, "OPENCLAW_GATEWAY_PORT")
		if port := s.gatewayPortFromConfig(); port > 0 {
			env = append(env, fmt.Sprintf("OPENCLAW_GATEWAY_PORT=%d", port))
		}
	}
	return env
}

func removeEnv(env []string, key string) []string {
	prefix := key + "="
	out := env[:0]
	for _, kv := range env {
		if !strings.HasPrefix(kv, prefix) {
			out = append(out, kv)
		}
	}
	return out
}

func (s *Service) gatewayTokenFromConfig() string {
	if s.configPath == "" {
		return ""
	}
	raw, err := os.ReadFile(s.configPath)
	if err != nil {
		return ""
	}
	var config struct {
		Gateway struct {
			Auth struct {
				Mode  string `json:"mode"`
				Token string `json:"token"`
			} `json:"auth"`
		} `json:"gateway"`
	}
	if err := json.Unmarshal(raw, &config); err != nil {
		return ""
	}
	if strings.EqualFold(strings.TrimSpace(config.Gateway.Auth.Mode), "token") {
		return strings.TrimSpace(config.Gateway.Auth.Token)
	}
	return ""
}

func (s *Service) gatewayAuthModeFromConfig() string {
	if s.configPath == "" {
		return ""
	}
	raw, err := os.ReadFile(s.configPath)
	if err != nil {
		return ""
	}
	var config struct {
		Gateway struct {
			Auth struct {
				Mode string `json:"mode"`
			} `json:"auth"`
		} `json:"gateway"`
	}
	if err := json.Unmarshal(raw, &config); err != nil {
		return ""
	}
	return strings.TrimSpace(config.Gateway.Auth.Mode)
}

// gatewayPortFromConfig reads the gateway port out of openclaw.json so that
// spawned CLI processes inherit OPENCLAW_GATEWAY_PORT when the parent service
// was launched without it set explicitly. Without this, the CLI defaults to
// port 19011 even when the actual gateway listens on a different port.
func (s *Service) gatewayPortFromConfig() int {
	if s.configPath == "" {
		return 0
	}
	raw, err := os.ReadFile(s.configPath)
	if err != nil {
		return 0
	}
	var config struct {
		Gateway struct {
			Port int `json:"port"`
		} `json:"gateway"`
	}
	if err := json.Unmarshal(raw, &config); err != nil {
		return 0
	}
	return config.Gateway.Port
}

func (s *Service) gatewayPort() int {
	if port := s.gatewayPortFromConfig(); port > 0 {
		return port
	}
	if value := strings.TrimSpace(os.Getenv("OPENCLAW_GATEWAY_PORT")); value != "" {
		if port, err := strconv.Atoi(value); err == nil && port > 0 {
			return port
		}
	}
	return 18789
}

func gatewayDashboardURL(bindHost string, port int) string {
	if port <= 0 {
		port = 18789
	}
	host := strings.TrimSpace(strings.ToLower(bindHost))
	switch host {
	case "", "loopback", "localhost", "127.0.0.1", "::1", "0.0.0.0", "*":
		host = "127.0.0.1"
	}
	return fmt.Sprintf("http://%s:%d/", host, port)
}

func tcpReady(host string, port int, timeout time.Duration) bool {
	if port <= 0 {
		return false
	}
	conn, err := net.DialTimeout("tcp", net.JoinHostPort(host, strconv.Itoa(port)), timeout)
	if err != nil {
		return false
	}
	_ = conn.Close()
	return true
}

func httpControlUIReady(rawURL string, timeout time.Duration) bool {
	rawURL = strings.TrimSpace(rawURL)
	if rawURL == "" {
		return false
	}
	client := http.Client{Timeout: timeout}
	request, err := http.NewRequest(http.MethodGet, rawURL, nil)
	if err != nil {
		return false
	}
	request.Header.Set("Accept", "text/html,application/xhtml+xml")
	response, err := client.Do(request)
	if err != nil {
		return false
	}
	defer response.Body.Close()
	return response.StatusCode >= 200 && response.StatusCode < 500
}

func (s *Service) cliVersion(ctx context.Context) string {
	versionCtx, cancel := context.WithTimeout(ctx, 1800*time.Millisecond)
	defer cancel()
	out, err := s.run(versionCtx, nil, "--version")
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(out))
}

func rootCandidates() []string {
	var candidates []string
	if executable, err := os.Executable(); err == nil {
		dir := filepath.Dir(executable)
		candidates = append(candidates, filepath.Join(dir, "..", "..", "openclaw"), filepath.Join(dir, "..", "openclaw"))
	}
	if cwd, err := os.Getwd(); err == nil {
		candidates = append(candidates, filepath.Join(cwd, "..", "openclaw"), filepath.Join(cwd, "openclaw"))
	}
	return candidates
}

func isExecutable(path string) bool {
	info, err := os.Stat(path)
	return err == nil && !info.IsDir() && info.Mode()&0o111 != 0
}

func firstNonEmpty(values ...string) string {
	for _, value := range values {
		if value != "" {
			return value
		}
	}
	return ""
}

func tail(value string, limit int) string {
	value = strings.TrimSpace(value)
	if len(value) <= limit {
		return value
	}
	return value[len(value)-limit:]
}

func (s *Service) markGatewayRestartVerifying(id string) {
	s.noteGatewayControlAvailability(false)
	s.operationMu.Lock()
	if s.currentOperation != nil && s.currentOperation.ID == id {
		s.currentOperation.Phase = "verifying"
	}
	s.operationMu.Unlock()
	s.invalidateGatewayReadiness()
}
