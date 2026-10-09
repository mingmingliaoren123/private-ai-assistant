package orchestrator

import (
	"context"
	"fmt"
	"os/exec"
	"path/filepath"
	"time"
)

// Every binding session keeps the context of the runtime it was created for.
// Reset cancels that context so delayed finalizers cannot recreate old accounts.
func (s *Service) runtimeContext() context.Context {
	s.runtimeMu.Lock()
	defer s.runtimeMu.Unlock()
	if s.runtimeCtx == nil {
		s.runtimeCtx, s.runtimeCancel = context.WithCancel(context.Background())
	}
	return s.runtimeCtx
}

func sessionRuntimeContext(ctx context.Context) context.Context {
	if ctx == nil {
		return context.Background()
	}
	return ctx
}

func (s *Service) discardRuntimeTasks() {
	s.runtimeMu.Lock()
	if s.runtimeCancel != nil {
		s.runtimeCancel()
	}
	s.runtimeCtx, s.runtimeCancel = context.WithCancel(context.Background())
	s.runtimeMu.Unlock()
	s.modelSyncMu.Lock()
	if s.modelSyncCancel != nil {
		s.modelSyncCancel()
		s.modelSyncCancel = nil
	}
	s.modelSyncSequence++
	s.modelSyncStatus = ModelSyncStatus{}
	s.modelSyncTarget = ""
	s.modelSyncMu.Unlock()
	s.qrMu.Lock()
	s.qrSessions = make(map[string]*feishuQRSession)
	s.qrMu.Unlock()
	s.loginMu.Lock()
	s.loginSessions = make(map[string]*channelLoginSession)
	s.loginMu.Unlock()
	s.whatsappMu.Lock()
	s.whatsappSessions = make(map[string]*whatsAppQRSession)
	s.whatsappMu.Unlock()
	// Bridge processes are stopped together with the Gateway by the recovery
	// process helper, including bridges whose reader still holds its mutex.
	s.pluginMu.Lock()
	s.pluginCache = nil
	s.pluginAt = time.Time{}
	s.pluginMu.Unlock()
}

// RestoreInitialConfig intentionally bypasses readiness: it is also the
// recovery path for a Gateway which cannot start. The lease covers the entire
// stop/reset/code-repair/start/verify transaction, including failure cleanup.
func (s *Service) RestoreInitialConfig(ctx context.Context) (map[string]any, error) {
	lease, err := s.acquireOperation("restore-initial", "openclaw")
	if err != nil {
		return nil, err
	}
	defer lease.Release()
	launcher := s.releaseGatewayLauncher()
	if launcher == "" {
		return nil, fmt.Errorf("OpenClaw recovery requires the packaged release launcher")
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	s.discardRuntimeTasks()
	s.configMu.Lock()
	defer s.configMu.Unlock()
	s.gatewayRecoveryMu.Lock()
	defer s.gatewayRecoveryMu.Unlock()
	s.invalidateGatewayReadiness()
	defer s.invalidateGatewayReadiness()

	// The script has its own filesystem lock, validates fixed release targets,
	// and stops systemd/supervisor/process trees before deleting mutable state.
	// Do not cancel it when a browser closes: interrupting a reset halfway can
	// leave the service stopped. It has bounded internal start/stop timeouts.
	command := exec.Command(launcher, "restore-openclaw")
	command.Env = s.commandEnv()
	output, err := command.CombinedOutput()
	if err != nil {
		return nil, fmt.Errorf("OpenClaw restore failed: %w: %s", err, tail(string(output), 1200))
	}
	return map[string]any{"restored": true, "freshState": true, "logPath": filepath.Join(filepath.Dir(filepath.Dir(launcher)), "logs", "openclaw-restore.log")}, nil
}
