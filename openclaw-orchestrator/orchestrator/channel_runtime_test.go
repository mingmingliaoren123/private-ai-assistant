package orchestrator

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"testing"
)

func TestChannelConfigPatchCommittedForRestart(t *testing.T) {
	for _, message := range []string{
		"OpenClaw Gateway UNAVAILABLE: config.patch persisted and updated the active Gateway, but a recovery restart is required; wait for the Gateway to restart",
		"config.patch persisted and was accepted for restart; wait for the Gateway to restart",
	} {
		if !channelConfigPatchCommittedForRestart(message) {
			t.Fatalf("committed restart response was rejected: %s", message)
		}
	}
	for _, message := range []string{
		"config changed since last load; re-run config.get and retry",
		"OpenClaw Gateway unavailable",
		"recovery restart is required",
	} {
		if channelConfigPatchCommittedForRestart(message) {
			t.Fatalf("uncommitted response was accepted: %s", message)
		}
	}
}

func TestChannelConfigMutationPersisted(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "openclaw.json")
	if err := os.WriteFile(configPath, []byte(`{"channels":{"feishu":{"enabled":false}}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	service := New(Config{ConfigPath: configPath, StateDir: dir})
	setEnabled := func(enabled bool) func(map[string]any) error {
		return func(root map[string]any) error {
			channels := ensureObject(root, "channels")
			ensureObject(channels, "feishu")["enabled"] = enabled
			return nil
		}
	}
	if !service.channelConfigMutationPersisted(setEnabled(false)) {
		t.Fatal("persisted mutation was not recognized")
	}
	if service.channelConfigMutationPersisted(setEnabled(true)) {
		t.Fatal("unpersisted mutation was accepted")
	}
}

func TestChannelProvisionedEvidenceRequiresTwoChecksFromSameGateway(t *testing.T) {
	var evidence channelProvisionedEvidence
	if evidence.observe(true, "gateway-a") {
		t.Fatal("one provisional snapshot was accepted")
	}
	if evidence.observe(true, "gateway-b") {
		t.Fatal("a replacement Gateway inherited provisional evidence")
	}
	if !evidence.observe(true, "gateway-b") {
		t.Fatal("two snapshots from the same Gateway were not accepted")
	}
	if evidence.observe(false, "gateway-b") || evidence.observe(true, "gateway-b") {
		t.Fatal("failed evidence did not reset the consecutive count")
	}
}

func TestGatewayInstanceIdentityReadsLiveGatewayLock(t *testing.T) {
	stateDir := t.TempDir()
	lockDir := filepath.Join(stateDir, "tmp", "openclaw-"+strconv.Itoa(os.Getuid()))
	if err := os.MkdirAll(lockDir, 0o700); err != nil {
		t.Fatal(err)
	}
	payload, err := json.Marshal(map[string]any{
		"pid": os.Getpid(), "ownerId": "gateway-owner", "createdAt": "2026-09-18T00:00:00Z", "port": 18789,
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(lockDir, "gateway.state.lock"), payload, 0o600); err != nil {
		t.Fatal(err)
	}
	service := New(Config{StateDir: stateDir})
	if got := service.gatewayInstanceIdentity(); got != "gateway-owner" {
		t.Fatalf("Gateway identity = %q, want gateway-owner", got)
	}
}

func TestProcessStartTimeReadsProcStat(t *testing.T) {
	if got := processStartTime(os.Getpid()); got == "" {
		t.Fatal("processStartTime returned empty value for the current process")
	}
}

func TestGatewayInstanceIdentityReadsNativeLockWithoutPortablePID(t *testing.T) {
	stateDir := t.TempDir()
	configPath := filepath.Join(stateDir, "openclaw.json")
	tmpDir := t.TempDir()
	t.Setenv("TMPDIR", tmpDir)
	lockDir := filepath.Join(tmpDir, "openclaw-"+strconv.Itoa(os.Getuid()))
	if err := os.MkdirAll(lockDir, 0o700); err != nil {
		t.Fatal(err)
	}
	hash := fmt.Sprintf("%x", sha256.Sum256([]byte(configPath)))
	lockPath := filepath.Join(lockDir, "gateway."+hash[:8]+".lock")
	startTime := processStartTime(os.Getpid())
	service := New(Config{ConfigPath: configPath, StateDir: stateDir})
	for _, tc := range []struct {
		name  string
		path  string
		start json.Number
		want  string
	}{
		{"native systemd layout, no port or ownerId", configPath, json.Number(startTime), fmt.Sprintf("%d:%s", os.Getpid(), startTime)},
		{"another profile", configPath + ".other", json.Number(startTime), ""},
		{"reused PID", configPath, json.Number("1"), ""},
		{"missing process start time", configPath, "", ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			payload, err := json.Marshal(map[string]any{"pid": os.Getpid(), "createdAt": "2026-10-10T00:00:00Z", "configPath": tc.path, "startTime": tc.start})
			if err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(lockPath, payload, 0o600); err != nil {
				t.Fatal(err)
			}
			if got := service.gatewayInstanceIdentity(); got != tc.want {
				t.Fatalf("identity = %q, want %q", got, tc.want)
			}
		})
	}
}
