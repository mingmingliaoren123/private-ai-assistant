package orchestrator

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func newReadinessTestService(systemctl string, ready bool) *Service {
	service := New(Config{})
	service.systemctlProbe = func(context.Context) ([]byte, error) { return []byte(systemctl), nil }
	service.startupProbe = func(context.Context) bool { return ready }
	service.readyProbe = func(context.Context) bool { return ready }
	service.gatewayRPCProbe = func(context.Context) bool { return ready }
	return service
}

func TestGatewayReadinessUsesSystemdReadyAndRPCProbes(t *testing.T) {
	service := newReadinessTestService("LoadState=loaded\nActiveState=active\nSubState=running\nMainPID=42\nExecMainStatus=0\n", true)
	state := service.GatewayReadiness(t.Context(), true)
	if !state.Ready || state.State != "ready" || state.MainPID != 42 {
		t.Fatalf("unexpected readiness: %+v", state)
	}
}

func TestGatewayReadinessReportsStartingAndFailed(t *testing.T) {
	starting := newReadinessTestService("LoadState=loaded\nActiveState=activating\nSubState=start-pre\n", true).GatewayReadiness(t.Context(), true)
	if starting.Ready || starting.State != "starting" {
		t.Fatalf("unexpected starting state: %+v", starting)
	}
	failed := newReadinessTestService("LoadState=loaded\nActiveState=failed\nSubState=failed\nExecMainStatus=1\n", true).GatewayReadiness(t.Context(), true)
	if failed.Ready || failed.State != "failed" {
		t.Fatalf("unexpected failed state: %+v", failed)
	}
}

func TestGatewayReadinessReportsStoppedManagedUnitAsFailed(t *testing.T) {
	service := newReadinessTestService("LoadState=loaded\nActiveState=inactive\nSubState=dead\nMainPID=0\nExecMainStatus=0\n", true)
	state := service.GatewayReadiness(t.Context(), true)
	if state.Ready || state.State != "failed" {
		t.Fatalf("stopped managed unit readiness = %+v, want failed/not ready", state)
	}
}

func TestGatewayReadinessRequiresStartupAndRPCAndFallsBackWithoutUnit(t *testing.T) {
	active := newReadinessTestService("LoadState=loaded\nActiveState=active\nSubState=running\n", false).GatewayReadiness(t.Context(), true)
	if active.Ready || active.State != "starting" {
		t.Fatalf("active service without startup/RPC must still be starting: %+v", active)
	}
	fallback := newReadinessTestService("LoadState=not-found\nActiveState=inactive\n", true).GatewayReadiness(t.Context(), true)
	if !fallback.Ready || fallback.State != "ready" {
		t.Fatalf("portable ready/RPC fallback was not used: %+v", fallback)
	}
}

func TestGatewayReadinessIgnoresAggregateChannelFailureAfterStartup(t *testing.T) {
	service := newReadinessTestService("LoadState=not-found\n", false)
	service.startupProbe = func(context.Context) bool { return true }
	service.gatewayRPCProbe = func(context.Context) bool { return true }
	state := service.GatewayReadiness(t.Context(), true)
	if !state.Ready || state.State != "ready" {
		t.Fatalf("channel-degraded gateway readiness = %+v, want ready", state)
	}
}

func TestGatewayReadinessRequiresRPCAfterReadyz(t *testing.T) {
	service := newReadinessTestService("LoadState=loaded\nActiveState=active\nSubState=running\n", true)
	service.gatewayRPCProbe = func(context.Context) bool { return false }
	state := service.GatewayReadiness(t.Context(), true)
	if state.Ready || state.State != "starting" {
		t.Fatalf("readyz without RPC must remain starting: %+v", state)
	}
}

func TestGatewayReadinessReportsDegradedWhenControlPlaneDoesNotRecover(t *testing.T) {
	service := newReadinessTestService("LoadState=loaded\nActiveState=active\nSubState=running\n", false)
	service.startupProbe = func(context.Context) bool { return true }
	service.gatewayRPCProbe = func(context.Context) bool { return false }
	service.gatewayControlUnavailableAt = time.Now().Add(-gatewayControlRecoveryGrace)

	state := service.GatewayReadiness(t.Context(), true)
	if state.Ready || state.State != "degraded" {
		t.Fatalf("started Gateway without RPC = %+v, want degraded/not ready", state)
	}
	if err := service.RequireGatewayReady(t.Context()); !errors.Is(err, ErrGatewayControlUnavailable) {
		t.Fatalf("Gateway operation gate = %v, want ErrGatewayControlUnavailable", err)
	}

	service.gatewayRPCProbe = func(context.Context) bool { return true }
	state = service.GatewayReadiness(t.Context(), true)
	if !state.Ready || state.State != "ready" {
		t.Fatalf("recovered Gateway = %+v, want ready", state)
	}
	service.readinessMu.Lock()
	stillUnavailable := !service.gatewayControlUnavailableAt.IsZero()
	service.readinessMu.Unlock()
	if stillUnavailable {
		t.Fatal("control-plane recovery timestamp was not cleared after RPC recovered")
	}
}

func TestGatewayReadinessClearsControlPlaneGraceBeforeStartup(t *testing.T) {
	service := newReadinessTestService("LoadState=loaded\nActiveState=active\nSubState=running\n", false)
	service.startupProbe = func(context.Context) bool { return false }
	service.gatewayRPCProbe = func(context.Context) bool { return false }
	service.gatewayControlUnavailableAt = time.Now().Add(-gatewayControlRecoveryGrace)

	state := service.GatewayReadiness(t.Context(), true)
	if state.State != "starting" {
		t.Fatalf("Gateway before startup = %+v, want starting", state)
	}
	service.readinessMu.Lock()
	stillUnavailable := !service.gatewayControlUnavailableAt.IsZero()
	service.readinessMu.Unlock()
	if stillUnavailable {
		t.Fatal("control-plane grace timestamp survived before startup completed")
	}
}

func TestGatewayReadinessCombinesConcurrentProbesAndCaches(t *testing.T) {
	service := New(Config{})
	var calls atomic.Int32
	entered := make(chan struct{})
	release := make(chan struct{})
	service.systemctlProbe = func(context.Context) ([]byte, error) {
		if calls.Add(1) == 1 {
			close(entered)
		}
		<-release
		return []byte("LoadState=not-found\n"), nil
	}
	service.startupProbe = func(context.Context) bool { return true }
	service.readyProbe = func(context.Context) bool { return true }
	service.gatewayRPCProbe = func(context.Context) bool { return true }

	var wait sync.WaitGroup
	for index := 0; index < 12; index++ {
		wait.Add(1)
		go func() {
			defer wait.Done()
			if state := service.GatewayReadiness(t.Context(), false); !state.Ready {
				t.Errorf("unexpected readiness: %+v", state)
			}
		}()
	}
	<-entered
	close(release)
	wait.Wait()
	if got := calls.Load(); got != 1 {
		t.Fatalf("systemctl probes = %d, want 1", got)
	}
	_ = service.GatewayReadiness(t.Context(), false)
	if got := calls.Load(); got != 1 {
		t.Fatalf("cached systemctl probes = %d, want 1", got)
	}
}

func TestGatewayReadinessKeepsStartingDuringARMProbeDelay(t *testing.T) {
	service := New(Config{})
	service.systemctlProbe = func(context.Context) ([]byte, error) {
		return []byte("LoadState=loaded\nActiveState=activating\nSubState=start-pre\n"), nil
	}
	// A slow ARM Gateway must not be treated as failed merely because its
	// startup probe has not become ready yet.
	state := service.GatewayReadiness(t.Context(), true)
	if state.Ready || state.State != "starting" || state.ActiveState != "activating" {
		t.Fatalf("delayed ARM readiness = %+v, want starting/activating", state)
	}
}

func TestGatewayRestartWindowReportsRestartingAndBlocksChannels(t *testing.T) {
	service := newReadinessTestService("LoadState=not-found\n", true)
	service.operationMu.Lock()
	service.currentOperation = &OpenClawOperation{ID: "restart-test", Kind: "gateway-restart", Phase: "running"}
	service.operationMu.Unlock()
	state := service.OperationState(t.Context())
	if state.Gateway.Ready || state.Gateway.State != "restarting" {
		t.Fatalf("restart window readiness = %+v, want restarting/not ready", state.Gateway)
	}
	if state.Operation == nil || state.Operation.Kind != "gateway-restart" {
		t.Fatalf("restart operation state = %+v", state.Operation)
	}
	if err := service.WithChannelOperation(t.Context(), "set-enabled", "feishu", func() error { return nil }); !errors.Is(err, ErrChannelOperationBusy) {
		t.Fatalf("channel operation during restart = %v, want busy", err)
	}
}

func TestChannelOperationsRejectCompetingRequestsWithoutQueueing(t *testing.T) {
	service := newReadinessTestService("LoadState=not-found\n", true)
	entered := make(chan struct{})
	release := make(chan struct{})
	done := make(chan error, 1)
	go func() {
		done <- service.WithChannelOperation(t.Context(), "install", "feishu", func() error {
			close(entered)
			<-release
			return nil
		})
	}()
	<-entered
	started := time.Now()
	err := service.WithChannelOperation(t.Context(), "set-enabled", "telegram", func() error { return nil })
	if !errors.Is(err, ErrChannelOperationBusy) {
		t.Fatalf("competing operation error = %v", err)
	}
	if time.Since(started) > 200*time.Millisecond {
		t.Fatalf("competing operation queued for %s", time.Since(started))
	}
	close(release)
	if err := <-done; err != nil {
		t.Fatal(err)
	}
}

func TestSetPluginEnabledRejectsCompetingOpenClawOperation(t *testing.T) {
	service := newReadinessTestService("LoadState=not-found\n", true)
	err := service.WithOpenClawOperation(t.Context(), "model-config", "", func() error {
		return service.SetPluginEnabled(t.Context(), "example-plugin", true)
	})
	if !errors.Is(err, ErrChannelOperationBusy) {
		t.Fatalf("plugin lifecycle operation error = %v, want busy", err)
	}
}

func TestModelOperationBlocksChannelMutationWithoutQueueing(t *testing.T) {
	service := newReadinessTestService("LoadState=not-found\n", true)
	entered := make(chan struct{})
	release := make(chan struct{})
	done := make(chan error, 1)
	go func() {
		done <- service.WithOpenClawOperation(t.Context(), "model-config", "", func() error {
			close(entered)
			<-release
			return nil
		})
	}()
	<-entered
	started := time.Now()
	err := service.WithChannelOperation(t.Context(), "set-enabled", "telegram", func() error { return nil })
	if !errors.Is(err, ErrChannelOperationBusy) {
		t.Fatalf("channel mutation during model operation = %v, want busy", err)
	}
	if time.Since(started) > 200*time.Millisecond {
		t.Fatalf("channel mutation queued for %s", time.Since(started))
	}
	close(release)
	if err := <-done; err != nil {
		t.Fatal(err)
	}
}

func TestDeferredModelOperationWaitsForActiveMutation(t *testing.T) {
	service := newReadinessTestService("LoadState=not-found\n", true)
	entered := make(chan struct{})
	release := make(chan struct{})
	go func() {
		_ = service.WithChannelOperation(t.Context(), "install", "feishu", func() error {
			close(entered)
			<-release
			return nil
		})
	}()
	<-entered
	completed := make(chan error, 1)
	go func() {
		completed <- service.runDeferredOpenClawOperation(t.Context(), "model-sync", "", func() error { return nil })
	}()
	time.Sleep(50 * time.Millisecond)
	close(release)
	if err := <-completed; err != nil {
		t.Fatalf("deferred model sync failed instead of waiting: %v", err)
	}
}

func TestQRCreationLeaseDoesNotCoverUserScanWait(t *testing.T) {
	service := newReadinessTestService("LoadState=not-found\n", true)
	if err := service.WithChannelOperation(t.Context(), "qr-start", "feishu", func() error { return nil }); err != nil {
		t.Fatal(err)
	}
	if err := service.WithChannelOperation(t.Context(), "set-enabled", "telegram", func() error { return nil }); err != nil {
		t.Fatalf("QR creation retained operation lock: %v", err)
	}
}

func TestDeferredQRFinalizationWaitsForBusyOperation(t *testing.T) {
	service := newReadinessTestService("LoadState=not-found\n", true)
	entered := make(chan struct{})
	release := make(chan struct{})
	go func() {
		_ = service.WithChannelOperation(t.Context(), "install", "feishu", func() error {
			close(entered)
			<-release
			return nil
		})
	}()
	<-entered
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	completed := make(chan error, 1)
	go func() {
		completed <- service.runDeferredChannelOperation(ctx, "qr-finalize", "openclaw-weixin", func() error { return nil })
	}()
	time.Sleep(50 * time.Millisecond)
	close(release)
	if err := <-completed; err != nil {
		t.Fatalf("deferred finalization failed instead of remaining pending: %v", err)
	}
}

func TestWeixinQRFinalizationUsesRPCWhenChannelReadinessIsPending(t *testing.T) {
	service := newReadinessTestService("LoadState=not-found\n", false)
	service.gatewayRPCProbe = func(context.Context) bool { return true }
	completed := make(chan error, 1)
	started := make(chan struct{})
	go func() {
		completed <- service.runDeferredChannelOperation(t.Context(), "qr-finalize", "openclaw-weixin", func() error {
			close(started)
			return nil
		})
	}()
	select {
	case <-started:
	case <-time.After(time.Second):
		t.Fatal("微信二维码收尾被聚合通道 readiness 阻塞")
	}
	if err := <-completed; err != nil {
		t.Fatalf("微信二维码收尾失败: %v", err)
	}
}

func TestOtherQRFinalizationStillRequiresAggregateReadiness(t *testing.T) {
	service := newReadinessTestService("LoadState=not-found\n", false)
	service.gatewayRPCProbe = func(context.Context) bool { return true }
	ctx, cancel := context.WithTimeout(t.Context(), 30*time.Millisecond)
	defer cancel()
	if err := service.runDeferredChannelOperation(ctx, "qr-finalize", "feishu", func() error { return nil }); err == nil {
		t.Fatal("飞书二维码收尾不应绕过聚合 readiness")
	}
}

func TestConcurrentGatewayRestartRunsLauncherOnceAndBlocksChannels(t *testing.T) {
	releaseRoot := t.TempDir()
	stateDir := filepath.Join(releaseRoot, "data", "openclaw-state")
	configPath := filepath.Join(stateDir, "openclaw.json")
	launcherPath := filepath.Join(releaseRoot, "scripts", "sta100.sh")
	markerPath := filepath.Join(releaseRoot, "restart-count")
	if err := os.MkdirAll(filepath.Dir(launcherPath), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Dir(configPath), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(configPath, []byte(`{}`), 0o600); err != nil {
		t.Fatal(err)
	}
	script := "#!/usr/bin/env bash\nprintf 'restart\\n' >> " + markerPath + "\nsleep 1\n"
	if err := os.WriteFile(launcherPath, []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	service := newReadinessTestService("LoadState=not-found\n", true)
	service.configPath = configPath
	service.stateDirPath = stateDir

	results := make(chan error, 2)
	go func() { _, err := service.RunGatewayRestart(t.Context()); results <- err }()
	deadline := time.Now().Add(2 * time.Second)
	for service.currentOperationSnapshot() == nil && time.Now().Before(deadline) {
		time.Sleep(10 * time.Millisecond)
	}
	if err := service.WithChannelOperation(t.Context(), "set-enabled", "feishu", func() error { return nil }); !errors.Is(err, ErrChannelOperationBusy) {
		t.Fatalf("channel operation during restart error = %v", err)
	}
	go func() { _, err := service.RunGatewayRestart(t.Context()); results <- err }()
	for index := 0; index < 2; index++ {
		if err := <-results; err != nil {
			t.Fatal(err)
		}
	}
	raw, err := os.ReadFile(markerPath)
	if err != nil {
		t.Fatal(err)
	}
	if got := string(raw); got != "restart\n" {
		t.Fatalf("launcher calls = %q, want one", got)
	}
}

func TestGatewayRestartVerificationReportsRealStateAndRetainsMutationLease(t *testing.T) {
	service := newReadinessTestService("LoadState=not-found\n", true)
	service.currentOperation = &OpenClawOperation{ID: "verified-restart", Kind: "gateway-restart", Phase: "verifying"}
	service.readyProbe = func(context.Context) bool { t.Error("startup succeeded; must not query channel health"); return false }
	state := service.OperationState(t.Context())
	if !state.Gateway.Ready || state.Gateway.State != "ready" || state.Operation == nil {
		t.Fatalf("unexpected verification state: %+v", state)
	}
	if err := service.WithChannelOperation(t.Context(), "set-enabled", "feishu", func() error { return nil }); !errors.Is(err, ErrChannelOperationBusy) {
		t.Fatalf("lost mutation lease: %v", err)
	}
}

func TestReadinessShortCallerDoesNotPoisonSharedProbe(t *testing.T) {
	service := newReadinessTestService("LoadState=not-found\n", true)
	started, release := make(chan struct{}), make(chan struct{})
	var calls atomic.Int32
	service.startupProbe = func(ctx context.Context) bool {
		calls.Add(1)
		close(started)
		select {
		case <-release:
			return true
		case <-ctx.Done():
			return false
		}
	}
	short, cancel := context.WithTimeout(t.Context(), 20*time.Millisecond)
	defer cancel()
	first := make(chan GatewayReadiness, 1)
	go func() { first <- service.GatewayReadiness(short, false) }()
	<-started
	if result := <-first; result.State != "unknown" || result.Error == "" {
		t.Fatalf("short caller: %+v", result)
	}
	close(release)
	if result := service.GatewayReadiness(t.Context(), false); !result.Ready {
		t.Fatalf("shared result: %+v", result)
	}
	if calls.Load() != 1 {
		t.Fatalf("probe calls = %d", calls.Load())
	}
}

func TestReadyzCannotSubstituteForStartup(t *testing.T) {
	service := newReadinessTestService("LoadState=not-found\n", false)
	service.readyProbe = func(context.Context) bool { return true }
	service.gatewayRPCProbe = func(context.Context) bool { return true }
	if got := service.GatewayReadiness(t.Context(), true); got.Ready {
		t.Fatalf("channel readiness bypassed startup: %+v", got)
	}
}

func TestRestartRetainsMatchingTerminalFailure(t *testing.T) {
	root := t.TempDir()
	stateDir := filepath.Join(root, "data", "openclaw-state")
	os.MkdirAll(stateDir, 0700)
	os.MkdirAll(filepath.Join(root, "scripts"), 0755)
	config := filepath.Join(stateDir, "openclaw.json")
	os.WriteFile(config, []byte(`{}`), 0600)
	os.WriteFile(filepath.Join(root, "scripts", "sta100.sh"), []byte("#!/bin/sh\nexit 1\n"), 0755)
	service := New(Config{StateDir: stateDir, ConfigPath: config})
	_, result, err := service.RunGatewayRestartWithResult(t.Context())
	if !errors.Is(err, ErrGatewayRestartUnconfirmed) || result == nil || result.Phase != "failed" || result.CompletedAt == "" {
		t.Fatalf("result=%+v err=%v", result, err)
	}
	if service.currentOperationSnapshot() != nil {
		t.Fatal("operation lease leaked")
	}
	service.operationMu.Lock()
	last := *service.lastRestart
	service.operationMu.Unlock()
	if last.ID != result.ID || last.ErrorCode != "restart_failed" {
		t.Fatalf("terminal result=%+v", last)
	}
}

func TestRestartUnappliedRetainsFailureInsteadOfClaimingReadyGatewayWasRestarted(t *testing.T) {
	root := t.TempDir()
	stateDir := filepath.Join(root, "data", "openclaw-state")
	os.MkdirAll(stateDir, 0700)
	os.MkdirAll(filepath.Join(root, "scripts"), 0755)
	config := filepath.Join(stateDir, "openclaw.json")
	os.WriteFile(config, []byte(`{}`), 0600)
	os.WriteFile(filepath.Join(root, "scripts", "sta100.sh"), []byte("#!/bin/sh\necho 'A100_GATEWAY_RESTART_NOT_APPLIED: the previous Gateway instance is still running' >&2\nexit 1\n"), 0755)
	service := New(Config{StateDir: stateDir, ConfigPath: config})
	_, result, err := service.RunGatewayRestartWithResult(t.Context())
	if !errors.Is(err, ErrGatewayRestartUnconfirmed) || result == nil || result.Phase != "failed" || result.ErrorCode != "restart_not_applied" {
		t.Fatalf("result=%+v err=%v", result, err)
	}
	if service.currentOperationSnapshot() != nil {
		t.Fatal("failed restart retained its mutation lease")
	}
}

func TestFullRestartPermissionFailureIsExplicitAndReleasesLease(t *testing.T) {
	root := t.TempDir()
	stateDir := filepath.Join(root, "data", "openclaw-state")
	os.MkdirAll(stateDir, 0700)
	os.MkdirAll(filepath.Join(root, "scripts"), 0755)
	config := filepath.Join(stateDir, "openclaw.json")
	os.WriteFile(config, []byte(`{}`), 0600)
	os.WriteFile(filepath.Join(root, "scripts", "sta100.sh"), []byte("#!/bin/sh\n[ \"$1\" = restart-gateway-full ] || exit 2\necho 'A100_GATEWAY_FULL_RESTART_DENIED: service permission denied' >&2\nexit 1\n"), 0755)
	service := New(Config{StateDir: stateDir, ConfigPath: config})
	_, result, err := service.RunGatewayRestartWithResult(t.Context())
	if !errors.Is(err, ErrGatewayRestartUnconfirmed) || result == nil || result.ErrorCode != "full_restart_denied" || result.Phase != "failed" {
		t.Fatalf("result=%+v err=%v", result, err)
	}
	if service.currentOperationSnapshot() != nil {
		t.Fatal("permission failure left the application blocked")
	}
}

func TestFullRestartNeverFallsBackToUnmanagedCLI(t *testing.T) {
	root := t.TempDir()
	marker := filepath.Join(root, "cli-called")
	binary := filepath.Join(root, "openclaw")
	os.WriteFile(binary, []byte("#!/bin/sh\ntouch \""+marker+"\"\n"), 0755)
	service := New(Config{StateDir: root, ConfigPath: filepath.Join(root, "openclaw.json"), BinaryPath: binary})
	_, result, err := service.RunGatewayRestartWithResult(t.Context())
	if !errors.Is(err, ErrGatewayRestartUnconfirmed) || result == nil || result.Phase != "failed" {
		t.Fatalf("result=%+v err=%v", result, err)
	}
	if _, err := os.Stat(marker); !os.IsNotExist(err) {
		t.Fatal("full restart fell back to an uncontrolled CLI restart")
	}
}
