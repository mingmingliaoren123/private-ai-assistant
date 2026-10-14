package main

import (
	"archive/zip"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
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

func TestPublicStatusReadableWithRestrictiveUmask(t *testing.T) {
	state := t.TempDir()
	old := syscall.Umask(0077)
	defer syscall.Umask(old)
	tx := transaction{ID: "0123456789abcdef01234567", Phase: "accepted", Error: "private-error", BackupPath: "/private/backup"}
	if err := saveTransaction(state, &tx); err != nil {
		t.Fatal(err)
	}
	for name, want := range map[string]os.FileMode{"current.json": 0600, "public-status.json": 0644} {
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
	for _, want := range []string{"[WARN]", "transaction=0123456789abcdef01234567", "phase=failed", "error_code=UPGRADE_VALIDATION_FAILED"} {
		if !strings.Contains(log, want) {
			t.Fatalf("helper log %q does not include %q", log, want)
		}
	}
	if strings.Contains(log, "/secret/value") {
		t.Fatalf("helper log exposed private error detail: %q", log)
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
