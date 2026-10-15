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

func TestVerifyPackageRejectsFactoryArchivePathEscape(t *testing.T) {
	root := t.TempDir()
	packagePath := makeSignedFactoryResetPackage(t, root, "../outside")
	if _, err := verifyPackage(packagePath, root, ""); err == nil {
		t.Fatal("verifyPackage() accepted a factory runtime path escape")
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
