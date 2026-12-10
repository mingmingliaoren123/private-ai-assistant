package main

import (
	"archive/tar"
	"archive/zip"
	"compress/gzip"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"os/user"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"testing"
	"time"
)

func TestVerifyPackageAcceptsSignedPreservePackage(t *testing.T) {
	root := t.TempDir()
	private, public, packagePath := makeSignedPackage(t, root, false)
	_ = private
	verification, err := verifyPackage(packagePath, root, "")
	if err != nil {
		t.Fatalf("verifyPackage() error = %v", err)
	}
	if verification.Manifest.OpenClawPolicy.Action != "preserve" {
		t.Fatalf("action = %q", verification.Manifest.OpenClawPolicy.Action)
	}
	if verification.PackageSHA256 == "" {
		t.Fatal("package digest is empty")
	}
	if len(public) != ed25519.PublicKeySize {
		t.Fatal("test key was not generated")
	}
}

func TestTransactionTimestampUsesSystemLocalOffset(t *testing.T) {
	previous := time.Local
	time.Local = time.FixedZone("A100-Test-Local", 8*60*60)
	t.Cleanup(func() { time.Local = previous })

	value := now()
	parsed, err := time.Parse(time.RFC3339Nano, value)
	if err != nil {
		t.Fatalf("now() returned a non-RFC3339 timestamp %q: %v", value, err)
	}
	_, offset := parsed.Zone()
	if offset != 8*60*60 || !strings.HasSuffix(value, "+08:00") {
		t.Fatalf("now() = %q, want the configured local +08:00 offset", value)
	}
}

func TestVerifyPackageAcceptsSignedFactoryResetPackage(t *testing.T) {
	root := t.TempDir()
	packagePath := makeSignedFactoryResetPackage(t, root, "bin/a100-web")
	verification, err := verifyPackage(packagePath, root, "")
	if err != nil {
		t.Fatalf("verifyPackage() error = %v", err)
	}
	if verification.Manifest.OpenClawPolicy.Action != "factory-reset" || verification.Manifest.FactoryReset == nil {
		t.Fatalf("factory-reset manifest was not preserved: %#v", verification.Manifest)
	}
}

func TestImportVerificationChecksManufacturerAfterSignature(t *testing.T) {
	for _, action := range []string{"preserve", "factory-reset"} {
		t.Run(action, func(t *testing.T) {
			root := t.TempDir()
			var packagePath string
			if action == "preserve" {
				_, _, packagePath = makeSignedPackage(t, root, false)
			} else {
				packagePath = makeSignedFactoryResetPackage(t, root, "bin/a100-web")
			}
			state := filepath.Join(root, ".upgrade", "state")
			if err := os.MkdirAll(state, 0700); err != nil {
				t.Fatal(err)
			}
			writeIdentity := func(profile string) {
				t.Helper()
				data, err := json.Marshal(installation{InstallationID: "fixture", CustomerProfile: profile})
				if err != nil {
					t.Fatal(err)
				}
				if err := os.WriteFile(filepath.Join(state, "installation.json"), data, 0600); err != nil {
					t.Fatal(err)
				}
			}
			writeIdentity("huafu")
			if _, err := verifyPackageForInstallation(packagePath, root, "", state); !errors.Is(err, errCustomerProfileMismatch) {
				t.Fatalf("cross-manufacturer import: %v", err)
			}
			// A mismatch must not create an installation transaction or change
			// the package/identity, and matching packages remain importable.
			if _, err := os.Stat(filepath.Join(state, "current.json")); !os.IsNotExist(err) {
				t.Fatalf("transaction unexpectedly created: %v", err)
			}
			identity, err := loadInstallationIdentity(state)
			if err != nil || identity.CustomerProfile != "huafu" {
				t.Fatalf("identity changed: %+v %v", identity, err)
			}
			writeIdentity("anfu")
			if _, err := verifyPackageForInstallation(packagePath, root, "", state); err != nil {
				t.Fatalf("matching import: %v", err)
			}
			writeIdentity("huafu")
			if _, err := verifyPackageForInstallation(packagePath, root, "", ""); err != nil {
				t.Fatalf("standalone packaging verification changed: %v", err)
			}
			if err := os.WriteFile(filepath.Join(root, "runtime", "upgrade-trusted-keys.json"), []byte(`{"keys":[]}`), 0600); err != nil {
				t.Fatal(err)
			}
			if _, err := verifyPackageForInstallation(packagePath, root, "", state); err == nil || errors.Is(err, errCustomerProfileMismatch) {
				t.Fatalf("signature validation must precede manufacturer validation: %v", err)
			}
		})
	}
}

func TestManufacturerFailureKeepsValidationCleanupAndGenericPublicMessage(t *testing.T) {
	root := t.TempDir()
	state := filepath.Join(root, ".upgrade", "state")
	if err := os.MkdirAll(state, 0700); err != nil {
		t.Fatal(err)
	}
	tx := transaction{ID: "0123456789abcdef01234567", Phase: "validating", Progress: 5}
	if err := fail(state, &tx, errCustomerProfileMismatch); !errors.Is(err, errCustomerProfileMismatch) {
		t.Fatal(err)
	}
	if tx.ErrorCode != "UPGRADE_VALIDATION_FAILED" || tx.Phase != "failed" || tx.Message != customerProfileMismatchMessage {
		t.Fatalf("failure contract changed: %+v", tx)
	}
	raw, err := os.ReadFile(filepath.Join(state, "public-status.json"))
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(raw), "huafu") || strings.Contains(string(raw), "anfu") || strings.Contains(string(raw), "installation identity") {
		t.Fatal("private manufacturer or internal error exposed")
	}
	if !strings.Contains(string(raw), customerProfileMismatchMessage) {
		t.Fatal("specific reason absent from public status")
	}
	stage := filepath.Join(root, ".upgrade", tx.ID, "stage")
	if err := os.MkdirAll(stage, 0700); err != nil {
		t.Fatal(err)
	}
	cleanupDiscardedTransactionArtifacts(root, state, &tx)
	if _, err := os.Stat(stage); !os.IsNotExist(err) {
		t.Fatalf("validation failure artifacts were not cleaned: %v", err)
	}
}

func TestVerifyPackageRejectsFactoryArchivePathEscape(t *testing.T) {
	root := t.TempDir()
	packagePath := makeSignedFactoryResetPackage(t, root, "../outside")
	if _, err := verifyPackage(packagePath, root, ""); err == nil {
		t.Fatal("verifyPackage() accepted a factory runtime path escape")
	}
}

func TestFactoryResetVersionCompatibility(t *testing.T) {
	for _, test := range []struct {
		name    string
		current string
		target  string
		wantErr bool
	}{
		{name: "same version is a permitted reset", current: "1.0.1", target: "1.0.1"},
		{name: "newer target is permitted", current: "1.0.1", target: "1.0.2"},
		{name: "older target is rejected", current: "1.0.2", target: "1.0.1", wantErr: true},
	} {
		t.Run(test.name, func(t *testing.T) {
			err := requireFactoryResetVersion(test.target, test.current)
			if (err != nil) != test.wantErr {
				t.Fatalf("requireFactoryResetVersion(%q, %q) error = %v, want error=%v", test.target, test.current, err, test.wantErr)
			}
		})
	}
}

func TestPreserveVersionCompatibility(t *testing.T) {
	for _, test := range []struct {
		name    string
		current string
		target  string
		wantErr bool
	}{
		{name: "newer target is permitted", current: "1.0.0", target: "1.0.1"},
		{name: "same target is rejected", current: "1.0.1", target: "1.0.1", wantErr: true},
		{name: "older target after factory reset is rejected", current: "1.0.2", target: "1.0.1", wantErr: true},
	} {
		t.Run(test.name, func(t *testing.T) {
			err := requirePreserveVersion(test.target, test.current)
			if (err != nil) != test.wantErr {
				t.Fatalf("requirePreserveVersion(%q, %q) error = %v, want error=%v", test.target, test.current, err, test.wantErr)
			}
		})
	}
}

func TestFactoryResetThenLowerPreserveIsRejected(t *testing.T) {
	state := t.TempDir()
	binary := filepath.Join(t.TempDir(), "a100-web")
	if err := os.WriteFile(binary, []byte("factory-runtime"), 0755); err != nil {
		t.Fatal(err)
	}
	factory := transaction{Action: "factory-reset", AppVersion: "1.0.2", ReleaseSequence: 1000002}
	if err := saveFactoryResetInstalledRelease(state, &factory, binary, 1000000); err != nil {
		t.Fatalf("saveFactoryResetInstalledRelease() = %v", err)
	}
	installed, err := loadInstalledRelease(state)
	if err != nil {
		t.Fatal(err)
	}
	if err := requirePreserveVersion("1.0.1", installed.AppVersion); err == nil {
		t.Fatal("preserve package lower than factory-reset runtime was accepted")
	}
}

func TestInstalledApplicationVersionUsesOfflineReleaseBeforeDebBaseline(t *testing.T) {
	state := t.TempDir()
	installed := installedRelease{AppVersion: "1.0.2"}
	if err := os.WriteFile(filepath.Join(state, "installed-release.json"), []byte(`{"appVersion":"1.0.2"}`), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(state, "deb-release.json"), []byte(`{"debVersion":"1.0.0"}`), 0600); err != nil {
		t.Fatal(err)
	}
	version, err := installedApplicationVersion(state, installed, nil)
	if err != nil || version != "1.0.2" {
		t.Fatalf("offline release version = %q, %v", version, err)
	}

	version, err = installedApplicationVersion(state, installedRelease{}, os.ErrNotExist)
	if err != nil || version != "1.0.0" {
		t.Fatalf("Deb baseline version = %q, %v", version, err)
	}
}

func TestInstalledApplicationVersionRequiresBaseline(t *testing.T) {
	_, err := installedApplicationVersion(t.TempDir(), installedRelease{}, os.ErrNotExist)
	if err == nil {
		t.Fatal("factory reset accepted a missing application version baseline")
	}
}

func TestResetFactoryDataCreatesWritableRuntimeTree(t *testing.T) {
	root := t.TempDir()
	current, err := user.Current()
	if err != nil {
		t.Fatal(err)
	}
	staleRun := filepath.Join(root, ".run", "stale.pid")
	if err := os.MkdirAll(filepath.Dir(staleRun), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(staleRun, []byte("stale"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := resetFactoryData(root, current.Username); err != nil {
		t.Fatal(err)
	}
	if err := verifyFactoryDataWritable(root, current.Username); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(staleRun); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("stale runtime state was retained: %v", err)
	}
	for _, name := range factoryWritableDirectories {
		info, err := os.Stat(filepath.Join(root, filepath.FromSlash(name)))
		if err != nil || !info.IsDir() {
			t.Fatalf("factory runtime directory %q: info=%v err=%v", name, info, err)
		}
	}
}

func TestVerifyFactoryDataWritableRejectsBlockedDirectory(t *testing.T) {
	if os.Geteuid() == 0 {
		t.Skip("root intentionally bypasses Unix write permission checks")
	}
	root := t.TempDir()
	current, err := user.Current()
	if err != nil {
		t.Fatal(err)
	}
	if err := resetFactoryData(root, current.Username); err != nil {
		t.Fatal(err)
	}
	blocked := filepath.Join(root, "data", "openclaw-state")
	if err := os.Chmod(blocked, 0555); err != nil {
		t.Fatal(err)
	}
	if err := verifyFactoryDataWritable(root, current.Username); err == nil || !strings.Contains(err.Error(), "openclaw-state") {
		t.Fatalf("blocked OpenClaw state directory was accepted: %v", err)
	}
}

func TestPublicStatusReadableWithRestrictiveUmask(t *testing.T) {
	state := t.TempDir()
	old := syscall.Umask(0077)
	defer syscall.Umask(old)
	tx := transaction{ID: "0123456789abcdef01234567", Phase: "accepted", Error: "private-error", BackupPath: "/private/backup"}
	if err := saveTransaction(state, &tx); err != nil {
		t.Fatal(err)
	}
	for name, want := range map[string]os.FileMode{"current.json": 0640, "public-status.json": 0644} {
		info, err := os.Stat(filepath.Join(state, name))
		if err != nil || info.Mode().Perm() != want {
			t.Fatalf("%s: info=%v err=%v, want %o", name, info, err, want)
		}
	}
	raw, err := os.ReadFile(filepath.Join(state, "public-status.json"))
	if err != nil || strings.Contains(string(raw), "private-error") || strings.Contains(string(raw), "/private/backup") {
		t.Fatalf("public status exposed private diagnostics: %s, %v", raw, err)
	}
}

func TestBackgroundAdmissionReportsFailureStage(t *testing.T) {
	root := t.TempDir()
	err := launchBackgroundInstall("unused.zip", root, "", "", 0, "", "", "0123456789abcdef01234567")
	var failure *startFailure
	if !errors.As(err, &failure) || failure.Code != "UPGRADE_WEB_IDENTITY_INVALID" || failure.Stage != "web_identity" {
		t.Fatalf("failure = %#v, err = %v", failure, err)
	}
}

func TestHealthCheckRejectsUnrelatedListener(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		fmt.Fprintln(w, `{"status":"ok","service":"unrelated"}`)
	}))
	defer server.Close()
	if err := waitHealthy(server.URL, time.Millisecond); err == nil {
		t.Fatal("unrelated HTTP 200 listener was accepted")
	}
}

func TestServiceStabilityChecksWebAndGatewayOwnership(t *testing.T) {
	previousTimeout, previousInterval := webStabilityCheckTimeout, webStabilityPollInterval
	webStabilityCheckTimeout, webStabilityPollInterval = 15*time.Millisecond, time.Millisecond
	t.Cleanup(func() { webStabilityCheckTimeout, webStabilityPollInterval = previousTimeout, previousInterval })
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		fmt.Fprintln(w, `{"status":"ok","service":"a100-web"}`)
	}))
	defer server.Close()
	root := t.TempDir()
	state := filepath.Join(root, ".upgrade", "state")
	if err := os.MkdirAll(state, 0700); err != nil {
		t.Fatal(err)
	}
	launcher := filepath.Join(root, "launcher.sh")
	commands := filepath.Join(root, "commands")
	if err := os.WriteFile(launcher, []byte("#!/bin/sh\nprintf '%s\\n' \"$1\" >> \"$A100_TEST_COMMANDS\"\ntest \"$1\" = upgrade-preflight-gateway\n"), 0755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("A100_TEST_COMMANDS", commands)
	tx := transaction{ID: "0123456789abcdef01234567", WebUser: "test-user"}
	if err := waitForServiceStability(root, state, server.URL, launcher, &tx, true); err != nil {
		t.Fatalf("waitForServiceStability() = %v", err)
	}
	if raw, err := os.ReadFile(commands); err != nil || !strings.Contains(string(raw), "upgrade-preflight-gateway") {
		t.Fatalf("Gateway ownership was not rechecked: %q, %v", raw, err)
	}
}

func TestRecoveryDoesNotRaceAnActiveHelper(t *testing.T) {
	root := t.TempDir()
	state := filepath.Join(root, ".upgrade", "state")
	if err := os.MkdirAll(state, 0700); err != nil {
		t.Fatal(err)
	}
	lock, err := lockState(state)
	if err != nil {
		t.Fatal(err)
	}
	defer unlockState(lock)
	if err := recover(root, state, "unused-launcher"); err == nil {
		t.Fatal("recovery was allowed while the install lock is held")
	}
}

func TestControlGatewayPassesUpgradeTransactionIdentity(t *testing.T) {
	launcher := filepath.Join(t.TempDir(), "launcher.sh")
	const transactionID = "0123456789abcdef01234567"
	root := t.TempDir()
	stateDir := filepath.Join(root, ".upgrade", "state")
	script := `#!/bin/sh
set -eu
test "$1" = upgrade-start-gateway
test "$A100_UPGRADE_WEB_USER" = test-user
test "$A100_UPGRADE_HELPER_TRANSACTION" = ` + transactionID + `
test "$STA100_OPEN_BROWSER" = 0
test "$A100_RUNTIME_ROOT" = ` + root + `
test "$A100_UPGRADE_STATE_DIR" = ` + stateDir + `
`
	if err := os.WriteFile(launcher, []byte(script), 0755); err != nil {
		t.Fatal(err)
	}
	if err := controlGateway(root, stateDir, launcher, "upgrade-start-gateway", "test-user", transactionID); err != nil {
		t.Fatalf("controlGateway() did not propagate transaction identity: %v", err)
	}
}

func TestWebStartKeepsFactoryResetInitializationOutOfPreserve(t *testing.T) {
	current, err := user.Current()
	if err != nil {
		t.Fatal(err)
	}
	directory := t.TempDir()
	marker := filepath.Join(directory, "mode")
	launcher := filepath.Join(directory, "launcher.sh")
	script := `#!/bin/sh
set -eu
test "$1" = start
printf '%s' "$A100_UPGRADE_FACTORY_RESET_START" > "$A100_TEST_MODE_MARKER"
`
	if err := os.WriteFile(launcher, []byte(script), 0755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("A100_TEST_MODE_MARKER", marker)
	// Simulate a stale inherited value. The preserve path must override it.
	t.Setenv("A100_UPGRADE_FACTORY_RESET_START", "1")
	stateDir := filepath.Join(directory, ".upgrade", "state")
	const transactionID = "0123456789abcdef01234567"

	if err := startWeb(launcher, transactionID, current.Username, stateDir); err != nil {
		t.Fatalf("start preserve Web: %v", err)
	}
	if mode, err := os.ReadFile(marker); err != nil || string(mode) != "0" {
		t.Fatalf("preserve factory-reset mode = %q, err = %v", mode, err)
	}

	if err := startFactoryResetWeb(launcher, transactionID, current.Username, stateDir); err != nil {
		t.Fatalf("start factory-reset Web: %v", err)
	}
	if mode, err := os.ReadFile(marker); err != nil || string(mode) != "1" {
		t.Fatalf("factory-reset mode = %q, err = %v", mode, err)
	}
}

func TestFactoryResetRecoveryRetriesGatewayRestoreFailure(t *testing.T) {
	current, err := user.Current()
	if err != nil {
		t.Fatal(err)
	}
	root := t.TempDir()
	state := filepath.Join(root, ".upgrade", "state")
	if err := os.MkdirAll(state, 0700); err != nil {
		t.Fatal(err)
	}
	launcher := filepath.Join(root, "stable-launcher")
	commands := filepath.Join(root, "commands")
	script := `#!/bin/sh
set -eu
case "$1" in
  upgrade-start-gateway|start) printf '%s\n' "$1" >> "$A100_TEST_COMMANDS" ;;
  *) exit 2 ;;
esac
`
	if err := os.WriteFile(launcher, []byte(script), 0755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("A100_TEST_COMMANDS", commands)
	tx := transaction{
		ID: "0123456789abcdef01234567", Action: "factory-reset", Phase: "failed", Progress: 100,
		Message:   "恢复出厂升级失败，A100 Web 已恢复；OpenClaw Gateway 未恢复，请检查升级日志",
		ErrorCode: "UPGRADE_GATEWAY_RESTORE_FAILED", WebUser: current.Username,
	}
	if err := recoverFactoryReset(root, state, &tx, launcher); err != nil {
		t.Fatalf("retry factory-reset Gateway recovery: %v", err)
	}
	if tx.Phase != "rolled_back" || tx.ErrorCode != "UPGRADE_ROLLED_BACK" {
		t.Fatalf("recovered transaction = %+v", tx)
	}
	raw, err := os.ReadFile(commands)
	if err != nil || string(raw) != "upgrade-start-gateway\nstart\n" {
		t.Fatalf("recovery commands = %q, err = %v", raw, err)
	}
}

func TestFactoryResetRecoveryKeepsGatewayFailureRetryable(t *testing.T) {
	current, err := user.Current()
	if err != nil {
		t.Fatal(err)
	}
	root := t.TempDir()
	state := filepath.Join(root, ".upgrade", "state")
	if err := os.MkdirAll(state, 0700); err != nil {
		t.Fatal(err)
	}
	launcher := filepath.Join(root, "stable-launcher")
	if err := os.WriteFile(launcher, []byte("#!/bin/sh\nexit 1\n"), 0755); err != nil {
		t.Fatal(err)
	}
	tx := transaction{
		ID: "0123456789abcdef01234567", Action: "factory-reset", Phase: "failed", Progress: 100,
		ErrorCode: "UPGRADE_GATEWAY_RESTORE_FAILED", WebUser: current.Username,
	}
	if err := recoverFactoryReset(root, state, &tx, launcher); err == nil {
		t.Fatal("failed Gateway recovery retry was reported as successful")
	}
	if tx.Phase != "failed" || tx.ErrorCode != "UPGRADE_GATEWAY_RESTORE_FAILED" {
		t.Fatalf("retryable Gateway failure was lost: %+v", tx)
	}
}

func TestPreserveRecoveryRetriesGatewayRestoreFailure(t *testing.T) {
	for _, test := range []struct {
		code string
		want bool
	}{
		{"UPGRADE_GATEWAY_RESTORE_FAILED", true},
		{"UPGRADE_ROLLBACK_FAILED", true},
		{"UPGRADE_OLD_WEB_RESTART_FAILED", true},
		{"UPGRADE_VALIDATION_FAILED", false},
	} {
		if got := preserveRecoveryRetryable(transaction{Phase: "failed", ErrorCode: test.code}); got != test.want {
			t.Fatalf("preserveRecoveryRetryable(%q) = %t, want %t", test.code, got, test.want)
		}
	}
}

func TestRequestedTransactionIDValidation(t *testing.T) {
	if !validRequestedTransactionID("0123456789abcdef01234567") {
		t.Fatal("valid upload identifier was rejected")
	}
	for _, value := range []string{"", "0123456789abcdef0123456", "0123456789abcdef0123456g", "../0123456789abcdef012345"} {
		if validRequestedTransactionID(value) {
			t.Fatalf("invalid upload identifier %q was accepted", value)
		}
	}
}

func TestNormalizePathsUsesApplicationUpgradeState(t *testing.T) {
	root := t.TempDir()
	resolvedRoot, state, err := normalizePaths(root, "")
	if err != nil {
		t.Fatal(err)
	}
	if resolvedRoot != root {
		t.Fatalf("root = %q, want %q", resolvedRoot, root)
	}
	if want := filepath.Join(root, ".upgrade", "state"); state != want {
		t.Fatalf("state = %q, want %q", state, want)
	}
	if _, _, err := normalizePaths(root, filepath.Join(root, "upgrade-state")); err == nil {
		t.Fatal("legacy upgrade state directory was accepted")
	}
}

func TestSaveTransactionWritesRedactedHelperLog(t *testing.T) {
	state := t.TempDir()
	tx := transaction{
		ID:        "0123456789abcdef01234567",
		Action:    "preserve",
		Phase:     "failed",
		Progress:  10,
		Error:     "private path /secret/value must never enter the helper log",
		ErrorCode: "UPGRADE_VALIDATION_FAILED",
	}
	if err := saveTransaction(state, &tx); err != nil {
		t.Fatal(err)
	}
	content, err := os.ReadFile(filepath.Join(state, "upgrade-helper.log"))
	if err != nil {
		t.Fatal(err)
	}
	log := string(content)
	for _, want := range []string{"[ERROR]", "transaction=0123456789abcdef01234567", "phase=failed", "error_code=UPGRADE_VALIDATION_FAILED"} {
		if !strings.Contains(log, want) {
			t.Fatalf("helper log %q does not include %q", log, want)
		}
	}
	if strings.Contains(log, "/secret/value") {
		t.Fatalf("helper log exposed private error detail: %q", log)
	}
}

func TestCommittedCleanupRemovesImportMetadata(t *testing.T) {
	root := t.TempDir()
	const id = "0123456789abcdef01234567"
	incoming := filepath.Join(root, ".upgrade", "incoming")
	transactionDir := filepath.Join(root, ".upgrade", id)
	if err := os.MkdirAll(transactionDir, 0700); err != nil {
		t.Fatal(err)
	}
	packagePath := filepath.Join(incoming, id+".zip")
	if err := os.MkdirAll(incoming, 0700); err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{packagePath, filepath.Join(incoming, id+".json")} {
		if err := os.WriteFile(path, []byte("fixture"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	if err := cleanupCommittedArtifacts(root, packagePath, &transaction{ID: id}); err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{packagePath, filepath.Join(incoming, id+".json"), transactionDir} {
		if _, err := os.Stat(path); !errors.Is(err, os.ErrNotExist) {
			t.Fatalf("committed artifact remains at %s: %v", path, err)
		}
	}
}

func TestFailedImportCleanupRemovesOnlyManagedImportArtifacts(t *testing.T) {
	root := t.TempDir()
	const id = "0123456789abcdef01234567"
	incoming := filepath.Join(root, ".upgrade", "incoming")
	transactionDir := filepath.Join(root, ".upgrade", id)
	if err := os.MkdirAll(transactionDir, 0700); err != nil {
		t.Fatal(err)
	}
	packagePath := filepath.Join(incoming, id+".zip")
	if err := os.MkdirAll(incoming, 0700); err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{packagePath, filepath.Join(incoming, id+".json")} {
		if err := os.WriteFile(path, []byte("fixture"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.WriteFile(filepath.Join(incoming, "unrelated.zip"), []byte("keep"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := removeManagedImportedPackage(root, packagePath, id); err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{packagePath, filepath.Join(incoming, id+".json")} {
		if _, err := os.Stat(path); !errors.Is(err, os.ErrNotExist) {
			t.Fatalf("failed import artifact remains at %s: %v", path, err)
		}
	}
	if _, err := os.Stat(filepath.Join(incoming, "unrelated.zip")); err != nil {
		t.Fatalf("unrelated import was removed: %v", err)
	}
	if _, err := os.Stat(transactionDir); err != nil {
		t.Fatalf("failure evidence directory was removed: %v", err)
	}
}

func TestDiscardedTransactionCleanupOnlyRemovesSafeTerminalArtifacts(t *testing.T) {
	root := t.TempDir()
	state := filepath.Join(root, ".upgrade", "state")
	const id = "0123456789abcdef01234567"
	transactionDir := filepath.Join(root, ".upgrade", id)
	if err := os.MkdirAll(transactionDir, 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(transactionDir, "backup"), []byte("old"), 0600); err != nil {
		t.Fatal(err)
	}
	cleanupDiscardedTransactionArtifacts(root, state, &transaction{ID: id, Phase: "rolled_back"})
	if _, err := os.Stat(transactionDir); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("rolled-back transaction artifacts remain: %v", err)
	}
	if err := os.MkdirAll(transactionDir, 0700); err != nil {
		t.Fatal(err)
	}
	cleanupDiscardedTransactionArtifacts(root, state, &transaction{ID: id, Phase: "failed", ErrorCode: "UPGRADE_GATEWAY_RESTORE_FAILED"})
	if _, err := os.Stat(transactionDir); err != nil {
		t.Fatalf("recoverable transaction artifacts were removed: %v", err)
	}
}

func TestRestoreInstalledReleaseReturnsToDebBaseline(t *testing.T) {
	state := t.TempDir()
	binary := filepath.Join(t.TempDir(), "a100-web")
	if err := os.WriteFile(binary, []byte("fixture"), 0755); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"installed-release.json", "installed-release-public.json"} {
		if err := os.WriteFile(filepath.Join(state, name), []byte(`{"appVersion":"1.0.1"}`), 0640); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.WriteFile(filepath.Join(state, "deb-release.json"), []byte(`{"debVersion":"1.0.0"}`), 0640); err != nil {
		t.Fatal(err)
	}
	if err := restoreInstalledRelease(state, nil, 0, binary); err != nil {
		t.Fatalf("restoreInstalledRelease() = %v", err)
	}
	for _, name := range []string{"installed-release.json", "installed-release-public.json"} {
		if _, err := os.Stat(filepath.Join(state, name)); !errors.Is(err, os.ErrNotExist) {
			t.Fatalf("offline release record %s was not removed: %v", name, err)
		}
	}
	if _, err := os.Stat(filepath.Join(state, "deb-release.json")); err != nil {
		t.Fatalf("Deb baseline was removed: %v", err)
	}
}

func TestFactoryResetReleaseRecordKeepsPriorPreserveSequence(t *testing.T) {
	state := t.TempDir()
	binary := filepath.Join(t.TempDir(), "a100-web")
	if err := os.WriteFile(binary, []byte("factory-runtime"), 0755); err != nil {
		t.Fatal(err)
	}
	factory := transaction{
		Action: "factory-reset", AppVersion: "1.0.0", ReleaseSequence: 1,
		PackageSHA256: "package", PayloadSHA256: "payload",
	}
	if err := saveFactoryResetInstalledRelease(state, &factory, binary, 0); err != nil {
		t.Fatal(err)
	}
	record, err := loadInstalledRelease(state)
	if err != nil {
		t.Fatal(err)
	}
	if record.ReleaseSequence != 0 {
		t.Fatalf("factory reset consumed preserve sequence %d", record.ReleaseSequence)
	}
	if record.AppVersion != "1.0.0" || record.BinarySHA256 == "" {
		t.Fatalf("factory runtime identity was not recorded: %+v", record)
	}
	if factory.ReleaseSequence <= record.ReleaseSequence {
		t.Fatalf("first preserve sequence %d would be rejected after factory reset", factory.ReleaseSequence)
	}

	if err := saveFactoryResetInstalledRelease(state, &factory, binary, 7); err != nil {
		t.Fatal(err)
	}
	record, err = loadInstalledRelease(state)
	if err != nil {
		t.Fatal(err)
	}
	if record.ReleaseSequence != 7 {
		t.Fatalf("factory reset did not retain prior preserve sequence: %d", record.ReleaseSequence)
	}
}

func TestFailedImportCleanupRejectsUnmanagedPackagePath(t *testing.T) {
	root := t.TempDir()
	const id = "0123456789abcdef01234567"
	outside := filepath.Join(t.TempDir(), "outside.zip")
	if err := os.WriteFile(outside, []byte("keep"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := removeManagedImportedPackage(root, outside, id); err == nil {
		t.Fatal("unmanaged package path was accepted")
	}
	if _, err := os.Stat(outside); err != nil {
		t.Fatalf("unmanaged package was removed: %v", err)
	}
}

func TestTerminalTransactionsKeepBoundedPublicHistory(t *testing.T) {
	state := t.TempDir()
	for index := 0; index < 21; index++ {
		tx := transaction{ID: fmt.Sprintf("%024x", index), Phase: "committed", Progress: 100, Error: "private diagnostic"}
		if err := saveTransaction(state, &tx); err != nil {
			t.Fatal(err)
		}
	}
	raw, err := os.ReadFile(filepath.Join(state, "upgrade-history.json"))
	if err != nil {
		t.Fatal(err)
	}
	var history []map[string]any
	if err := json.Unmarshal(raw, &history); err != nil {
		t.Fatal(err)
	}
	if len(history) != 20 || history[0]["id"] != fmt.Sprintf("%024x", 20) {
		t.Fatalf("history = %#v", history)
	}
	if strings.Contains(string(raw), "private diagnostic") {
		t.Fatalf("public history exposed private diagnostics: %s", raw)
	}
}

func TestInstallPreserveMarksAcceptedTransactionFailedBeforeWebStops(t *testing.T) {
	root := t.TempDir()
	state := filepath.Join(root, ".upgrade", "state")
	if err := os.MkdirAll(state, 0700); err != nil {
		t.Fatal(err)
	}
	const transactionID = "0123456789abcdef01234567"
	accepted := transaction{ID: transactionID, Action: "preserve", Phase: "accepted", Progress: 1, Message: "accepted"}
	if err := saveTransaction(state, &accepted); err != nil {
		t.Fatal(err)
	}
	err := installPreserve("/unused/package.zip", root, state, "", 0, "", "", transactionID)
	if err == nil {
		t.Fatal("installPreserve accepted an invalid web PID")
	}
	current, err := readTransaction(state)
	if err != nil {
		t.Fatal(err)
	}
	if current.Phase != "failed" || current.ErrorCode != "UPGRADE_VALIDATION_FAILED" {
		t.Fatalf("transaction = %#v, want failed validation state", current)
	}
}

func TestVerifyPackageRejectsUnexpectedPayload(t *testing.T) {
	root := t.TempDir()
	_, _, packagePath := makeSignedPackage(t, root, true)
	if _, err := verifyPackage(packagePath, root, ""); err == nil {
		t.Fatal("verifyPackage() accepted an archive with an unexpected entry")
	}
}

func TestVerifyPackageRejectsMismatchedMailToolProtocol(t *testing.T) {
	root := t.TempDir()
	_, _, packagePath := makeSignedPackage(t, root, false)
	writeMailToolProtocol(t, root, 1)
	if _, err := verifyPackage(packagePath, root, ""); err == nil {
		t.Fatal("verifyPackage() accepted a mismatched installed mail tool protocol")
	}
}

func TestValidateManagedAgentPluginsRejectsUnregisteredPlugin(t *testing.T) {
	root := t.TempDir()
	writeManagedPluginRegistry(t, root)
	m := manifest{ManagedAgentPlugins: []managedAgentPlugin{{ID: "not-registered", Version: "1.0.0", PayloadPrefix: "payload/managed-agent-plugins/not-registered"}}, Payloads: []payload{{Path: "payload/managed-agent-plugins/not-registered/package.json"}, {Path: "payload/managed-agent-plugins/not-registered/openclaw.plugin.json"}}}
	if err := validateManagedAgentPlugins(root, m); err == nil {
		t.Fatal("unregistered managed Agent plugin was accepted")
	}
}

func TestManagedAgentPluginActivationAndRestore(t *testing.T) {
	root := t.TempDir()
	stage := filepath.Join(root, ".upgrade", "0123456789abcdef01234567")
	plugin := managedPluginTransaction{
		ID:            "a100-mail",
		SourceLive:    filepath.Join(root, "preinstalled-channel-plugins", "a100-mail"),
		RuntimeLive:   filepath.Join(root, "data", "openclaw-state", "extensions", "a100-mail"),
		SourceStage:   filepath.Join(stage, "stage", "preinstalled-channel-plugins", "a100-mail"),
		RuntimeStage:  filepath.Join(stage, "stage", "data", "openclaw-state", "extensions", "a100-mail"),
		SourceBackup:  filepath.Join(stage, "backup", "preinstalled-channel-plugins", "a100-mail"),
		RuntimeBackup: filepath.Join(stage, "backup", "data", "openclaw-state", "extensions", "a100-mail"),
	}
	for _, pair := range [][2]string{{plugin.SourceLive, "old-source"}, {plugin.RuntimeLive, "old-runtime"}, {plugin.SourceStage, "new-source"}, {plugin.RuntimeStage, "new-runtime"}} {
		if err := os.MkdirAll(pair[0], 0700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(pair[0], "marker"), []byte(pair[1]), 0600); err != nil {
			t.Fatal(err)
		}
	}
	tx := transaction{ID: "0123456789abcdef01234567", ManagedPlugins: []managedPluginTransaction{plugin}}
	if err := activateManagedAgentPlugins(&tx); err != nil {
		t.Fatal(err)
	}
	for _, pair := range [][2]string{{plugin.SourceLive, "new-source"}, {plugin.RuntimeLive, "new-runtime"}} {
		content, err := os.ReadFile(filepath.Join(pair[0], "marker"))
		if err != nil || string(content) != pair[1] {
			t.Fatalf("activated %s = %q, %v", pair[0], content, err)
		}
	}
	if err := restoreManagedAgentPlugins(&tx); err != nil {
		t.Fatal(err)
	}
	for _, pair := range [][2]string{{plugin.SourceLive, "old-source"}, {plugin.RuntimeLive, "old-runtime"}} {
		content, err := os.ReadFile(filepath.Join(pair[0], "marker"))
		if err != nil || string(content) != pair[1] {
			t.Fatalf("restored %s = %q, %v", pair[0], content, err)
		}
	}
}

func TestInheritManagedPluginTreeAccessRemovesRootOnlyStageDirectories(t *testing.T) {
	root := t.TempDir()
	live := filepath.Join(root, "live")
	stage := filepath.Join(root, "private", "stage")
	if err := os.MkdirAll(live, 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(stage, "nested"), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(stage, "nested", "index.js"), []byte("export {};"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := inheritManagedPluginTreeAccess(live, stage); err != nil {
		t.Fatal(err)
	}
	for _, directory := range []string{stage, filepath.Join(stage, "nested")} {
		info, err := os.Stat(directory)
		if err != nil {
			t.Fatal(err)
		}
		if info.Mode().Perm() != 0755 {
			t.Fatalf("%s mode = %o, want 755", directory, info.Mode().Perm())
		}
	}
	info, err := os.Stat(filepath.Join(stage, "nested", "index.js"))
	if err != nil {
		t.Fatal(err)
	}
	if info.Mode().Perm() != 0644 {
		t.Fatalf("payload mode = %o, want 644", info.Mode().Perm())
	}
}

func TestValidateManagedAgentPluginAccessRejectsUnreadableRuntime(t *testing.T) {
	root := t.TempDir()
	source := filepath.Join(root, "source")
	runtimeRoot := filepath.Join(root, "runtime")
	for _, directory := range []string{source, runtimeRoot} {
		if err := os.MkdirAll(directory, 0755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(directory, "index.js"), []byte("export {};"), 0644); err != nil {
			t.Fatal(err)
		}
	}
	account, err := user.Current()
	if err != nil {
		t.Fatal(err)
	}
	tx := transaction{WebUser: account.Username, ManagedPlugins: []managedPluginTransaction{{ID: "a100-mail", SourceLive: source, RuntimeLive: runtimeRoot}}}
	if err := validateManagedAgentPluginAccess(&tx); err != nil {
		t.Fatalf("readable plugin rejected: %v", err)
	}
	if err := os.Chmod(runtimeRoot, 0600); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(runtimeRoot, 0755) })
	if err := validateManagedAgentPluginAccess(&tx); err == nil {
		t.Fatal("root-only runtime directory was accepted")
	}
}

func TestActivateFactoryRuntimeMovesOnlyManagedDirectoriesAndData(t *testing.T) {
	root := t.TempDir()
	id := "0123456789abcdef01234567"
	stageBase := filepath.Join(root, ".upgrade", id)
	transaction := transaction{ID: id, Factory: &factoryTransaction{
		StageRoot:  filepath.Join(stageBase, "stage"),
		BackupRoot: filepath.Join(stageBase, "backup"),
		DataBackup: filepath.Join(stageBase, "backup", "data"),
	}}
	if err := os.MkdirAll(filepath.Join(root, ".upgrade", "state"), 0700); err != nil {
		t.Fatal(err)
	}
	taskDir := filepath.Join(root, ".upgrade", "state", "channel-tasks")
	if err := os.MkdirAll(taskDir, 0700); err != nil {
		t.Fatal(err)
	}
	taskPath := filepath.Join(taskDir, "tasks.json")
	taskRecord := []byte(`{"version":1,"sequence":1,"tasks":[{"number":1,"state":"interrupted"}]}`)
	if err := os.WriteFile(taskPath, taskRecord, 0600); err != nil {
		t.Fatal(err)
	}
	for _, component := range factoryRuntimeComponents {
		for directory, marker := range map[string]string{
			filepath.Join(root, component):                          "old-" + component,
			filepath.Join(transaction.Factory.StageRoot, component): "new-" + component,
		} {
			if err := os.MkdirAll(directory, 0700); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(filepath.Join(directory, "marker"), []byte(marker), 0600); err != nil {
				t.Fatal(err)
			}
		}
	}
	if err := os.MkdirAll(filepath.Join(root, "data"), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "data", "marker"), []byte("old-data"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := activateFactoryRuntime(root, &transaction); err != nil {
		t.Fatal(err)
	}
	if saved, err := os.ReadFile(taskPath); err != nil || string(saved) != string(taskRecord) {
		t.Fatalf("factory reset changed task records: %q, %v", saved, err)
	}
	for _, component := range factoryRuntimeComponents {
		for directory, want := range map[string]string{
			filepath.Join(root, component, "marker"):                           "new-" + component,
			filepath.Join(transaction.Factory.BackupRoot, component, "marker"): "old-" + component,
		} {
			actual, err := os.ReadFile(directory)
			if err != nil || string(actual) != want {
				t.Fatalf("%s = %q, %v; want %q", directory, actual, err, want)
			}
		}
	}
	actual, err := os.ReadFile(filepath.Join(transaction.Factory.DataBackup, "marker"))
	if err != nil || string(actual) != "old-data" || !transaction.Factory.DataMoved {
		t.Fatalf("data backup = %q, moved=%v, err=%v", actual, transaction.Factory.DataMoved, err)
	}
}

func makeSignedPackage(t *testing.T, root string, extra bool, binaryPath ...string) (ed25519.PrivateKey, ed25519.PublicKey, string) {
	t.Helper()
	public, private, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(root, "runtime"), 0700); err != nil {
		t.Fatal(err)
	}
	keys, err := json.Marshal(trustedKeyFile{Keys: []trustedKey{{ID: "test-key", PublicKey: base64.StdEncoding.EncodeToString(public)}}})
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "runtime", "upgrade-trusted-keys.json"), keys, 0600); err != nil {
		t.Fatal(err)
	}
	writeMailToolProtocol(t, root, 2)
	path := os.Args[0]
	if len(binaryPath) > 0 {
		path = binaryPath[0]
	}
	binary, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	p := payload{Path: "payload/app/a100-web", SHA256: sha256Text(binary), Size: int64(len(binary))}
	checksums := []byte(p.SHA256 + "  " + p.Path + "\n")
	m := manifest{PackageType: "a100-offline-upgrade", FormatVersion: 1, AppVersion: "1.0.1", ReleaseSequence: 2, Architecture: normalizedArch(runtime.GOARCH), CustomerProfile: "anfu", MinimumUpgradeEngine: 2, LocalToolProtocol: 2, SigningKeyID: "test-key", ChecksumsSHA256: sha256Text(checksums), Payloads: []payload{p}}
	m.OpenClawPolicy.Action, m.OpenClawPolicy.PreserveState = "preserve", true
	m.StateMigrations.PlanID = "none"
	m.Database.FromSchemas, m.Database.TargetSchema = []int{1}, 1
	manifestBytes, err := json.Marshal(m)
	if err != nil {
		t.Fatal(err)
	}
	signature := base64.StdEncoding.EncodeToString(ed25519.Sign(private, manifestBytes)) + "\n"
	packagePath := filepath.Join(root, "upgrade.zip")
	file, err := os.Create(packagePath)
	if err != nil {
		t.Fatal(err)
	}
	writer := zip.NewWriter(file)
	for name, data := range map[string][]byte{"manifest.json": manifestBytes, "manifest.sig": []byte(signature), "checksums.sha256": checksums, p.Path: binary} {
		entry, err := writer.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := entry.Write(data); err != nil {
			t.Fatal(err)
		}
	}
	if extra {
		entry, err := writer.Create("payload/app/unexpected")
		if err != nil {
			t.Fatal(err)
		}
		if _, err := entry.Write([]byte("unexpected")); err != nil {
			t.Fatal(err)
		}
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	if err := file.Close(); err != nil {
		t.Fatal(err)
	}
	return private, public, packagePath
}

func makeSignedFactoryResetPackage(t *testing.T, root, archivePath string) string {
	t.Helper()
	public, private, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(root, "runtime"), 0700); err != nil {
		t.Fatal(err)
	}
	keys, err := json.Marshal(trustedKeyFile{Keys: []trustedKey{{ID: "test-key", PublicKey: base64.StdEncoding.EncodeToString(public)}}})
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "runtime", "upgrade-trusted-keys.json"), keys, 0600); err != nil {
		t.Fatal(err)
	}
	var archiveData strings.Builder
	gzipWriter := gzip.NewWriter(&archiveData)
	tarWriter := tar.NewWriter(gzipWriter)
	data := []byte("fixture")
	if err := tarWriter.WriteHeader(&tar.Header{Name: archivePath, Mode: 0755, Size: int64(len(data)), Typeflag: tar.TypeReg}); err != nil {
		t.Fatal(err)
	}
	if _, err := tarWriter.Write(data); err != nil {
		t.Fatal(err)
	}
	if err := tarWriter.Close(); err != nil {
		t.Fatal(err)
	}
	if err := gzipWriter.Close(); err != nil {
		t.Fatal(err)
	}
	payloadData := []byte(archiveData.String())
	p := payload{Path: "payload/factory-runtime.tar.gz", SHA256: sha256Text(payloadData), Size: int64(len(payloadData))}
	checksums := []byte(p.SHA256 + "  " + p.Path + "\n")
	m := manifest{PackageType: "a100-offline-upgrade", FormatVersion: 1, AppVersion: "1.0.1", ReleaseSequence: 2, Architecture: normalizedArch(runtime.GOARCH), CustomerProfile: "anfu", MinimumUpgradeEngine: 4, LocalToolProtocol: 2, SigningKeyID: "test-key", ChecksumsSHA256: sha256Text(checksums), Payloads: []payload{p}, FactoryReset: &factoryResetSpec{RuntimeArchive: p.Path, ExpandedBytes: 1024, DataReset: true}}
	m.OpenClawPolicy.Action, m.OpenClawPolicy.PreserveState = "factory-reset", false
	m.StateMigrations.PlanID = "factory-reset-v1"
	m.Database.FromSchemas, m.Database.TargetSchema = []int{}, 1
	manifestBytes, err := json.Marshal(m)
	if err != nil {
		t.Fatal(err)
	}
	packagePath := filepath.Join(root, "factory-reset.zip")
	file, err := os.Create(packagePath)
	if err != nil {
		t.Fatal(err)
	}
	writer := zip.NewWriter(file)
	for name, content := range map[string][]byte{
		"manifest.json":    manifestBytes,
		"manifest.sig":     []byte(base64.StdEncoding.EncodeToString(ed25519.Sign(private, manifestBytes)) + "\n"),
		"checksums.sha256": checksums,
		p.Path:             payloadData,
	} {
		entry, err := writer.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := entry.Write(content); err != nil {
			t.Fatal(err)
		}
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	if err := file.Close(); err != nil {
		t.Fatal(err)
	}
	return packagePath
}

func writeMailToolProtocol(t *testing.T, root string, protocol int) {
	t.Helper()
	directory := filepath.Join(root, "data", "openclaw-state", "extensions", "a100-mail")
	if err := os.MkdirAll(directory, 0700); err != nil {
		t.Fatal(err)
	}
	content := []byte(`{"a100":{"mailToolProtocol":` + fmt.Sprint(protocol) + `}}`)
	if err := os.WriteFile(filepath.Join(directory, "package.json"), content, 0600); err != nil {
		t.Fatal(err)
	}
}

func writeManagedPluginRegistry(t *testing.T, root string) {
	t.Helper()
	directory := filepath.Join(root, "runtime")
	if err := os.MkdirAll(directory, 0700); err != nil {
		t.Fatal(err)
	}
	content := []byte(`{"formatVersion":1,"plugins":[{"id":"a100-mail","sourceDir":"preinstalled-channel-plugins/a100-mail","runtimeDir":"data/openclaw-state/extensions/a100-mail","requiresLocalToolProtocol":true}]}`)
	if err := os.WriteFile(filepath.Join(directory, "managed-agent-plugins.json"), content, 0600); err != nil {
		t.Fatal(err)
	}
}
