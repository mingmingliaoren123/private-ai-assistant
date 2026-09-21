package orchestrator

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"time"
)

var (
	ErrGatewayStarting      = errors.New("openclaw gateway is starting")
	ErrGatewayFailed        = errors.New("openclaw gateway failed")
	ErrChannelOperationBusy = errors.New("openclaw channel operation is busy")
)

const gatewayReadinessCacheTTL = 3 * time.Second

type GatewayReadiness struct {
	State          string `json:"state"`
	ActiveState    string `json:"activeState,omitempty"`
	SubState       string `json:"subState,omitempty"`
	MainPID        int    `json:"mainPid,omitempty"`
	ExecMainStatus int    `json:"execMainStatus,omitempty"`
	Ready          bool   `json:"ready"`
	CheckedAt      string `json:"checkedAt"`
}

type OpenClawOperation struct {
	ID        string `json:"id"`
	Kind      string `json:"kind"`
	Channel   string `json:"channel,omitempty"`
	Phase     string `json:"phase"`
	StartedAt string `json:"startedAt"`
}

type OperationState struct {
	Gateway   GatewayReadiness   `json:"gateway"`
	Operation *OpenClawOperation `json:"operation,omitempty"`
}

type ChannelOperationBusyError struct {
	Operation OpenClawOperation
}

func (e *ChannelOperationBusyError) Error() string {
	if e == nil {
		return ErrChannelOperationBusy.Error()
	}
	return fmt.Sprintf("%s: %s/%s", ErrChannelOperationBusy, e.Operation.Channel, e.Operation.Kind)
}

func (e *ChannelOperationBusyError) Unwrap() error { return ErrChannelOperationBusy }

type channelOperationLease struct {
	service *Service
	id      string
	once    bool
}

func (l *channelOperationLease) Release() {
	if l == nil || l.service == nil || l.once {
		return
	}
	l.once = true
	l.service.operationMu.Lock()
	if current := l.service.currentOperation; current != nil && current.ID == l.id {
		l.service.currentOperation = nil
	}
	l.service.operationMu.Unlock()
}

func (s *Service) currentOperationSnapshot() *OpenClawOperation {
	s.operationMu.Lock()
	defer s.operationMu.Unlock()
	if s.currentOperation == nil {
		return nil
	}
	copy := *s.currentOperation
	return &copy
}

func (s *Service) acquireOperation(kind, channel string) (*channelOperationLease, error) {
	s.operationMu.Lock()
	defer s.operationMu.Unlock()
	if s.currentOperation != nil {
		copy := *s.currentOperation
		return nil, &ChannelOperationBusyError{Operation: copy}
	}
	id := gatewayRequestID()
	s.currentOperation = &OpenClawOperation{
		ID:        id,
		Kind:      strings.TrimSpace(kind),
		Channel:   strings.TrimSpace(strings.ToLower(channel)),
		Phase:     "running",
		StartedAt: time.Now().Format(time.RFC3339),
	}
	return &channelOperationLease{service: s, id: id}, nil
}

// WithChannelOperation serializes all channel mutations across browser tabs
// and API clients. It rejects competing work immediately instead of allowing
// slow ARM devices to build a queue whose requests time out after succeeding.
func (s *Service) WithChannelOperation(ctx context.Context, kind, channel string, fn func() error) error {
	if channel = strings.TrimSpace(strings.ToLower(channel)); channel == "" || !supportedChannel(channel) {
		return fmt.Errorf("%w: %s is not enabled in the A100 Private AI Assistant channel catalog", ErrInvalidChannel, channel)
	}
	lease, err := s.acquireOperation(kind, channel)
	if err != nil {
		return err
	}
	defer lease.Release()
	readiness := s.GatewayReadiness(ctx, false)
	if !readiness.Ready {
		if readiness.State == "failed" {
			return ErrGatewayFailed
		}
		return ErrGatewayStarting
	}
	if fn == nil {
		return nil
	}
	return fn()
}

func (s *Service) runDeferredChannelOperation(ctx context.Context, kind, channel string, fn func() error) error {
	for {
		err := s.WithChannelOperation(ctx, kind, channel, fn)
		if err == nil {
			return nil
		}
		if !errors.Is(err, ErrChannelOperationBusy) && !errors.Is(err, ErrGatewayStarting) {
			return err
		}
		select {
		case <-ctx.Done():
			return fmt.Errorf("%w: %v", err, ctx.Err())
		case <-time.After(3 * time.Second):
		}
	}
}

// OperationState returns the inexpensive state used by UI action guards. It
// does not start the OpenClaw CLI and performs no continuous background work.
func (s *Service) OperationState(ctx context.Context) OperationState {
	return OperationState{
		Gateway:   s.GatewayReadiness(ctx, false),
		Operation: s.currentOperationSnapshot(),
	}
}

func (s *Service) WaitForGatewayReady(ctx context.Context) error {
	for {
		readiness := s.GatewayReadiness(ctx, true)
		if readiness.Ready {
			return nil
		}
		if readiness.State == "failed" {
			return ErrGatewayFailed
		}
		select {
		case <-ctx.Done():
			return fmt.Errorf("%w: %v", ErrGatewayStarting, ctx.Err())
		case <-time.After(2 * time.Second):
		}
	}
}

func (s *Service) waitForGatewayReadyDuringRestart(ctx context.Context) error {
	for {
		readiness := s.probeGatewayReadiness(ctx)
		s.readinessMu.Lock()
		s.readinessCached = readiness
		s.readinessAt = time.Now()
		s.readinessMu.Unlock()
		if readiness.Ready {
			return nil
		}
		if readiness.State == "failed" {
			return ErrGatewayFailed
		}
		select {
		case <-ctx.Done():
			return fmt.Errorf("%w: %v", ErrGatewayStarting, ctx.Err())
		case <-time.After(2 * time.Second):
		}
	}
}

func (s *Service) invalidateGatewayReadiness() {
	s.readinessMu.Lock()
	s.readinessAt = time.Time{}
	s.readinessMu.Unlock()
}

func (s *Service) GatewayReadiness(ctx context.Context, force bool) GatewayReadiness {
	for {
		s.readinessMu.Lock()
		if !force && !s.readinessAt.IsZero() && time.Since(s.readinessAt) < gatewayReadinessCacheTTL {
			cached := s.readinessCached
			s.readinessMu.Unlock()
			return s.overrideRestarting(cached)
		}
		if inFlight := s.readinessInFlight; inFlight != nil {
			s.readinessMu.Unlock()
			select {
			case <-ctx.Done():
				return s.overrideRestarting(GatewayReadiness{State: "starting", CheckedAt: time.Now().Format(time.RFC3339)})
			case <-inFlight:
				force = false
				continue
			}
		}
		inFlight := make(chan struct{})
		s.readinessInFlight = inFlight
		s.readinessMu.Unlock()

		result := s.probeGatewayReadiness(ctx)
		s.readinessMu.Lock()
		s.readinessCached = result
		s.readinessAt = time.Now()
		close(inFlight)
		s.readinessInFlight = nil
		s.readinessMu.Unlock()
		return s.overrideRestarting(result)
	}
}

func (s *Service) overrideRestarting(readiness GatewayReadiness) GatewayReadiness {
	if operation := s.currentOperationSnapshot(); operation != nil && operation.Kind == "gateway-restart" {
		readiness.State = "restarting"
		readiness.Ready = false
	}
	return readiness
}

func (s *Service) probeGatewayReadiness(ctx context.Context) GatewayReadiness {
	result := GatewayReadiness{State: "starting", CheckedAt: time.Now().Format(time.RFC3339)}
	output, err := s.runSystemctlProbe(ctx)
	properties := parseSystemctlProperties(output)
	loadState := strings.ToLower(properties["LoadState"])
	if err == nil && loadState != "" && loadState != "not-found" {
		result.ActiveState = strings.ToLower(properties["ActiveState"])
		result.SubState = strings.ToLower(properties["SubState"])
		result.MainPID, _ = strconv.Atoi(properties["MainPID"])
		result.ExecMainStatus, _ = strconv.Atoi(properties["ExecMainStatus"])
		if result.ActiveState == "failed" || result.SubState == "failed" {
			result.State = "failed"
			return result
		}
		if result.ActiveState == "active" && result.SubState == "running" && s.runStartupProbe(ctx) {
			result.State = "ready"
			result.Ready = true
		}
		return result
	}

	// Developer and portable x86 environments may not install a systemd unit.
	// In that case startupz remains the authoritative, architecture-neutral
	// fallback and does not start another Node.js process.
	if s.runStartupProbe(ctx) {
		result.State = "ready"
		result.Ready = true
	}
	return result
}

func (s *Service) runSystemctlProbe(ctx context.Context) ([]byte, error) {
	if s.systemctlProbe != nil {
		return s.systemctlProbe(ctx)
	}
	probeCtx, cancel := context.WithTimeout(ctx, 1200*time.Millisecond)
	defer cancel()
	unit := strings.TrimSpace(os.Getenv("STA100_OPENCLAW_SYSTEMD_UNIT"))
	if unit == "" {
		unit = "sta100-openclaw-gateway.service"
	}
	return exec.CommandContext(probeCtx, "systemctl", "show", unit,
		"-p", "LoadState", "-p", "ActiveState", "-p", "SubState",
		"-p", "MainPID", "-p", "ExecMainStatus").Output()
}

func parseSystemctlProperties(output []byte) map[string]string {
	result := map[string]string{}
	for _, line := range strings.Split(string(output), "\n") {
		key, value, ok := strings.Cut(line, "=")
		if ok {
			result[strings.TrimSpace(key)] = strings.TrimSpace(value)
		}
	}
	return result
}

func (s *Service) runStartupProbe(ctx context.Context) bool {
	if s.startupProbe != nil {
		return s.startupProbe(ctx)
	}
	port := s.gatewayPortFromConfig()
	if port <= 0 {
		return false
	}
	probeCtx, cancel := context.WithTimeout(ctx, 1200*time.Millisecond)
	defer cancel()
	request, err := http.NewRequestWithContext(probeCtx, http.MethodGet, fmt.Sprintf("http://127.0.0.1:%d/startupz", port), nil)
	if err != nil {
		return false
	}
	response, err := (&http.Client{Timeout: 1200 * time.Millisecond}).Do(request)
	if err != nil {
		return false
	}
	defer response.Body.Close()
	return response.StatusCode == http.StatusOK
}
