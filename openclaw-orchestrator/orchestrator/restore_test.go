package orchestrator

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"
	"time"
)

func TestRestoreWorksWithoutReadyGatewayAndHoldsLease(t *testing.T) {
	root := t.TempDir()
	state := filepath.Join(root, "data", "openclaw-state")
	scripts := filepath.Join(root, "scripts")
	if err := os.MkdirAll(scripts, 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(scripts, "sta100.sh"), []byte("#!/bin/sh\n[ \"$1\" = restore-openclaw ] || exit 2\nsleep 0.2\n"), 0700); err != nil {
		t.Fatal(err)
	}
	service := New(Config{ConfigPath: filepath.Join(state, "openclaw.json"), StateDir: state})
	service.readyProbe = func(context.Context) bool { t.Error("restore must not require readiness"); return false }
	done := make(chan error, 1)
	go func() { _, err := service.RestoreInitialConfig(context.Background()); done <- err }()
	deadline := time.After(2 * time.Second)
	for service.currentOperationSnapshot() == nil {
		select {
		case err := <-done:
			t.Fatalf("restore exited before lease check: %v", err)
		case <-deadline:
			t.Fatal("no restore lease")
		default:
			time.Sleep(time.Millisecond)
		}
	}
	if _, err := service.acquireOperation("model-config", "openclaw"); !errors.Is(err, ErrChannelOperationBusy) {
		t.Fatalf("competing operation: %v", err)
	}
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	if service.currentOperationSnapshot() != nil {
		t.Fatal("restore lease leaked")
	}
}

func TestRecoveryInvalidatesDeferredWorkAndLateFinalizers(t *testing.T) {
	service := New(Config{})
	old := service.runtimeContext()
	service.qrSessions["old"] = &feishuQRSession{runtimeCtx: old}
	service.loginSessions["old"] = &channelLoginSession{runtimeCtx: old}
	service.whatsappSessions["old"] = &whatsAppQRSession{runtimeCtx: old}
	var cancelled atomic.Bool
	service.modelSyncCancel = func() { cancelled.Store(true) }
	service.discardRuntimeTasks()
	if old.Err() != context.Canceled || !cancelled.Load() {
		t.Fatal("old runtime work was not cancelled")
	}
	if service.runtimeContext().Err() != nil {
		t.Fatal("new runtime context is cancelled")
	}
	for _, channel := range []string{"feishu", "openclaw-weixin", "whatsapp"} {
		err := service.runDeferredChannelOperation(old, "qr-finalize", channel, func() error { t.Fatal("old finalizer ran"); return nil })
		if !errors.Is(err, context.Canceled) {
			t.Fatalf("%s old work: %v", channel, err)
		}
	}
	service.completeFeishuRegistration("old", "default", "feishu", "old-id", "old-secret", "")
	service.finalizeWeixinLogin("old", []string{"old-account"})
	service.finalizeWhatsAppQR("old")
	service.continueWhatsAppAccountReadiness("old", "default")
	if len(service.qrSessions)+len(service.loginSessions)+len(service.whatsappSessions) != 0 {
		t.Fatal("old sessions recreated")
	}
}

func TestRestoreInitialConfigRejectsCompetingOperationBeforeWriting(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	original := `{"gateway":{"port":18789},"channels":{"telegram":{"token":"secret"}}}`
	if err := os.WriteFile(configPath, []byte(original), 0o600); err != nil {
		t.Fatal(err)
	}
	service := New(Config{ConfigPath: configPath, StateDir: dir})
	lease, err := service.acquireOperation("model-config", "openclaw")
	if err != nil {
		t.Fatal(err)
	}
	defer lease.Release()

	_, err = service.RestoreInitialConfig(context.Background())
	if !errors.Is(err, ErrChannelOperationBusy) {
		t.Fatalf("restore error = %v, want ErrChannelOperationBusy", err)
	}
	got, readErr := os.ReadFile(configPath)
	if readErr != nil {
		t.Fatal(readErr)
	}
	if string(got) != original {
		t.Fatalf("competing restore changed config: %s", got)
	}
}
