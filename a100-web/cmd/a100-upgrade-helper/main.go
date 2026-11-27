// a100-upgrade-helper performs the filesystem part of an offline A100 update.
// It intentionally has no dependency on a100-web so the running web process
// never replaces its own executable.
package main

import (
	"archive/tar"
	"archive/zip"
	"compress/gzip"
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/user"
	"path"
	"path/filepath"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"syscall"
	"time"
)

const (
	engineVersion         = 4
	webStopTimeout        = 30 * time.Second
	webStartTimeout       = 45 * time.Second
	webHealthCheckTimeout = 30 * time.Second
)

// Kept as a variable so lifecycle tests can reduce the observation interval
// without weakening the production acceptance window.
var (
	webStabilityCheckTimeout   = 15 * time.Second
	webStabilityPollInterval   = time.Second
	errCustomerProfileMismatch = errors.New("package customer profile does not match installation identity")
)

const customerProfileMismatchMessage = "升级包与当前应用所属厂家不一致，请选择同一厂家的升级包。当前程序和配置未更改。"

type manifest struct {
	PackageType          string `json:"packageType"`
	FormatVersion        int    `json:"formatVersion"`
	AppVersion           string `json:"appVersion"`
	ReleaseSequence      int64  `json:"releaseSequence"`
	Architecture         string `json:"architecture"`
	CustomerProfile      string `json:"customerProfile"`
	MinimumUpgradeEngine int    `json:"minimumUpgradeEngine"`
	LocalToolProtocol    int    `json:"localToolProtocol"`
	SigningKeyID         string `json:"signingKeyId"`
	ChecksumsSHA256      string `json:"checksumsSha256"`
	OpenClawPolicy       struct {
		Action        string `json:"action"`
		PreserveState bool   `json:"preserveState"`
	} `json:"openclawPolicy"`
	StateMigrations struct {
		PlanID string `json:"planId"`
	} `json:"stateMigrations"`
	Database struct {
		FromSchemas  []int `json:"fromSchemas"`
		TargetSchema int   `json:"targetSchema"`
	} `json:"database"`
	Payloads            []payload            `json:"payloads"`
	ManagedAgentPlugins []managedAgentPlugin `json:"managedAgentPlugins,omitempty"`
	FactoryReset        *factoryResetSpec    `json:"factoryReset,omitempty"`
}

type factoryResetSpec struct {
	RuntimeArchive string `json:"runtimeArchive"`
	ExpandedBytes  int64  `json:"expandedBytes"`
	DataReset      bool   `json:"dataReset"`
}

type payload struct {
	Path   string `json:"path"`
	SHA256 string `json:"sha256"`
	Size   int64  `json:"size"`
}

// managedAgentPlugin is deliberately a narrow allow-list entry. The helper
// never accepts arbitrary plugin paths from a signed package.
type managedAgentPlugin struct {
	ID            string `json:"id"`
	Version       string `json:"version"`
	PayloadPrefix string `json:"payloadPrefix"`
}

type managedAgentPluginRegistry struct {
	FormatVersion int `json:"formatVersion"`
	Plugins       []struct {
		ID                        string `json:"id"`
		SourceDir                 string `json:"sourceDir"`
		RuntimeDir                string `json:"runtimeDir"`
		RequiresLocalToolProtocol bool   `json:"requiresLocalToolProtocol"`
	} `json:"plugins"`
}

type managedPluginTransaction struct {
	ID            string `json:"id"`
	SourceLive    string `json:"sourceLive"`
	RuntimeLive   string `json:"runtimeLive"`
	SourceStage   string `json:"sourceStage"`
	RuntimeStage  string `json:"runtimeStage"`
	SourceBackup  string `json:"sourceBackup"`
	RuntimeBackup string `json:"runtimeBackup"`
}

type trustedKeyFile struct {
	Keys []trustedKey `json:"keys"`
}

type trustedKey struct {
	ID        string `json:"id"`
	PublicKey string `json:"publicKey"`
}

type installation struct {
	InstallationID  string `json:"installationId"`
	CustomerProfile string `json:"customerProfile"`
	Architecture    string `json:"architecture"`
}

type transaction struct {
	ID               string                     `json:"id"`
	PackageSHA256    string                     `json:"packageSha256"`
	PayloadSHA256    string                     `json:"payloadSha256,omitempty"`
	AppVersion       string                     `json:"appVersion"`
	ReleaseSequence  int64                      `json:"releaseSequence"`
	PreviousSequence int64                      `json:"previousSequence,omitempty"`
	PreviousRelease  *installedRelease          `json:"previousRelease,omitempty"`
	Action           string                     `json:"action"`
	Phase            string                     `json:"phase"`
	Progress         int                        `json:"progress"`
	Message          string                     `json:"message"`
	StartedAt        string                     `json:"startedAt"`
	UpdatedAt        string                     `json:"updatedAt"`
	CompletedAt      string                     `json:"completedAt,omitempty"`
	BackupPath       string                     `json:"backupPath,omitempty"`
	StagedPath       string                     `json:"stagedPath,omitempty"`
	Error            string                     `json:"error,omitempty"`
	ErrorCode        string                     `json:"errorCode,omitempty"`
	WebUser          string                     `json:"webUser,omitempty"`
	WebAddress       string                     `json:"webAddress,omitempty"`
	HealthURL        string                     `json:"healthUrl,omitempty"`
	SystemErrno      int                        `json:"systemErrno,omitempty"`
	CleanupWarning   bool                       `json:"cleanupWarning,omitempty"`
	ManagedPlugins   []managedPluginTransaction `json:"managedPlugins,omitempty"`
	Factory          *factoryTransaction        `json:"factory,omitempty"`
}

type factoryTransaction struct {
	StageRoot       string   `json:"stageRoot"`
	BackupRoot      string   `json:"backupRoot"`
	DataBackup      string   `json:"dataBackup"`
	MovedComponents []string `json:"movedComponents,omitempty"`
	DataMoved       bool     `json:"dataMoved,omitempty"`
}

// factoryRuntimeComponents is intentionally fixed in the Helper instead of
// being accepted from a package. A factory-reset package may refresh a whole
// supported runtime, but cannot write arbitrary files below the application
// root or touch the upgrade control plane.
var factoryRuntimeComponents = []string{
	"bin",
	"assets",
	"apps",
	"openclaw",
	"preinstalled-channel-plugins",
	"runtime",
	"scripts",
}

type installedRelease struct {
	AppVersion      string `json:"appVersion"`
	ReleaseSequence int64  `json:"releaseSequence"`
	PackageSHA256   string `json:"packageSha256"`
	PayloadSHA256   string `json:"payloadSha256"`
	BinarySHA256    string `json:"binarySha256"`
	InstalledAt     string `json:"installedAt"`
}

// debRelease is the immutable version baseline recorded by a full Deb install.
// Once a preserve upgrade succeeds, installedRelease becomes the newer source
// of truth. ReleaseSequence tracks preserve packages only: a factory reset may
// replace the runtime, but it must not consume or advance that sequence.
type debRelease struct {
	DebVersion string `json:"debVersion"`
}

type verification struct {
	Manifest      manifest `json:"manifest"`
	PackageSHA256 string   `json:"packageSha256"`
}

func main() {
	if len(os.Args) < 2 {
		fatalf("usage: a100-upgrade-helper <verify|install|status|recover> [options]")
	}
	switch os.Args[1] {
	case "verify":
		verifyCommand(os.Args[2:])
	case "install":
		installCommand(os.Args[2:])
	case "status":
		statusCommand(os.Args[2:])
	case "recover":
		recoverCommand(os.Args[2:])
	default:
		fatalf("unknown command %q", os.Args[1])
	}
}

func verifyCommand(args []string) {
	fs := flag.NewFlagSet("verify", flag.ExitOnError)
	pkg := fs.String("package", "", "offline upgrade package")
	root := fs.String("root", "", "A100 release root")
	keys := fs.String("trusted-keys", "", "trusted Ed25519 key file")
	state := fs.String("state-dir", "", "installation state directory for customer compatibility check")
	fs.Parse(args)
	v, err := verifyPackageForInstallation(*pkg, *root, *keys, *state)
	if err != nil {
		fatalf("verify offline upgrade: %v", err)
	}
	writeJSON(v)
}

// Packaging can still verify a signed archive without an installed device.
// Import verification additionally checks the authoritative installation
// identity, after the signature and payloads have been verified.
func verifyPackageForInstallation(packagePath, root, keyFile, stateDir string) (verification, error) {
	v, err := verifyPackage(packagePath, root, keyFile)
	if err != nil || stateDir == "" {
		return v, err
	}
	identity, err := loadInstallationIdentity(stateDir)
	if err != nil {
		return verification{}, err
	}
	if err := requireMatchingCustomerProfile(identity, v.Manifest); err != nil {
		return verification{}, err
	}
	return v, nil
}

func installCommand(args []string) {
	fs := flag.NewFlagSet("install", flag.ExitOnError)
	pkg := fs.String("package", "", "offline upgrade package")
	root := fs.String("root", "", "A100 release root")
	state := fs.String("state-dir", "", "persistent upgrade state directory")
	keys := fs.String("trusted-keys", "", "trusted Ed25519 key file")
	webPID := fs.Int("web-pid", 0, "currently running a100-web PID")
	launcher := fs.String("launcher", "", "stable launcher command")
	healthURL := fs.String("health-url", "http://127.0.0.1:18080/api/health", "web health endpoint")
	transactionID := fs.String("transaction-id", "", "Web-generated transaction identifier")
	background := fs.Bool("background", false, "authorize and launch the install worker")
	fs.Parse(args)
	if *background {
		if err := launchBackgroundInstall(*pkg, *root, *state, *keys, *webPID, *launcher, *healthURL, *transactionID); err != nil {
			var failure *startFailure
			if errors.As(err, &failure) {
				writeJSON(failure)
			}
			fatalf("start offline upgrade: %v", err)
		}
		return
	}
	if err := installPackage(*pkg, *root, *state, *keys, *webPID, *launcher, *healthURL, *transactionID); err != nil {
		fatalf("install offline upgrade: %v", err)
	}
}

// installPackage chooses a transaction implementation from the declared
// action only. The declaration is not trusted here: each implementation
// repeats full signature and archive verification before it changes a file.
func installPackage(packagePath, root, stateDir, keyFile string, webPID int, launcher, healthURL, transactionID string) error {
	action, err := declaredPackageAction(packagePath)
	if err == nil && action == "factory-reset" {
		return installFactoryReset(packagePath, root, stateDir, keyFile, webPID, launcher, healthURL, transactionID)
	}
	return installPreserve(packagePath, root, stateDir, keyFile, webPID, launcher, healthURL, transactionID)
}

func declaredPackageAction(packagePath string) (string, error) {
	archive, err := os.Open(packagePath)
	if err != nil {
		return "", err
	}
	defer archive.Close()
	info, err := archive.Stat()
	if err != nil {
		return "", err
	}
	reader, err := zip.NewReader(archive, info.Size())
	if err != nil {
		return "", err
	}
	for _, file := range reader.File {
		if file.Name != "manifest.json" {
			continue
		}
		raw, err := readZip(file, 1<<20)
		if err != nil {
			return "", err
		}
		var value struct {
			OpenClawPolicy struct {
				Action string `json:"action"`
			} `json:"openclawPolicy"`
		}
		if err := json.Unmarshal(raw, &value); err != nil {
			return "", err
		}
		return value.OpenClawPolicy.Action, nil
	}
	return "", errors.New("manifest.json is missing")
}

// launchBackgroundInstall is the short-lived, administrator-authorized entry
// point. It records an accepted transaction before it returns to the Web
// process, so a successful HTTP response can never mean only that sudo was
// spawned. The worker then performs the long-running filesystem transaction.
type startFailure struct {
	Code  string `json:"errorCode"`
	Stage string `json:"stage"`
	Errno int    `json:"errno,omitempty"`
	cause error
}

func (e *startFailure) Error() string { return e.cause.Error() }
func (e *startFailure) Unwrap() error { return e.cause }

func launchBackgroundInstall(packagePath, root, stateDir, keyFile string, webPID int, launcher, healthURL, transactionID string) (err error) {
	stage := "state"
	defer func() {
		if err == nil {
			return
		}
		code := map[string]string{"web_identity": "UPGRADE_WEB_IDENTITY_INVALID", "installation": "UPGRADE_INSTALLATION_INVALID", "package": "UPGRADE_PACKAGE_UNAVAILABLE", "lock": "UPGRADE_TRANSACTION_CONFLICT", "transaction": "UPGRADE_TRANSACTION_CONFLICT", "worker": "UPGRADE_WORKER_START_FAILED"}[stage]
		if code == "" {
			code = "UPGRADE_STATE_WRITE_FAILED"
		}
		if errors.Is(err, os.ErrPermission) && (stage == "state" || stage == "lock" || stage == "accepted") {
			code = "UPGRADE_STATE_PERMISSION_DENIED"
		}
		var errno syscall.Errno
		_ = errors.As(err, &errno)
		failure := &startFailure{Code: code, Stage: stage, Errno: int(errno), cause: err}
		// No transaction is created when admission fails. Record its fixed
		// diagnostic in the same private log, when that directory is writable.
		if stateDir == filepath.Join(root, ".upgrade", "state") {
			appendTransactionLog(stateDir, &transaction{ID: transactionID, Phase: "start_rejected_" + stage, ErrorCode: code, SystemErrno: int(errno)})
		}
		err = failure
	}()
	root, stateDir, err = normalizePaths(root, stateDir)
	if err != nil {
		return err
	}
	if !validRequestedTransactionID(transactionID) {
		return errors.New("transaction identifier is required")
	}
	stage = "web_identity"
	if webPID < 2 {
		return errors.New("a verified running a100-web PID is required")
	}
	if strings.TrimSpace(launcher) == "" {
		launcher = filepath.Join(root, "scripts", "sta100.sh")
	}
	webUser, err := verifyOwnedWebProcess(webPID, root)
	if err != nil {
		return err
	}
	webAddress, err := readWebAddress(webPID)
	if err != nil {
		return err
	}
	stage = "installation"
	if err := requireInstallationIdentity(stateDir); err != nil {
		return err
	}
	stage = "package"
	if _, err := os.Stat(packagePath); err != nil {
		return fmt.Errorf("verified package is unavailable: %w", err)
	}
	stage = "state"
	if err := os.MkdirAll(stateDir, 0700); err != nil {
		return err
	}
	stage = "lock"
	lock, err := lockState(stateDir)
	if err != nil {
		return err
	}
	defer func() {
		if lock != nil {
			unlockState(lock)
		}
	}()
	stage = "transaction"
	if existing, readErr := readTransaction(stateDir); readErr == nil {
		if !terminal(existing.Phase) {
			return fmt.Errorf("an upgrade is already active (transaction %s, phase %s)", existing.ID, existing.Phase)
		}
	} else if !errors.Is(readErr, os.ErrNotExist) {
		return fmt.Errorf("read existing upgrade transaction: %w", readErr)
	}
	action, actionErr := declaredPackageAction(packagePath)
	if actionErr != nil || (action != "preserve" && action != "factory-reset") {
		action = "pending-verification"
	}
	t := transaction{ID: transactionID, Action: action, Phase: "accepted", Progress: 1, Message: "管理员授权已确认，正在启动升级任务", StartedAt: now(), WebUser: webUser, WebAddress: webAddress}
	stage = "accepted"
	if err := saveTransaction(stateDir, &t); err != nil {
		return fail(stateDir, &t, err)
	}
	// Release the admission lock before starting the worker. The worker may be
	// scheduled immediately and must not mistake this short handoff for a
	// second, conflicting upgrade.
	unlockState(lock)
	lock = nil

	stage = "worker"
	executable, err := os.Executable()
	if err != nil {
		return fail(stateDir, &t, fmt.Errorf("resolve upgrade helper: %w", err))
	}
	arguments := []string{"install", "--package", packagePath, "--root", root, "--state-dir", stateDir, "--web-pid", fmt.Sprint(webPID), "--launcher", launcher, "--health-url", healthURL, "--transaction-id", transactionID}
	if keyFile != "" {
		arguments = append(arguments, "--trusted-keys", keyFile)
	}
	command := exec.Command(executable, arguments...)
	command.Stdin = nil
	command.Stdout = nil
	command.Stderr = nil
	command.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	if err := command.Start(); err != nil {
		return fail(stateDir, &t, fmt.Errorf("launch upgrade worker: %w", err))
	}
	if err := command.Process.Release(); err != nil {
		return fail(stateDir, &t, fmt.Errorf("release upgrade worker: %w", err))
	}
	return nil
}

func statusCommand(args []string) {
	fs := flag.NewFlagSet("status", flag.ExitOnError)
	state := fs.String("state-dir", "", "persistent upgrade state directory")
	fs.Parse(args)
	t, err := readTransaction(*state)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			writeJSON(map[string]any{"phase": "idle"})
			return
		}
		fatalf("read upgrade status: %v", err)
	}
	writeJSON(t)
}

func recoverCommand(args []string) {
	fs := flag.NewFlagSet("recover", flag.ExitOnError)
	root := fs.String("root", "", "A100 release root")
	state := fs.String("state-dir", "", "persistent upgrade state directory")
	launcher := fs.String("launcher", "", "stable launcher command")
	fs.Parse(args)
	if err := recover(*root, *state, *launcher); err != nil {
		fatalf("recover offline upgrade: %v", err)
	}
}

func installFactoryReset(packagePath, root, stateDir, keyFile string, webPID int, launcher, healthURL, requestedTransactionID string) (err error) {
	root, stateDir, err = normalizePaths(root, stateDir)
	if err != nil {
		return err
	}
	if requestedTransactionID != "" && !validRequestedTransactionID(requestedTransactionID) {
		return errors.New("transaction identifier is invalid")
	}
	failAccepted := func(cause error) error {
		if requestedTransactionID == "" {
			return cause
		}
		if existing, readErr := readTransaction(stateDir); readErr == nil && existing.ID == requestedTransactionID && existing.Phase == "accepted" {
			return fail(stateDir, &existing, cause)
		}
		return cause
	}
	if webPID < 2 {
		return failAccepted(errors.New("a verified running a100-web PID is required"))
	}
	if strings.TrimSpace(launcher) == "" {
		launcher = filepath.Join(root, "scripts", "sta100.sh")
	}
	webUser, err := verifyOwnedWebProcess(webPID, root)
	if err != nil {
		return failAccepted(err)
	}
	if err := requireInstallationIdentity(stateDir); err != nil {
		return failAccepted(err)
	}
	if err := os.MkdirAll(stateDir, 0700); err != nil {
		return failAccepted(err)
	}
	lock, err := lockState(stateDir)
	if err != nil {
		return err
	}
	defer unlockState(lock)
	var accepted transaction
	if existing, readErr := readTransaction(stateDir); readErr == nil && !terminal(existing.Phase) {
		if requestedTransactionID == "" || existing.ID != requestedTransactionID || existing.Phase != "accepted" {
			return fmt.Errorf("an upgrade is already active (transaction %s, phase %s)", existing.ID, existing.Phase)
		}
		accepted = existing
	}
	transactionID := requestedTransactionID
	if transactionID == "" {
		transactionID = newID()
	}
	t := accepted
	if t.ID == "" {
		t = transaction{ID: transactionID, StartedAt: now(), WebUser: webUser}
	}
	t.Action, t.WebUser = "factory-reset", webUser
	defer func() {
		if err == nil && t.Phase != "rolled_back" {
			return
		}
		cleanupTerminalFailureArtifacts(root, stateDir, packagePath, &t)
	}()
	if t.WebAddress, err = readWebAddress(webPID); err != nil {
		return failAccepted(err)
	}
	_, port, err := net.SplitHostPort(t.WebAddress)
	if err != nil {
		return failAccepted(err)
	}
	healthURL = "http://127.0.0.1:" + port + "/api/health"
	t.HealthURL = healthURL
	t.Phase, t.Progress, t.Message, t.Error, t.ErrorCode = "validating", 5, "管理员授权已确认，正在校验恢复出厂升级包", "", ""
	if err := saveTransaction(stateDir, &t); err != nil {
		return err
	}
	v, err := verifyPackage(packagePath, root, keyFile)
	if err != nil {
		return fail(stateDir, &t, err)
	}
	if v.Manifest.OpenClawPolicy.Action != "factory-reset" || v.Manifest.FactoryReset == nil {
		return fail(stateDir, &t, errors.New("package is not a factory-reset upgrade"))
	}
	identity, err := loadInstallationIdentity(stateDir)
	if err != nil {
		return fail(stateDir, &t, err)
	}
	if v.Manifest.Architecture != normalizedArch(runtime.GOARCH) || (identity.Architecture != "" && identity.Architecture != v.Manifest.Architecture) {
		return fail(stateDir, &t, errors.New("package architecture does not match this installation"))
	}
	if err := requireMatchingCustomerProfile(identity, v.Manifest); err != nil {
		return fail(stateDir, &t, err)
	}
	previousRelease, readErr := loadInstalledRelease(stateDir)
	if readErr != nil && !errors.Is(readErr, os.ErrNotExist) {
		return fail(stateDir, &t, readErr)
	}
	currentVersion, err := installedApplicationVersion(stateDir, previousRelease, readErr)
	if err != nil {
		return fail(stateDir, &t, err)
	}
	if err := requireFactoryResetVersion(v.Manifest.AppVersion, currentVersion); err != nil {
		return fail(stateDir, &t, err)
	}
	p := factoryRuntimePayload(v.Manifest)
	if err := reserveSpace(root, v.Manifest.FactoryReset.ExpandedBytes+p.Size+128<<20); err != nil {
		return fail(stateDir, &t, err)
	}
	t.PackageSHA256, t.PayloadSHA256, t.AppVersion, t.ReleaseSequence = v.PackageSHA256, p.SHA256, v.Manifest.AppVersion, v.Manifest.ReleaseSequence
	t.PreviousSequence = previousRelease.ReleaseSequence
	if readErr == nil {
		t.PreviousRelease = &previousRelease
	}
	stageBase := filepath.Join(root, ".upgrade", t.ID)
	t.Factory = &factoryTransaction{StageRoot: filepath.Join(stageBase, "stage"), BackupRoot: filepath.Join(stageBase, "backup"), DataBackup: filepath.Join(stageBase, "backup", "data")}
	t.StagedPath, t.BackupPath = t.Factory.StageRoot, t.Factory.BackupRoot
	t.Progress, t.Message = 10, "恢复出厂包校验通过，正在完成新运行时只读验收"
	if err := saveTransaction(stateDir, &t); err != nil {
		return err
	}
	if err := os.MkdirAll(t.Factory.StageRoot, 0700); err != nil {
		return fail(stateDir, &t, err)
	}
	if err := stageFactoryRuntime(packagePath, p, t.Factory.StageRoot, v.Manifest.FactoryReset.ExpandedBytes); err != nil {
		return fail(stateDir, &t, fmt.Errorf("stage factory-reset runtime: %w", err))
	}
	t.Phase, t.Progress, t.Message = "staged", 35, "新运行时已完成只读验收，正在等待服务排空"
	if err := saveTransaction(stateDir, &t); err != nil {
		return err
	}
	// Verify Gateway ownership before stopping Web. A legacy user-scoped
	// OpenClaw service can otherwise take the same port during replacement and
	// leave the browser waiting for a Web process that was intentionally stopped.
	t.Message = "正在检查 OpenClaw Gateway 服务所有权"
	if err := saveTransaction(stateDir, &t); err != nil {
		return err
	}
	// A factory reset is specifically intended to recover from a broken or
	// non-ready Gateway. It still verifies that no foreign process owns the
	// Gateway port, but must not require the current A100 Gateway to be ready.
	if err := controlGateway(root, stateDir, launcher, "upgrade-preflight-factory-reset-gateway", t.WebUser, t.ID); err != nil {
		return fail(stateDir, &t, fmt.Errorf("verify OpenClaw Gateway ownership before factory reset: %w", err))
	}
	t.Phase, t.Progress, t.Message = "quiescing", 45, "正在停止 A100 Web 和 OpenClaw Gateway，准备恢复出厂"
	if err := saveTransaction(stateDir, &t); err != nil {
		return err
	}
	if err := syscall.Kill(webPID, syscall.SIGTERM); err != nil {
		return fail(stateDir, &t, fmt.Errorf("stop running web: %w", err))
	}
	if err := waitProcessExit(webPID, webStopTimeout); err != nil {
		return fail(stateDir, &t, err)
	}
	gatewayStopped := false
	defer func() {
		if err == nil || t.Phase == "rolled_back" || t.ErrorCode == "UPGRADE_ROLLBACK_FAILED" || t.ErrorCode == "UPGRADE_GATEWAY_RESTORE_FAILED" {
			return
		}
		if recoveryErr := rollbackFactoryReset(root, stateDir, &t, launcher, err, gatewayStopped); recoveryErr != nil {
			err = fmt.Errorf("%w; recovery: %v", err, recoveryErr)
		}
	}()
	if err := controlGateway(root, stateDir, launcher, "upgrade-stop-gateway", t.WebUser, t.ID); err != nil {
		return fmt.Errorf("stop OpenClaw Gateway for factory reset: %w", err)
	}
	gatewayStopped = true
	t.Phase, t.Progress, t.Message = "replacing", 60, "正在替换 A100、OpenClaw 和受管插件，并清空应用数据"
	if err := saveTransaction(stateDir, &t); err != nil {
		return err
	}
	if err := activateFactoryRuntime(root, &t); err != nil {
		return err
	}
	t.Progress, t.Message = 65, "正在创建并校验恢复出厂后的数据目录"
	if err := saveTransaction(stateDir, &t); err != nil {
		return err
	}
	if err := resetFactoryData(root, t.WebUser); err != nil {
		return err
	}
	if err := verifyFactoryDataWritable(root, t.WebUser); err != nil {
		return fmt.Errorf("verify factory-reset data permissions: %w", err)
	}
	t.Phase, t.Progress, t.Message = "restarting", 70, "正在初始化恢复出厂后的 OpenClaw Gateway"
	if err := saveTransaction(stateDir, &t); err != nil {
		return err
	}
	if err := controlGateway(root, stateDir, launcher, "upgrade-start-gateway", t.WebUser, t.ID); err != nil {
		return err
	}
	t.Phase, t.Progress, t.Message = "restarting", 78, "正在启动恢复出厂后的 A100 Web 服务"
	if err := saveTransaction(stateDir, &t); err != nil {
		return err
	}
	if err := startFactoryResetWeb(launcher, t.ID, t.WebUser, stateDir, t.WebAddress); err != nil {
		return err
	}
	if err := waitHealthy(healthURL, webHealthCheckTimeout); err != nil {
		return err
	}
	t.Progress, t.Message = 85, "新版本服务已启动，正在确认运行稳定性"
	if err := saveTransaction(stateDir, &t); err != nil {
		return err
	}
	if err := waitForServiceStability(root, stateDir, healthURL, launcher, &t, true); err != nil {
		return err
	}
	if err := saveFactoryResetInstalledRelease(stateDir, &t, filepath.Join(root, "bin", "a100-web"), t.PreviousSequence); err != nil {
		return err
	}
	t.Phase, t.Progress, t.Message, t.CompletedAt = "committed", 100, "恢复出厂升级完成，新版本服务运行正常", now()
	if err := saveTransaction(stateDir, &t); err != nil {
		t.Phase = "restarting"
		return err
	}
	if err := cleanupCommittedArtifacts(root, packagePath, &t); err != nil {
		t.CleanupWarning = true
		_ = saveTransaction(stateDir, &t)
		appendTransactionLog(stateDir, &transaction{ID: t.ID, Phase: "cleanup_warning", ErrorCode: "UPGRADE_CLEANUP_FAILED"})
	}
	return nil
}

func activateFactoryRuntime(root string, t *transaction) error {
	if t.Factory == nil {
		return errors.New("factory-reset transaction data is missing")
	}
	if err := os.MkdirAll(t.Factory.BackupRoot, 0700); err != nil {
		return err
	}
	for _, component := range factoryRuntimeComponents {
		live := filepath.Join(root, component)
		backup := filepath.Join(t.Factory.BackupRoot, component)
		staged := filepath.Join(t.Factory.StageRoot, component)
		info, err := os.Lstat(live)
		if err != nil || !info.IsDir() || info.Mode()&os.ModeSymlink != 0 {
			return fmt.Errorf("current managed runtime directory %q is unavailable or unsafe", component)
		}
		if err := os.Rename(live, backup); err != nil {
			return fmt.Errorf("backup managed runtime directory %q: %w", component, err)
		}
		t.Factory.MovedComponents = append(t.Factory.MovedComponents, component)
		if err := saveTransaction(filepath.Join(root, ".upgrade", "state"), t); err != nil {
			return err
		}
		if err := os.Rename(staged, live); err != nil {
			return fmt.Errorf("activate managed runtime directory %q: %w", component, err)
		}
		if err := syncDir(root); err != nil {
			return err
		}
	}
	data := filepath.Join(root, "data")
	info, err := os.Lstat(data)
	if err != nil || !info.IsDir() || info.Mode()&os.ModeSymlink != 0 {
		return errors.New("current application data directory is unavailable or unsafe")
	}
	if err := os.Rename(data, t.Factory.DataBackup); err != nil {
		return fmt.Errorf("backup application data: %w", err)
	}
	t.Factory.DataMoved = true
	return saveTransaction(filepath.Join(root, ".upgrade", "state"), t)
}

var factoryWritableDirectories = []string{
	"data",
	"data/openclaw-home",
	"data/openclaw-state",
	"data/cache",
	"data/openclaw-compile-cache",
	".run",
}

func resetFactoryData(root, webUser string) error {
	if err := os.RemoveAll(filepath.Join(root, ".run")); err != nil {
		return err
	}
	for _, name := range factoryWritableDirectories {
		path := filepath.Join(root, filepath.FromSlash(name))
		if err := os.MkdirAll(path, 0755); err != nil {
			return fmt.Errorf("create factory-reset runtime directory %q: %w", name, err)
		}
		if err := chownToWebUser(path, webUser); err != nil {
			return fmt.Errorf("set factory-reset runtime directory owner %q: %w", name, err)
		}
	}
	return syncDir(root)
}

func verifyFactoryDataWritable(root, webUser string) error {
	account, err := user.Lookup(webUser)
	if err != nil {
		return fmt.Errorf("resolve Web user %q: %w", webUser, err)
	}
	var uid int
	if _, err := fmt.Sscan(account.Uid, &uid); err != nil {
		return fmt.Errorf("resolve Web user ID %q: %w", webUser, err)
	}
	for _, name := range factoryWritableDirectories {
		path := filepath.Join(root, filepath.FromSlash(name))
		info, err := os.Lstat(path)
		if err != nil || !info.IsDir() || info.Mode()&os.ModeSymlink != 0 {
			return fmt.Errorf("runtime directory %q is unavailable or unsafe", name)
		}
		if os.Geteuid() == uid {
			probe, err := os.CreateTemp(path, ".a100-write-probe-")
			if err != nil {
				return fmt.Errorf("runtime directory %q is not writable by %s: %w", name, webUser, err)
			}
			probePath := probe.Name()
			if closeErr := probe.Close(); closeErr != nil {
				_ = os.Remove(probePath)
				return fmt.Errorf("verify runtime directory %q for %s: %w", name, webUser, closeErr)
			}
			if err := os.Remove(probePath); err != nil {
				return fmt.Errorf("clean runtime directory probe %q for %s: %w", name, webUser, err)
			}
			continue
		}
		if os.Geteuid() != 0 {
			return fmt.Errorf("cannot verify runtime directory %q as Web user %s without root", name, webUser)
		}
		command := exec.Command("runuser", "-u", webUser, "--", "test", "-w", path)
		if output, err := command.CombinedOutput(); err != nil {
			return fmt.Errorf("runtime directory %q is not writable by %s: %w: %s", name, webUser, err, strings.TrimSpace(string(output)))
		}
	}
	return nil
}

func chownToWebUser(path, webUser string) error {
	account, err := user.Lookup(webUser)
	if err != nil {
		return fmt.Errorf("resolve Web user for factory reset: %w", err)
	}
	var uid, gid int
	if _, err := fmt.Sscan(account.Uid, &uid); err != nil {
		return err
	}
	if _, err := fmt.Sscan(account.Gid, &gid); err != nil {
		return err
	}
	return os.Chown(path, uid, gid)
}

func rollbackFactoryReset(root, stateDir string, t *transaction, launcher string, cause error, gatewayStopped bool) error {
	var gatewayRestoreErr error
	t.Phase, t.Progress, t.Message = "rolling_back", 85, "恢复出厂升级未通过验收，正在恢复原版本和原数据"
	_ = saveTransaction(stateDir, t)
	_ = stopOwnedWeb(root)
	if gatewayStopped {
		_ = controlGateway(root, stateDir, launcher, "upgrade-stop-gateway", t.WebUser, t.ID)
	}
	if t.Factory == nil {
		return fail(stateDir, t, fmt.Errorf("%v; factory-reset backup record is unavailable", cause))
	}
	if t.Factory.DataMoved || pathExists(t.Factory.DataBackup) {
		data := filepath.Join(root, "data")
		failed := data + ".failed-" + t.ID
		if err := os.Rename(data, failed); err != nil && !errors.Is(err, os.ErrNotExist) {
			return fail(stateDir, t, fmt.Errorf("%v; preserve failed reset data: %w", cause, err))
		}
		if err := os.Rename(t.Factory.DataBackup, data); err != nil {
			return fail(stateDir, t, fmt.Errorf("%v; restore application data: %w", cause, err))
		}
		_ = os.RemoveAll(failed)
	}
	components := factoryBackedUpComponents(t.Factory)
	for index := len(components) - 1; index >= 0; index-- {
		component := components[index]
		live := filepath.Join(root, component)
		backup := filepath.Join(t.Factory.BackupRoot, component)
		failed := live + ".failed-" + t.ID
		if err := os.Rename(live, failed); err != nil && !errors.Is(err, os.ErrNotExist) {
			return fail(stateDir, t, fmt.Errorf("%v; preserve new runtime %q: %w", cause, component, err))
		}
		if err := os.Rename(backup, live); err != nil {
			return fail(stateDir, t, fmt.Errorf("%v; restore runtime %q: %w", cause, component, err))
		}
		_ = os.RemoveAll(failed)
	}
	if err := resetFactoryRunDirectory(root, t.WebUser); err != nil {
		return fail(stateDir, t, fmt.Errorf("%v; restore run directory permissions: %w", cause, err))
	}
	if err := controlGateway(root, stateDir, launcher, "upgrade-start-gateway", t.WebUser, t.ID); err != nil {
		gatewayRestoreErr = fmt.Errorf("restart old Gateway: %w", err)
	}
	if err := restoreInstalledRelease(stateDir, t.PreviousRelease, t.PreviousSequence, filepath.Join(root, "bin", "a100-web")); err != nil {
		return fail(stateDir, t, fmt.Errorf("restore old release record: %w", err))
	}
	if err := startWeb(launcher, t.ID, t.WebUser, stateDir, t.WebAddress); err != nil {
		return fail(stateDir, t, fmt.Errorf("%v; restart old Web: %w", cause, err))
	}
	if t.HealthURL != "" {
		if err := waitHealthy(t.HealthURL, webHealthCheckTimeout); err != nil {
			return fail(stateDir, t, fmt.Errorf("%v; old Web is unhealthy: %w", cause, err))
		}
	}
	if gatewayRestoreErr != nil {
		t.Phase, t.Progress, t.Message, t.CompletedAt = "failed", 100, "恢复出厂升级失败，A100 Web 已恢复；OpenClaw Gateway 未恢复，请检查升级日志", now()
		t.ErrorCode = "UPGRADE_GATEWAY_RESTORE_FAILED"
		t.Error = fmt.Sprintf("%v; %v", cause, gatewayRestoreErr)
		if err := saveTransaction(stateDir, t); err != nil {
			return fmt.Errorf("%v; record Gateway recovery failure: %w", gatewayRestoreErr, err)
		}
		return gatewayRestoreErr
	}
	t.Phase, t.Progress, t.Message, t.CompletedAt, t.Error, t.ErrorCode = "rolled_back", 100, "恢复出厂升级失败，已恢复原版本和原数据", now(), cause.Error(), "UPGRADE_ROLLED_BACK"
	return saveTransaction(stateDir, t)
}

func pathExists(value string) bool {
	_, err := os.Lstat(value)
	return err == nil
}

func factoryBackedUpComponents(factory *factoryTransaction) []string {
	if factory == nil {
		return nil
	}
	components := make([]string, 0, len(factoryRuntimeComponents))
	for _, component := range factoryRuntimeComponents {
		if pathExists(filepath.Join(factory.BackupRoot, component)) {
			components = append(components, component)
		}
	}
	return components
}

func resetFactoryRunDirectory(root, webUser string) error {
	run := filepath.Join(root, ".run")
	if err := os.RemoveAll(run); err != nil {
		return err
	}
	if err := os.MkdirAll(run, 0755); err != nil {
		return err
	}
	return chownToWebUser(run, webUser)
}

func installPreserve(packagePath, root, stateDir, keyFile string, webPID int, launcher, healthURL, requestedTransactionID string) (err error) {
	root, stateDir, err = normalizePaths(root, stateDir)
	if err != nil {
		return err
	}
	if requestedTransactionID != "" && !validRequestedTransactionID(requestedTransactionID) {
		return errors.New("transaction identifier is invalid")
	}
	failAccepted := func(cause error) error {
		if requestedTransactionID == "" {
			return cause
		}
		existing, readErr := readTransaction(stateDir)
		if readErr == nil && existing.ID == requestedTransactionID && existing.Phase == "accepted" {
			return fail(stateDir, &existing, cause)
		}
		return cause
	}
	if webPID < 2 {
		return failAccepted(errors.New("a verified running a100-web PID is required"))
	}
	if strings.TrimSpace(launcher) == "" {
		launcher = filepath.Join(root, "scripts", "sta100.sh")
	}
	webUser, err := verifyOwnedWebProcess(webPID, root)
	if err != nil {
		return failAccepted(err)
	}
	if err := requireInstallationIdentity(stateDir); err != nil {
		return failAccepted(err)
	}
	if err := os.MkdirAll(stateDir, 0700); err != nil {
		return failAccepted(err)
	}
	lock, err := lockState(stateDir)
	if err != nil {
		// The lock holder owns its transaction. A duplicate request must not
		// mark another worker's accepted state as failed.
		return err
	}
	defer unlockState(lock)
	var accepted transaction
	if existing, readErr := readTransaction(stateDir); readErr == nil && !terminal(existing.Phase) {
		if requestedTransactionID == "" || existing.ID != requestedTransactionID || existing.Phase != "accepted" {
			return fmt.Errorf("an upgrade is already active (transaction %s, phase %s)", existing.ID, existing.Phase)
		}
		accepted = existing
	}
	transactionID := requestedTransactionID
	if transactionID == "" {
		transactionID = newID()
	}
	t := accepted
	if t.ID == "" {
		t = transaction{ID: transactionID, Action: "preserve", StartedAt: now(), WebUser: webUser}
	}
	// The archive is only needed while this transaction is running. On every
	// terminal failure, remove the controlled import artifacts but retain the
	// transaction directory and failure state for recovery and diagnosis.
	// This defer is registered before the recovery defer below so it runs after
	// any rollback or old-Web restart has completed.
	defer func() {
		if err == nil && t.Phase != "rolled_back" {
			return
		}
		cleanupTerminalFailureArtifacts(root, stateDir, packagePath, &t)
	}()
	if t.WebAddress, err = readWebAddress(webPID); err != nil {
		return failAccepted(err)
	}
	_, port, err := net.SplitHostPort(t.WebAddress)
	if err != nil {
		return failAccepted(err)
	}
	// Use the verified process address, never the browser's Host header, for
	// both upgrade health checks and recovery of the same listener.
	healthURL = "http://127.0.0.1:" + port + "/api/health"
	t.HealthURL = healthURL
	t.Phase, t.Progress, t.Message, t.Error, t.ErrorCode = "validating", 5, "管理员授权已确认，正在校验升级包", "", ""
	if err := saveTransaction(stateDir, &t); err != nil {
		return err
	}
	v, err := verifyPackage(packagePath, root, keyFile)
	if err != nil {
		return fail(stateDir, &t, err)
	}
	identity, err := loadInstallationIdentity(stateDir)
	if err != nil {
		return fail(stateDir, &t, err)
	}
	if v.Manifest.Architecture != normalizedArch(runtime.GOARCH) {
		return fail(stateDir, &t, fmt.Errorf("package architecture %q does not match this host", v.Manifest.Architecture))
	}
	if identity.Architecture != "" && identity.Architecture != v.Manifest.Architecture {
		return fail(stateDir, &t, errors.New("package architecture does not match installation identity"))
	}
	if err := requireMatchingCustomerProfile(identity, v.Manifest); err != nil {
		return fail(stateDir, &t, err)
	}
	previousRelease, readErr := loadInstalledRelease(stateDir)
	if readErr != nil && !errors.Is(readErr, os.ErrNotExist) {
		return fail(stateDir, &t, readErr)
	}
	currentVersion, err := installedApplicationVersion(stateDir, previousRelease, readErr)
	if err != nil {
		return fail(stateDir, &t, err)
	}
	if err := requirePreserveVersion(v.Manifest.AppVersion, currentVersion); err != nil {
		return fail(stateDir, &t, err)
	}
	installed := previousRelease.ReleaseSequence
	if v.Manifest.ReleaseSequence <= installed {
		return fail(stateDir, &t, fmt.Errorf("release sequence %d is not newer than installed sequence %d", v.Manifest.ReleaseSequence, installed))
	}
	t.PreviousSequence = installed
	if readErr == nil {
		t.PreviousRelease = &previousRelease
	}
	if err := reserveSpace(root, payloadBytes(v.Manifest.Payloads)*3+16<<20); err != nil {
		return fail(stateDir, &t, err)
	}

	t.PackageSHA256, t.PayloadSHA256, t.AppVersion, t.ReleaseSequence = v.PackageSHA256, webPayload(v.Manifest).SHA256, v.Manifest.AppVersion, v.Manifest.ReleaseSequence
	t.Progress, t.Message = 10, "升级包校验通过，正在准备暂存"
	if err := saveTransaction(stateDir, &t); err != nil {
		return err
	}
	stageRoot := filepath.Join(root, ".upgrade", t.ID)
	t.StagedPath = filepath.Join(stageRoot, "stage", "bin", "a100-web")
	t.BackupPath = filepath.Join(stageRoot, "backup", "a100-web")
	if err := os.MkdirAll(filepath.Dir(t.StagedPath), 0700); err != nil {
		return fail(stateDir, &t, err)
	}
	if err := extractPayload(packagePath, webPayload(v.Manifest), t.StagedPath); err != nil {
		return fail(stateDir, &t, err)
	}
	plugins, err := stageManagedAgentPlugins(packagePath, root, stageRoot, v.Manifest)
	if err != nil {
		return fail(stateDir, &t, err)
	}
	t.ManagedPlugins = plugins
	if err := runValidation(t.StagedPath); err != nil {
		return fail(stateDir, &t, fmt.Errorf("new web validation failed: %w", err))
	}
	t.Phase, t.Progress, t.Message = "staged", 35, "新版本已完成只读验收，正在等待服务排空"
	if err := saveTransaction(stateDir, &t); err != nil {
		return err
	}
	if len(t.ManagedPlugins) > 0 {
		// Managed plugin replacement requires stopping the Gateway. Verify that
		// no legacy user service can retake its port before Web is stopped.
		t.Message = "正在检查 OpenClaw Gateway 服务所有权"
		if err := saveTransaction(stateDir, &t); err != nil {
			return err
		}
		if err := controlGateway(root, stateDir, launcher, "upgrade-preflight-gateway", t.WebUser, t.ID); err != nil {
			return fail(stateDir, &t, fmt.Errorf("verify OpenClaw Gateway ownership before managed plugin update: %w", err))
		}
	}

	quiesceMessage := "正在停止 A100 Web 服务；OpenClaw Gateway 保持运行"
	if len(t.ManagedPlugins) > 0 {
		quiesceMessage = "正在停止 A100 Web 和 OpenClaw Gateway，准备更新受管智能体插件"
	}
	t.Phase, t.Progress, t.Message = "quiescing", 45, quiesceMessage
	if err := saveTransaction(stateDir, &t); err != nil {
		return err
	}
	if err := syscall.Kill(webPID, syscall.SIGTERM); err != nil {
		return fail(stateDir, &t, fmt.Errorf("stop running web: %w", err))
	}
	if err := waitProcessExit(webPID, webStopTimeout); err != nil {
		return fail(stateDir, &t, err)
	}
	gatewayStopped := false
	// From this point every error must restore service as well as files.
	// In particular, low disk space after stopping the Web must not strand it.
	defer func() {
		if err == nil || t.Phase == "rolled_back" || t.ErrorCode == "UPGRADE_ROLLBACK_FAILED" || t.ErrorCode == "UPGRADE_GATEWAY_RESTORE_FAILED" {
			return
		}
		if _, backupErr := os.Stat(t.BackupPath); backupErr == nil {
			if recoveryErr := rollback(root, stateDir, &t, launcher, err); recoveryErr != nil {
				err = fmt.Errorf("%w; recovery: %v", err, recoveryErr)
			}
			return
		}
		if gatewayStopped {
			if restoreGatewayErr := controlGateway(root, stateDir, launcher, "upgrade-start-gateway", t.WebUser, t.ID); restoreGatewayErr != nil {
				_ = fail(stateDir, &t, fmt.Errorf("%w; restore old Gateway: %v", err, restoreGatewayErr))
				return
			}
		}
		if restoreErr := startWeb(launcher, t.ID, t.WebUser, stateDir, t.WebAddress); restoreErr != nil {
			_ = fail(stateDir, &t, fmt.Errorf("%w; restore old Web: %v", err, restoreErr))
			t.Message, t.ErrorCode = "升级失败，原程序已保留但服务恢复失败，请检查升级日志", "UPGRADE_OLD_WEB_RESTART_FAILED"
			_ = saveTransaction(stateDir, &t)
			return
		}
		if restoreErr := waitHealthy(healthURL, webHealthCheckTimeout); restoreErr != nil {
			t.Phase, t.Message, t.ErrorCode, t.Error = "failed", "升级失败，原程序已保留但服务未就绪，请检查升级日志", "UPGRADE_OLD_WEB_RESTART_FAILED", restoreErr.Error()
			_ = saveTransaction(stateDir, &t)
			return
		}
		_ = fail(stateDir, &t, err)
	}()
	if err := reserveSpace(root, payloadBytes(v.Manifest.Payloads)*2+8<<20); err != nil {
		return err
	}
	if len(t.ManagedPlugins) > 0 {
		if err := controlGateway(root, stateDir, launcher, "upgrade-stop-gateway", t.WebUser, t.ID); err != nil {
			return fmt.Errorf("stop OpenClaw Gateway for managed plugin update: %w", err)
		}
		gatewayStopped = true
	}

	live := filepath.Join(root, "bin", "a100-web")
	if err := os.MkdirAll(filepath.Dir(t.BackupPath), 0700); err != nil {
		return err
	}
	t.Phase, t.Progress, t.Message = "replacing", 60, "正在原子替换 A100 Web 程序"
	if len(t.ManagedPlugins) > 0 {
		t.Message = "正在原子替换 A100 Web 和受管智能体插件"
	}
	if err := saveTransaction(stateDir, &t); err != nil {
		return err
	}
	if err := os.Rename(live, t.BackupPath); err != nil {
		return fmt.Errorf("backup current web: %w", err)
	}
	if err := syncDir(filepath.Dir(t.BackupPath)); err != nil {
		return err
	}
	if err := syncDir(filepath.Dir(live)); err != nil {
		return err
	}
	if err := os.Rename(t.StagedPath, live); err != nil {
		return fmt.Errorf("activate new web: %w", err)
	}
	if err := syncDir(filepath.Dir(live)); err != nil {
		return rollback(root, stateDir, &t, launcher, err)
	}
	if err := activateManagedAgentPlugins(&t); err != nil {
		return rollback(root, stateDir, &t, launcher, err)
	}
	if len(t.ManagedPlugins) > 0 {
		if err := validateManagedAgentPluginAccess(&t); err != nil {
			return rollback(root, stateDir, &t, launcher, err)
		}
		t.Phase, t.Progress, t.Message = "restarting", 70, "正在启动 OpenClaw Gateway 并验证受管智能体插件"
		if err := saveTransaction(stateDir, &t); err != nil {
			return rollback(root, stateDir, &t, launcher, err)
		}
		if err := controlGateway(root, stateDir, launcher, "upgrade-start-gateway", t.WebUser, t.ID); err != nil {
			return rollback(root, stateDir, &t, launcher, err)
		}
	}
	t.Phase, t.Progress, t.Message = "restarting", 75, "正在启动新版本 A100 Web 服务"
	if err := saveTransaction(stateDir, &t); err != nil {
		return rollback(root, stateDir, &t, launcher, err)
	}
	if err := startWeb(launcher, t.ID, t.WebUser, stateDir, t.WebAddress); err != nil {
		return rollback(root, stateDir, &t, launcher, err)
	}
	if err := waitHealthy(healthURL, webHealthCheckTimeout); err != nil {
		return rollback(root, stateDir, &t, launcher, err)
	}
	t.Progress, t.Message = 85, "新版本服务已启动，正在确认运行稳定性"
	if err := saveTransaction(stateDir, &t); err != nil {
		return rollback(root, stateDir, &t, launcher, err)
	}
	if err := waitForServiceStability(root, stateDir, healthURL, launcher, &t, len(t.ManagedPlugins) > 0); err != nil {
		return rollback(root, stateDir, &t, launcher, err)
	}
	if err := saveInstalledRelease(stateDir, &t, live); err != nil {
		return rollback(root, stateDir, &t, launcher, err)
	}
	t.Phase, t.Progress, t.Message, t.CompletedAt = "committed", 100, "升级完成，新版本服务运行正常", now()
	if err := saveTransaction(stateDir, &t); err != nil {
		t.Phase = "restarting"
		return err
	}
	// A committed release has passed the new Web health check and its release
	// sequence is durable. Keep only the lightweight state and audit log; the
	// uploaded archive and rollback binary are no longer needed. Failures here
	// are diagnostic only: a successful upgrade must never be rolled back after
	// it has been committed.
	if err := cleanupCommittedArtifacts(root, packagePath, &t); err != nil {
		t.CleanupWarning = true
		_ = saveTransaction(stateDir, &t)
		appendTransactionLog(stateDir, &transaction{
			ID: t.ID, Phase: "cleanup_warning", ErrorCode: "UPGRADE_CLEANUP_FAILED",
		})
	}
	return nil
}

func verifyPackage(packagePath, root, keyFile string) (verification, error) {
	if strings.TrimSpace(packagePath) == "" {
		return verification{}, errors.New("package path is required")
	}
	if strings.TrimSpace(root) == "" {
		return verification{}, errors.New("release root is required")
	}
	archive, err := os.Open(packagePath)
	if err != nil {
		return verification{}, err
	}
	defer archive.Close()
	info, err := archive.Stat()
	if err != nil {
		return verification{}, err
	}
	if info.Size() <= 0 || info.Size() > 8<<30 {
		return verification{}, errors.New("package size is invalid")
	}
	reader, err := zip.NewReader(archive, info.Size())
	if err != nil {
		return verification{}, fmt.Errorf("read zip: %w", err)
	}
	files := make(map[string]*zip.File, len(reader.File))
	for _, f := range reader.File {
		name := filepath.ToSlash(f.Name)
		if name == "" || strings.HasPrefix(name, "/") || strings.Contains(name, "..") || strings.HasSuffix(name, "/") || !f.Mode().IsRegular() {
			return verification{}, fmt.Errorf("unsafe archive entry %q", f.Name)
		}
		if _, exists := files[name]; exists {
			return verification{}, fmt.Errorf("duplicate archive entry %q", name)
		}
		files[name] = f
	}
	manifestBytes, err := readZip(files["manifest.json"], 1<<20)
	if err != nil {
		return verification{}, fmt.Errorf("manifest.json: %w", err)
	}
	var m manifest
	if err := json.Unmarshal(manifestBytes, &m); err != nil {
		return verification{}, fmt.Errorf("decode manifest: %w", err)
	}
	if err := validateManifest(m); err != nil {
		return verification{}, err
	}
	checksums, err := readZip(files["checksums.sha256"], 1<<20)
	if err != nil {
		return verification{}, fmt.Errorf("checksums.sha256: %w", err)
	}
	if sha256Text(checksums) != m.ChecksumsSHA256 {
		return verification{}, errors.New("checksums digest does not match manifest")
	}
	if err := verifySignature(manifestBytes, files["manifest.sig"], m.SigningKeyID, root, keyFile); err != nil {
		return verification{}, err
	}
	checks, err := parseChecksums(checksums)
	if err != nil {
		return verification{}, err
	}
	if files["manifest.sig"] == nil {
		return verification{}, errors.New("package signature is missing")
	}
	if m.OpenClawPolicy.Action == "factory-reset" {
		return verifyFactoryResetPackage(packagePath, root, files, checks, m)
	}
	if err := validateManagedAgentPlugins(root, m); err != nil {
		return verification{}, err
	}
	declared := map[string]payload{}
	for _, p := range m.Payloads {
		if checks[p.Path] != p.SHA256 || files[p.Path] == nil {
			return verification{}, errors.New("payload checksum does not match manifest")
		}
		if _, exists := declared[p.Path]; exists {
			return verification{}, errors.New("manifest contains duplicate payload path")
		}
		declared[p.Path] = p
		digest, header, err := hashZip(files[p.Path], p.Size)
		if err != nil {
			return verification{}, fmt.Errorf("read package payload: %w", err)
		}
		if digest != p.SHA256 {
			return verification{}, errors.New("payload checksum or size mismatch")
		}
		if p.Path == "payload/app/a100-web" {
			if err := checkTargetBinary(header, m.Architecture); err != nil {
				return verification{}, err
			}
		}
	}
	if len(checks) != len(declared) || len(files) != len(declared)+3 {
		return verification{}, errors.New("package contains files outside the preserve whitelist")
	}
	if !managedPluginDeclared(m, "a100-mail") {
		if err := requireLocalToolProtocol(root, m.LocalToolProtocol); err != nil {
			return verification{}, err
		}
	} else if err := requireStagedMailToolProtocol(files, m); err != nil {
		return verification{}, err
	}
	packageDigest, err := fileSHA256(packagePath)
	if err != nil {
		return verification{}, err
	}
	return verification{Manifest: m, PackageSHA256: packageDigest}, nil
}

func verifyFactoryResetPackage(packagePath, root string, files map[string]*zip.File, checks map[string]string, m manifest) (verification, error) {
	if m.FactoryReset == nil {
		return verification{}, errors.New("factory-reset package is missing its runtime archive declaration")
	}
	p := factoryRuntimePayload(m)
	if p.Path == "" || m.FactoryReset.RuntimeArchive != p.Path || checks[p.Path] != p.SHA256 || files[p.Path] == nil {
		return verification{}, errors.New("factory-reset runtime archive declaration is invalid")
	}
	if len(m.Payloads) != 1 || len(files) != 4 || len(checks) != 1 {
		return verification{}, errors.New("package contains files outside the factory-reset whitelist")
	}
	if digest, _, err := hashZip(files[p.Path], p.Size); err != nil || digest != p.SHA256 {
		if err != nil {
			return verification{}, fmt.Errorf("read factory-reset archive: %w", err)
		}
		return verification{}, errors.New("factory-reset archive checksum or size mismatch")
	}
	if err := validateFactoryRuntimeArchive(files[p.Path], m.FactoryReset.ExpandedBytes); err != nil {
		return verification{}, err
	}
	packageDigest, err := fileSHA256(packagePath)
	if err != nil {
		return verification{}, err
	}
	return verification{Manifest: m, PackageSHA256: packageDigest}, nil
}

func managedPluginDeclared(m manifest, id string) bool {
	for _, plugin := range m.ManagedAgentPlugins {
		if plugin.ID == id {
			return true
		}
	}
	return false
}

func validateManifest(m manifest) error {
	if m.PackageType != "a100-offline-upgrade" || m.FormatVersion != 1 {
		return errors.New("unsupported offline upgrade package format")
	}
	if m.MinimumUpgradeEngine > engineVersion || m.MinimumUpgradeEngine < 1 {
		return errors.New("upgrade helper version is not compatible with this package")
	}
	if m.LocalToolProtocol < 1 {
		return errors.New("manifest is missing the local mail tool protocol requirement")
	}
	if m.AppVersion == "" || m.ReleaseSequence < 1 || m.CustomerProfile == "" || m.SigningKeyID == "" || m.ChecksumsSHA256 == "" {
		return errors.New("manifest is missing required release fields")
	}
	if m.Architecture != "amd64" && m.Architecture != "arm64" {
		return errors.New("manifest architecture is unsupported")
	}
	if m.OpenClawPolicy.Action == "factory-reset" {
		return validateFactoryResetManifest(m)
	}
	if m.OpenClawPolicy.Action != "preserve" || !m.OpenClawPolicy.PreserveState {
		return errors.New("offline upgrade action is unsupported")
	}
	if m.FactoryReset != nil {
		return errors.New("preserve package must not contain factory-reset data")
	}
	if m.StateMigrations.PlanID != "none" {
		return errors.New("preserve package must not declare state migrations")
	}
	if len(m.Database.FromSchemas) != 1 || m.Database.FromSchemas[0] != m.Database.TargetSchema {
		return errors.New("preserve package must keep the database schema unchanged")
	}
	if len(m.Payloads) == 0 || len(m.Payloads) > 4096 {
		return errors.New("manifest payload declaration is invalid")
	}
	seen := map[string]bool{}
	webFound := false
	for _, p := range m.Payloads {
		if p.Path == "" || p.SHA256 == "" || p.Size <= 0 || p.Size > 4<<30 || seen[p.Path] {
			return errors.New("manifest payload declaration is invalid")
		}
		seen[p.Path] = true
		if p.Path == "payload/app/a100-web" {
			webFound = true
			continue
		}
		if !strings.HasPrefix(p.Path, "payload/managed-agent-plugins/") || strings.Contains(p.Path, "..") {
			return errors.New("manifest payload path is not allowed")
		}
	}
	if !webFound {
		return errors.New("preserve package is missing payload/app/a100-web")
	}
	return nil
}

func validateFactoryResetManifest(m manifest) error {
	if m.MinimumUpgradeEngine < 4 {
		return errors.New("factory-reset package requires upgrade helper version 4")
	}
	if m.OpenClawPolicy.PreserveState || m.FactoryReset == nil || !m.FactoryReset.DataReset {
		return errors.New("factory-reset package must explicitly reset all application data")
	}
	if m.StateMigrations.PlanID != "factory-reset-v1" {
		return errors.New("factory-reset package declares an unsupported reset plan")
	}
	if m.Database.TargetSchema < 1 || len(m.Database.FromSchemas) != 0 {
		return errors.New("factory-reset package must not depend on an existing database schema")
	}
	if len(m.ManagedAgentPlugins) != 0 || len(m.Payloads) != 1 {
		return errors.New("factory-reset package must contain exactly one runtime archive")
	}
	p := m.Payloads[0]
	if p.Path != "payload/factory-runtime.tar.gz" || p.SHA256 == "" || p.Size <= 0 || p.Size > 8<<30 || m.FactoryReset.RuntimeArchive != p.Path || m.FactoryReset.ExpandedBytes <= 0 || m.FactoryReset.ExpandedBytes > 32<<30 {
		return errors.New("factory-reset runtime archive declaration is invalid")
	}
	return nil
}

func factoryRuntimePayload(m manifest) payload {
	if m.FactoryReset == nil {
		return payload{}
	}
	for _, p := range m.Payloads {
		if p.Path == m.FactoryReset.RuntimeArchive {
			return p
		}
	}
	return payload{}
}

func requireLocalToolProtocol(root string, required int) error {
	path := filepath.Join(root, "data", "openclaw-state", "extensions", "a100-mail", "package.json")
	raw, err := os.ReadFile(path)
	if err != nil {
		return fmt.Errorf("read installed a100-mail plugin protocol: %w", err)
	}
	var metadata struct {
		A100 struct {
			MailToolProtocol int `json:"mailToolProtocol"`
		} `json:"a100"`
	}
	if err := json.Unmarshal(raw, &metadata); err != nil {
		return fmt.Errorf("decode installed a100-mail plugin protocol: %w", err)
	}
	if metadata.A100.MailToolProtocol != required {
		return fmt.Errorf("installed a100-mail protocol %d is incompatible with required protocol %d; install the matching full A100 Deb package first", metadata.A100.MailToolProtocol, required)
	}
	return nil
}

func validateManagedAgentPlugins(root string, m manifest) error {
	if len(m.ManagedAgentPlugins) == 0 {
		return nil
	}
	raw, err := os.ReadFile(filepath.Join(root, "runtime", "managed-agent-plugins.json"))
	if err != nil {
		return fmt.Errorf("read managed Agent plugin registry: %w", err)
	}
	var registry managedAgentPluginRegistry
	if err := json.Unmarshal(raw, &registry); err != nil || registry.FormatVersion != 1 {
		return errors.New("managed Agent plugin registry is invalid")
	}
	allowed := map[string]bool{}
	for _, entry := range registry.Plugins {
		if entry.ID == "" || entry.SourceDir != filepath.ToSlash(filepath.Join("preinstalled-channel-plugins", entry.ID)) || entry.RuntimeDir != filepath.ToSlash(filepath.Join("data", "openclaw-state", "extensions", entry.ID)) {
			return errors.New("managed Agent plugin registry contains an unsafe path")
		}
		allowed[entry.ID] = true
	}
	seen := map[string]bool{}
	payloads := map[string]bool{}
	for _, p := range m.Payloads {
		payloads[p.Path] = true
	}
	for _, plugin := range m.ManagedAgentPlugins {
		if plugin.ID == "" || plugin.Version == "" || plugin.PayloadPrefix != filepath.ToSlash(filepath.Join("payload", "managed-agent-plugins", plugin.ID)) || !allowed[plugin.ID] || seen[plugin.ID] {
			return errors.New("package declares an unsupported managed Agent plugin")
		}
		seen[plugin.ID] = true
		prefix := plugin.PayloadPrefix + "/"
		hasPayload := false
		for path := range payloads {
			if strings.HasPrefix(path, prefix) {
				hasPayload = true
				continue
			}
			if strings.HasPrefix(path, "payload/managed-agent-plugins/") && !strings.HasPrefix(path, prefix) {
				continue
			}
		}
		if !hasPayload || !payloads[prefix+"package.json"] || !payloads[prefix+"openclaw.plugin.json"] {
			return fmt.Errorf("managed Agent plugin %q payload is incomplete", plugin.ID)
		}
	}
	for path := range payloads {
		if !strings.HasPrefix(path, "payload/managed-agent-plugins/") {
			continue
		}
		matched := false
		for _, plugin := range m.ManagedAgentPlugins {
			if strings.HasPrefix(path, plugin.PayloadPrefix+"/") {
				matched = true
				break
			}
		}
		if !matched {
			return errors.New("package contains payload for an undeclared managed Agent plugin")
		}
	}
	return nil
}

func requireStagedMailToolProtocol(files map[string]*zip.File, m manifest) error {
	for _, plugin := range m.ManagedAgentPlugins {
		if plugin.ID != "a100-mail" {
			continue
		}
		raw, err := readZip(files[plugin.PayloadPrefix+"/package.json"], 1<<20)
		if err != nil {
			return fmt.Errorf("read staged a100-mail plugin protocol: %w", err)
		}
		var metadata struct {
			A100 struct {
				MailToolProtocol int `json:"mailToolProtocol"`
			} `json:"a100"`
		}
		if json.Unmarshal(raw, &metadata) != nil || metadata.A100.MailToolProtocol != m.LocalToolProtocol {
			return errors.New("staged a100-mail plugin protocol is incompatible with the package")
		}
	}
	return nil
}

func payloadBytes(values []payload) int64 {
	var total int64
	for _, value := range values {
		total += value.Size
	}
	return total
}

func webPayload(m manifest) payload {
	for _, value := range m.Payloads {
		if value.Path == "payload/app/a100-web" {
			return value
		}
	}
	return payload{}
}

func verifySignature(manifestBytes []byte, sigFile *zip.File, keyID, root, override string) error {
	if sigFile == nil {
		return errors.New("manifest signature is missing")
	}
	sigText, err := readZip(sigFile, 1<<20)
	if err != nil {
		return err
	}
	sig, err := base64.StdEncoding.DecodeString(strings.TrimSpace(string(sigText)))
	if err != nil {
		return errors.New("manifest signature is not valid base64")
	}
	keyPath := strings.TrimSpace(override)
	if keyPath == "" {
		keyPath = filepath.Join(root, "runtime", "upgrade-trusted-keys.json")
	}
	raw, err := os.ReadFile(keyPath)
	if err != nil {
		return fmt.Errorf("read trusted signing keys: %w", err)
	}
	var keys trustedKeyFile
	if err := json.Unmarshal(raw, &keys); err != nil {
		return fmt.Errorf("decode trusted signing keys: %w", err)
	}
	for _, entry := range keys.Keys {
		if entry.ID != keyID {
			continue
		}
		publicKey, err := base64.StdEncoding.DecodeString(entry.PublicKey)
		if err != nil || len(publicKey) != ed25519.PublicKeySize {
			return errors.New("trusted signing key is invalid")
		}
		if !ed25519.Verify(ed25519.PublicKey(publicKey), manifestBytes, sig) {
			return errors.New("manifest signature verification failed")
		}
		return nil
	}
	return fmt.Errorf("trusted signing key %q is not installed", keyID)
}

func requireInstallationIdentity(stateDir string) error {
	_, err := loadInstallationIdentity(stateDir)
	if errors.Is(err, os.ErrNotExist) {
		return errors.New("installation identity is missing; install a compatible full A100 package before using offline upgrade")
	}
	return err
}
func loadInstallationIdentity(stateDir string) (installation, error) {
	var i installation
	b, err := os.ReadFile(filepath.Join(stateDir, "installation.json"))
	if err != nil {
		return i, err
	}
	err = json.Unmarshal(b, &i)
	return i, err
}

func requireMatchingCustomerProfile(identity installation, m manifest) error {
	if identity.CustomerProfile != "" && identity.CustomerProfile != m.CustomerProfile {
		return errCustomerProfileMismatch
	}
	return nil
}

func extractPayload(packagePath string, p payload, target string) error {
	return extractPayloadFile(packagePath, p, target, 0755)
}

func extractPayloadFile(packagePath string, p payload, target string, mode os.FileMode) error {
	file, err := os.Open(packagePath)
	if err != nil {
		return err
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil {
		return err
	}
	reader, err := zip.NewReader(file, info.Size())
	if err != nil {
		return err
	}
	for _, f := range reader.File {
		if filepath.ToSlash(f.Name) == p.Path {
			reader, err := f.Open()
			if err != nil {
				return err
			}
			defer reader.Close()
			temporary := target + ".tmp"
			output, err := os.OpenFile(temporary, os.O_CREATE|os.O_EXCL|os.O_WRONLY, mode)
			if err != nil {
				return err
			}
			hash := sha256.New()
			written, copyErr := io.Copy(io.MultiWriter(output, hash), io.LimitReader(reader, p.Size+1))
			syncErr := output.Sync()
			closeErr := output.Close()
			if copyErr != nil || syncErr != nil || closeErr != nil || written != p.Size || hex.EncodeToString(hash.Sum(nil)) != p.SHA256 {
				_ = os.Remove(temporary)
				return errors.New("payload changed after verification")
			}
			if err := os.Chmod(temporary, mode); err != nil {
				_ = os.Remove(temporary)
				return err
			}
			return os.Rename(temporary, target)
		}
	}
	return errors.New("payload not found while staging")
}

func validateFactoryRuntimeArchive(file *zip.File, maximumExpandedBytes int64) error {
	if maximumExpandedBytes <= 0 || maximumExpandedBytes > 32<<30 {
		return errors.New("factory-reset expanded archive size is invalid")
	}
	reader, err := file.Open()
	if err != nil {
		return err
	}
	defer reader.Close()
	gzipReader, err := gzip.NewReader(reader)
	if err != nil {
		return errors.New("factory-reset runtime archive is not gzip data")
	}
	defer gzipReader.Close()
	archive := tar.NewReader(gzipReader)
	var expanded int64
	entries := 0
	for {
		header, err := archive.Next()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return fmt.Errorf("read factory-reset runtime archive: %w", err)
		}
		entries++
		if entries > 200000 {
			return errors.New("factory-reset runtime archive has too many entries")
		}
		if err := validateFactoryTarHeader(header); err != nil {
			return err
		}
		if header.Typeflag == tar.TypeReg || header.Typeflag == tar.TypeRegA {
			expanded += header.Size
			if expanded > maximumExpandedBytes {
				return errors.New("factory-reset runtime archive exceeds declared expanded size")
			}
			if _, err := io.Copy(io.Discard, io.LimitReader(archive, header.Size+1)); err != nil {
				return err
			}
		}
	}
	if entries == 0 {
		return errors.New("factory-reset runtime archive is empty")
	}
	return nil
}

func validateFactoryTarHeader(header *tar.Header) error {
	name := strings.TrimSuffix(header.Name, "/")
	if name == "" || strings.HasPrefix(header.Name, "/") || path.Clean(name) != name || strings.HasPrefix(name, "../") || name == ".." {
		return errors.New("factory-reset runtime archive contains an unsafe path")
	}
	component := strings.Split(name, "/")[0]
	allowed := false
	for _, value := range factoryRuntimeComponents {
		if component == value {
			allowed = true
			break
		}
	}
	if !allowed {
		return fmt.Errorf("factory-reset runtime archive path %q is not managed", header.Name)
	}
	switch header.Typeflag {
	case tar.TypeDir, tar.TypeReg, tar.TypeRegA:
		if header.Linkname != "" {
			return errors.New("factory-reset regular archive entry contains a link target")
		}
	case tar.TypeSymlink:
		if header.Linkname == "" || path.IsAbs(header.Linkname) || path.Clean(header.Linkname) != header.Linkname {
			return errors.New("factory-reset runtime archive contains an unsafe symbolic link")
		}
	case tar.TypeLink:
		return errors.New("factory-reset runtime archive contains a hard link")
	default:
		return errors.New("factory-reset runtime archive contains an unsupported special file")
	}
	return nil
}

func stageFactoryRuntime(packagePath string, p payload, stageRoot string, expandedBytes int64) error {
	file, err := os.Open(packagePath)
	if err != nil {
		return err
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil {
		return err
	}
	zipReader, err := zip.NewReader(file, info.Size())
	if err != nil {
		return err
	}
	var payloadFile *zip.File
	for _, candidate := range zipReader.File {
		if filepath.ToSlash(candidate.Name) == p.Path {
			payloadFile = candidate
			break
		}
	}
	if payloadFile == nil {
		return errors.New("factory-reset runtime archive is missing while staging")
	}
	input, err := payloadFile.Open()
	if err != nil {
		return err
	}
	defer input.Close()
	archiveHash := sha256.New()
	hashedInput := io.TeeReader(input, archiveHash)
	gzipReader, err := gzip.NewReader(hashedInput)
	if err != nil {
		return err
	}
	archive := tar.NewReader(gzipReader)
	var expanded int64
	for {
		header, err := archive.Next()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return err
		}
		if err := validateFactoryTarHeader(header); err != nil {
			return err
		}
		name := strings.TrimSuffix(header.Name, "/")
		target := filepath.Join(stageRoot, filepath.FromSlash(name))
		if !inside(stageRoot, target) {
			return errors.New("factory-reset runtime archive escaped its stage")
		}
		if err := ensureSafeStageParent(stageRoot, target); err != nil {
			return err
		}
		switch header.Typeflag {
		case tar.TypeDir:
			if err := os.MkdirAll(target, os.FileMode(header.Mode)&0777); err != nil {
				return err
			}
		case tar.TypeSymlink:
			if err := os.Symlink(header.Linkname, target); err != nil {
				return err
			}
		case tar.TypeReg, tar.TypeRegA:
			expanded += header.Size
			if expanded > expandedBytes {
				return errors.New("factory-reset runtime archive exceeds declared expanded size")
			}
			output, err := os.OpenFile(target, os.O_CREATE|os.O_EXCL|os.O_WRONLY, os.FileMode(header.Mode)&0777)
			if err != nil {
				return err
			}
			written, copyErr := io.Copy(output, io.LimitReader(archive, header.Size+1))
			syncErr := output.Sync()
			closeErr := output.Close()
			if copyErr != nil || syncErr != nil || closeErr != nil || written != header.Size {
				_ = os.Remove(target)
				return errors.New("factory-reset runtime archive changed while staging")
			}
		}
	}
	if err := gzipReader.Close(); err != nil {
		return err
	}
	// Re-read the payload digest while staging. The verified import directory
	// is private, but this second check preserves the same TOCTOU protection as
	// the single-file preserve extractor when the archive is reopened.
	if _, err := io.Copy(io.Discard, hashedInput); err != nil {
		return err
	}
	if hex.EncodeToString(archiveHash.Sum(nil)) != p.SHA256 {
		return errors.New("factory-reset runtime archive changed after verification")
	}
	return validateFactoryStage(stageRoot)
}

func ensureSafeStageParent(root, target string) error {
	directory := filepath.Dir(target)
	relative, err := filepath.Rel(root, directory)
	if err != nil {
		return err
	}
	current := root
	if relative == "." {
		return nil
	}
	for _, item := range strings.Split(relative, string(os.PathSeparator)) {
		current = filepath.Join(current, item)
		info, err := os.Lstat(current)
		if errors.Is(err, os.ErrNotExist) {
			if err := os.Mkdir(current, 0755); err != nil && !errors.Is(err, os.ErrExist) {
				return err
			}
			continue
		}
		if err != nil {
			return err
		}
		if !info.IsDir() || info.Mode()&os.ModeSymlink != 0 {
			return errors.New("factory-reset runtime archive has an unsafe parent path")
		}
	}
	return nil
}

func validateFactoryStage(stageRoot string) error {
	for _, component := range factoryRuntimeComponents {
		info, err := os.Lstat(filepath.Join(stageRoot, component))
		if err != nil || !info.IsDir() || info.Mode()&os.ModeSymlink != 0 {
			return fmt.Errorf("factory-reset runtime is missing managed directory %q", component)
		}
	}
	required := []string{
		"bin/a100-web", "openclaw/bin/openclaw", "scripts/sta100.sh",
		"runtime/upgrade-trusted-keys.json", "runtime/managed-agent-plugins.json",
	}
	for _, item := range required {
		info, err := os.Lstat(filepath.Join(stageRoot, filepath.FromSlash(item)))
		if err != nil || !info.Mode().IsRegular() || info.Mode()&os.ModeSymlink != 0 {
			return fmt.Errorf("factory-reset runtime is missing required file %q", item)
		}
	}
	header, err := os.ReadFile(filepath.Join(stageRoot, "bin", "a100-web"))
	if err != nil {
		return err
	}
	if err := checkTargetBinary(header, normalizedArch(runtime.GOARCH)); err != nil {
		return err
	}
	if err := filepath.Walk(stageRoot, func(candidate string, info os.FileInfo, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if info.Mode()&os.ModeSymlink == 0 {
			return nil
		}
		resolved, err := filepath.EvalSymlinks(candidate)
		if err != nil || !inside(stageRoot, resolved) {
			return errors.New("factory-reset runtime contains a symbolic link outside its stage")
		}
		return nil
	}); err != nil {
		return err
	}
	return runValidation(filepath.Join(stageRoot, "bin", "a100-web"))
}

func stageManagedAgentPlugins(packagePath, root, stageRoot string, m manifest) ([]managedPluginTransaction, error) {
	if len(m.ManagedAgentPlugins) == 0 {
		return nil, nil
	}
	registryRaw, err := os.ReadFile(filepath.Join(root, "runtime", "managed-agent-plugins.json"))
	if err != nil {
		return nil, err
	}
	var registry managedAgentPluginRegistry
	if err := json.Unmarshal(registryRaw, &registry); err != nil {
		return nil, err
	}
	entries := map[string]struct{ SourceDir, RuntimeDir string }{}
	for _, entry := range registry.Plugins {
		entries[entry.ID] = struct{ SourceDir, RuntimeDir string }{entry.SourceDir, entry.RuntimeDir}
	}
	byPath := map[string]payload{}
	for _, p := range m.Payloads {
		byPath[p.Path] = p
	}
	transactions := make([]managedPluginTransaction, 0, len(m.ManagedAgentPlugins))
	for _, plugin := range m.ManagedAgentPlugins {
		entry, ok := entries[plugin.ID]
		if !ok {
			return nil, fmt.Errorf("managed Agent plugin %q is not installed", plugin.ID)
		}
		tx := managedPluginTransaction{
			ID:            plugin.ID,
			SourceLive:    filepath.Join(root, filepath.FromSlash(entry.SourceDir)),
			RuntimeLive:   filepath.Join(root, filepath.FromSlash(entry.RuntimeDir)),
			SourceStage:   filepath.Join(stageRoot, "stage", filepath.FromSlash(entry.SourceDir)),
			RuntimeStage:  filepath.Join(stageRoot, "stage", filepath.FromSlash(entry.RuntimeDir)),
			SourceBackup:  filepath.Join(stageRoot, "backup", filepath.FromSlash(entry.SourceDir)),
			RuntimeBackup: filepath.Join(stageRoot, "backup", filepath.FromSlash(entry.RuntimeDir)),
		}
		for _, live := range []string{tx.SourceLive, tx.RuntimeLive} {
			info, statErr := os.Lstat(live)
			if statErr != nil || !info.IsDir() || info.Mode()&os.ModeSymlink != 0 {
				return nil, fmt.Errorf("managed Agent plugin %q live directory is unavailable or unsafe", plugin.ID)
			}
		}
		prefix := plugin.PayloadPrefix + "/"
		for path, p := range byPath {
			if !strings.HasPrefix(path, prefix) {
				continue
			}
			relative := strings.TrimPrefix(path, prefix)
			if relative == "" || strings.Contains(relative, "..") {
				return nil, errors.New("managed Agent plugin payload path is unsafe")
			}
			for _, targetRoot := range []string{tx.SourceStage, tx.RuntimeStage} {
				target := filepath.Join(targetRoot, filepath.FromSlash(relative))
				if !inside(targetRoot, target) {
					return nil, errors.New("managed Agent plugin staging path escaped")
				}
				if err := os.MkdirAll(filepath.Dir(target), 0700); err != nil {
					return nil, err
				}
				if err := extractPayloadFile(packagePath, p, target, 0644); err != nil {
					return nil, err
				}
			}
		}
		if err := validateStagedManagedAgentPlugin(tx, plugin, m.LocalToolProtocol); err != nil {
			return nil, err
		}
		// The Helper runs as root and its private stage defaults to 0700. A
		// staged plugin must not carry those root-only directory permissions
		// into the live tree: the Gateway runs as the installation user. Match
		// each existing live tree's owner, group and directory mode before the
		// atomic rename. Payload files remain non-executable and read-only by
		// policy (0644).
		if err := inheritManagedPluginTreeAccess(tx.SourceLive, tx.SourceStage); err != nil {
			return nil, fmt.Errorf("prepare managed Agent plugin %q source access: %w", plugin.ID, err)
		}
		if err := inheritManagedPluginTreeAccess(tx.RuntimeLive, tx.RuntimeStage); err != nil {
			return nil, fmt.Errorf("prepare managed Agent plugin %q runtime access: %w", plugin.ID, err)
		}
		transactions = append(transactions, tx)
	}
	return transactions, nil
}

func inheritManagedPluginTreeAccess(liveRoot, stageRoot string) error {
	liveInfo, err := os.Lstat(liveRoot)
	if err != nil {
		return err
	}
	stat, ok := liveInfo.Sys().(*syscall.Stat_t)
	if !ok {
		return errors.New("managed Agent plugin ownership is unavailable")
	}
	directoryMode := liveInfo.Mode().Perm()
	if directoryMode&0500 != 0500 {
		return errors.New("managed Agent plugin live directory is not owner-readable and searchable")
	}
	return filepath.Walk(stageRoot, func(candidate string, info os.FileInfo, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if info.Mode()&os.ModeSymlink != 0 {
			return errors.New("managed Agent plugin stage contains a symbolic link")
		}
		if err := os.Chown(candidate, int(stat.Uid), int(stat.Gid)); err != nil {
			return err
		}
		if info.IsDir() {
			return os.Chmod(candidate, directoryMode)
		}
		if !info.Mode().IsRegular() {
			return errors.New("managed Agent plugin stage contains an unsupported file")
		}
		return os.Chmod(candidate, 0644)
	})
}

func validateStagedManagedAgentPlugin(tx managedPluginTransaction, plugin managedAgentPlugin, requiredProtocol int) error {
	raw, err := os.ReadFile(filepath.Join(tx.RuntimeStage, "package.json"))
	if err != nil {
		return fmt.Errorf("read staged managed Agent plugin %q metadata: %w", plugin.ID, err)
	}
	var metadata struct {
		Version string `json:"version"`
		A100    struct {
			MailToolProtocol int `json:"mailToolProtocol"`
		} `json:"a100"`
	}
	if json.Unmarshal(raw, &metadata) != nil || metadata.Version != plugin.Version {
		return fmt.Errorf("staged managed Agent plugin %q metadata does not match manifest", plugin.ID)
	}
	pluginRaw, err := os.ReadFile(filepath.Join(tx.RuntimeStage, "openclaw.plugin.json"))
	if err != nil {
		return fmt.Errorf("read staged managed Agent plugin %q definition: %w", plugin.ID, err)
	}
	var definition struct {
		ID string `json:"id"`
	}
	if json.Unmarshal(pluginRaw, &definition) != nil || definition.ID != plugin.ID {
		return fmt.Errorf("staged managed Agent plugin %q definition does not match manifest", plugin.ID)
	}
	if plugin.ID == "a100-mail" && metadata.A100.MailToolProtocol != requiredProtocol {
		return errors.New("staged a100-mail plugin protocol is incompatible with the package")
	}
	return nil
}

func activateManagedAgentPlugins(t *transaction) error {
	for _, plugin := range t.ManagedPlugins {
		for _, pair := range [][2]string{{plugin.SourceLive, plugin.SourceBackup}, {plugin.RuntimeLive, plugin.RuntimeBackup}} {
			if err := os.MkdirAll(filepath.Dir(pair[1]), 0700); err != nil {
				return err
			}
			if err := os.Rename(pair[0], pair[1]); err != nil {
				return fmt.Errorf("backup managed Agent plugin %q: %w", plugin.ID, err)
			}
			if err := syncDir(filepath.Dir(pair[0])); err != nil {
				return err
			}
		}
		for _, pair := range [][2]string{{plugin.SourceStage, plugin.SourceLive}, {plugin.RuntimeStage, plugin.RuntimeLive}} {
			if err := os.Rename(pair[0], pair[1]); err != nil {
				return fmt.Errorf("activate managed Agent plugin %q: %w", plugin.ID, err)
			}
			if err := syncDir(filepath.Dir(pair[1])); err != nil {
				return err
			}
		}
	}
	return nil
}

func validateManagedAgentPluginAccess(t *transaction) error {
	if strings.TrimSpace(t.WebUser) == "" {
		return errors.New("Gateway service user is unavailable for managed Agent plugin validation")
	}
	for _, plugin := range t.ManagedPlugins {
		for _, liveRoot := range []string{plugin.SourceLive, plugin.RuntimeLive} {
			if err := validateTreeAccessAsUser(liveRoot, t.WebUser); err != nil {
				return fmt.Errorf("managed Agent plugin %q is not accessible to Gateway user %q: %w", plugin.ID, t.WebUser, err)
			}
		}
	}
	return nil
}

func validateTreeAccessAsUser(root, username string) error {
	account, err := user.Lookup(username)
	if err != nil {
		return fmt.Errorf("resolve user: %w", err)
	}
	uid, err := strconv.Atoi(account.Uid)
	if err != nil {
		return errors.New("Gateway service user ID is invalid")
	}
	check := func(flag, candidate string) error {
		var command *exec.Cmd
		if os.Geteuid() == uid {
			command = exec.Command("test", flag, candidate)
		} else if os.Geteuid() != 0 {
			return errors.New("plugin access validation requires the Gateway user or root")
		} else {
			command = exec.Command("runuser", "-u", username, "--", "test", flag, candidate)
		}
		if output, err := command.CombinedOutput(); err != nil {
			return fmt.Errorf("test %s: %w: %s", flag, err, strings.TrimSpace(string(output)))
		}
		return nil
	}
	return filepath.Walk(root, func(candidate string, info os.FileInfo, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if info.Mode()&os.ModeSymlink != 0 {
			return errors.New("live managed Agent plugin contains a symbolic link")
		}
		if info.IsDir() {
			if err := check("-r", candidate); err != nil {
				return err
			}
			return check("-x", candidate)
		}
		if !info.Mode().IsRegular() {
			return errors.New("live managed Agent plugin contains an unsupported file")
		}
		return check("-r", candidate)
	})
}

func restoreManagedAgentPlugins(t *transaction) error {
	for index := len(t.ManagedPlugins) - 1; index >= 0; index-- {
		plugin := t.ManagedPlugins[index]
		for _, pair := range [][2]string{{plugin.SourceBackup, plugin.SourceLive}, {plugin.RuntimeBackup, plugin.RuntimeLive}} {
			if _, err := os.Stat(pair[0]); err != nil {
				continue
			}
			failed := pair[1] + ".failed-" + t.ID
			if err := os.Rename(pair[1], failed); err != nil && !errors.Is(err, os.ErrNotExist) {
				return err
			}
			if err := os.Rename(pair[0], pair[1]); err != nil {
				return err
			}
			_ = os.RemoveAll(failed)
			if err := syncDir(filepath.Dir(pair[1])); err != nil {
				return err
			}
		}
	}
	return nil
}

func runValidation(binary string) error {
	ctx, cancel := context.WithTimeout(context.Background(), webStartTimeout)
	defer cancel()
	command := exec.CommandContext(ctx, binary, "--upgrade-validate")
	output, err := command.CombinedOutput()
	if err != nil {
		return fmt.Errorf("%w: %s", err, strings.TrimSpace(string(output)))
	}
	return nil
}
func verifyOwnedWebProcess(pid int, root string) (string, error) {
	target, err := os.Readlink(fmt.Sprintf("/proc/%d/exe", pid))
	if err != nil {
		return "", fmt.Errorf("inspect web process: %w", err)
	}
	expected, err := filepath.EvalSymlinks(filepath.Join(root, "bin", "a100-web"))
	if err != nil {
		return "", err
	}
	actual, err := filepath.EvalSymlinks(target)
	if err != nil || actual != expected {
		return "", errors.New("web process does not belong to this supported installation")
	}
	info, err := os.Stat(fmt.Sprintf("/proc/%d", pid))
	if err != nil {
		return "", fmt.Errorf("inspect web process owner: %w", err)
	}
	stat, ok := info.Sys().(*syscall.Stat_t)
	if !ok {
		return "", errors.New("inspect web process owner")
	}
	owner, err := user.LookupId(fmt.Sprint(stat.Uid))
	if err != nil || owner.Username == "" {
		return "", errors.New("resolve web process owner")
	}
	return owner.Username, nil
}
func waitProcessExit(pid int, timeout time.Duration) error {
	until := time.Now().Add(timeout)
	for time.Now().Before(until) {
		if err := syscall.Kill(pid, 0); errors.Is(err, syscall.ESRCH) {
			return nil
		}
		if raw, err := os.ReadFile(fmt.Sprintf("/proc/%d/stat", pid)); err == nil {
			// An exited child remains a zombie until its parent reaps it.
			if end := strings.LastIndex(string(raw), ") "); end >= 0 && strings.HasPrefix(string(raw[end+2:]), "Z ") {
				return nil
			}
		}
		time.Sleep(250 * time.Millisecond)
	}
	return errors.New("timed out waiting for web service to stop")
}
func readWebAddress(pid int) (string, error) {
	raw, err := os.ReadFile(fmt.Sprintf("/proc/%d/cmdline", pid))
	if err != nil {
		return "", err
	}
	args := strings.Split(string(raw), "\x00")
	for i, arg := range args {
		if (arg == "-addr" || arg == "--addr") && i+1 < len(args) {
			return args[i+1], nil
		}
		if strings.HasPrefix(arg, "-addr=") || strings.HasPrefix(arg, "--addr=") {
			return strings.SplitN(arg, "=", 2)[1], nil
		}
	}
	return ":8080", nil
}

func startWeb(launcher, transactionID, webUser, stateDir string, address ...string) error {
	return startWebForUpgrade(launcher, transactionID, webUser, stateDir, false, address...)
}

func startFactoryResetWeb(launcher, transactionID, webUser, stateDir string, address ...string) error {
	return startWebForUpgrade(launcher, transactionID, webUser, stateDir, true, address...)
}

func startWebForUpgrade(launcher, transactionID, webUser, stateDir string, factoryReset bool, address ...string) error {
	ctx, cancel := context.WithTimeout(context.Background(), webStartTimeout)
	defer cancel()
	command := exec.CommandContext(ctx, launcher, "start")
	if os.Geteuid() == 0 && webUser != "" && webUser != "root" {
		// The launcher uses these two transaction-scoped variables to bypass
		// its own upgrade fence for this one controlled restart. runuser resets
		// environments unless explicitly told to preserve them.
		command = exec.CommandContext(ctx, "runuser", "--preserve-environment", "-u", webUser, "--", launcher, "start")
	}
	root := filepath.Dir(filepath.Dir(stateDir))
	factoryResetMode := "0"
	if factoryReset {
		factoryResetMode = "1"
	}
	command.Env = append(os.Environ(), "A100_RUNTIME_ROOT="+root, "A100_UPGRADE_HELPER_TRANSACTION="+transactionID, "A100_UPGRADE_STATE_DIR="+stateDir, "A100_UPGRADE_FACTORY_RESET_START="+factoryResetMode, "STA100_OPEN_BROWSER=0")
	if len(address) > 0 && address[0] != "" {
		command.Env = append(command.Env, "STA100_ADDR="+address[0])
	}
	if account, err := user.Lookup(webUser); err == nil {
		command.Env = append(command.Env, "HOME="+account.HomeDir, "USER="+account.Username, "LOGNAME="+account.Username)
	}
	output, err := command.CombinedOutput()
	if err != nil {
		if errors.Is(ctx.Err(), context.DeadlineExceeded) {
			return fmt.Errorf("start new web service timed out after %s", webStartTimeout)
		}
		return fmt.Errorf("start new web service: %w: %s", err, strings.TrimSpace(string(output)))
	}
	return nil
}

func controlGateway(root, stateDir, launcher, command, webUser, transactionID string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 210*time.Second)
	defer cancel()
	result := exec.CommandContext(ctx, launcher, command)
	result.Env = append(os.Environ(), "A100_RUNTIME_ROOT="+root, "A100_UPGRADE_STATE_DIR="+stateDir, "STA100_OPEN_BROWSER=0", "A100_UPGRADE_WEB_USER="+webUser, "A100_UPGRADE_HELPER_TRANSACTION="+transactionID)
	output, err := result.CombinedOutput()
	if err != nil {
		if errors.Is(ctx.Err(), context.DeadlineExceeded) {
			return fmt.Errorf("%s timed out", command)
		}
		return fmt.Errorf("%s: %w: %s", command, err, strings.TrimSpace(string(output)))
	}
	return nil
}

func waitHealthy(url string, timeout time.Duration) error {
	client := &http.Client{Timeout: 2 * time.Second}
	until := time.Now().Add(timeout)
	for time.Now().Before(until) {
		response, err := client.Get(url)
		if err == nil {
			var health struct {
				Status  string `json:"status"`
				Service string `json:"service"`
			}
			decodeErr := json.NewDecoder(io.LimitReader(response.Body, 4096)).Decode(&health)
			_ = response.Body.Close()
			if response.StatusCode == http.StatusOK && decodeErr == nil && health.Status == "ok" && health.Service == "a100-web" {
				return nil
			}
		}
		time.Sleep(time.Second)
	}
	return fmt.Errorf("new web service did not become healthy within %s", timeout)
}

// waitForServiceStability closes the gap between the first successful health
// response and committing a transaction. A program which exits immediately
// after its listener opens must still be rolled back while its backup exists.
// Gateway ownership is rechecked only for paths that intentionally restarted
// it (factory reset and managed-plugin replacement).
func waitForServiceStability(root, stateDir, healthURL, launcher string, t *transaction, checkGateway bool) error {
	deadline := time.Now().Add(webStabilityCheckTimeout)
	for {
		if err := waitHealthy(healthURL, 2*time.Second); err != nil {
			return fmt.Errorf("new Web did not remain healthy: %w", err)
		}
		if checkGateway {
			if err := controlGateway(root, stateDir, launcher, "upgrade-preflight-gateway", t.WebUser, t.ID); err != nil {
				return fmt.Errorf("Gateway did not remain owned and healthy: %w", err)
			}
		}
		if time.Now().After(deadline) {
			return nil
		}
		time.Sleep(webStabilityPollInterval)
	}
}

func rollback(root, stateDir string, t *transaction, launcher string, cause error) error {
	live := filepath.Join(root, "bin", "a100-web")
	var gatewayRestoreErr error
	t.Phase, t.Progress, t.Message = "rolling_back", 85, "升级未通过验收，正在恢复原版本和 Web 服务"
	// State/log failures must not prevent recovery of program files.
	_ = saveTransaction(stateDir, t)
	if _, err := os.Stat(t.BackupPath); err != nil {
		return fail(stateDir, t, fmt.Errorf("%v; rollback backup is unavailable: %w", cause, err))
	}
	// Stop only binaries belonging to this installation before restoring.
	// Otherwise a healthy new Web can keep the port and disguise a rollback.
	if err := stopOwnedWeb(root); err != nil {
		return fail(stateDir, t, fmt.Errorf("%v; stop Web for rollback: %w", cause, err))
	}
	if len(t.ManagedPlugins) > 0 {
		if err := controlGateway(root, stateDir, launcher, "upgrade-stop-gateway", t.WebUser, t.ID); err != nil {
			// Never move plugin directories while a Gateway may still be reading
			// them. Web recovery remains independent so the upgrade UI is not
			// stranded when an external Gateway owner must be corrected manually.
			gatewayRestoreErr = fmt.Errorf("stop Gateway for plugin rollback: %w", err)
		} else {
			if err := restoreManagedAgentPlugins(t); err != nil {
				gatewayRestoreErr = fmt.Errorf("restore managed Agent plugins: %w", err)
			}
			if err := controlGateway(root, stateDir, launcher, "upgrade-start-gateway", t.WebUser, t.ID); err != nil {
				if gatewayRestoreErr != nil {
					gatewayRestoreErr = fmt.Errorf("%v; restart old Gateway: %w", gatewayRestoreErr, err)
				} else {
					gatewayRestoreErr = fmt.Errorf("restart old Gateway: %w", err)
				}
			}
		}
	}
	// Keep the backup available until recovery is fully finished. Linking on
	// the same filesystem uses no extra payload blocks, and the final rename
	// atomically replaces the executable even after an interrupted rollback.
	temporary := filepath.Join(filepath.Dir(live), ".a100-web-rollback-"+newID())
	if err := os.Link(t.BackupPath, temporary); err != nil {
		return fail(stateDir, t, fmt.Errorf("%v; prepare rollback: %w", cause, err))
	}
	defer os.Remove(temporary)
	if moveErr := os.Rename(temporary, live); moveErr != nil {
		return fail(stateDir, t, fmt.Errorf("%v; rollback failed: %w", cause, moveErr))
	}
	if err := syncDir(filepath.Dir(live)); err != nil {
		return fail(stateDir, t, err)
	}
	if err := restoreInstalledRelease(stateDir, t.PreviousRelease, t.PreviousSequence, live); err != nil {
		return fail(stateDir, t, fmt.Errorf("restore old release record: %w", err))
	}
	if err := startWeb(launcher, t.ID, t.WebUser, stateDir, t.WebAddress); err != nil {
		return fail(stateDir, t, fmt.Errorf("%v; restart old Web: %w", cause, err))
	}
	if t.HealthURL != "" {
		if err := waitHealthy(t.HealthURL, webHealthCheckTimeout); err != nil {
			return fail(stateDir, t, fmt.Errorf("%v; old Web is unhealthy: %w", cause, err))
		}
	}
	if gatewayRestoreErr != nil {
		t.Phase, t.Progress, t.Message, t.CompletedAt = "failed", 100, "升级失败，A100 Web 已恢复；OpenClaw Gateway 未恢复，请检查升级日志", now()
		t.ErrorCode = "UPGRADE_GATEWAY_RESTORE_FAILED"
		t.Error = fmt.Sprintf("%v; %v", cause, gatewayRestoreErr)
		if err := saveTransaction(stateDir, t); err != nil {
			return fmt.Errorf("%v; record Gateway recovery failure: %w", gatewayRestoreErr, err)
		}
		return gatewayRestoreErr
	}
	t.Phase, t.Progress, t.Message, t.CompletedAt, t.Error, t.ErrorCode = "rolled_back", 100, "升级失败，已恢复原版本", now(), cause.Error(), "UPGRADE_ROLLED_BACK"
	return saveTransaction(stateDir, t)
}

func stopOwnedWeb(root string) error {
	paths, err := filepath.Glob("/proc/[0-9]*/exe")
	if err != nil {
		return err
	}
	for _, path := range paths {
		target, err := os.Readlink(path)
		if err != nil || strings.TrimSuffix(target, " (deleted)") != filepath.Join(root, "bin", "a100-web") {
			continue
		}
		var pid int
		if _, err := fmt.Sscanf(path, "/proc/%d/exe", &pid); err != nil {
			return err
		}
		if err := syscall.Kill(pid, syscall.SIGTERM); err != nil && !errors.Is(err, syscall.ESRCH) {
			return err
		}
		if err := waitProcessExit(pid, webStopTimeout); err != nil {
			return err
		}
	}
	return nil
}

func recover(root, stateDir, launcher string) error {
	root, stateDir, err := normalizePaths(root, stateDir)
	if err != nil {
		return err
	}
	lock, err := lockState(stateDir)
	if err != nil {
		return err
	}
	defer unlockState(lock)
	if launcher == "" {
		launcher = filepath.Join(root, "scripts", "sta100.sh")
	}
	t, err := readTransaction(stateDir)
	if err != nil {
		return err
	}
	defer func() {
		if t.Phase == "rolled_back" {
			cleanupTerminalFailureArtifacts(root, stateDir, managedImportedPackagePath(root, t.ID), &t)
		}
	}()
	if t.Action == "factory-reset" {
		return recoverFactoryReset(root, stateDir, &t, launcher)
	}
	if terminal(t.Phase) && !preserveRecoveryRetryable(t) {
		return nil
	}
	retryOldWeb := t.Phase == "failed" && t.ErrorCode == "UPGRADE_OLD_WEB_RESTART_FAILED"
	_, backupErr := os.Stat(t.BackupPath)
	if retryOldWeb || t.Phase == "accepted" || t.Phase == "validating" || t.Phase == "staged" || t.Phase == "quiescing" || (t.Phase == "replacing" && errors.Is(backupErr, os.ErrNotExist)) {
		failRecovery := func(cause error) error {
			_ = fail(stateDir, &t, cause)
			t.Message, t.ErrorCode = "升级失败，原程序已保留但服务恢复失败，请检查升级日志", "UPGRADE_OLD_WEB_RESTART_FAILED"
			_ = saveTransaction(stateDir, &t)
			return cause
		}
		var gatewayRestoreErr error
		if len(t.ManagedPlugins) > 0 {
			if err := controlGateway(root, stateDir, launcher, "upgrade-start-gateway", t.WebUser, t.ID); err != nil {
				gatewayRestoreErr = fmt.Errorf("restore old Gateway: %w", err)
			}
		}
		if err := startWeb(launcher, t.ID, t.WebUser, stateDir, t.WebAddress); err != nil {
			return failRecovery(err)
		}
		if t.HealthURL != "" {
			if err := waitHealthy(t.HealthURL, webHealthCheckTimeout); err != nil {
				return failRecovery(err)
			}
		}
		if gatewayRestoreErr != nil {
			t.Phase, t.Progress, t.Message, t.CompletedAt = "failed", 100, "升级失败，A100 Web 已恢复；OpenClaw Gateway 未恢复，请检查升级日志", now()
			t.ErrorCode, t.Error = "UPGRADE_GATEWAY_RESTORE_FAILED", gatewayRestoreErr.Error()
			if err := saveTransaction(stateDir, &t); err != nil {
				return err
			}
			return gatewayRestoreErr
		}
		t.Phase, t.Progress, t.Message, t.CompletedAt, t.ErrorCode = "rolled_back", 100, "升级在替换前中断，已保留原版本", now(), "UPGRADE_ROLLED_BACK"
		if err := saveTransaction(stateDir, &t); err != nil {
			return err
		}
		return nil
	}
	return rollback(root, stateDir, &t, launcher, errors.New("interrupted upgrade recovered"))
}

func preserveRecoveryRetryable(t transaction) bool {
	if t.Phase != "failed" {
		return false
	}
	switch t.ErrorCode {
	case "UPGRADE_OLD_WEB_RESTART_FAILED", "UPGRADE_ROLLBACK_FAILED", "UPGRADE_GATEWAY_RESTORE_FAILED":
		return true
	default:
		return false
	}
}

func recoverFactoryReset(root, stateDir string, t *transaction, launcher string) error {
	retryGateway := t.Phase == "failed" && t.ErrorCode == "UPGRADE_GATEWAY_RESTORE_FAILED"
	if terminal(t.Phase) && t.ErrorCode != "UPGRADE_ROLLBACK_FAILED" && t.ErrorCode != "UPGRADE_OLD_WEB_RESTART_FAILED" && !retryGateway {
		return nil
	}
	if retryGateway {
		if err := controlGateway(root, stateDir, launcher, "upgrade-start-gateway", t.WebUser, t.ID); err != nil {
			t.UpdatedAt = ""
			t.Error = fmt.Sprintf("retry old Gateway recovery: %v", err)
			if saveErr := saveTransaction(stateDir, t); saveErr != nil {
				return saveErr
			}
			return err
		}
		if err := startWeb(launcher, t.ID, t.WebUser, stateDir, t.WebAddress); err != nil {
			t.Phase, t.Progress, t.Message, t.CompletedAt = "failed", 100, "恢复出厂升级失败，OpenClaw Gateway 已恢复；A100 Web 未恢复，请检查升级日志", now()
			t.ErrorCode, t.Error = "UPGRADE_OLD_WEB_RESTART_FAILED", err.Error()
			_ = saveTransaction(stateDir, t)
			return err
		}
		if t.HealthURL != "" {
			if err := waitHealthy(t.HealthURL, webHealthCheckTimeout); err != nil {
				t.Phase, t.Progress, t.Message, t.CompletedAt = "failed", 100, "恢复出厂升级失败，OpenClaw Gateway 已恢复；A100 Web 未恢复，请检查升级日志", now()
				t.ErrorCode, t.Error = "UPGRADE_OLD_WEB_RESTART_FAILED", err.Error()
				_ = saveTransaction(stateDir, t)
				return err
			}
		}
		t.Phase, t.Progress, t.Message, t.CompletedAt = "rolled_back", 100, "恢复出厂升级失败，已恢复原版本和原数据", now()
		t.ErrorCode = "UPGRADE_ROLLED_BACK"
		return saveTransaction(stateDir, t)
	}
	if factoryHasBackup(t) {
		return rollbackFactoryReset(root, stateDir, t, launcher, errors.New("interrupted factory-reset upgrade recovered"), true)
	}
	// No managed directory has moved. The old runtime and data are still
	// authoritative, so recovery only restores services that may have been
	// stopped after the transaction reached its quiescing phase.
	gatewayRestoreErr := controlGateway(root, stateDir, launcher, "upgrade-start-gateway", t.WebUser, t.ID)
	if err := startWeb(launcher, t.ID, t.WebUser, stateDir, t.WebAddress); err != nil {
		return fail(stateDir, t, err)
	}
	if t.HealthURL != "" {
		if err := waitHealthy(t.HealthURL, webHealthCheckTimeout); err != nil {
			return fail(stateDir, t, err)
		}
	}
	if gatewayRestoreErr != nil {
		t.Phase, t.Progress, t.Message, t.CompletedAt = "failed", 100, "恢复出厂升级失败，A100 Web 已恢复；OpenClaw Gateway 未恢复，请检查升级日志", now()
		t.ErrorCode, t.Error = "UPGRADE_GATEWAY_RESTORE_FAILED", gatewayRestoreErr.Error()
		if err := saveTransaction(stateDir, t); err != nil {
			return err
		}
		return gatewayRestoreErr
	}
	t.Phase, t.Progress, t.Message, t.CompletedAt, t.ErrorCode = "rolled_back", 100, "恢复出厂升级在替换前中断，已保留原版本和原数据", now(), "UPGRADE_ROLLED_BACK"
	return saveTransaction(stateDir, t)
}

func factoryHasBackup(t *transaction) bool {
	if t.Factory == nil {
		return false
	}
	for _, component := range factoryRuntimeComponents {
		if _, err := os.Lstat(filepath.Join(t.Factory.BackupRoot, component)); err == nil {
			return true
		}
	}
	_, err := os.Lstat(t.Factory.DataBackup)
	return err == nil
}
func fail(stateDir string, t *transaction, cause error) error {
	failurePhase := t.Phase
	var errno syscall.Errno
	_ = errors.As(cause, &errno)
	t.SystemErrno = int(errno)
	t.Phase, t.Message, t.Error, t.ErrorCode, t.UpdatedAt, t.CompletedAt = "failed", "升级失败，未替换当前版本", cause.Error(), upgradeFailureCode(failurePhase), now(), now()
	// Keep the validation failure code used by recovery and cleanup. Only the
	// public message becomes specific; no manufacturer names are exposed.
	if failurePhase == "validating" && errors.Is(cause, errCustomerProfileMismatch) {
		t.Message = customerProfileMismatchMessage
	}
	if failurePhase == "rolling_back" {
		t.Message = "升级失败，回滚或旧服务恢复未完成，请检查升级日志并执行恢复命令"
	}
	_ = saveTransaction(stateDir, t)
	return cause
}

func validRequestedTransactionID(value string) bool {
	if len(value) != 24 {
		return false
	}
	for _, char := range value {
		if (char < '0' || char > '9') && (char < 'a' || char > 'f') {
			return false
		}
	}
	return true
}

func upgradeFailureCode(phase string) string {
	switch phase {
	case "accepted", "validating":
		return "UPGRADE_VALIDATION_FAILED"
	case "staged", "quiescing":
		return "UPGRADE_PREPARE_FAILED"
	case "replacing":
		return "UPGRADE_REPLACE_FAILED"
	case "restarting":
		return "UPGRADE_RESTART_FAILED"
	case "rolling_back":
		return "UPGRADE_ROLLBACK_FAILED"
	default:
		return "UPGRADE_INSTALL_FAILED"
	}
}
func terminal(phase string) bool {
	return phase == "committed" || phase == "rolled_back" || phase == "failed"
}

func cleanupCommittedArtifacts(root, packagePath string, t *transaction) error {
	if t == nil || !validRequestedTransactionID(t.ID) {
		return errors.New("committed transaction identifier is invalid")
	}
	transactionDir := filepath.Join(root, ".upgrade", t.ID)
	if !inside(root, transactionDir) {
		return errors.New("committed artifacts are outside the application root")
	}
	if err := removeManagedImportedPackage(root, packagePath, t.ID); err != nil {
		return err
	}
	if err := os.RemoveAll(transactionDir); err != nil {
		return fmt.Errorf("remove committed upgrade artifacts: %w", err)
	}
	return nil
}

// Failed transactions retain their files while recovery is still possible.
// Once rollback is complete, or a failure occurred before replacement began,
// stage and backup contents are dead data and may be removed safely.
func cleanupDiscardedTransactionArtifacts(root, stateDir string, t *transaction) {
	if t == nil || !validRequestedTransactionID(t.ID) {
		return
	}
	if t.Phase != "rolled_back" && !(t.Phase == "failed" && t.ErrorCode == "UPGRADE_VALIDATION_FAILED") {
		return
	}
	transactionDir := filepath.Join(root, ".upgrade", t.ID)
	if !inside(root, transactionDir) {
		return
	}
	if err := os.RemoveAll(transactionDir); err != nil {
		t.CleanupWarning = true
		_ = saveTransaction(stateDir, t)
		appendTransactionLog(stateDir, &transaction{ID: t.ID, Phase: "cleanup_warning", ErrorCode: "UPGRADE_CLEANUP_FAILED"})
	}
}

// cleanupTerminalFailureArtifacts always removes the controlled uploaded
// archive after an installation has failed: recovery never executes a package
// a second time. Stage and backup data are removed only after rollback is
// confirmed (or a pre-replacement validation failure), preserving evidence and
// recovery material for every other failed state.
func cleanupTerminalFailureArtifacts(root, stateDir, packagePath string, t *transaction) {
	if t == nil || !validRequestedTransactionID(t.ID) {
		return
	}
	if err := removeManagedImportedPackage(root, packagePath, t.ID); err != nil {
		t.CleanupWarning = true
		_ = saveTransaction(stateDir, t)
		appendTransactionLog(stateDir, &transaction{ID: t.ID, Phase: "cleanup_warning", ErrorCode: "UPGRADE_CLEANUP_FAILED"})
	}
	cleanupDiscardedTransactionArtifacts(root, stateDir, t)
}

func managedImportedPackagePath(root, transactionID string) string {
	return filepath.Join(root, ".upgrade", "incoming", transactionID+".zip")
}

// removeManagedImportedPackage removes only the two files allocated for this
// transaction in the application's import directory. It never accepts an
// arbitrary package path, which keeps cleanup safe even when the helper runs
// with administrator privileges.
func removeManagedImportedPackage(root, packagePath, transactionID string) error {
	if !validRequestedTransactionID(transactionID) {
		return errors.New("managed import transaction identifier is invalid")
	}
	incomingDir := filepath.Join(root, ".upgrade", "incoming")
	managedPackage := filepath.Join(incomingDir, transactionID+".zip")
	managedMetadata := filepath.Join(incomingDir, transactionID+".json")
	if filepath.Clean(packagePath) != managedPackage {
		return errors.New("package is outside the managed incoming directory")
	}
	if !inside(root, managedPackage) || !inside(root, managedMetadata) {
		return errors.New("managed import artifacts are outside the application root")
	}
	for _, path := range []string{managedPackage, managedMetadata} {
		if err := os.Remove(path); err != nil && !errors.Is(err, os.ErrNotExist) {
			return fmt.Errorf("remove managed imported upgrade artifact: %w", err)
		}
	}
	return syncDir(incomingDir)
}

func normalizePaths(root, stateDir string) (string, string, error) {
	if root == "" {
		return "", "", errors.New("release root is required")
	}
	cleanRoot, err := filepath.EvalSymlinks(root)
	if err != nil {
		return "", "", err
	}
	if filepath.Base(cleanRoot) == "." || !filepath.IsAbs(cleanRoot) {
		return "", "", errors.New("release root must be an absolute non-symlink path")
	}
	if stateDir == "" {
		stateDir = filepath.Join(cleanRoot, ".upgrade", "state")
	}
	cleanState := filepath.Clean(stateDir)
	if cleanState != filepath.Join(cleanRoot, ".upgrade", "state") {
		return "", "", errors.New("upgrade state directory is not supported for this installation")
	}
	if !filepath.IsAbs(cleanState) || !inside(cleanRoot, cleanState) {
		return "", "", errors.New("upgrade state directory must be within the release root")
	}
	return cleanRoot, cleanState, nil
}
func inside(root, path string) bool {
	relative, err := filepath.Rel(root, path)
	return err == nil && relative != ".." && !strings.HasPrefix(relative, ".."+string(os.PathSeparator))
}
func reserveSpace(path string, required int64) error {
	var stats syscall.Statfs_t
	if err := syscall.Statfs(path, &stats); err != nil {
		return err
	}
	available := int64(stats.Bavail) * int64(stats.Bsize)
	if available < required {
		return fmt.Errorf("insufficient disk space: need %d bytes, have %d bytes", required, available)
	}
	reserve, err := os.CreateTemp(path, ".upgrade-reserve-")
	if err != nil {
		return err
	}
	defer os.Remove(reserve.Name())
	// Truncate would create a sparse file on common Linux filesystems and can
	// therefore report success without reserving blocks needed for rollback.
	if err := syscall.Fallocate(int(reserve.Fd()), 0, 0, required); err != nil {
		reserve.Close()
		return fmt.Errorf("reserve upgrade disk space with fallocate: %w", err)
	}
	if err := reserve.Sync(); err != nil {
		reserve.Close()
		return err
	}
	return reserve.Close()
}
func lockState(state string) (*os.File, error) {
	f, err := os.OpenFile(filepath.Join(state, "upgrade.lock"), os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return nil, err
	}
	if err := syscall.Flock(int(f.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
		f.Close()
		return nil, errors.New("another upgrade helper is running")
	}
	return f, nil
}
func unlockState(f *os.File) { _ = syscall.Flock(int(f.Fd()), syscall.LOCK_UN); _ = f.Close() }
func saveTransaction(state string, t *transaction) error {
	t.UpdatedAt = now()
	raw, err := json.MarshalIndent(t, "", "  ")
	if err != nil {
		return err
	}
	tmp := filepath.Join(state, "current.json.tmp")
	// The state directory is root-owned and group-readable by the installation
	// user. Keep transaction records immutable to that user while making the
	// upgrade result and its fixed diagnostics inspectable without sudo.
	if err := os.WriteFile(tmp, raw, 0640); err != nil {
		return err
	}
	if err := os.Chmod(tmp, 0640); err != nil {
		return err
	}
	if err := syncFile(tmp); err != nil {
		return err
	}
	if err := os.Rename(tmp, filepath.Join(state, "current.json")); err != nil {
		return err
	}
	if err := savePublicStatus(state, t); err != nil {
		return err
	}
	if terminal(t.Phase) {
		// Audit history is public and non-authoritative. A failure here must not
		// undo a healthy program replacement or block recovery.
		_ = savePublicHistory(state, t)
	}
	if err := syncDir(state); err != nil {
		return err
	}
	appendTransactionLog(state, t)
	return nil
}

func savePublicStatus(state string, t *transaction) error {
	raw, err := json.Marshal(publicTransaction(t))
	if err != nil {
		return err
	}
	return savePublicJSON(filepath.Join(state, "public-status.json"), raw)
}

func publicTransaction(t *transaction) any {
	return struct {
		ID             string `json:"id"`
		AppVersion     string `json:"appVersion"`
		Action         string `json:"action"`
		Phase          string `json:"phase"`
		Progress       int    `json:"progress"`
		Message        string `json:"message"`
		StartedAt      string `json:"startedAt"`
		UpdatedAt      string `json:"updatedAt"`
		CompletedAt    string `json:"completedAt,omitempty"`
		ErrorCode      string `json:"errorCode,omitempty"`
		CleanupWarning bool   `json:"cleanupWarning,omitempty"`
	}{t.ID, t.AppVersion, t.Action, t.Phase, t.Progress, t.Message, t.StartedAt, t.UpdatedAt, t.CompletedAt, t.ErrorCode, t.CleanupWarning}
}

func savePublicHistory(state string, t *transaction) error {
	path := filepath.Join(state, "upgrade-history.json")
	var history []json.RawMessage
	if raw, err := os.ReadFile(path); err == nil {
		if err := json.Unmarshal(raw, &history); err != nil {
			return fmt.Errorf("decode public upgrade history: %w", err)
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		return err
	}
	entry, err := json.Marshal(publicTransaction(t))
	if err != nil {
		return err
	}
	updated := []json.RawMessage{entry}
	for _, item := range history {
		var previous struct {
			ID string `json:"id"`
		}
		if json.Unmarshal(item, &previous) == nil && previous.ID == t.ID {
			continue
		}
		updated = append(updated, item)
		if len(updated) == 20 {
			break
		}
	}
	raw, err := json.Marshal(updated)
	if err != nil {
		return err
	}
	return savePublicJSON(path, raw)
}

func savePublicJSON(path string, raw []byte) error {
	temporary := path + ".tmp"
	if err := os.WriteFile(temporary, raw, 0644); err != nil {
		return err
	}
	// sudo can run with umask 077. The public progress file must remain
	// readable by the Web user even though all private state stays 0600.
	if err := os.Chmod(temporary, 0644); err != nil {
		return err
	}
	if err := syncFile(temporary); err != nil {
		return err
	}
	if err := os.Rename(temporary, path); err != nil {
		return err
	}
	return syncDir(filepath.Dir(path))
}

// appendTransactionLog is intentionally best-effort. A diagnostic write must
// never interrupt an in-progress recovery or leave the application stopped.
// It contains only fixed phase data and error codes, never command output,
// package paths, uploaded content, credentials, or user configuration.
func appendTransactionLog(state string, t *transaction) {
	path := filepath.Join(state, "upgrade-helper.log")
	file, err := os.OpenFile(path, os.O_CREATE|os.O_APPEND|os.O_WRONLY|syscall.O_NOFOLLOW, 0640)
	if err != nil {
		return
	}
	defer file.Close()
	if err := file.Chmod(0640); err != nil {
		return
	}
	info, err := file.Stat()
	if err != nil || !info.Mode().IsRegular() {
		return
	}
	level := "INFO"
	if t.Phase == "failed" || t.Phase == "rolled_back" || strings.HasPrefix(t.Phase, "start_rejected_") {
		level = "ERROR"
	} else if t.Phase == "cleanup_warning" {
		level = "WARN"
	}
	_, _ = fmt.Fprintf(file, "%s [%s] transaction=%s phase=%s progress=%d error_code=%s errno=%d\n", time.Now().Format("2006-01-02 15:04:05"), level, t.ID, t.Phase, t.Progress, t.ErrorCode, t.SystemErrno)
}
func readTransaction(state string) (transaction, error) {
	var t transaction
	raw, err := os.ReadFile(filepath.Join(state, "current.json"))
	if err != nil {
		return t, err
	}
	err = json.Unmarshal(raw, &t)
	return t, err
}

func installedReleaseSequence(state string) (int64, error) {
	record, err := loadInstalledRelease(state)
	if errors.Is(err, os.ErrNotExist) {
		return 0, nil
	}
	if err != nil {
		return 0, err
	}
	return record.ReleaseSequence, nil
}

func loadInstalledRelease(state string) (installedRelease, error) {
	var record installedRelease
	raw, err := os.ReadFile(filepath.Join(state, "installed-release.json"))
	if err != nil {
		return record, err
	}
	if err := json.Unmarshal(raw, &record); err != nil {
		return record, fmt.Errorf("decode installed release record: %w", err)
	}
	return record, nil
}

func installedApplicationVersion(state string, installed installedRelease, installedErr error) (string, error) {
	if installedErr == nil {
		if installed.AppVersion == "" {
			return "", errors.New("installed offline release record is missing its application version")
		}
		return installed.AppVersion, nil
	}
	if !errors.Is(installedErr, os.ErrNotExist) {
		return "", installedErr
	}
	raw, err := os.ReadFile(filepath.Join(state, "deb-release.json"))
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return "", errors.New("installed application version baseline is unavailable; install a compatible full A100 Deb before factory reset")
		}
		return "", fmt.Errorf("read installed Deb release record: %w", err)
	}
	var record debRelease
	if err := json.Unmarshal(raw, &record); err != nil || record.DebVersion == "" {
		return "", errors.New("installed Deb release record is invalid")
	}
	return record.DebVersion, nil
}

// requireFactoryResetVersion permits a signed reset package to re-install the
// same application version, unlike preserve upgrades which require a strictly
// newer release sequence. The package still cannot downgrade application code.
func requireFactoryResetVersion(target, current string) error {
	comparison, err := compareApplicationVersions(target, current)
	if err != nil {
		return err
	}
	if comparison < 0 {
		return fmt.Errorf("factory-reset target version %q is older than installed application version %q", target, current)
	}
	return nil
}

// requirePreserveVersion prevents a preserve package from replacing a newer
// runtime with an older one after a factory reset. Release sequence protects
// against replaying the same preserve package, while the application version
// check protects against cross-path downgrades where a factory reset retained
// the previous preserve sequence.
func requirePreserveVersion(target, current string) error {
	comparison, err := compareApplicationVersions(target, current)
	if err != nil {
		return err
	}
	if comparison <= 0 {
		return fmt.Errorf("preserve target version %q must be newer than installed application version %q", target, current)
	}
	return nil
}

func compareApplicationVersions(left, right string) (int, error) {
	parse := func(value string) ([3]int64, error) {
		var parsed [3]int64
		core := strings.SplitN(value, "-", 2)[0]
		parts := strings.Split(core, ".")
		if len(parts) < 3 {
			return parsed, fmt.Errorf("invalid application version %q", value)
		}
		for index := range parsed {
			number, err := strconv.ParseInt(parts[index], 10, 64)
			if err != nil || number < 0 {
				return parsed, fmt.Errorf("invalid application version %q", value)
			}
			parsed[index] = number
		}
		return parsed, nil
	}
	a, err := parse(left)
	if err != nil {
		return 0, err
	}
	b, err := parse(right)
	if err != nil {
		return 0, err
	}
	for index := range a {
		if a[index] < b[index] {
			return -1, nil
		}
		if a[index] > b[index] {
			return 1, nil
		}
	}
	return 0, nil
}

func saveInstalledRelease(state string, t *transaction, binary string) error {
	return saveInstalledReleaseAtSequence(state, t, binary, t.ReleaseSequence)
}

// saveFactoryResetInstalledRelease records the verified factory runtime while
// retaining the prior preserve sequence. A factory reset is an intentional
// state reset, not a preserve-release installation, so its manifest sequence
// must not block the next preserve package with that same first sequence.
func saveFactoryResetInstalledRelease(state string, t *transaction, binary string, preserveSequence int64) error {
	return saveInstalledReleaseAtSequence(state, t, binary, preserveSequence)
}

func saveInstalledReleaseAtSequence(state string, t *transaction, binary string, releaseSequence int64) error {
	digest, err := fileSHA256(binary)
	if err != nil {
		return fmt.Errorf("hash installed web binary: %w", err)
	}
	record := installedRelease{
		AppVersion: t.AppVersion, ReleaseSequence: releaseSequence, PackageSHA256: t.PackageSHA256,
		PayloadSHA256: t.PayloadSHA256, BinarySHA256: digest, InstalledAt: now(),
	}
	return saveInstalledReleaseRecord(state, record)
}

func restoreInstalledRelease(state string, previous *installedRelease, sequence int64, binary string) error {
	if previous == nil {
		// A full Deb establishes the baseline in deb-release.json. Do not turn a
		// failed first offline upgrade into a malformed offline-release record;
		// factory-reset must continue to read the Deb version afterwards.
		for _, name := range []string{"installed-release.json", "installed-release-public.json"} {
			if err := os.Remove(filepath.Join(state, name)); err != nil && !errors.Is(err, os.ErrNotExist) {
				return fmt.Errorf("remove restored offline release record: %w", err)
			}
		}
		return syncDir(state)
	}
	digest, err := fileSHA256(binary)
	if err != nil {
		return fmt.Errorf("hash restored web binary: %w", err)
	}
	record := *previous
	record.ReleaseSequence = sequence
	record.BinarySHA256 = digest
	return saveInstalledReleaseRecord(state, record)
}

func saveInstalledReleaseRecord(state string, record installedRelease) error {
	raw, err := json.Marshal(record)
	if err != nil {
		return err
	}
	temporary := filepath.Join(state, "installed-release.json.tmp")
	if err := os.WriteFile(temporary, raw, 0640); err != nil {
		return err
	}
	if err := os.Chmod(temporary, 0640); err != nil {
		return err
	}
	if err := syncFile(temporary); err != nil {
		return err
	}
	if err := os.Rename(temporary, filepath.Join(state, "installed-release.json")); err != nil {
		return err
	}
	if err := syncDir(state); err != nil {
		return err
	}
	// The private record is authoritative for release sequencing. The public
	// copy is diagnostic only and must not trigger a rollback after health has
	// already been verified.
	_ = savePublicJSON(filepath.Join(state, "installed-release-public.json"), raw)
	return nil
}
func syncFile(path string) error {
	f, err := os.Open(path)
	if err != nil {
		return err
	}
	defer f.Close()
	return f.Sync()
}
func syncDir(path string) error {
	f, err := os.Open(path)
	if err != nil {
		return err
	}
	defer f.Close()
	return f.Sync()
}
func readZip(f *zip.File, limit int64) ([]byte, error) {
	if f == nil {
		return nil, os.ErrNotExist
	}
	reader, err := f.Open()
	if err != nil {
		return nil, err
	}
	defer reader.Close()
	data, err := io.ReadAll(io.LimitReader(reader, limit))
	if err != nil {
		return nil, err
	}
	if int64(len(data)) >= limit {
		return nil, errors.New("archive entry exceeds declared limit")
	}
	return data, nil
}
func hashZip(f *zip.File, expectedSize int64) (string, []byte, error) {
	reader, err := f.Open()
	if err != nil {
		return "", nil, err
	}
	defer reader.Close()
	hash := sha256.New()
	header := make([]byte, 0, 20)
	buffer := make([]byte, 128<<10)
	var total int64
	for {
		count, readErr := reader.Read(buffer)
		if count > 0 {
			total += int64(count)
			if total > expectedSize {
				return "", nil, errors.New("archive payload exceeds declared size")
			}
			if len(header) < 20 {
				needed := min(20-len(header), count)
				header = append(header, buffer[:needed]...)
			}
			if _, err := hash.Write(buffer[:count]); err != nil {
				return "", nil, err
			}
		}
		if errors.Is(readErr, io.EOF) {
			break
		}
		if readErr != nil {
			return "", nil, readErr
		}
	}
	if total != expectedSize {
		return "", nil, errors.New("archive payload size does not match manifest")
	}
	return hex.EncodeToString(hash.Sum(nil)), header, nil
}

func min(a, b int) int {
	if a < b {
		return a
	}
	return b
}
func parseChecksums(raw []byte) (map[string]string, error) {
	values := map[string]string{}
	for _, line := range strings.Split(strings.TrimSpace(string(raw)), "\n") {
		fields := strings.Fields(line)
		if len(fields) != 2 || len(fields[0]) != 64 || strings.Contains(fields[1], "..") {
			return nil, errors.New("checksums file is invalid")
		}
		if _, exists := values[fields[1]]; exists {
			return nil, errors.New("checksums file contains duplicate path")
		}
		values[fields[1]] = fields[0]
	}
	if len(values) == 0 || len(values) > 4096 {
		return nil, errors.New("checksums file has an invalid entry count")
	}
	return values, nil
}
func checkTargetBinary(data []byte, architecture string) error {
	if len(data) < 20 || string(data[:4]) != "\x7fELF" {
		return errors.New("web payload is not an ELF executable")
	}
	machine := uint16(data[18]) | uint16(data[19])<<8
	want := map[string]uint16{"amd64": 62, "arm64": 183}[architecture]
	if machine != want {
		return fmt.Errorf("web payload architecture does not match manifest")
	}
	return nil
}
func fileSHA256(path string) (string, error) {
	f, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer f.Close()
	h := sha256.New()
	_, err = io.Copy(h, f)
	return hex.EncodeToString(h.Sum(nil)), err
}
func sha256Text(raw []byte) string { sum := sha256.Sum256(raw); return hex.EncodeToString(sum[:]) }
func newID() string {
	raw := make([]byte, 12)
	if _, err := rand.Read(raw); err != nil {
		return fmt.Sprintf("%d", time.Now().UnixNano())
	}
	return time.Now().UTC().Format("20060102T150405Z") + "-" + hex.EncodeToString(raw)
}

// Upgrade state is inspected directly by local operators and support tooling.
// Preserve the machine's configured offset so those timestamps agree with the
// system clock, while retaining RFC3339's unambiguous, parseable form.
func now() string { return time.Now().Format(time.RFC3339Nano) }
func normalizedArch(value string) string {
	if value == "x86_64" {
		return "amd64"
	}
	if value == "aarch64" {
		return "arm64"
	}
	return value
}
func writeJSON(value any)                 { raw, _ := json.Marshal(value); fmt.Println(string(raw)) }
func fatalf(format string, values ...any) { fmt.Fprintf(os.Stderr, format+"\n", values...); os.Exit(1) }

// Keep sort imported while making intended manifest ordering explicit to the
// compiler; package generators use a single declared payload today.
var _ = sort.Strings
