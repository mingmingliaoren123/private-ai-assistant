// a100-upgrade-helper performs the filesystem part of an offline A100 update.
// It intentionally has no dependency on a100-web so the running web process
// never replaces its own executable.
package main

import (
	"archive/zip"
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
	"os"
	"os/exec"
	"os/user"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"syscall"
	"time"
)

const engineVersion = 2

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
	Payloads []payload `json:"payloads"`
}

type payload struct {
	Path   string `json:"path"`
	SHA256 string `json:"sha256"`
	Size   int64  `json:"size"`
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
	ID              string `json:"id"`
	PackageSHA256   string `json:"packageSha256"`
	AppVersion      string `json:"appVersion"`
	ReleaseSequence int64  `json:"releaseSequence"`
	Action          string `json:"action"`
	Phase           string `json:"phase"`
	Progress        int    `json:"progress"`
	Message         string `json:"message"`
	StartedAt       string `json:"startedAt"`
	UpdatedAt       string `json:"updatedAt"`
	CompletedAt     string `json:"completedAt,omitempty"`
	BackupPath      string `json:"backupPath,omitempty"`
	StagedPath      string `json:"stagedPath,omitempty"`
	Error           string `json:"error,omitempty"`
	WebUser         string `json:"webUser,omitempty"`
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
	fs.Parse(args)
	v, err := verifyPackage(*pkg, *root, *keys)
	if err != nil {
		fatalf("verify offline upgrade: %v", err)
	}
	writeJSON(v)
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
	fs.Parse(args)
	if err := installPreserve(*pkg, *root, *state, *keys, *webPID, *launcher, *healthURL); err != nil {
		fatalf("install offline upgrade: %v", err)
	}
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

func installPreserve(packagePath, root, stateDir, keyFile string, webPID int, launcher, healthURL string) (err error) {
	root, stateDir, err = normalizePaths(root, stateDir)
	if err != nil {
		return err
	}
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
	if err := requireInstallationIdentity(stateDir); err != nil {
		return err
	}
	if err := os.MkdirAll(stateDir, 0700); err != nil {
		return err
	}
	lock, err := lockState(stateDir)
	if err != nil {
		return err
	}
	defer unlockState(lock)
	if existing, readErr := readTransaction(stateDir); readErr == nil && !terminal(existing.Phase) {
		return fmt.Errorf("an upgrade is already active (transaction %s, phase %s)", existing.ID, existing.Phase)
	}
	v, err := verifyPackage(packagePath, root, keyFile)
	if err != nil {
		return err
	}
	identity, err := loadInstallationIdentity(stateDir)
	if err != nil {
		return err
	}
	if v.Manifest.Architecture != normalizedArch(runtime.GOARCH) {
		return fmt.Errorf("package architecture %q does not match this host", v.Manifest.Architecture)
	}
	if identity.Architecture != "" && identity.Architecture != v.Manifest.Architecture {
		return errors.New("package architecture does not match installation identity")
	}
	if identity.CustomerProfile != "" && identity.CustomerProfile != v.Manifest.CustomerProfile {
		return errors.New("package customer profile does not match installation identity")
	}
	if installed, readErr := installedReleaseSequence(stateDir); readErr != nil {
		return readErr
	} else if v.Manifest.ReleaseSequence <= installed {
		return fmt.Errorf("release sequence %d is not newer than installed sequence %d", v.Manifest.ReleaseSequence, installed)
	}
	if err := reserveSpace(root, int64(v.Manifest.Payloads[0].Size)*3+16<<20); err != nil {
		return err
	}

	t := transaction{ID: newID(), PackageSHA256: v.PackageSHA256, AppVersion: v.Manifest.AppVersion, ReleaseSequence: v.Manifest.ReleaseSequence, Action: "preserve", Phase: "validating", Progress: 10, Message: "升级包校验通过，正在准备暂存", StartedAt: now(), WebUser: webUser}
	if err := saveTransaction(stateDir, &t); err != nil {
		return err
	}
	stageRoot := filepath.Join(root, ".upgrade", t.ID)
	t.StagedPath = filepath.Join(stageRoot, "stage", "a100-web")
	t.BackupPath = filepath.Join(stageRoot, "backup", "a100-web")
	if err := os.MkdirAll(filepath.Dir(t.StagedPath), 0700); err != nil {
		return fail(stateDir, &t, err)
	}
	if err := extractPayload(packagePath, v.Manifest.Payloads[0], t.StagedPath); err != nil {
		return fail(stateDir, &t, err)
	}
	if err := runValidation(t.StagedPath); err != nil {
		return fail(stateDir, &t, fmt.Errorf("new web validation failed: %w", err))
	}
	t.Phase, t.Progress, t.Message = "staged", 35, "新版本已完成只读验收，正在等待服务排空"
	if err := saveTransaction(stateDir, &t); err != nil {
		return err
	}

	t.Phase, t.Progress, t.Message = "quiescing", 45, "正在停止 A100 Web 服务；OpenClaw Gateway 保持运行"
	if err := saveTransaction(stateDir, &t); err != nil {
		return err
	}
	if err := syscall.Kill(webPID, syscall.SIGTERM); err != nil {
		return fail(stateDir, &t, fmt.Errorf("stop running web: %w", err))
	}
	if err := waitProcessExit(webPID, 30*time.Second); err != nil {
		return fail(stateDir, &t, err)
	}
	if err := reserveSpace(root, int64(v.Manifest.Payloads[0].Size)*2+8<<20); err != nil {
		return fail(stateDir, &t, err)
	}

	live := filepath.Join(root, "bin", "a100-web")
	if err := os.MkdirAll(filepath.Dir(t.BackupPath), 0700); err != nil {
		return fail(stateDir, &t, err)
	}
	t.Phase, t.Progress, t.Message = "replacing", 60, "正在原子替换 A100 Web 程序"
	if err := saveTransaction(stateDir, &t); err != nil {
		return err
	}
	if err := os.Rename(live, t.BackupPath); err != nil {
		return fail(stateDir, &t, fmt.Errorf("backup current web: %w", err))
	}
	if err := os.Rename(t.StagedPath, live); err != nil {
		_ = os.Rename(t.BackupPath, live)
		return fail(stateDir, &t, fmt.Errorf("activate new web: %w", err))
	}
	if err := syncDir(filepath.Dir(live)); err != nil {
		return rollback(root, stateDir, &t, launcher, err)
	}
	t.Phase, t.Progress, t.Message = "restarting", 75, "正在启动新版本 A100 Web 服务"
	if err := saveTransaction(stateDir, &t); err != nil {
		return rollback(root, stateDir, &t, launcher, err)
	}
	if err := startWeb(launcher, t.ID, t.WebUser, stateDir); err != nil {
		return rollback(root, stateDir, &t, launcher, err)
	}
	if err := waitHealthy(healthURL, 30*time.Second); err != nil {
		return rollback(root, stateDir, &t, launcher, err)
	}
	t.Phase, t.Progress, t.Message, t.CompletedAt = "committed", 100, "升级完成，新版本服务运行正常", now()
	if err := saveTransaction(stateDir, &t); err != nil {
		return err
	}
	return saveInstalledReleaseSequence(stateDir, t.ReleaseSequence)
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
	if err := requireLocalToolProtocol(root, m.LocalToolProtocol); err != nil {
		return verification{}, err
	}
	checks, err := parseChecksums(checksums)
	if err != nil {
		return verification{}, err
	}
	if len(files) != 4 || files["manifest.sig"] == nil {
		return verification{}, errors.New("package contains files outside the preserve whitelist")
	}
	if len(m.Payloads) != 1 || m.Payloads[0].Path != "payload/app/a100-web" {
		return verification{}, errors.New("preserve package must contain exactly payload/app/a100-web")
	}
	p := m.Payloads[0]
	if checks[p.Path] != p.SHA256 {
		return verification{}, errors.New("payload checksum does not match manifest")
	}
	f := files[p.Path]
	if f == nil {
		return verification{}, errors.New("web payload is missing")
	}
	payloadDigest, header, err := hashZip(f, p.Size)
	if err != nil {
		return verification{}, fmt.Errorf("read web payload: %w", err)
	}
	if payloadDigest != p.SHA256 {
		return verification{}, errors.New("web payload checksum or size mismatch")
	}
	if err := checkTargetBinary(header, m.Architecture); err != nil {
		return verification{}, err
	}
	packageDigest, err := fileSHA256(packagePath)
	if err != nil {
		return verification{}, err
	}
	return verification{Manifest: m, PackageSHA256: packageDigest}, nil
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
	if m.OpenClawPolicy.Action != "preserve" || !m.OpenClawPolicy.PreserveState {
		return errors.New("replace-runtime packages are blocked by this helper version")
	}
	if m.StateMigrations.PlanID != "none" {
		return errors.New("preserve package must not declare state migrations")
	}
	if len(m.Database.FromSchemas) != 1 || m.Database.FromSchemas[0] != m.Database.TargetSchema {
		return errors.New("preserve package must keep the database schema unchanged")
	}
	if len(m.Payloads) != 1 || m.Payloads[0].SHA256 == "" || m.Payloads[0].Size <= 0 || m.Payloads[0].Size > 4<<30 {
		return errors.New("manifest payload declaration is invalid")
	}
	return nil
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

func extractPayload(packagePath string, p payload, target string) error {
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
			output, err := os.OpenFile(temporary, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0700)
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
			if err := os.Chmod(temporary, 0755); err != nil {
				_ = os.Remove(temporary)
				return err
			}
			return os.Rename(temporary, target)
		}
	}
	return errors.New("payload not found while staging")
}

func runValidation(binary string) error {
	command := exec.Command(binary, "--upgrade-validate")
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
		time.Sleep(250 * time.Millisecond)
	}
	return errors.New("timed out waiting for web service to stop")
}
func startWeb(launcher, transactionID, webUser, stateDir string) error {
	command := exec.Command(launcher, "start")
	if os.Geteuid() == 0 && webUser != "" && webUser != "root" {
		command = exec.Command("runuser", "-u", webUser, "--", launcher, "start")
	}
	command.Env = append(os.Environ(), "A100_UPGRADE_HELPER_TRANSACTION="+transactionID, "A100_UPGRADE_STATE_DIR="+stateDir)
	output, err := command.CombinedOutput()
	if err != nil {
		return fmt.Errorf("start new web service: %w: %s", err, strings.TrimSpace(string(output)))
	}
	return nil
}
func waitHealthy(url string, timeout time.Duration) error {
	until := time.Now().Add(timeout)
	for time.Now().Before(until) {
		command := exec.Command("curl", "-fsS", "--max-time", "2", url)
		if command.Run() == nil {
			return nil
		}
		time.Sleep(time.Second)
	}
	return errors.New("new web service did not become healthy within 30 seconds")
}

func rollback(root, stateDir string, t *transaction, launcher string, cause error) error {
	live := filepath.Join(root, "bin", "a100-web")
	if _, err := os.Stat(t.BackupPath); err != nil {
		return fail(stateDir, t, fmt.Errorf("%v; rollback backup is unavailable: %w", cause, err))
	}
	_ = os.Remove(live)
	if moveErr := os.Rename(t.BackupPath, live); moveErr != nil {
		return fail(stateDir, t, fmt.Errorf("%v; rollback failed: %w", cause, moveErr))
	}
	_ = syncDir(filepath.Dir(live))
	_ = startWeb(launcher, t.ID, t.WebUser, stateDir)
	t.Phase, t.Progress, t.Message, t.CompletedAt, t.Error = "rolled_back", 100, "升级失败，已恢复原版本", now(), cause.Error()
	return saveTransaction(stateDir, t)
}

func recover(root, stateDir, launcher string) error {
	root, stateDir, err := normalizePaths(root, stateDir)
	if err != nil {
		return err
	}
	t, err := readTransaction(stateDir)
	if err != nil {
		return err
	}
	if terminal(t.Phase) {
		return nil
	}
	if t.Phase == "validating" || t.Phase == "staged" || t.Phase == "quiescing" {
		t.Phase, t.Progress, t.Message, t.CompletedAt = "rolled_back", 100, "升级在替换前中断，已保留原版本", now()
		if err := saveTransaction(stateDir, &t); err != nil {
			return err
		}
		return startWeb(launcher, "", t.WebUser, stateDir)
	}
	return rollback(root, stateDir, &t, launcher, errors.New("interrupted upgrade recovered"))
}
func fail(stateDir string, t *transaction, cause error) error {
	t.Phase, t.Message, t.Error, t.UpdatedAt = "failed", "升级失败，未替换当前版本", cause.Error(), now()
	_ = saveTransaction(stateDir, t)
	return cause
}
func terminal(phase string) bool {
	return phase == "committed" || phase == "rolled_back" || phase == "failed"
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
		stateDir = filepath.Join(cleanRoot, "upgrade-state")
	}
	cleanState := filepath.Clean(stateDir)
	if cleanState != filepath.Join(cleanRoot, "upgrade-state") {
		if cleanRoot != "/opt/a100-private-ai-assistant" || cleanState != "/var/lib/a100-private-ai-assistant/upgrades" {
			return "", "", errors.New("upgrade state directory is not supported for this installation")
		}
	} else if !filepath.IsAbs(cleanState) || !inside(cleanRoot, cleanState) {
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
	if err := os.WriteFile(tmp, raw, 0600); err != nil {
		return err
	}
	if err := syncFile(tmp); err != nil {
		return err
	}
	if err := os.Rename(tmp, filepath.Join(state, "current.json")); err != nil {
		return err
	}
	if isDebStateDirectory(state) {
		if err := savePublicStatus(state, t); err != nil {
			return err
		}
	}
	return syncDir(state)
}

func isDebStateDirectory(state string) bool {
	return filepath.Clean(state) == "/var/lib/a100-private-ai-assistant/upgrades"
}

func savePublicStatus(state string, t *transaction) error {
	public := struct {
		ID          string `json:"id"`
		AppVersion  string `json:"appVersion"`
		Action      string `json:"action"`
		Phase       string `json:"phase"`
		Progress    int    `json:"progress"`
		Message     string `json:"message"`
		StartedAt   string `json:"startedAt"`
		UpdatedAt   string `json:"updatedAt"`
		CompletedAt string `json:"completedAt,omitempty"`
		Error       string `json:"error,omitempty"`
	}{t.ID, t.AppVersion, t.Action, t.Phase, t.Progress, t.Message, t.StartedAt, t.UpdatedAt, t.CompletedAt, t.Error}
	raw, err := json.Marshal(public)
	if err != nil {
		return err
	}
	temporary := filepath.Join(state, "public-status.json.tmp")
	if err := os.WriteFile(temporary, raw, 0644); err != nil {
		return err
	}
	if err := syncFile(temporary); err != nil {
		return err
	}
	return os.Rename(temporary, filepath.Join(state, "public-status.json"))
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
	raw, err := os.ReadFile(filepath.Join(state, "installed-release.json"))
	if errors.Is(err, os.ErrNotExist) {
		return 0, nil
	}
	if err != nil {
		return 0, err
	}
	var record struct {
		ReleaseSequence int64 `json:"releaseSequence"`
	}
	if err := json.Unmarshal(raw, &record); err != nil {
		return 0, fmt.Errorf("decode installed release record: %w", err)
	}
	return record.ReleaseSequence, nil
}

func saveInstalledReleaseSequence(state string, sequence int64) error {
	raw, err := json.Marshal(struct {
		ReleaseSequence int64  `json:"releaseSequence"`
		InstalledAt     string `json:"installedAt"`
	}{sequence, now()})
	if err != nil {
		return err
	}
	temporary := filepath.Join(state, "installed-release.json.tmp")
	if err := os.WriteFile(temporary, raw, 0600); err != nil {
		return err
	}
	if err := syncFile(temporary); err != nil {
		return err
	}
	if err := os.Rename(temporary, filepath.Join(state, "installed-release.json")); err != nil {
		return err
	}
	return syncDir(state)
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
	if len(values) != 1 {
		return nil, errors.New("checksums file does not match preserve package")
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
func now() string { return time.Now().UTC().Format(time.RFC3339Nano) }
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
