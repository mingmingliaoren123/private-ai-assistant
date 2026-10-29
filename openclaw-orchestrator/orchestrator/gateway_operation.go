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
	ErrGatewayStarting           = errors.New("openclaw gateway is starting")
	ErrGatewayRestarting         = errors.New("openclaw gateway is restarting")
	ErrGatewayFailed             = errors.New("openclaw gateway failed")
	ErrGatewayControlUnavailable = errors.New("openclaw gateway control connection is unavailable")
	ErrChannelOperationBusy      = errors.New("openclaw channel operation is busy")
)

const gatewayReadinessCacheTTL = 3 * time.Second
const gatewayControlRecoveryGrace = 15 * time.Second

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

// WithOpenClawOperation serializes A100 writes that can change OpenClaw
// configuration or its live runtime. It rejects competing work immediately
// instead of allowing slow ARM devices to build a queue whose requests time
// out after succeeding.
func (s *Service) WithOpenClawOperation(ctx context.Context, kind, target string, fn func() error) error {
	kind = strings.TrimSpace(kind)
	if kind == "" {
		return errors.New("OpenClaw operation kind is required")
	}
	lease, err := s.acquireOperation(kind, target)
	if err != nil {
		return err
	}
	defer lease.Release()
	if err := s.RequireGatewayReady(ctx); err != nil {
		return err
	}
	if fn == nil {
		return nil
	}
	return fn()
}

// WithChannelOperation preserves the channel-specific validation while using
// the same global operation lease as model and provider-plugin changes.
func (s *Service) WithChannelOperation(ctx context.Context, kind, channel string, fn func() error) error {
	if channel = strings.TrimSpace(strings.ToLower(channel)); channel == "" || !supportedChannel(channel) {
		return fmt.Errorf("%w: %s is not enabled in the A100 Private AI Assistant channel catalog", ErrInvalidChannel, channel)
	}
	return s.WithOpenClawOperation(ctx, kind, channel, fn)
}

// RequireGatewayReady is the shared write-operation gate for every A100
// feature that delegates work to OpenClaw. Status endpoints remain available
// so the UI can keep polling while this returns a typed transient error.
func (s *Service) RequireGatewayReady(ctx context.Context) error {
	readiness := s.GatewayReadiness(ctx, false)
	if readiness.Ready {
		return nil
	}
	switch readiness.State {
	case "failed":
		return ErrGatewayFailed
	case "restarting":
		return ErrGatewayRestarting
	case "degraded":
		return ErrGatewayControlUnavailable
	default:
		return ErrGatewayStarting
	}
}

func (s *Service) runDeferredOpenClawOperation(ctx context.Context, kind, target string, fn func() error) error {
	runtimeCtx := s.runtimeContext()
	ctx, cancel := context.WithCancel(ctx)
	stop := context.AfterFunc(runtimeCtx, cancel)
	defer stop()
	defer cancel()
	for {
		if err := ctx.Err(); err != nil {
			return err
		}
		err := s.WithOpenClawOperation(ctx, kind, target, func() error {
			// AfterFunc cancellation is asynchronous. Check the captured runtime
			// under the operation lease before any old work can write fresh state.
			if err := runtimeCtx.Err(); err != nil {
				return err
			}
			if err := ctx.Err(); err != nil {
				return err
			}
			if fn == nil {
				return nil
			}
			return fn()
		})
		if err == nil {
			return nil
		}
		if !errors.Is(err, ErrChannelOperationBusy) && !errors.Is(err, ErrGatewayStarting) && !errors.Is(err, ErrGatewayRestarting) {
			return err
		}
		select {
		case <-ctx.Done():
			return fmt.Errorf("%w: %v", err, ctx.Err())
		case <-time.After(3 * time.Second):
		}
	}
}

func (s *Service) runDeferredChannelOperation(ctx context.Context, kind, channel string, fn func() error) error {
	if channel = strings.TrimSpace(strings.ToLower(channel)); channel == "" || !supportedChannel(channel) {
		return fmt.Errorf("%w: %s is not enabled in the A100 Private AI Assistant channel catalog", ErrInvalidChannel, channel)
	}
	if channel != "openclaw-weixin" {
		return s.runDeferredOpenClawOperation(ctx, kind, channel, fn)
	}
	runtimeCtx := s.runtimeContext()
	ctx, cancel := context.WithCancel(ctx)
	stop := context.AfterFunc(runtimeCtx, cancel)
	defer stop()
	defer cancel()
	// QR completion is itself what makes an optional channel account healthy.
	// Requiring the aggregate /readyz here creates a circular wait: the new
	// account is reported as stopped until its binding is written and started,
	// while the binding operation waits for /readyz.  The Gateway RPC control
	// plane is the correct gate for this narrow follow-up; normal writes still
	// use WithOpenClawOperation and the full readiness gate.
	for {
		if err := ctx.Err(); err != nil {
			return err
		}
		lease, err := s.acquireOperation(kind, channel)
		if err == nil {
			if err := ctx.Err(); err != nil {
				lease.Release()
				return err
			}
			controlErr := s.requireGatewayControlPlane(ctx)
			if controlErr == nil {
				if err := runtimeCtx.Err(); err != nil {
					lease.Release()
					return err
				}
				if fn == nil {
					lease.Release()
					return nil
				}
				fnErr := fn()
				lease.Release()
				return fnErr
			}
			lease.Release()
			err = controlErr
		}
		if !errors.Is(err, ErrChannelOperationBusy) && !errors.Is(err, ErrGatewayStarting) && !errors.Is(err, ErrGatewayRestarting) {
			return err
		}
		select {
		case <-ctx.Done():
			return fmt.Errorf("%w: %v", err, ctx.Err())
		case <-time.After(500 * time.Millisecond):
		}
	}
}

// requireGatewayControlPlane gates the QR follow-up on the native RPC plane,
// without consulting aggregate channel readiness. A newly linked optional
// account may legitimately be the reason /readyz is temporarily failing.
func (s *Service) requireGatewayControlPlane(ctx context.Context) error {
	if s.gatewayRPCProbe != nil {
		if s.gatewayRPCProbe(ctx) {
			return nil
		}
		return ErrGatewayStarting
	}
	probeCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	if _, err := s.gatewayCall(probeCtx, "config.get", map[string]any{}); err != nil {
		if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
			return fmt.Errorf("%w: %v", ErrGatewayStarting, err)
		}
		return fmt.Errorf("%w: %v", ErrGatewayStarting, err)
	}
	return nil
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
		if readiness.State == "degraded" {
			return ErrGatewayControlUnavailable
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
		if readiness.State == "degraded" {
			return ErrGatewayControlUnavailable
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
	if operation := s.currentOperationSnapshot(); operation != nil && (operation.Kind == "gateway-restart" || operation.Kind == "restore-initial") {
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
		if result.ActiveState == "failed" || result.SubState == "failed" ||
			(result.ActiveState == "inactive" && (result.SubState == "dead" || result.MainPID == 0)) {
			result.State = "failed"
			return result
		}
		if result.ActiveState == "active" && result.SubState == "running" {
			started := s.runStartupProbe(ctx)
			ready := s.runReadyProbe(ctx)
			lifecycleReady := started || ready
			rpcReady := lifecycleReady && s.runGatewayRPCProbe(ctx)
			if rpcReady {
				s.noteGatewayControlAvailability(false)
				result.State = "ready"
				result.Ready = true
			} else if lifecycleReady && s.gatewayControlUnavailableLongEnough() {
				result.State = "degraded"
			} else if !lifecycleReady {
				s.noteGatewayControlAvailability(false)
			}
		} else {
			s.noteGatewayControlAvailability(false)
		}
		return result
	}

	// Developer and portable x86 environments may not install a systemd unit.
	// Ready means the Gateway has completed startup and its native RPC control
	// plane accepts work, not merely that Node.js opened a port.
	started := s.runStartupProbe(ctx)
	ready := s.runReadyProbe(ctx)
	lifecycleReady := started || ready
	rpcReady := lifecycleReady && s.runGatewayRPCProbe(ctx)
	if rpcReady {
		s.noteGatewayControlAvailability(false)
		result.State = "ready"
		result.Ready = true
	} else if lifecycleReady && s.gatewayControlUnavailableLongEnough() {
		result.State = "degraded"
	} else if !lifecycleReady {
		s.noteGatewayControlAvailability(false)
	}
	return result
}

func (s *Service) noteGatewayControlAvailability(unavailable bool) {
	s.readinessMu.Lock()
	defer s.readinessMu.Unlock()
	if !unavailable {
		s.gatewayControlUnavailableAt = time.Time{}
		return
	}
	if s.gatewayControlUnavailableAt.IsZero() {
		s.gatewayControlUnavailableAt = time.Now()
	}
}

func (s *Service) gatewayControlUnavailableLongEnough() bool {
	s.readinessMu.Lock()
	defer s.readinessMu.Unlock()
	if s.gatewayControlUnavailableAt.IsZero() {
		s.gatewayControlUnavailableAt = time.Now()
		return false
	}
	return time.Since(s.gatewayControlUnavailableAt) >= gatewayControlRecoveryGrace
}

// gatewayControlReady keeps aggregate channel health separate from Gateway
// availability. OpenClaw's /readyz includes configured channel health, so one
// channel with an external network outage can legitimately return 503 while
// the Gateway RPC plane and every unrelated feature remain usable.
func (s *Service) gatewayControlReady(ctx context.Context) bool {
	if !s.runReadyProbe(ctx) && !s.runStartupProbe(ctx) {
		return false
	}
	return s.runGatewayRPCProbe(ctx)
}

func (s *Service) runSystemctlProbe(ctx context.Context) ([]byte, error) {
	if s.systemctlProbe != nil {
		return s.systemctlProbe(ctx)
	}
	probeCtx, cancel := context.WithTimeout(ctx, 1200*time.Millisecond)
	defer cancel()
	unit := strings.TrimSpace(os.Getenv("STA100_OPENCLAW_SYSTEMD_UNIT"))
	if unit == "" {
		unit = "a100-openclaw-gateway.service"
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

func (s *Service) runReadyProbe(ctx context.Context) bool {
	if s.readyProbe != nil {
		return s.readyProbe(ctx)
	}
	port := s.gatewayPortFromConfig()
	if port <= 0 {
		return false
	}
	probeCtx, cancel := context.WithTimeout(ctx, 1200*time.Millisecond)
	defer cancel()
	request, err := http.NewRequestWithContext(probeCtx, http.MethodGet, fmt.Sprintf("http://127.0.0.1:%d/readyz", port), nil)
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

func (s *Service) runGatewayRPCProbe(ctx context.Context) bool {
	if s.gatewayRPCProbe != nil {
		return s.gatewayRPCProbe(ctx)
	}
	probeCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	_, err := s.gatewayCall(probeCtx, "config.get", map[string]any{})
	return err == nil
}
