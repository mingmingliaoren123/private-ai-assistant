package main

import (
	"context"
	"embed"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"

	"openclaw-orchestrator/orchestrator"
)

const (
	channelInstallTimeout   = 5 * time.Minute
	channelUninstallTimeout = 5 * time.Minute
	channelQRTimeout        = 5 * time.Minute
	channelLoginTimeout     = 2 * time.Minute
	channelStatusTimeout    = 12 * time.Second
	weComSaveTimeout        = 300 * time.Second
	modelOperationTimeout   = 5 * time.Minute
	modelActivationTimeout  = 3 * time.Minute
)

var (
	appVersion   = "1.0.0"
	appBuildTime = "development"
)

//go:embed index.html assets/*
var ui embed.FS

type healthResponse struct {
	Status    string `json:"status"`
	Service   string `json:"service"`
	Prototype bool   `json:"prototype"`
	Time      string `json:"time"`
}

type brandingResponse struct {
	Profile        string `json:"profile"`
	LogoAsset      string `json:"logoAsset"`
	SupportEmail   string `json:"supportEmail"`
	SupportWebsite string `json:"supportWebsite"`
}

var defaultBranding = brandingResponse{
	Profile:        "anfu",
	LogoAsset:      "assets/anfu-icon.png",
	SupportEmail:   "support@avwainfo.com",
	SupportWebsite: "https://www.avwainfo.com",
}

// openClawService is the A100 HTTP adapter. OpenClaw discovery, CLI calls,
// model validation and manifest synchronization live in the reusable package.
type openClawService struct {
	service *orchestrator.Service
}

func main() {
	addr := flag.String("addr", ":8080", "HTTP listen address")
	upgradeValidate := flag.Bool("upgrade-validate", false, "validate an offline-upgrade candidate without changing local state")
	upgradeStart := flag.Bool("upgrade-start", false, "start after a validated offline upgrade without startup state mutations")
	factoryResetStart := flag.Bool("factory-reset-start", false, "initialize empty A100 state after a validated factory reset")
	flag.Parse()
	if *factoryResetStart && !*upgradeStart {
		log.Fatal("factory-reset-start requires upgrade-start")
	}
	if *upgradeValidate {
		if err := validateUpgradeCandidate(); err != nil {
			log.Printf("[ERROR] offline upgrade validation failed: %v", err)
			os.Exit(1)
		}
		log.Printf("offline upgrade validation passed")
		return
	}

	openClaw := newOpenClawService()
	if !*upgradeStart {
		if err := openClaw.service.RepairConfiguredProviderModels(); err != nil {
			log.Printf("[WARN] OpenClaw model configuration repair warning: %v", err)
		}
	}
	// Preserve upgrades must only validate the existing schema. A factory reset
	// intentionally replaces data with an empty directory, so its first Web
	// process must create the baseline tables without enabling the other normal
	// startup mutations guarded by upgradeStart.
	store, err := openBusinessStore(!*upgradeStart || *factoryResetStart)
	if err != nil {
		log.Fatalf("initialize A100 Private AI Assistant business database: %v", err)
	}
	defer store.Close()
	business := newBusinessAPI(store, openClaw)
	if !*upgradeStart {
		if err := business.writeOpenClawMailContext(); err != nil {
			log.Printf("[WARN] OpenClaw mail context bootstrap warning: %v", err)
		}
	}
	files := http.FileServer(http.FS(ui))
	staticFiles := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// The UI is embedded and changes are deployed by restarting this local
		// service, so stale browser assets must not survive a refresh.
		w.Header().Set("Cache-Control", "no-store, max-age=0")
		if serveExternalAsset(w, r) {
			return
		}
		files.ServeHTTP(w, r)
	})
	mux := http.NewServeMux()
	mux.HandleFunc("/api/health", healthHandler)
	mux.HandleFunc("/api/branding", brandingHandler)
	protectedAPI := http.NewServeMux()
	protectedAPI.HandleFunc("/api/v1/openclaw/status", openClaw.statusHandler)
	protectedAPI.HandleFunc("/api/v1/openclaw/operation-state", openClaw.operationStateHandler)
	protectedAPI.HandleFunc("/api/v1/openclaw/restart", openClaw.restartHandler)
	protectedAPI.HandleFunc("/api/v1/openclaw/restore-initial", openClaw.restoreInitialHandler)
	protectedAPI.HandleFunc("/api/v1/openclaw/web-search", openClaw.webSearchHandler)
	protectedAPI.HandleFunc("/api/v1/openclaw/web-search/test", openClaw.webSearchTestHandler)
	protectedAPI.HandleFunc("/api/v1/openclaw/memory-plugin", openClaw.memoryPluginHandler)
	protectedAPI.HandleFunc("/api/v1/openclaw/memory-core", openClaw.memoryCoreHandler)
	protectedAPI.HandleFunc("/api/v1/openclaw/long-memory", openClaw.longMemoryHandler)
	protectedAPI.HandleFunc("/api/v1/openclaw/long-memory/check", openClaw.memoryCheckHandler)
	protectedAPI.HandleFunc("/api/v1/openclaw/long-memory/files", openClaw.memoryFilesHandler)
	protectedAPI.HandleFunc("/api/v1/openclaw/dashboard", openClaw.dashboardHandler)
	protectedAPI.HandleFunc("/api/v1/openclaw/providers", openClaw.providersHandler)
	protectedAPI.HandleFunc("/api/v1/openclaw/models", openClaw.modelsHandler)
	protectedAPI.HandleFunc("/api/v1/openclaw/models/default", openClaw.defaultModelHandler)
	protectedAPI.HandleFunc("/api/v1/openclaw/models/auth", openClaw.modelAuthHandler)
	protectedAPI.HandleFunc("/api/v1/openclaw/openai/oauth", openClaw.openAIOAuthHandler)
	protectedAPI.HandleFunc("/api/v1/openclaw/openai/oauth/start", openClaw.openAIOAuthStartHandler)
	protectedAPI.HandleFunc("/api/v1/openclaw/openai/oauth/cancel", openClaw.openAIOAuthCancelHandler)
	protectedAPI.HandleFunc("/api/v1/openclaw/plugins", openClaw.pluginsHandler)
	protectedAPI.HandleFunc("/api/v1/openclaw/plugins/", openClaw.pluginHandler)
	protectedAPI.HandleFunc("/api/v1/openclaw/channels", openClaw.channelsHandler)
	protectedAPI.HandleFunc("/api/v1/openclaw/channels/", openClaw.channelHandler)
	protectedAPI.Handle("/api/v1/", business)
	// Local appliance mode: API is available without a browser login session.
	mux.Handle("/api/v1/", openClaw.operationGate(protectedAPI))
	mux.Handle("/", staticFiles)

	log.Printf("A100 Private AI Assistant web service listening on %s", *addr)
	log.Printf("OpenClaw CLI: %s", valueOrUnavailable(openClaw.service.BinaryPath()))
	log.Printf("A100 Private AI Assistant database: %s", store.path)
	server := &http.Server{Addr: *addr, Handler: requestLog(securityHeaders(upgradeGate(mux)))}
	shutdownSignals := make(chan os.Signal, 1)
	signal.Notify(shutdownSignals, os.Interrupt, syscall.SIGTERM)
	defer signal.Stop(shutdownSignals)
	serverErrors := make(chan error, 1)
	go func() {
		serverErrors <- server.ListenAndServe()
	}()
	select {
	case err := <-serverErrors:
		if !errors.Is(err, http.ErrServerClosed) {
			log.Fatal(err)
		}
	case <-shutdownSignals:
		// The upgrade helper waits for this process to exit before replacing its
		// executable. Wait for Shutdown as well, so accepted writes are drained
		// or explicitly timed out before the process reports itself stopped.
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		if err := openClaw.service.StopMemoryTasks(shutdownCtx); err != nil {
			log.Printf("[WARN] memory task shutdown: %v", err)
		}
		err := server.Shutdown(shutdownCtx)
		cancel()
		if err != nil {
			log.Printf("[WARN] A100 web service graceful shutdown warning: %v", err)
			_ = server.Close()
		}
		if listenErr := <-serverErrors; listenErr != nil && !errors.Is(listenErr, http.ErrServerClosed) {
			log.Printf("[WARN] A100 web service shutdown warning: %v", listenErr)
		}
	}
}

// upgradeGate protects every write surface, including Gateway-local tools,
// after the helper has persisted a non-terminal transaction. Status and health
// remain readable so a reconnected browser can show reliable progress.
func upgradeGate(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet || r.Method == http.MethodHead || r.Method == http.MethodOptions ||
			strings.HasPrefix(r.URL.Path, "/api/health") || strings.HasPrefix(r.URL.Path, "/api/v1/system/upgrade/status") || strings.HasPrefix(r.URL.Path, "/api/v1/system/upgrade/history") {
			next.ServeHTTP(w, r)
			return
		}
		if active, phase := offlineUpgradeActive(); active {
			w.Header().Set("Retry-After", "3")
			writeAPIErrorDetails(w, http.StatusConflict, "UPGRADE_IN_PROGRESS", "系统正在升级，请等待升级完成后再操作", map[string]any{"phase": phase})
			return
		}
		next.ServeHTTP(w, r)
	})
}

func offlineUpgradeActive() (bool, string) {
	root, stateDir, err := upgradePaths()
	if err != nil {
		return false, ""
	}
	raw, err := os.ReadFile(upgradePublicStatusPath(root, stateDir))
	if err != nil {
		return false, ""
	}
	var state struct {
		Phase string `json:"phase"`
	}
	if json.Unmarshal(raw, &state) != nil || state.Phase == "" {
		return false, ""
	}
	switch state.Phase {
	case "committed", "rolled_back", "failed":
		return false, state.Phase
	default:
		return true, state.Phase
	}
}

func brandingHandler(w http.ResponseWriter, r *http.Request) {
	if !allowMethod(w, r, http.MethodGet) {
		return
	}
	branding := defaultBranding
	brandingFile := strings.TrimSpace(os.Getenv("STA100_BRANDING_FILE"))
	if brandingFile == "" {
		if assetDir := strings.TrimSpace(os.Getenv("STA100_ASSET_DIR")); assetDir != "" {
			brandingFile = filepath.Join(assetDir, "branding.json")
		}
	}
	if brandingFile != "" {
		if data, err := os.ReadFile(brandingFile); err == nil {
			var candidate brandingResponse
			if json.Unmarshal(data, &candidate) == nil {
				if strings.TrimSpace(candidate.Profile) != "" {
					branding.Profile = strings.TrimSpace(candidate.Profile)
				}
				if strings.TrimSpace(candidate.LogoAsset) != "" {
					branding.LogoAsset = strings.TrimSpace(candidate.LogoAsset)
				}
				if candidate.SupportEmail != "" || candidate.SupportWebsite != "" {
					branding.SupportEmail = strings.TrimSpace(candidate.SupportEmail)
					branding.SupportWebsite = strings.TrimSpace(candidate.SupportWebsite)
				}
			}
		}
	}
	writeJSON(w, http.StatusOK, branding)
}

// serveExternalAsset lets a packaged release replace branding assets without
// rebuilding the embedded UI. Only regular files below STA100_ASSET_DIR are
// eligible; all other static files continue to come from the embedded FS.
func serveExternalAsset(w http.ResponseWriter, r *http.Request) bool {
	if !strings.HasPrefix(r.URL.Path, "/assets/") {
		return false
	}
	assetDir := strings.TrimSpace(os.Getenv("STA100_ASSET_DIR"))
	if assetDir == "" {
		return false
	}
	rel := strings.TrimPrefix(r.URL.Path, "/assets/")
	if rel == "" || filepath.IsAbs(rel) {
		return false
	}
	root, err := filepath.Abs(assetDir)
	if err != nil {
		return false
	}
	candidate, err := filepath.Abs(filepath.Join(root, filepath.FromSlash(rel)))
	if err != nil {
		return false
	}
	inside, err := filepath.Rel(root, candidate)
	if err != nil || inside == ".." || strings.HasPrefix(inside, ".."+string(filepath.Separator)) {
		return false
	}
	info, err := os.Stat(candidate)
	if err != nil || !info.Mode().IsRegular() {
		return false
	}
	http.ServeFile(w, r, candidate)
	return true
}

func (s *openClawService) restartHandler(w http.ResponseWriter, r *http.Request) {
	if !allowMutation(w, r, http.MethodPost) {
		return
	}
	// A browser closing must not abandon a restart after it has stopped the Gateway.
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
	defer cancel()
	_, operation, err := s.service.RunGatewayRestartWithResult(ctx)
	if err != nil {
		writeOpenClawError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"restarted": true, "operation": operation})
}

func (s *openClawService) restoreInitialHandler(w http.ResponseWriter, r *http.Request) {
	if !allowMutation(w, r, http.MethodPost) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Minute)
	defer cancel()
	result, err := s.service.RestoreInitialConfig(ctx)
	if err != nil {
		if errors.Is(err, orchestrator.ErrChannelOperationBusy) {
			writeOpenClawError(w, err)
		} else {
			writeAPIError(w, http.StatusInternalServerError, "OPENCLAW_RESTORE_FAILED", "OpenClaw 还原失败，请检查管理员授权、磁盘空间及 logs/openclaw-restore.log；不会使用旧配置恢复")
		}
		return
	}
	writeJSON(w, http.StatusOK, result)
}

func (s *openClawService) memoryCoreHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodGet {
		status, err := s.service.BuiltinMemoryStatus(r.Context())
		if err != nil {
			writeOpenClawError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, status)
		return
	}
	if !allowMutation(w, r, http.MethodPost) {
		return
	}
	var request struct {
		Enabled bool `json:"enabled"`
	}
	if err := decodeJSONBody(w, r, &request); err != nil {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Minute)
	defer cancel()
	if err := s.service.SetBuiltinMemoryEnabled(ctx, request.Enabled); err != nil {
		writeOpenClawError(w, err)
		return
	}
	status, err := s.service.BuiltinMemoryStatus(ctx)
	if err != nil {
		writeOpenClawError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, status)
}

func (s *openClawService) memoryPluginHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodGet {
		status, err := s.service.MemoryStatus(r.Context())
		if err != nil {
			writeOpenClawError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"installed": status["memoryPluginInstalled"], "enabled": status["memoryPluginEnabled"], "plugin": status["plugin"]})
		return
	}
	if !allowMutation(w, r, http.MethodPost) {
		return
	}
	var request struct {
		Enabled bool `json:"enabled"`
	}
	if err := decodeJSONBody(w, r, &request); err != nil {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Minute)
	defer cancel()
	if err := s.service.SetMemoryPluginEnabled(ctx, request.Enabled); err != nil {
		writeOpenClawError(w, err)
		return
	}
	status, err := s.service.MemoryStatus(ctx)
	if err != nil {
		writeOpenClawError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"installed": status["memoryPluginInstalled"], "enabled": status["memoryPluginEnabled"], "plugin": status["plugin"]})
}

func (s *openClawService) operationStateHandler(w http.ResponseWriter, r *http.Request) {
	if !allowMethod(w, r, http.MethodGet) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), orchestrator.GatewayProbeBudget+time.Second)
	defer cancel()
	writeJSON(w, http.StatusOK, s.service.OperationState(ctx))
}

// operationGate blocks OpenClaw writes while its Gateway is starting or
// restarting. Status and operation-state stay available so the browser can
// keep polling and close its blocking prompt automatically after recovery.
func (s *openClawService) operationGate(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		path := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/v1/"), "/")
		if !s.isOpenClawOperationPath(path, r.Method) {
			next.ServeHTTP(w, r)
			return
		}
		if err := s.service.RequireGatewayReady(r.Context()); err != nil {
			writeOpenClawError(w, err)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (s *openClawService) isOpenClawOperationPath(path, method string) bool {
	path = strings.Trim(strings.TrimSpace(path), "/")
	method = strings.ToUpper(strings.TrimSpace(method))
	if strings.HasPrefix(path, "openclaw/") {
		if path == "openclaw/status" || path == "openclaw/operation-state" || path == "openclaw/restart" || path == "openclaw/restore-initial" {
			return false
		}
		return method != http.MethodGet || path == "openclaw/dashboard"
	}
	if path == "settings/model" || strings.HasPrefix(path, "settings/model/") {
		return method != http.MethodGet
	}
	// Chat and assistant requests ultimately call the configured OpenClaw
	// model, so they share the same Gateway readiness gate.
	if path == "assistant/query" || strings.HasPrefix(path, "assistant/query/") {
		return method != http.MethodGet
	}
	if strings.HasPrefix(path, "mail-agent/") {
		// A direct IMAP/SMTP connection test does not use OpenClaw. Keep it
		// usable while the Gateway starts so users can validate credentials
		// without waiting for an unrelated runtime restart.
		if strings.HasPrefix(path, "mail-agent/accounts/") && strings.HasSuffix(path, "/test") {
			return false
		}
		return method != http.MethodGet
	}
	// Mailbox mutations are mirrored into OpenClaw's native email config.
	if path == "email" || strings.HasPrefix(path, "email/") {
		return method != http.MethodGet
	}
	return false
}

func newOpenClawService() *openClawService {
	return &openClawService{service: orchestrator.Discover("")}
}

func healthHandler(w http.ResponseWriter, r *http.Request) {
	if !allowMethod(w, r, http.MethodGet) {
		return
	}
	writeJSON(w, http.StatusOK, healthResponse{
		Status:    "ok",
		Service:   "a100-web",
		Prototype: false,
		Time:      time.Now().Format(time.RFC3339),
	})
}

func (s *openClawService) statusHandler(w http.ResponseWriter, r *http.Request) {
	if !allowMethod(w, r, http.MethodGet) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()
	status, err := s.service.Status(ctx)
	if err != nil {
		writeOpenClawError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, status)
}

func (s *openClawService) dashboardHandler(w http.ResponseWriter, r *http.Request) {
	if !allowMethod(w, r, http.MethodGet) {
		return
	}
	readiness := s.service.GatewayReadiness(r.Context(), false)
	if !readiness.Ready {
		if readiness.State == "failed" {
			writeOpenClawError(w, orchestrator.ErrGatewayFailed)
		} else {
			writeOpenClawError(w, orchestrator.ErrGatewayStarting)
		}
		return
	}
	// The upstream runtime has a product-level OpenAI fallback. A100 must not
	// expose that fallback as an application model. The frontend uses this flag
	// to keep the operator on A100's model setup page until a tested model exists.
	modelConfigurationRequired := strings.TrimSpace(s.service.ModelSnapshot().DefaultModel) == ""
	ctx, cancel := context.WithTimeout(r.Context(), 45*time.Second)
	defer cancel()
	dashboard, err := s.service.Dashboard(ctx)
	if err != nil {
		writeOpenClawError(w, err)
		return
	}
	// OpenClaw 2026.6.8 does not have the newer /settings/model-providers route.
	// Always return a valid 6.8 chat URL; the frontend does not navigate to it
	// while ModelConfigurationRequired is true.
	baseURL := firstNonEmptyString(dashboard.BrowserURL, dashboard.URL, dashboard.HTTPURL)
	if dashboard.BrowserURL = dashboardEntryURL(baseURL, r.URL.Query().Get("lang")); dashboard.BrowserURL != "" {
		dashboard.URL = dashboard.BrowserURL
	}
	dashboard.ModelConfigurationRequired = modelConfigurationRequired
	writeJSON(w, http.StatusOK, dashboard)
}

func dashboardEntryURL(baseURL string, langs ...string) string {
	baseURL = strings.TrimRight(strings.TrimSpace(baseURL), "/")
	if baseURL == "" {
		return ""
	}
	lang := ""
	if len(langs) > 0 {
		lang = langs[0]
	}
	locale := ""
	if strings.EqualFold(strings.TrimSpace(lang), "en") {
		locale = "&lang=en"
	} else if strings.EqualFold(strings.TrimSpace(lang), "zh") {
		locale = "&lang=zh"
	} else if strings.EqualFold(strings.TrimSpace(lang), "fr") {
		locale = "&lang=fr"
	}
	// OpenClaw 2026.06.08 selects the active chat from the session query.
	// Use the canonical main session so a previously opened Mail Agent session
	// cannot be restored when entering OpenClaw from the A100 application.
	return baseURL + "/chat?session=agent%3Amain%3Amain" + locale
}

func (s *openClawService) providersHandler(w http.ResponseWriter, r *http.Request) {
	if !allowMethod(w, r, http.MethodGet) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 45*time.Second)
	defer cancel()
	models, err := s.service.Models(ctx)
	if err != nil {
		writeOpenClawError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"catalogVersion": models.CatalogVersion,
		"providers":      models.Providers,
	})
}

func (s *openClawService) modelsHandler(w http.ResponseWriter, r *http.Request) {
	if !allowMethod(w, r, http.MethodGet) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 45*time.Second)
	defer cancel()
	models, err := s.service.Models(ctx)
	if err != nil {
		writeOpenClawError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, models)
}

func (s *openClawService) defaultModelHandler(w http.ResponseWriter, r *http.Request) {
	if !allowMutation(w, r, http.MethodPut) {
		return
	}
	var request struct {
		Model string `json:"model"`
	}
	if err := decodeJSONBody(w, r, &request); err != nil {
		return
	}
	models := s.service.ModelSnapshot()
	selectedModels := make([]string, 0, len(models.ConfiguredModels)+1)
	for _, model := range models.ConfiguredModels {
		selectedModels = append(selectedModels, model.Key)
	}
	selectedModels = normalizedSelectedModels(request.Model, selectedModels)
	ctx, cancel := context.WithTimeout(r.Context(), modelOperationTimeout)
	defer cancel()
	if err := s.service.ApplyModelConfigMutation(ctx, orchestrator.ModelConfigMutation{
		DefaultModel:   strings.TrimSpace(request.Model),
		SelectedModels: selectedModels,
	}); err != nil {
		writeOpenClawError(w, err)
		return
	}
	syncStatus := s.service.BeginConfiguredModelSync("")
	writeJSON(w, http.StatusOK, map[string]any{
		"updated": true, "defaultModel": strings.TrimSpace(request.Model),
		"gatewaySyncState": syncStatus.State, "gatewaySyncError": syncStatus.Error,
	})
}

func (s *openClawService) modelAuthHandler(w http.ResponseWriter, r *http.Request) {
	if !allowMutation(w, r, http.MethodPost) {
		return
	}
	var request struct {
		Provider string `json:"provider"`
		APIKey   string `json:"apiKey"`
	}
	if err := decodeJSONBody(w, r, &request); err != nil {
		return
	}
	provider := strings.ToLower(strings.TrimSpace(request.Provider))
	ctx, cancel := context.WithTimeout(r.Context(), modelOperationTimeout)
	defer cancel()
	pluginChanged, err := s.service.EnsureProviderPluginState(ctx, provider)
	if err != nil {
		writeOpenClawError(w, err)
		return
	}
	if pluginChanged {
		if err := s.service.RestartGatewayForConfig(ctx); err != nil {
			writeOpenClawError(w, err)
			return
		}
		if err := s.service.WaitForGatewayRPC(ctx); err != nil {
			writeOpenClawError(w, err)
			return
		}
	}
	models := s.service.ModelSnapshot()
	selectedModels := make([]string, 0, len(models.ConfiguredModels)+1)
	for _, model := range models.ConfiguredModels {
		selectedModels = append(selectedModels, model.Key)
	}
	selectedModels = normalizedSelectedModels(models.DefaultModel, selectedModels)
	if err := s.service.ApplyModelConfigMutation(ctx, orchestrator.ModelConfigMutation{
		Provider:       provider,
		APIKey:         strings.TrimSpace(request.APIKey),
		APIKeyProvided: true,
		DefaultModel:   models.DefaultModel,
		SelectedModels: selectedModels,
	}); err != nil {
		writeOpenClawError(w, err)
		return
	}
	syncStatus := s.service.BeginConfiguredModelSync("")
	profile := provider + ":default"
	writeJSON(w, http.StatusOK, map[string]any{
		"updated":          true,
		"provider":         provider,
		"profile":          profile,
		"gatewayRestarted": pluginChanged,
		"gatewaySyncState": syncStatus.State,
		"gatewaySyncError": syncStatus.Error,
	})
}

// OpenAI device-code login is a local, explicitly user-started operation. It
// never accepts a token through HTTP and never restarts the Gateway; OpenClaw
// alone writes the resulting OAuth credentials to its own credential store.
func (s *openClawService) openAIOAuthHandler(w http.ResponseWriter, r *http.Request) {
	if !allowMethod(w, r, http.MethodGet) {
		return
	}
	writeJSON(w, http.StatusOK, s.service.OpenAIOAuthStatus())
}

func (s *openClawService) openAIOAuthStartHandler(w http.ResponseWriter, r *http.Request) {
	if !allowMutation(w, r, http.MethodPost) {
		return
	}
	session, err := s.service.StartOpenAIOAuth()
	if err != nil {
		writeOpenClawError(w, err)
		return
	}
	writeJSON(w, http.StatusAccepted, session)
}

func (s *openClawService) openAIOAuthCancelHandler(w http.ResponseWriter, r *http.Request) {
	if !allowMutation(w, r, http.MethodPost) {
		return
	}
	writeJSON(w, http.StatusOK, s.service.CancelOpenAIOAuth())
}

func (s *openClawService) pluginsHandler(w http.ResponseWriter, r *http.Request) {
	if !allowMethod(w, r, http.MethodGet) {
		return
	}
	plugins, err := s.service.Plugins(r.Context())
	if err != nil {
		writeOpenClawError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"catalogVersion": orchestrator.PluginCatalogVersion, "count": len(plugins), "plugins": plugins})
}

func (s *openClawService) skillsHandler(w http.ResponseWriter, r *http.Request) {
	if !allowMethod(w, r, http.MethodGet) {
		return
	}
	skills, err := s.service.Skills(r.Context())
	if err != nil {
		writeOpenClawError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"version": "openclaw-2026.6.8", "skills": skills})
}

func (s *openClawService) skillInstallHandler(w http.ResponseWriter, r *http.Request) {
	if !allowMutation(w, r, http.MethodPost) {
		return
	}
	var req struct {
		Spec string `json:"spec"`
	}
	if err := decodeJSONBody(w, r, &req); err != nil {
		return
	}
	result, err := s.service.InstallSkill(r.Context(), req.Spec)
	if err != nil {
		writeOpenClawError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, result)
}

func (s *openClawService) memoryHandler(w http.ResponseWriter, r *http.Request) {
	if !allowMethod(w, r, http.MethodGet) {
		return
	}
	status, err := s.service.MemoryStatus(r.Context())
	if err != nil {
		writeOpenClawError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, status)
}

func (s *openClawService) memoryInstallHandler(w http.ResponseWriter, r *http.Request) {
	if !allowMutation(w, r, http.MethodPost) {
		return
	}
	var req struct {
		Spec string `json:"spec"`
	}
	if err := decodeJSONBody(w, r, &req); err != nil {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Minute)
	defer cancel()
	result, err := s.service.InstallMemoryPlugin(ctx, req.Spec)
	if err != nil {
		writeOpenClawError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, result)
}

func (s *openClawService) pluginHandler(w http.ResponseWriter, r *http.Request) {
	if !allowMutation(w, r, http.MethodPost) {
		return
	}
	pluginID := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/v1/openclaw/plugins/"), "/")
	var request struct {
		Enabled bool `json:"enabled"`
	}
	if err := decodeJSONBody(w, r, &request); err != nil {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	if err := s.service.SetPluginEnabled(ctx, pluginID, request.Enabled); err != nil {
		writeOpenClawError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"updated": true, "id": pluginID, "enabled": request.Enabled})
}

func (s *openClawService) channelsHandler(w http.ResponseWriter, r *http.Request) {
	if !allowMethod(w, r, http.MethodGet) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 75*time.Second)
	defer cancel()
	channels, err := s.service.Channels(ctx)
	if err != nil {
		writeOpenClawError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"catalogVersion": orchestrator.ChannelCatalogVersion, "count": len(channels), "channels": channels})
}

func (s *openClawService) channelHandler(w http.ResponseWriter, r *http.Request) {
	parts := strings.Split(strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/v1/openclaw/channels/"), "/"), "/")
	if len(parts) == 2 && parts[1] == "enabled" {
		if !allowMutation(w, r, http.MethodPost) {
			return
		}
		var request struct {
			Enabled bool `json:"enabled"`
		}
		if err := decodeJSONBody(w, r, &request); err != nil {
			return
		}
		// Keep the server-side authorization aligned with the disabled channel
		// control so a stale page or replayed request cannot change a channel
		// before a model has been configured.
		if !channelToggleModelConfigured(s.service.ModelSnapshot()) {
			writeAPIError(w, http.StatusConflict, "MODEL_CONFIGURATION_REQUIRED", "请先添加并测试可用模型，再操作通道")
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 45*time.Second)
		defer cancel()
		if err := s.service.WithChannelOperation(ctx, "set-enabled", parts[0], func() error {
			return s.service.SetChannelEnabled(ctx, parts[0], request.Enabled)
		}); err != nil {
			writeOpenClawError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"updated": true, "channel": parts[0], "enabled": request.Enabled})
		return
	}
	if len(parts) == 2 && parts[1] == "message" {
		if !allowMutation(w, r, http.MethodPost) {
			return
		}
		var request orchestrator.ChannelMessageInput
		if err := decodeJSONBody(w, r, &request); err != nil {
			return
		}
		request.Channel = parts[0]
		ctx, cancel := context.WithTimeout(r.Context(), 60*time.Second)
		defer cancel()
		result, err := s.service.SendChannelMessage(ctx, request)
		if err != nil {
			writeOpenClawError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, result)
		return
	}
	if len(parts) == 2 && parts[1] == "install" {
		if !allowMutation(w, r, http.MethodPost) {
			return
		}
		var request struct {
			PackageSpec string `json:"packageSpec"`
		}
		if err := decodeJSONBody(w, r, &request); err != nil {
			return
		}
		// npm-backed OpenClaw channel installation can take a little while, but
		// leaving the browser waiting for five minutes makes a stalled CLI look
		// like a successful click with no response.
		ctx, cancel := context.WithTimeout(r.Context(), channelInstallTimeout)
		defer cancel()
		var result map[string]any
		err := s.service.WithChannelOperation(ctx, "install", parts[0], func() error {
			var operationErr error
			result, operationErr = s.service.InstallChannel(ctx, parts[0], request.PackageSpec)
			return operationErr
		})
		if err != nil {
			writeOpenClawError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, result)
		return
	}
	if len(parts) == 2 && parts[1] == "uninstall" {
		if !allowMutation(w, r, http.MethodPost) {
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), channelUninstallTimeout)
		defer cancel()
		var result map[string]any
		err := s.service.WithChannelOperation(ctx, "uninstall", parts[0], func() error {
			var operationErr error
			result, operationErr = s.service.UninstallChannel(ctx, parts[0])
			return operationErr
		})
		if err != nil {
			writeOpenClawError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, result)
		return
	}
	if len(parts) == 3 && parts[1] == "accounts" {
		if !allowMutation(w, r, http.MethodDelete) {
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 45*time.Second)
		defer cancel()
		var result map[string]any
		err := s.service.WithChannelOperation(ctx, "delete-account", parts[0], func() error {
			var operationErr error
			result, operationErr = s.service.DeleteChannelAccount(ctx, parts[0], parts[2])
			return operationErr
		})
		if err != nil {
			writeOpenClawError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, result)
		return
	}
	if len(parts) == 2 && parts[0] == "telegram" && parts[1] == "pairing" {
		if !allowMethod(w, r, http.MethodGet) {
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
		defer cancel()
		account := firstNonEmptyString(r.URL.Query().Get("account"), "default")
		// Pairing requests are meaningful only after the Bot API long-polling
		// connector is online. Return the live diagnostic alongside an empty
		// request list instead of misleading the user with "no requests" while
		// Telegram is unreachable or the Gateway is still recovering.
		status, statusErr := s.service.ChannelStatus(ctx, "telegram")
		normalizedStatus := map[string]any{}
		if statusErr == nil {
			normalizedStatus = normalizeChannelStatusResponse("telegram", status)
		} else {
			normalizedStatus = map[string]any{
				"channel": "telegram", "connected": false, "running": false,
				"queryState": "failed", "queryMessage": "Telegram 通道状态暂时无法确认。",
				"lastError": statusErr.Error(),
			}
		}
		connected, _ := normalizedStatus["connected"].(bool)
		running, _ := normalizedStatus["running"].(bool)
		configured, _ := normalizedStatus["configured"].(bool)
		lastError, _ := normalizedStatus["lastError"].(string)
		if statusErr == nil && (configured || strings.TrimSpace(lastError) != "") && !connected && !running {
			writeJSON(w, http.StatusOK, map[string]any{
				"channel": "telegram", "account": account,
				"requests": []any{}, "approved": []string{}, "status": normalizedStatus,
			})
			return
		}
		requests, err := s.service.ListTelegramPairing(ctx, account)
		if err != nil {
			writeOpenClawError(w, err)
			return
		}
		approved, err := s.service.TelegramApprovedSenders(account)
		if err != nil {
			writeOpenClawError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"channel": "telegram", "account": account, "requests": requests, "approved": approved,
			"status": normalizedStatus,
		})
		return
	}
	if len(parts) == 2 && parts[0] == "telegram" && parts[1] == "reconnect" {
		if !allowMutation(w, r, http.MethodPost) {
			return
		}
		var request struct {
			Account string `json:"account"`
		}
		if err := decodeJSONBody(w, r, &request); err != nil {
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 45*time.Second)
		defer cancel()
		var result map[string]any
		err := s.service.WithChannelOperation(ctx, "telegram-reconnect", "telegram", func() error {
			var operationErr error
			result, operationErr = s.service.ReconnectTelegram(ctx, request.Account)
			return operationErr
		})
		if err != nil {
			writeOpenClawError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, result)
		return
	}
	if len(parts) == 3 && parts[0] == "telegram" && parts[1] == "pairing" && parts[2] == "approve" {
		if !allowMutation(w, r, http.MethodPost) {
			return
		}
		var request struct {
			Account string `json:"account"`
			Code    string `json:"code"`
		}
		if err := decodeJSONBody(w, r, &request); err != nil {
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
		defer cancel()
		result, err := s.service.ApproveTelegramPairing(ctx, request.Account, request.Code)
		if err != nil {
			writeOpenClawError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, result)
		return
	}
	if len(parts) == 3 && parts[1] == "qr" && parts[2] == "start" {
		if !allowMutation(w, r, http.MethodPost) {
			return
		}
		var request struct {
			Account string `json:"account"`
			Domain  string `json:"domain"`
		}
		if err := decodeJSONBody(w, r, &request); err != nil {
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), channelQRTimeout)
		defer cancel()
		var result map[string]any
		err := s.service.WithChannelOperation(ctx, "qr-start", parts[0], func() error {
			var operationErr error
			result, operationErr = s.service.StartFeishuQR(ctx, parts[0], request.Account, request.Domain)
			return operationErr
		})
		if err != nil {
			writeOpenClawError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, result)
		return
	}
	if len(parts) == 4 && parts[1] == "qr" && parts[3] == "status" {
		if !allowMethod(w, r, http.MethodGet) {
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), channelQRTimeout)
		defer cancel()
		result, err := s.service.PollFeishuQR(ctx, parts[0], parts[2])
		if err != nil {
			writeOpenClawError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, result)
		return
	}
	if len(parts) == 4 && parts[1] == "login" && parts[3] == "status" {
		if !allowMethod(w, r, http.MethodGet) {
			return
		}
		var result map[string]any
		var err error
		switch parts[0] {
		case "openclaw-weixin":
			result, err = s.service.PollWeixinQR(parts[2])
		case "whatsapp":
			result, err = s.service.PollWhatsAppQR(parts[2])
		default:
			writeAPIError(w, http.StatusBadRequest, "INVALID_CHANNEL", "仅支持微信或 WhatsApp 登录会话")
			return
		}
		if err != nil {
			if parts[0] == "whatsapp" {
				writeWhatsAppQRError(w, err)
			} else {
				writeOpenClawError(w, err)
			}
			return
		}
		writeJSON(w, http.StatusOK, result)
		return
	}
	if len(parts) == 4 && (parts[0] == "openclaw-weixin" || parts[0] == "whatsapp") && parts[1] == "login" && parts[3] == "cancel" {
		if !allowMutation(w, r, http.MethodPost) {
			return
		}
		var result map[string]any
		var err error
		if parts[0] == "openclaw-weixin" {
			result, err = s.service.CancelWeixinQR(parts[2])
		} else {
			result, err = s.service.CancelWhatsAppQR(parts[2])
		}
		if err != nil {
			writeOpenClawError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, result)
		return
	}
	if len(parts) == 2 && parts[1] == "status" {
		if !allowMethod(w, r, http.MethodGet) {
			return
		}
		// `openclaw channels status` performs a live probe and can take more
		// than 30 seconds for a healthy Feishu connection. Keep this timeout
		// separate from quick gateway/status requests so a slow probe is not
		// misreported as a channel failure.
		ctx, cancel := context.WithTimeout(r.Context(), channelStatusTimeout)
		defer cancel()
		status, err := s.service.ChannelStatus(ctx, parts[0])
		if err != nil {
			writeOpenClawError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, normalizeChannelStatusResponse(parts[0], status))
		return
	}
	if len(parts) == 2 && parts[1] == "login" {
		if !allowMutation(w, r, http.MethodPost) {
			return
		}
		var request struct {
			Account string `json:"account"`
			Force   bool   `json:"force"`
		}
		if err := decodeJSONBody(w, r, &request); err != nil {
			return
		}
		if parts[0] == "openclaw-weixin" {
			var result map[string]any
			err := s.service.WithChannelOperation(r.Context(), "qr-start", parts[0], func() error {
				var operationErr error
				result, operationErr = s.service.StartWeixinQR(r.Context(), request.Account)
				return operationErr
			})
			if err != nil {
				writeWeixinQRError(w, err)
				return
			}
			writeJSON(w, http.StatusOK, result)
			return
		}
		if parts[0] == "whatsapp" {
			var result map[string]any
			err := s.service.WithChannelOperation(r.Context(), "qr-start", parts[0], func() error {
				var operationErr error
				result, operationErr = s.service.StartWhatsAppQR(r.Context(), request.Account, request.Force)
				return operationErr
			})
			if err != nil {
				writeWhatsAppQRError(w, err)
				return
			}
			writeJSON(w, http.StatusOK, result)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), channelLoginTimeout)
		defer cancel()
		var result map[string]any
		err := s.service.WithChannelOperation(ctx, "login", parts[0], func() error {
			var operationErr error
			result, operationErr = s.service.LoginChannel(ctx, parts[0], request.Account)
			return operationErr
		})
		if err != nil {
			if errors.Is(err, context.DeadlineExceeded) || errors.Is(err, context.Canceled) {
				writeAPIError(w, http.StatusGatewayTimeout, "CHANNEL_LOGIN_TIMEOUT", "OpenClaw 通道登录等待超时；该通道可能需要扫码或网页登录确认，但当前 OpenClaw 未在限定时间内返回可展示的授权信息。")
				return
			}
			writeOpenClawError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, result)
		return
	}
	if len(parts) != 1 || parts[0] == "" {
		writeAPIError(w, http.StatusNotFound, "CHANNEL_ENDPOINT_NOT_FOUND", "通道接口不存在")
		return
	}
	if !allowMutation(w, r, http.MethodPost) {
		return
	}
	var request orchestrator.ChannelAccountRequest
	if err := decodeJSONBody(w, r, &request); err != nil {
		return
	}
	request.Channel = parts[0]
	saveTimeout := 45 * time.Second
	if request.Channel == "wecom" {
		// The official WeCom connector retries authentication five times before
		// publishing a definitive credential error. Keep this request alive long
		// enough to report that result and roll back an invalid configuration.
		saveTimeout = weComSaveTimeout
	}
	ctx, cancel := context.WithTimeout(r.Context(), saveTimeout)
	defer cancel()
	var result map[string]any
	err := s.service.WithChannelOperation(ctx, "save-account", request.Channel, func() error {
		var operationErr error
		result, operationErr = s.service.AddChannelAccount(ctx, request)
		return operationErr
	})
	if err != nil {
		writeOpenClawError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, result)
}

func channelToggleModelConfigured(models orchestrator.Models) bool {
	return models.Configured && len(models.ConfiguredModels) > 0
}

func normalizeChannelStatusResponse(channel string, raw map[string]any) map[string]any {
	channel = strings.TrimSpace(strings.ToLower(channel))
	item := map[string]any{}
	if channels, ok := raw["channels"].(map[string]any); ok {
		if value, ok := channels[channel].(map[string]any); ok {
			item = value
		}
	}
	configured, _ := item["configured"].(bool)
	running, _ := item["running"].(bool)
	connected, _ := item["connected"].(bool)
	lastError, _ := item["lastError"].(string)
	queryState, _ := raw["queryState"].(string)
	queryMessage, _ := raw["queryMessage"].(string)
	queryError := firstNonEmptyString(channelStatusValueString(raw["queryErrorText"]), channelStatusValueString(raw["queryError"]))
	accounts := make([]map[string]any, 0)
	accountConnected := false
	accountError := ""
	lastInboundAt := ""
	lastOutboundAt := ""
	recoveryState, recoveryReason := "", ""
	var retryAt any
	if channelAccounts, ok := raw["channelAccounts"].(map[string]any); ok {
		if values, ok := channelAccounts[channel].([]any); ok {
			for _, value := range values {
				account, ok := value.(map[string]any)
				if !ok {
					continue
				}
				accountLabel := "未配置"
				accountIsConnected, _ := account["connected"].(bool)
				accountIsRunning, _ := account["running"].(bool)
				accountConfigured, _ := account["configured"].(bool)
				if recovery, _ := account["a100RecoveryState"].(string); recovery != "" {
					if recoveryState != "blocked" {
						recoveryState = recovery
						recoveryReason, _ = account["a100RecoveryReason"].(string)
						retryAt = account["a100RetryAt"]
					}
				}
				accountLastError, _ := account["lastError"].(string)
				if channel == "telegram" {
					accountLastError = telegramChannelDiagnostic(accountLastError)
				}
				if channel == "wecom" {
					accountLastError = weComChannelDiagnostic(accountLastError)
				}
				accountLastInboundAt := channelStatusValueString(account["lastInboundAt"])
				accountLastOutboundAt := channelStatusValueString(account["lastOutboundAt"])
				normalizedAccountError := normalizeChannelLastError(accountLastError)
				accountState := strings.ToLower(firstNonEmptyString(
					channelStatusValueString(account["lifecycle"]),
					channelStatusValueString(account["statusState"]),
					channelStatusValueString(account["status"]),
					channelStatusValueString(account["state"]),
				))
				accountHasActivity := accountLastInboundAt != "" || accountLastOutboundAt != ""
				accountIsConnected = normalizedAccountError == "" && (accountIsConnected || accountIsRunning || accountHasActivity ||
					accountState == "ready" || accountState == "running" || accountState == "connected")
				if recovery, _ := account["a100RecoveryState"].(string); recovery != "" {
					accountIsConnected = false
				}
				switch {
				case normalizedAccountError != "":
					accountLabel = "异常"
				case accountIsConnected:
					accountLabel = "已连接"
					accountConnected = true
				case accountConfigured:
					accountLabel = "已配置"
				}
				if normalizedAccountError != "" {
					if accountError == "" {
						accountError = normalizedAccountError
					}
				}
				if lastInboundAt == "" {
					lastInboundAt = strings.TrimSpace(accountLastInboundAt)
				}
				if lastOutboundAt == "" {
					lastOutboundAt = strings.TrimSpace(accountLastOutboundAt)
				}
				accountID := strings.TrimSpace(fmt.Sprint(account["accountId"]))
				if accountID == "<nil>" || accountID == "" {
					for _, key := range []string{"id", "account", "name", "username"} {
						candidate := strings.TrimSpace(fmt.Sprint(account[key]))
						if candidate != "" && candidate != "<nil>" {
							accountID = candidate
							break
						}
					}
				}
				accounts = append(accounts, map[string]any{
					"accountId": accountID, "label": accountLabel,
					"configured": accountConfigured, "connected": accountIsConnected, "running": accountIsRunning,
					"lastError": normalizedAccountError, "lastInboundAt": accountLastInboundAt,
					"lastOutboundAt": accountLastOutboundAt,
					"recoveryState":  account["a100RecoveryState"], "recoveryReason": account["a100RecoveryReason"],
					"busy": account["busy"], "activeRuns": account["activeRuns"],
				})
			}
		}
	}
	lastError = normalizeChannelLastError(lastError)
	if channel == "telegram" {
		lastError = telegramChannelDiagnostic(lastError)
		if lastError == "" && queryError != "" {
			lastError = telegramChannelDiagnostic(queryError)
		}
	}
	if channel == "wecom" {
		lastError = weComChannelDiagnostic(lastError)
	}
	if strings.TrimSpace(lastError) == "" {
		lastError = accountError
	}
	if recoveryState != "" {
		connected = accountConnected
	}
	label := "未配置"
	message := "OpenClaw 中尚未配置该通道账号。"
	switch {
	case queryState == "not_installed":
		label = "未安装"
		message = firstNonEmptyString(queryMessage, "OpenClaw 通道尚未安装，先安装后再查看连接状态。")
	case queryState == "timeout":
		label = "状态查询失败"
		message = firstNonEmptyString(queryMessage, "OpenClaw 状态查询超时，暂时无法确认通道真实状态。")
	case queryState != "" && queryState != "ok":
		label = "状态查询失败"
		message = firstNonEmptyString(queryMessage, "OpenClaw 状态查询失败，暂时无法确认通道真实状态。")
	case recoveryState == "blocked":
		label = "需要处理"
		switch recoveryReason {
		case "relink":
			message = "登录已失效，请重新绑定该通道。"
		case "credentials":
			message = "通道认证失败，请检查并更新账号凭据。"
		default:
			message = "账号被其他实例占用，请停止其他实例后重新连接。"
		}
	case recoveryState == "cooldown" || recoveryState == "reconnecting":
		label = "正在恢复"
		message = "连接暂时中断，正在自动恢复。"
	case strings.TrimSpace(lastError) != "":
		label = "通道异常"
		message = lastError
	case connected || accountConnected:
		label = "已连接"
		message = "通道账号已配置，并已确认与服务建立连接。"
		if channel == "feishu" && lastInboundAt == "" {
			message = "飞书已连接，尚未收到手机端消息。请在飞书开发者后台启用长连接事件订阅、订阅 im.message.receive_v1 并发布应用，然后向机器人私聊发送测试消息。"
		}
	case running:
		label = "运行中"
		message = "通道正在运行，但 OpenClaw 尚未返回已连接状态。"
	case configured:
		label = "已配置"
		message = "通道账号已写入 OpenClaw，但当前尚未确认连接。"
	}
	return map[string]any{
		"channel":        channel,
		"label":          label,
		"message":        message,
		"queryState":     queryStateOrOK(queryState),
		"configured":     configured,
		"running":        running,
		"connected":      connected || accountConnected,
		"lastError":      strings.TrimSpace(lastError),
		"lastInboundAt":  lastInboundAt,
		"lastOutboundAt": lastOutboundAt,
		"recoveryState":  recoveryState,
		"recoveryReason": recoveryReason,
		"retryAt":        retryAt,
		"accounts":       accounts,
		"checkedAt":      time.Now().Format(time.RFC3339),
	}
}

// telegramChannelDiagnostic maps low-level Telegram transport failures to a
// direct next action. Unknown details remain visible for troubleshooting.
func telegramChannelDiagnostic(value string) string {
	value = strings.TrimSpace(value)
	if value == "" {
		return ""
	}
	lower := strings.ToLower(value)
	switch {
	case strings.Contains(lower, "enetworkunreachable"), strings.Contains(lower, "enetunreach"), strings.Contains(lower, "fetch-timeout"), strings.Contains(lower, "deletewebhook failed"), strings.Contains(lower, "network request"):
		return "无法连接 Telegram 服务，请检查设备网络、代理或 VPN；A100 已启用 IPv4 优先并会自动重试。"
	case strings.Contains(lower, "401"), strings.Contains(lower, "unauthorized"), strings.Contains(lower, "invalid token"):
		return "Telegram Bot Token 无效，请从 BotFather 重新复制 Token 后更新。"
	case strings.Contains(lower, "409"), strings.Contains(lower, "conflict"), strings.Contains(lower, "terminated by other getupdates"):
		return "Telegram Bot 正被其他实例占用，请停止其他运行中的 Bot 实例后重新连接。"
	case strings.Contains(lower, "channel stop timed out"), strings.Contains(lower, "stop timed out"):
		return "Telegram 通道正在恢复，暂时无法接收消息；请点击“重新连接”，不要重复保存 Token。"
	case strings.Contains(lower, "fetch failed"), strings.Contains(lower, "etimedout"), strings.Contains(lower, "econnreset"):
		return "Telegram API 请求失败或超时，请检查网络、代理或 VPN 后点击“重新连接”。"
	default:
		return value
	}
}

// weComChannelDiagnostic turns the connector's explicit single-connection
// rejection into an operator action. It does not change the connector state.
func weComChannelDiagnostic(value string) string {
	value = strings.TrimSpace(value)
	if value == "" {
		return ""
	}
	lower := strings.ToLower(value)
	if strings.Contains(lower, "kicked by server") ||
		strings.Contains(lower, "connected by another instance") ||
		strings.Contains(lower, "new connection was established elsewhere") ||
		strings.Contains(lower, "server closed the current connection") ||
		strings.Contains(lower, "disconnected_event") {
		return "企业微信 Bot 已被另一实例连接，当前连接已被服务端断开。请停止其它设备、旧部署或测试环境中使用同一 Bot ID 的企业微信通道；仅保留一个实例后，再重启当前 OpenClaw Gateway。"
	}
	return value
}

func channelStatusValueString(value any) string {
	switch typed := value.(type) {
	case float64:
		return strconv.FormatFloat(typed, 'f', -1, 64)
	case float32:
		return strconv.FormatFloat(float64(typed), 'f', -1, 32)
	case int, int8, int16, int32, int64, uint, uint8, uint16, uint32, uint64, json.Number:
		return strings.TrimSpace(fmt.Sprint(value))
	case string:
		return strings.TrimSpace(typed)
	default:
		return ""
	}
}

func normalizeChannelLastError(value string) string {
	text := strings.TrimSpace(value)
	if text == "" {
		return ""
	}
	lower := strings.ToLower(text)
	switch lower {
	case "not configured", "not configure", "not connected":
		return ""
	}
	if strings.Contains(lower, "not configured") || strings.Contains(lower, "not configure") {
		return ""
	}
	return text
}

func firstNonEmptyString(values ...string) string {
	for _, value := range values {
		if strings.TrimSpace(value) != "" {
			return strings.TrimSpace(value)
		}
	}
	return ""
}

func queryStateOrOK(value string) string {
	if strings.TrimSpace(value) == "" {
		return "ok"
	}
	return strings.TrimSpace(value)
}

func decodeJSONBody(w http.ResponseWriter, r *http.Request, destination any) error {
	if !strings.HasPrefix(strings.ToLower(r.Header.Get("Content-Type")), "application/json") {
		writeAPIError(w, http.StatusUnsupportedMediaType, "JSON_REQUIRED", "请求必须使用 application/json")
		return errors.New("json content type required")
	}
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(destination); err != nil {
		writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "请求数据格式无效："+err.Error())
		return err
	}
	if err := decoder.Decode(&struct{}{}); !errors.Is(err, io.EOF) {
		writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "请求只能包含一个 JSON 对象")
		return errors.New("multiple json objects")
	}
	return nil
}

func allowMethod(w http.ResponseWriter, r *http.Request, method string) bool {
	if r.Method == method {
		return true
	}
	w.Header().Set("Allow", method)
	writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "请求方法不受支持")
	return false
}

func allowMutation(w http.ResponseWriter, r *http.Request, method string) bool {
	if !allowMethod(w, r, method) {
		return false
	}
	if r.Header.Get("X-STA100-Request") != "1" {
		writeAPIError(w, http.StatusForbidden, "REQUEST_HEADER_REQUIRED", "缺少 A100 Private AI Assistant 写操作请求头")
		return false
	}
	return true
}

func writeOpenClawError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, orchestrator.ErrProviderTokenPlanLimit):
		writeAPIError(w, http.StatusTooManyRequests, "MODEL_TOKEN_PLAN_LIMIT", "已达到 Token Plan 用量上限：请升级 Token Plan 套餐或购买积分补充用量。 (2056)")
	case errors.Is(err, orchestrator.ErrProviderQuotaExceeded):
		writeAPIError(w, http.StatusTooManyRequests, "MODEL_QUOTA_EXHAUSTED", "模型提供商账户余额或额度不足，请充值或更换有额度的凭据")
	case errors.Is(err, orchestrator.ErrGatewayRestartUnconfirmed) && strings.Contains(err.Error(), "A100_GATEWAY_FULL_RESTART_DENIED:"):
		writeAPIError(w, http.StatusServiceUnavailable, "OPENCLAW_FULL_RESTART_DENIED", "无法完整重启 OpenClaw 服务，请检查服务重启权限和 Gateway 日志")
	case errors.Is(err, orchestrator.ErrGatewayRestartUnconfirmed):
		writeAPIError(w, http.StatusServiceUnavailable, "OPENCLAW_RESTART_UNCONFIRMED", "未能确认 Gateway 本次重启完成，请检查服务权限和 Gateway 日志")
	case errors.Is(err, orchestrator.ErrGatewayRestarting):
		w.Header().Set("Retry-After", "3")
		writeAPIError(w, http.StatusServiceUnavailable, "OPENCLAW_RESTARTING", "OpenClaw 正在重启，请等待重启完成后再操作")
	case errors.Is(err, orchestrator.ErrGatewayStarting):
		w.Header().Set("Retry-After", "3")
		writeAPIError(w, http.StatusServiceUnavailable, "OPENCLAW_STARTING", "OpenClaw 正在启动，请等待启动完成后再操作")
	case errors.Is(err, orchestrator.ErrGatewayControlUnavailable):
		writeAPIError(w, http.StatusServiceUnavailable, "OPENCLAW_CONTROL_UNAVAILABLE", "OpenClaw 已启动，但 Gateway 控制连接未恢复；请在系统页面查看状态或重启 Gateway")
	case errors.Is(err, orchestrator.ErrGatewayFailed):
		w.Header().Set("Retry-After", "3")
		writeAPIError(w, http.StatusServiceUnavailable, "OPENCLAW_FAILED", "OpenClaw 启动失败，请在系统页面查看状态或重启")
	case errors.Is(err, orchestrator.ErrChannelOperationBusy):
		operation := map[string]any{}
		var busy *orchestrator.ChannelOperationBusyError
		if errors.As(err, &busy) {
			operation = map[string]any{
				"id": busy.Operation.ID, "kind": busy.Operation.Kind, "channel": busy.Operation.Channel,
				"phase": busy.Operation.Phase, "startedAt": busy.Operation.StartedAt,
			}
		}
		writeAPIErrorDetails(w, http.StatusConflict, "CHANNEL_OPERATION_BUSY", "已有 OpenClaw 操作正在处理，请等待完成后重试", operation)
	case errors.Is(err, context.DeadlineExceeded):
		writeAPIError(w, http.StatusGatewayTimeout, "OPENCLAW_TIMEOUT", "OpenClaw 操作超时")
	case errors.Is(err, orchestrator.ErrUnavailable):
		writeAPIError(w, http.StatusServiceUnavailable, "OPENCLAW_UNAVAILABLE", "未找到 OpenClaw CLI")
	case errors.Is(err, orchestrator.ErrInvalidModel):
		writeAPIError(w, http.StatusBadRequest, "INVALID_MODEL", "模型 ID 格式无效")
	case errors.Is(err, orchestrator.ErrModelUnavailable):
		writeAPIError(w, http.StatusBadRequest, "MODEL_UNAVAILABLE", "所选模型不在 OpenClaw 可用模型列表中")
	case errors.Is(err, orchestrator.ErrInvalidProvider):
		writeAPIError(w, http.StatusBadRequest, "INVALID_PROVIDER", "模型提供商 ID 格式无效")
	case errors.Is(err, orchestrator.ErrInvalidAPIKey):
		writeAPIError(w, http.StatusBadRequest, "INVALID_API_KEY", "API Key 格式无效")
	case errors.Is(err, orchestrator.ErrManifestMissing):
		writeAPIError(w, http.StatusServiceUnavailable, "SYNC_MANIFEST_UNAVAILABLE", "未找到 Agent 编排清单")
	case errors.Is(err, orchestrator.ErrInvalidAgent):
		writeAPIError(w, http.StatusBadRequest, "INVALID_AGENT", "Agent ID 格式无效")
	case errors.Is(err, orchestrator.ErrAgentUnavailable):
		writeAPIError(w, http.StatusNotFound, "AGENT_UNAVAILABLE", "所选 Agent 未在 OpenClaw 中注册")
	case errors.Is(err, orchestrator.ErrInvalidMessage):
		writeAPIError(w, http.StatusBadRequest, "INVALID_MESSAGE", "消息不能为空且不能超过 32 KiB")
	case errors.Is(err, orchestrator.ErrInvalidSession):
		writeAPIError(w, http.StatusBadRequest, "INVALID_SESSION", "会话标识格式无效")
	case errors.Is(err, orchestrator.ErrInvalidSource):
		writeAPIError(w, http.StatusBadRequest, "INVALID_SOURCE_POLICY", "本次来源或联网白名单格式无效")
	case errors.Is(err, orchestrator.ErrInvalidChannel):
		writeAPIError(w, http.StatusBadRequest, "INVALID_CHANNEL_INSTALL", "仅允许安装当前 OpenClaw 6.8 通道目录提供的官方安装包")
	case errors.Is(err, orchestrator.ErrChannelAuth):
		writeAPIError(w, http.StatusBadRequest, "CHANNEL_AUTH_FAILED", "企业微信认证失败：Bot ID 或 Secret 无效，请从企业微信管理后台重新复制后重试")
	case errors.Is(err, orchestrator.ErrInvalidPairing):
		writeAPIError(w, http.StatusBadRequest, "INVALID_TELEGRAM_PAIRING", "Telegram 配对账号或配对码无效、已过期或已批准")
	case errors.Is(err, orchestrator.ErrInvalidResponse):
		writeAPIError(w, http.StatusBadGateway, "OPENCLAW_INVALID_RESPONSE", "OpenClaw 返回了无法解析的信息")
	default:
		writeAPIError(w, http.StatusBadGateway, "OPENCLAW_COMMAND_FAILED", "OpenClaw 调用失败，请检查 Gateway、模型配置或账户额度")
	}
}

// WhatsApp QR login has its own bridge and plugin dependencies. Keep its
// failure response channel-specific so a missing QR API is not misreported as
// a model quota or Gateway request failure. Gateway readiness errors still use
// the shared, actionable messages.
func writeWhatsAppQRError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, orchestrator.ErrGatewayRestarting),
		errors.Is(err, orchestrator.ErrGatewayStarting),
		errors.Is(err, orchestrator.ErrGatewayFailed),
		errors.Is(err, orchestrator.ErrChannelOperationBusy),
		errors.Is(err, context.DeadlineExceeded),
		errors.Is(err, context.Canceled):
		writeOpenClawError(w, err)
		return
	case errors.Is(err, orchestrator.ErrUnavailable):
		writeAPIError(w, http.StatusServiceUnavailable, "WHATSAPP_QR_UNAVAILABLE", "WhatsApp 二维码服务不可用，请检查 OpenClaw WhatsApp 插件和安装包")
		return
	}
	message := strings.TrimSpace(err.Error())
	if message == "" {
		message = "WhatsApp 二维码服务未返回具体错误"
	}
	writeAPIError(w, http.StatusBadGateway, "WHATSAPP_QR_FAILED", "WhatsApp 二维码生成失败："+whatsAppQRFailureMessage(message))
}

// Weixin QR preparation has a short, expected first-installation lifecycle
// while its packaged plugin is registered. Keep that distinct from generic
// OpenClaw/model command errors and leave all other endpoints unchanged.
func writeWeixinQRError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, orchestrator.ErrGatewayRestarting),
		errors.Is(err, orchestrator.ErrGatewayStarting),
		errors.Is(err, orchestrator.ErrGatewayFailed),
		errors.Is(err, orchestrator.ErrChannelOperationBusy):
		writeOpenClawError(w, err)
		return
	case errors.Is(err, context.DeadlineExceeded):
		writeAPIError(w, http.StatusGatewayTimeout, "WEIXIN_QR_INITIALIZATION_TIMEOUT", "微信插件初始化超时，请检查 Gateway 和微信插件日志后重试")
		return
	case errors.Is(err, orchestrator.ErrUnavailable):
		writeAPIError(w, http.StatusServiceUnavailable, "WEIXIN_QR_UNAVAILABLE", "微信二维码服务不可用，请检查 OpenClaw 微信插件和安装包")
		return
	}
	message := strings.TrimSpace(err.Error())
	lower := strings.ToLower(message)
	if strings.Contains(message, "微信通道插件加载失败") {
		writeAPIError(w, http.StatusBadGateway, "WEIXIN_QR_PLUGIN_UNAVAILABLE", "微信插件未能加载，请检查 OpenClaw 微信插件日志和安装包后重试")
		return
	}
	if strings.Contains(message, "正在初始化") || strings.Contains(lower, "unknown channel") || strings.Contains(lower, "plugin is not loaded") {
		writeAPIError(w, http.StatusServiceUnavailable, "WEIXIN_QR_INITIALIZING", "微信插件正在首次加载，请稍候后重试；若持续未完成，请检查 Gateway 和微信插件日志")
		return
	}
	if strings.Contains(lower, "failed to start login") && strings.Contains(lower, "fetch failed") {
		// The official Weixin plugin emits this when its initial QR-service
		// request cannot reach the remote endpoint. Keep the HTTP failure and
		// binding behavior unchanged, while returning a user-actionable message
		// instead of exposing a Node.js implementation detail.
		writeAPIError(w, http.StatusBadGateway, "WEIXIN_QR_NETWORK_FAILED", "微信二维码服务连接失败，请检查设备网络、DNS 或代理设置后重试")
		return
	}
	if message == "" {
		message = "微信二维码服务未返回具体错误"
	}
	writeAPIError(w, http.StatusBadGateway, "WEIXIN_QR_FAILED", "微信二维码生成失败："+message)
}

func whatsAppQRFailureMessage(message string) string {
	message = strings.TrimSpace(message)
	lower := strings.ToLower(message)
	networkFailure := strings.Contains(lower, "non-error rejection") ||
		strings.Contains(lower, "status=408") ||
		strings.Contains(lower, "connection failure") ||
		strings.Contains(lower, "connection timed out") ||
		strings.Contains(lower, "etimedout") ||
		strings.Contains(lower, "econnreset") ||
		strings.Contains(lower, "fetch failed")
	if !networkFailure {
		return message
	}
	return "无法连接 WhatsApp 服务，请确认系统代理或 VPN 已开启，并确保 A100/OpenClaw 进程可访问 web.whatsapp.com 和 mmg.whatsapp.net。技术信息：" + message
}

func writeAPIErrorDetails(w http.ResponseWriter, status int, code, message string, details map[string]any) {
	recordAPIErrorCode(w, code)
	errorValue := map[string]any{"code": code, "message": message}
	for key, value := range details {
		errorValue[key] = value
	}
	writeJSON(w, status, map[string]any{"error": errorValue})
}

func writeAPIError(w http.ResponseWriter, status int, code, message string) {
	recordAPIErrorCode(w, code)
	writeJSON(w, status, map[string]any{"error": map[string]string{"code": code, "message": message}})
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "SAMEORIGIN")
		w.Header().Set("Referrer-Policy", "same-origin")
		next.ServeHTTP(w, r)
	})
}

func requestLog(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		started := time.Now()
		response := &apiResponseRecorder{ResponseWriter: w, status: http.StatusOK}
		next.ServeHTTP(response, r)
		duration := time.Since(started).Round(time.Millisecond)
		if strings.HasPrefix(r.URL.Path, "/api/") && response.status >= http.StatusBadRequest {
			level := "WARN"
			outcome := "rejected"
			if response.status >= http.StatusInternalServerError {
				level = "ERROR"
				outcome = "failed"
			}
			code := response.apiErrorCode
			if code == "" {
				code = "HTTP_" + strconv.Itoa(response.status)
			}
			// Do not log request bodies or error messages here: either can contain
			// credentials, user content, or upstream diagnostic text.
			reason := ""
			if response.apiErrorReason != "" {
				reason = " reason=" + response.apiErrorReason
			}
			log.Printf("[%s] API request %s method=%s path=%q status=%d code=%s%s duration=%s", level, outcome, r.Method, r.URL.Path, response.status, code, reason, duration)
			return
		}
		log.Printf("[INFO] HTTP request completed method=%s path=%s status=%d duration=%s", r.Method, r.URL.Path, response.status, duration)
	})
}

// apiResponseRecorder keeps request logging separate from response behavior.
// It records only status and the application-defined error code, never payloads.
type apiResponseRecorder struct {
	http.ResponseWriter
	status         int
	wroteHeader    bool
	apiErrorCode   string
	apiErrorReason string
}

func (w *apiResponseRecorder) WriteHeader(status int) {
	if !w.wroteHeader {
		w.status = status
		w.wroteHeader = true
	}
	w.ResponseWriter.WriteHeader(status)
}

func (w *apiResponseRecorder) Write(data []byte) (int, error) {
	if !w.wroteHeader {
		w.WriteHeader(http.StatusOK)
	}
	return w.ResponseWriter.Write(data)
}

func (w *apiResponseRecorder) recordAPIErrorCode(code string) {
	if w.apiErrorCode == "" {
		w.apiErrorCode = code
	}
}

func (w *apiResponseRecorder) recordAPIErrorReason(reason string) {
	if w.apiErrorReason == "" {
		w.apiErrorReason = reason
	}
}

func recordAPIErrorCode(w http.ResponseWriter, code string) {
	if recorder, ok := w.(interface{ recordAPIErrorCode(string) }); ok {
		recorder.recordAPIErrorCode(code)
	}
}

func recordAPIErrorReason(w http.ResponseWriter, reason string) {
	if recorder, ok := w.(interface{ recordAPIErrorReason(string) }); ok {
		recorder.recordAPIErrorReason(reason)
	}
}

func valueOrUnavailable(value string) string {
	if value == "" {
		return "unavailable"
	}
	return value
}
