package main

import (
	"archive/tar"
	"archive/zip"
	"bytes"
	"compress/gzip"
	"crypto/ed25519"
	"crypto/rand"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"testing"
	"time"

	_ "modernc.org/sqlite"
)

// These tests use the actual Web binary and real Linux processes in a fresh
// directory. No installed service, Gateway, credential or user data is used.
func TestPreserveLifecycleWithRealWeb(t *testing.T) {
	previousStability, previousInterval := webStabilityCheckTimeout, webStabilityPollInterval
	webStabilityCheckTimeout, webStabilityPollInterval = 20*time.Millisecond, 5*time.Millisecond
	t.Cleanup(func() { webStabilityCheckTimeout, webStabilityPollInterval = previousStability, previousInterval })
	goCommand := filepath.Join(runtime.GOROOT(), "bin", "go")
	build := t.TempDir()
	web := filepath.Join(build, "bin", "a100-web")
	if err := os.MkdirAll(filepath.Dir(web), 0700); err != nil {
		t.Fatal(err)
	}
	command := exec.Command(goCommand, "build", "-o", web, "../..")
	if output, err := command.CombinedOutput(); err != nil {
		t.Fatalf("build Web: %v\n%s", err, output)
	}
	helper := filepath.Join(build, "a100-upgrade-helper")
	command = exec.Command(goCommand, "build", "-o", helper, ".")
	if output, err := command.CombinedOutput(); err != nil {
		t.Fatalf("build Helper: %v\n%s", err, output)
	}

	for _, scenario := range []string{"success", "background-success", "validation-failure", "restart-failure", "partial-restart-failure", "post-stop-backup-failure", "recovery-retry"} {
		t.Run(scenario, func(t *testing.T) {
			root := t.TempDir()
			state := filepath.Join(root, ".upgrade", "state")
			live := filepath.Join(root, "bin", "a100-web")
			for _, directory := range []string{state, filepath.Dir(live), filepath.Join(root, "scripts"), filepath.Join(root, "data")} {
				if err := os.MkdirAll(directory, 0700); err != nil {
					t.Fatal(err)
				}
			}
			raw, err := os.ReadFile(web)
			if err != nil {
				t.Fatal(err)
			}
			// ELF permits trailing bytes. Give the old version a distinct digest
			// so file replacement and exact rollback can both be proven.
			oldBytes := append(append([]byte{}, raw...), []byte("\nold-baseline\n")...)
			if err := os.WriteFile(live, oldBytes, 0755); err != nil {
				t.Fatal(err)
			}
			oldDigest, err := fileSHA256(live)
			if err != nil {
				t.Fatal(err)
			}
			identity, _ := json.Marshal(installation{InstallationID: "fixture", CustomerProfile: "anfu", Architecture: normalizedArch(runtime.GOARCH)})
			if err := os.WriteFile(filepath.Join(state, "installation.json"), identity, 0600); err != nil {
				t.Fatal(err)
			}
			// A preserve upgrade on a freshly installed Deb uses the Deb release
			// record as its current application-version baseline. Keep the
			// lifecycle fixture equivalent to that installed state.
			if err := os.WriteFile(filepath.Join(state, "deb-release.json"), []byte(`{"debVersion":"1.0.0"}`), 0600); err != nil {
				t.Fatal(err)
			}

			databasePath := filepath.Join(root, "data", "sta100.db")
			db, err := sql.Open("sqlite", databasePath)
			if err != nil {
				t.Fatal(err)
			}
			for _, table := range []string{"settings", "mail_accounts", "mail_rag_items"} {
				if _, err := db.Exec("CREATE TABLE " + table + " (id TEXT)"); err != nil {
					t.Fatal(err)
				}
			}
			if err := db.Close(); err != nil {
				t.Fatal(err)
			}
			userStatePath := filepath.Join(root, "data", "user-config.json")
			userState := []byte(`{"channel":"wecom","account":"preserved","workspace":"workspace"}`)
			if err := os.WriteFile(userStatePath, userState, 0600); err != nil {
				t.Fatal(err)
			}
			// Memory configuration, source files, index and job belong to persistent data.
			memoryFiles := map[string]string{
				"data/openclaw-state/openclaw.json":              `{"agents":{"defaults":{"memorySearch":{"enabled":true,"provider":"none","store":{"path":"memory/main.sqlite"}}}}}`,
				"data/openclaw-state/a100-memory-success.json":   `{"id":"success-fixture","phase":"completed"}`,
				"data/openclaw-state/a100-web-search-configured": "1\n",
				"data/openclaw-state/a100-memory-job.json":       `{"id":"memory-fixture","phase":"completed"}`,
				"data/openclaw-state/memory/main.sqlite":         "memory-index-fixture",
				"data/openclaw-home/workspace/MEMORY.md":         "User prefers concise replies.",
				"data/openclaw-home/workspace/memory/project.md": "Project memory survives preserve upgrades.",
			}
			for name, value := range memoryFiles {
				p := filepath.Join(root, name)
				if err := os.MkdirAll(filepath.Dir(p), 0700); err != nil {
					t.Fatal(err)
				}
				if err := os.WriteFile(p, []byte(value), 0600); err != nil {
					t.Fatal(err)
				}
			}
			// Every side-effect path points into this fixture.
			for name, value := range map[string]string{
				"STA100_DB_PATH": databasePath, "OPENCLAW_BIN": filepath.Join(root, "openclaw", "bin", "openclaw"),
				"OPENCLAW_HOME": filepath.Join(root, "data", "openclaw-home"), "OPENCLAW_STATE_DIR": filepath.Join(root, "data", "openclaw-state"),
				"OPENCLAW_CONFIG_PATH": filepath.Join(root, "data", "openclaw-state", "openclaw.json"), "HOME": root,
			} {
				t.Setenv(name, value)
			}
			listener, err := net.Listen("tcp", "127.0.0.1:0")
			if err != nil {
				t.Fatal(err)
			}
			address := listener.Addr().String()
			_ = listener.Close()
			healthURL := "http://" + address + "/api/health"
			logFile, err := os.Create(filepath.Join(root, "web.log"))
			if err != nil {
				t.Fatal(err)
			}
			defer logFile.Close()
			old := exec.Command(live, "--upgrade-start", "-addr", address)
			old.Stdout, old.Stderr = logFile, logFile
			if err := old.Start(); err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _ = stopOwnedWeb(root); _ = old.Wait() })
			if err := waitHealthy(healthURL, 10*time.Second); err != nil {
				t.Fatal(err)
			}

			const transactionID = "0123456789abcdef01234567"
			incomingDir := filepath.Join(root, ".upgrade", "incoming")
			if err := os.MkdirAll(incomingDir, 0700); err != nil {
				t.Fatal(err)
			}
			launcher := filepath.Join(root, "scripts", "sta100.sh")
			launcherText := `#!/bin/sh
set -eu
root="$A100_RUNTIME_ROOT"
test "$A100_UPGRADE_HELPER_TRANSACTION" = 0123456789abcdef01234567
test "$STA100_OPEN_BROWSER" = 0
if [ -f "$root/fail-next-start" ]; then
  rm "$root/fail-next-start"
  exit 1
fi
nohup "$root/bin/a100-web" --upgrade-start -addr "$STA100_ADDR" >>"$root/web.log" 2>&1 </dev/null &
if [ -f "$root/fail-after-start" ]; then
  rm "$root/fail-after-start"
  sleep 1
  exit 1
fi
`
			if err := os.WriteFile(launcher, []byte(launcherText), 0755); err != nil {
				t.Fatal(err)
			}
			if scenario == "restart-failure" || scenario == "recovery-retry" {
				if err := os.WriteFile(filepath.Join(root, "fail-next-start"), nil, 0600); err != nil {
					t.Fatal(err)
				}
			}
			if scenario == "partial-restart-failure" || scenario == "recovery-retry" {
				if err := os.WriteFile(filepath.Join(root, "fail-after-start"), nil, 0600); err != nil {
					t.Fatal(err)
				}
			}
			if scenario == "post-stop-backup-failure" {
				// A file where a backup directory is needed forces an error
				// after SIGTERM, before moving any program files.
				backup := filepath.Join(root, ".upgrade", transactionID, "backup")
				if err := os.MkdirAll(filepath.Dir(backup), 0700); err != nil {
					t.Fatal(err)
				}
				if err := os.WriteFile(backup, nil, 0600); err != nil {
					t.Fatal(err)
				}
			}
			candidate := web
			if scenario == "validation-failure" {
				// Valid ELF and checksum, executable intentionally damaged:
				// kernel rejects it during the actual candidate preflight.
				candidate = filepath.Join(build, "invalid-web")
				if err := os.WriteFile(candidate, raw[:64], 0755); err != nil {
					t.Fatal(err)
				}
			}
			_, _, packagePath := makeSignedPackage(t, root, false, candidate)
			managedPackagePath := filepath.Join(incomingDir, transactionID+".zip")
			if err := os.Rename(packagePath, managedPackagePath); err != nil {
				t.Fatal(err)
			}
			packagePath = managedPackagePath
			if scenario == "background-success" {
				// Exercise actual detached admission/worker handshake under the
				// restrictive umask commonly inherited from PolicyKit.
				args := []string{"-c", `umask 077; exec "$@"`, "sh", helper, "install", "--background", "--package", packagePath, "--root", root, "--state-dir", state, "--web-pid", fmt.Sprint(old.Process.Pid), "--launcher", launcher, "--transaction-id", transactionID}
				output, launchErr := exec.Command("sh", args...).CombinedOutput()
				if launchErr != nil {
					t.Fatalf("admission: %v\n%s", launchErr, output)
				}
				until := time.Now().Add(20 * time.Second)
				for time.Now().Before(until) {
					tx, readErr := readTransaction(state)
					if readErr == nil && terminal(tx.Phase) {
						break
					}
					time.Sleep(100 * time.Millisecond)
				}
			} else {
				err = installPreserve(packagePath, root, state, "", old.Process.Pid, launcher, "http://127.0.0.1:1/wrong", transactionID)
			}
			if (scenario == "validation-failure" || scenario == "post-stop-backup-failure") && err == nil {
				t.Fatal("injected failure was not reported")
			}
			if scenario == "success" && err != nil {
				t.Fatal(err)
			}
			if scenario == "recovery-retry" {
				interrupted, readErr := readTransaction(state)
				if err == nil || readErr != nil || interrupted.Phase != "failed" || interrupted.ErrorCode != "UPGRADE_ROLLBACK_FAILED" {
					t.Fatalf("expected incomplete rollback: %+v, install=%v, read=%v", interrupted, err, readErr)
				}
				if err := recover(root, state, launcher); err != nil {
					t.Fatalf("retry recovery: %v", err)
				}
			}
			current, stateErr := readTransaction(state)
			if stateErr != nil {
				t.Fatal(stateErr)
			}
			wantPhase := map[string]string{"success": "committed", "background-success": "committed", "validation-failure": "failed", "restart-failure": "rolled_back", "partial-restart-failure": "rolled_back", "post-stop-backup-failure": "failed", "recovery-retry": "rolled_back"}[scenario]
			if current.Phase != wantPhase {
				t.Fatalf("transaction: %+v, error: %v", current, err)
			}
			if err := waitHealthy(healthURL, 5*time.Second); err != nil {
				logs, _ := os.ReadFile(filepath.Join(root, "web.log"))
				t.Fatalf("Web was not restored: %v\n%s", err, logs)
			}
			if current.HealthURL != healthURL || current.WebAddress != address {
				t.Fatalf("listener was not preserved: %+v", current)
			}
			sequence, err := installedReleaseSequence(state)
			if err != nil {
				t.Fatal(err)
			}
			wantSequence := int64(0)
			if wantPhase == "committed" {
				wantSequence = 2
			}
			if sequence != wantSequence {
				t.Fatalf("sequence=%d, want %d", sequence, wantSequence)
			}
			if wantPhase != "committed" {
				digest, err := fileSHA256(live)
				if err != nil || digest != oldDigest {
					t.Fatalf("old program changed: %s, %v", digest, err)
				}
			} else {
				digest, err := fileSHA256(live)
				if err != nil || digest != sha256Text(raw) {
					t.Fatalf("new binary did not replace old: %s, %v", digest, err)
				}
				if _, err := os.Stat(current.BackupPath); !errors.Is(err, os.ErrNotExist) {
					t.Fatalf("successful upgrade retained rollback binary: %v", err)
				}
				if _, err := os.Stat(packagePath); !errors.Is(err, os.ErrNotExist) {
					t.Fatalf("successful upgrade retained imported package: %v", err)
				}
				if _, err := os.Stat(filepath.Join(root, ".upgrade", transactionID)); !errors.Is(err, os.ErrNotExist) {
					t.Fatalf("successful upgrade retained transaction artifacts: %v", err)
				}
			}
			if wantPhase == "rolled_back" {
				for _, path := range []string{packagePath, filepath.Join(root, ".upgrade", transactionID)} {
					if _, err := os.Stat(path); !errors.Is(err, os.ErrNotExist) {
						t.Fatalf("rolled-back upgrade retained temporary artifact %s: %v", path, err)
					}
				}
			}
			preserved, err := os.ReadFile(userStatePath)
			if err != nil || string(preserved) != string(userState) {
				t.Fatal("user configuration changed")
			}
			for name, want := range memoryFiles {
				got, err := os.ReadFile(filepath.Join(root, name))
				if err != nil || string(got) != want {
					t.Fatalf("memory data changed during %s: %s, %v", scenario, name, err)
				}
			}
			if info, err := os.Stat(filepath.Join(state, "public-status.json")); err != nil || info.Mode().Perm() != 0644 {
				t.Fatalf("public progress unreadable: %v, %v", info, err)
			}
			response, err := http.Get(healthURL)
			if err != nil {
				t.Fatal(err)
			}
			_ = response.Body.Close()
			t.Logf("%s: phase=%s, sequence=%d, original listener available", scenario, current.Phase, sequence)
		})
	}

	t.Run("validation-layout-and-exit", func(t *testing.T) {
		if err := runValidation(web); err != nil {
			t.Fatal(err)
		}
		invalid := filepath.Join(build, "stage", "a100-web")
		if err := os.MkdirAll(filepath.Dir(invalid), 0700); err != nil {
			t.Fatal(err)
		}
		raw, _ := os.ReadFile(web)
		if err := os.WriteFile(invalid, raw, 0755); err != nil {
			t.Fatal(err)
		}
		if err := runValidation(invalid); err == nil {
			t.Fatal("invalid candidate layout returned exit 0")
		}
	})
}

func TestFactoryResetLifecycleWithRealWeb(t *testing.T) {
	previousStability, previousInterval := webStabilityCheckTimeout, webStabilityPollInterval
	webStabilityCheckTimeout, webStabilityPollInterval = 20*time.Millisecond, 5*time.Millisecond
	t.Cleanup(func() { webStabilityCheckTimeout, webStabilityPollInterval = previousStability, previousInterval })
	goCommand := filepath.Join(runtime.GOROOT(), "bin", "go")
	build := t.TempDir()
	web := filepath.Join(build, "bin", "a100-web")
	if err := os.MkdirAll(filepath.Dir(web), 0700); err != nil {
		t.Fatal(err)
	}
	command := exec.Command(goCommand, "build", "-o", web, "../..")
	if output, err := command.CombinedOutput(); err != nil {
		t.Fatalf("build Web: %v\n%s", err, output)
	}

	root := t.TempDir()
	state := filepath.Join(root, ".upgrade", "state")
	for _, directory := range append([]string{state, filepath.Join(root, "data")}, factoryRuntimeComponents...) {
		path := directory
		if !filepath.IsAbs(path) {
			path = filepath.Join(root, path)
		}
		if err := os.MkdirAll(path, 0755); err != nil {
			t.Fatal(err)
		}
	}
	live := filepath.Join(root, "bin", "a100-web")
	raw, err := os.ReadFile(web)
	if err != nil {
		t.Fatal(err)
	}
	oldBytes := append(append([]byte{}, raw...), []byte("\nold-factory-baseline\n")...)
	if err := os.WriteFile(live, oldBytes, 0755); err != nil {
		t.Fatal(err)
	}
	for _, component := range factoryRuntimeComponents {
		if component == "bin" {
			continue
		}
		if err := os.WriteFile(filepath.Join(root, component, "old-marker"), []byte(component), 0644); err != nil {
			t.Fatal(err)
		}
	}
	oldData := filepath.Join(root, "data", "user-config.json")
	if err := os.WriteFile(oldData, []byte(`{"channel":"wecom","account":"must-reset"}`), 0600); err != nil {
		t.Fatal(err)
	}

	databasePath := filepath.Join(root, "data", "sta100.db")
	db, err := sql.Open("sqlite", databasePath)
	if err != nil {
		t.Fatal(err)
	}
	for _, table := range []string{"settings", "mail_accounts", "mail_rag_items"} {
		if _, err := db.Exec("CREATE TABLE " + table + " (id TEXT)"); err != nil {
			t.Fatal(err)
		}
	}
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
	identity, _ := json.Marshal(installation{InstallationID: "factory-fixture", CustomerProfile: "anfu", Architecture: normalizedArch(runtime.GOARCH)})
	if err := os.WriteFile(filepath.Join(state, "installation.json"), identity, 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(state, "deb-release.json"), []byte(`{"debVersion":"1.0.0"}`), 0600); err != nil {
		t.Fatal(err)
	}

	for name, value := range map[string]string{
		"STA100_DB_PATH": databasePath, "OPENCLAW_BIN": filepath.Join(root, "openclaw", "bin", "openclaw"),
		"OPENCLAW_HOME": filepath.Join(root, "data", "openclaw-home"), "OPENCLAW_STATE_DIR": filepath.Join(root, "data", "openclaw-state"),
		"OPENCLAW_CONFIG_PATH": filepath.Join(root, "data", "openclaw-state", "openclaw.json"), "HOME": root,
	} {
		t.Setenv(name, value)
	}
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	address := listener.Addr().String()
	_ = listener.Close()
	healthURL := "http://" + address + "/api/health"
	logFile, err := os.Create(filepath.Join(root, "web.log"))
	if err != nil {
		t.Fatal(err)
	}
	defer logFile.Close()
	old := exec.Command(live, "--upgrade-start", "-addr", address)
	old.Stdout, old.Stderr = logFile, logFile
	if err := old.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = stopOwnedWeb(root); _ = old.Wait() })
	if err := waitHealthy(healthURL, 10*time.Second); err != nil {
		t.Fatal(err)
	}

	const transactionID = "0123456789abcdef01234567"
	launcher := filepath.Join(root, "stable-launcher")
	launcherText := `#!/bin/sh
set -eu
printf '%s\n' "$1" >> "$A100_RUNTIME_ROOT/gateway.commands"
case "$1" in
  upgrade-preflight-gateway|upgrade-preflight-factory-reset-gateway|upgrade-stop-gateway|upgrade-start-gateway) exit 0 ;;
  start)
    args="--upgrade-start"
    if [ "${A100_UPGRADE_FACTORY_RESET_START:-0}" = 1 ]; then args="$args --factory-reset-start"; fi
    nohup "$A100_RUNTIME_ROOT/bin/a100-web" $args -addr "$STA100_ADDR" >>"$A100_RUNTIME_ROOT/web.log" 2>&1 </dev/null &
    exit 0
    ;;
  *) exit 2 ;;
esac
`
	if err := os.WriteFile(launcher, []byte(launcherText), 0755); err != nil {
		t.Fatal(err)
	}
	incoming := filepath.Join(root, ".upgrade", "incoming")
	if err := os.MkdirAll(incoming, 0700); err != nil {
		t.Fatal(err)
	}
	packagePath := makeFactoryLifecyclePackage(t, root, web, launcherText)
	managedPackage := filepath.Join(incoming, transactionID+".zip")
	if err := os.Rename(packagePath, managedPackage); err != nil {
		t.Fatal(err)
	}

	if err := installFactoryReset(managedPackage, root, state, "", old.Process.Pid, launcher, healthURL, transactionID); err != nil {
		logs, _ := os.ReadFile(filepath.Join(root, "web.log"))
		t.Fatalf("factory-reset lifecycle: %v\n%s", err, logs)
	}
	tx, err := readTransaction(state)
	if err != nil || tx.Phase != "committed" || tx.Action != "factory-reset" {
		t.Fatalf("factory-reset transaction = %+v, err = %v", tx, err)
	}
	if _, err := os.Stat(oldData); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("factory-reset retained old application data: %v", err)
	}
	newDB, err := sql.Open("sqlite", databasePath)
	if err != nil {
		t.Fatal(err)
	}
	defer newDB.Close()
	for _, table := range []string{"settings", "mail_accounts", "mail_rag_items"} {
		var name string
		if err := newDB.QueryRow(`SELECT name FROM sqlite_master WHERE type='table' AND name=?`, table).Scan(&name); err != nil {
			t.Fatalf("factory-reset table %s: %v", table, err)
		}
	}
	commands, err := os.ReadFile(filepath.Join(root, "gateway.commands"))
	if err != nil || !bytes.HasPrefix(commands, []byte("upgrade-preflight-factory-reset-gateway\nupgrade-stop-gateway\nupgrade-start-gateway\nstart\n")) {
		t.Fatalf("factory-reset command sequence = %q, err = %v", commands, err)
	}
	for _, path := range []string{managedPackage, filepath.Join(root, ".upgrade", transactionID)} {
		if _, err := os.Stat(path); !errors.Is(err, os.ErrNotExist) {
			t.Fatalf("committed factory-reset retained %s: %v", path, err)
		}
	}
	if err := waitHealthy(healthURL, 5*time.Second); err != nil {
		t.Fatalf("factory-reset Web is unhealthy: %v", err)
	}
}

func makeFactoryLifecyclePackage(t *testing.T, root, web, launcherText string) string {
	t.Helper()
	public, private, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	keys, err := json.Marshal(trustedKeyFile{Keys: []trustedKey{{ID: "test-key", PublicKey: base64.StdEncoding.EncodeToString(public)}}})
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "runtime", "upgrade-trusted-keys.json"), keys, 0600); err != nil {
		t.Fatal(err)
	}
	webBytes, err := os.ReadFile(web)
	if err != nil {
		t.Fatal(err)
	}
	files := map[string][]byte{
		"bin/a100-web":                       webBytes,
		"openclaw/bin/openclaw":              []byte("#!/bin/sh\nexit 0\n"),
		"scripts/sta100.sh":                  []byte(launcherText),
		"runtime/upgrade-trusted-keys.json":  keys,
		"runtime/managed-agent-plugins.json": []byte(`{"formatVersion":1,"plugins":[]}`),
	}
	var archiveData bytes.Buffer
	gzipWriter := gzip.NewWriter(&archiveData)
	tarWriter := tar.NewWriter(gzipWriter)
	for _, component := range factoryRuntimeComponents {
		if err := tarWriter.WriteHeader(&tar.Header{Name: component, Mode: 0755, Typeflag: tar.TypeDir}); err != nil {
			t.Fatal(err)
		}
	}
	var expanded int64
	for name, data := range files {
		mode := int64(0644)
		if name == "bin/a100-web" || name == "openclaw/bin/openclaw" || name == "scripts/sta100.sh" {
			mode = 0755
		}
		if err := tarWriter.WriteHeader(&tar.Header{Name: name, Mode: mode, Size: int64(len(data)), Typeflag: tar.TypeReg}); err != nil {
			t.Fatal(err)
		}
		if _, err := tarWriter.Write(data); err != nil {
			t.Fatal(err)
		}
		expanded += int64(len(data))
	}
	if err := tarWriter.Close(); err != nil {
		t.Fatal(err)
	}
	if err := gzipWriter.Close(); err != nil {
		t.Fatal(err)
	}
	payloadData := archiveData.Bytes()
	p := payload{Path: "payload/factory-runtime.tar.gz", SHA256: sha256Text(payloadData), Size: int64(len(payloadData))}
	checksums := []byte(p.SHA256 + "  " + p.Path + "\n")
	m := manifest{PackageType: "a100-offline-upgrade", FormatVersion: 1, AppVersion: "1.0.0", ReleaseSequence: 1, Architecture: normalizedArch(runtime.GOARCH), CustomerProfile: "anfu", MinimumUpgradeEngine: 4, LocalToolProtocol: 2, SigningKeyID: "test-key", ChecksumsSHA256: sha256Text(checksums), Payloads: []payload{p}, FactoryReset: &factoryResetSpec{RuntimeArchive: p.Path, ExpandedBytes: expanded + 1024, DataReset: true}}
	m.OpenClawPolicy.Action, m.OpenClawPolicy.PreserveState = "factory-reset", false
	m.StateMigrations.PlanID = "factory-reset-v1"
	m.Database.FromSchemas, m.Database.TargetSchema = []int{}, 1
	manifestBytes, err := json.Marshal(m)
	if err != nil {
		t.Fatal(err)
	}
	packagePath := filepath.Join(root, "factory-lifecycle.zip")
	file, err := os.Create(packagePath)
	if err != nil {
		t.Fatal(err)
	}
	writer := zip.NewWriter(file)
	for name, content := range map[string][]byte{
		"manifest.json": manifestBytes, "manifest.sig": []byte(base64.StdEncoding.EncodeToString(ed25519.Sign(private, manifestBytes)) + "\n"),
		"checksums.sha256": checksums, p.Path: payloadData,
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

func TestAdmissionWithRealWebReportsMissingInstallation(t *testing.T) {
	// A copied Go test binary is sufficient to validate /proc ownership. Use
	// a test subprocess rather than signalling any process outside the fixture.
	if os.Getenv("A100_ADMISSION_FIXTURE") == "1" {
		time.Sleep(20 * time.Second)
		return
	}
	root := t.TempDir()
	live := filepath.Join(root, "bin", "a100-web")
	if err := os.MkdirAll(filepath.Dir(live), 0700); err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile(os.Args[0])
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(live, raw, 0755); err != nil {
		t.Fatal(err)
	}
	command := exec.Command(live, "-test.run=^TestAdmissionWithRealWebReportsMissingInstallation$")
	command.Env = append(os.Environ(), "A100_ADMISSION_FIXTURE=1")
	if err := command.Start(); err != nil {
		t.Fatal(err)
	}
	defer func() { _ = command.Process.Kill(); _ = command.Wait() }()
	err = launchBackgroundInstall("unused", root, "", "", command.Process.Pid, "", "", "0123456789abcdef01234567")
	var failure *startFailure
	if !errors.As(err, &failure) || failure.Stage != "installation" || failure.Code != "UPGRADE_INSTALLATION_INVALID" {
		t.Fatalf("%v, %#v", err, failure)
	}
}
