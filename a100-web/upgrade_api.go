package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"syscall"
	"time"
)

const maxOfflineUpgradeBytes int64 = 8 << 30
const minimumImportFreeBytes int64 = 64 << 20

const upgradeCustomerMismatchMessage = "升级包与当前应用所属厂家不一致，请选择同一厂家的升级包。当前程序和配置未更改。"

const upgradeHelperStartTimeout = 2 * time.Minute

const systemUpgradeRoot = "/opt/a100-private-ai-assistant"
const systemUpgradeAuthorizer = "/usr/libexec/a100-private-ai-assistant/a100-upgrade-authorize"

var upgradeIDPattern = regexp.MustCompile(`^[a-f0-9]{24}$`)

type importedUpgrade struct {
	ID           string          `json:"id"`
	PackagePath  string          `json:"-"`
	ImportedAt   string          `json:"importedAt"`
	Verification json.RawMessage `json:"verification"`
}

func (a *businessAPI) upgradeRouter(w http.ResponseWriter, r *http.Request, parts []string) {
	if len(parts) == 0 {
		writeAPIError(w, http.StatusNotFound, "API_NOT_FOUND", "升级接口不存在")
		return
	}
	switch parts[0] {
	case "status":
		if !allowMethod(w, r, http.MethodGet) {
			return
		}
		a.upgradeStatus(w, r)
	case "history":
		if !allowMethod(w, r, http.MethodGet) {
			return
		}
		a.upgradeHistory(w, r)
	case "import":
		if len(parts) == 1 {
			if !allowMutation(w, r, http.MethodPost) {
				return
			}
			a.importUpgrade(w, r)
			return
		}
		if len(parts) == 2 {
			if !allowMutation(w, r, http.MethodDelete) {
				return
			}
			a.cancelImportedUpgrade(w, r, parts[1])
			return
		}
		writeAPIError(w, http.StatusNotFound, "API_NOT_FOUND", "升级接口不存在")
	case "install":
		if !allowMutation(w, r, http.MethodPost) {
			return
		}
		a.installUpgrade(w, r)
	default:
		writeAPIError(w, http.StatusNotFound, "API_NOT_FOUND", "升级接口不存在")
	}
}

func (a *businessAPI) upgradeStatus(w http.ResponseWriter, _ *http.Request) {
	root, stateDir, err := upgradePaths()
	if err != nil {
		writeUpgradeError(w, err)
		return
	}
	raw, err := os.ReadFile(upgradePublicStatusPath(root, stateDir))
	if errors.Is(err, os.ErrNotExist) {
		state := map[string]any{"phase": "idle", "runtime": upgradeRuntimeState(root, stateDir)}
		attachPendingImport(state, root, stateDir)
		writeJSON(w, http.StatusOK, state)
		return
	}
	if err != nil {
		writeUpgradeError(w, err)
		return
	}
	var state map[string]any
	if err := json.Unmarshal(raw, &state); err != nil {
		writeAPIError(w, http.StatusServiceUnavailable, "UPGRADE_STATE_INVALID", "升级状态文件无效，请使用升级恢复命令处理")
		return
	}
	if phase, _ := state["phase"].(string); phase != "" && phase != "committed" && phase != "rolled_back" && phase != "failed" {
		if updatedAt, _ := state["updatedAt"].(string); upgradeStatusStale(updatedAt) {
			state["recoverySuggested"] = true
		}
	}
	state["runtime"] = upgradeRuntimeState(root, stateDir)
	attachPendingImport(state, root, stateDir)
	writeJSON(w, http.StatusOK, state)
}

func attachPendingImport(state map[string]any, root, stateDir string) {
	importDir, err := upgradeImportDir(root, stateDir)
	if err != nil {
		return
	}
	pending, err := pendingImportedUpgrade(importDir)
	if err != nil || pending == nil {
		return
	}
	var verification struct {
		Manifest struct {
			OpenClawPolicy struct {
				Action string `json:"action"`
			} `json:"openclawPolicy"`
		} `json:"manifest"`
	}
	_ = json.Unmarshal(pending.Verification, &verification)
	state["pendingImport"] = map[string]any{"uploadId": pending.ID, "importedAt": pending.ImportedAt, "action": verification.Manifest.OpenClawPolicy.Action}
}

func (a *businessAPI) upgradeHistory(w http.ResponseWriter, _ *http.Request) {
	root, stateDir, err := upgradePaths()
	if err != nil {
		writeUpgradeError(w, err)
		return
	}
	raw, err := os.ReadFile(filepath.Join(stateDir, "upgrade-history.json"))
	if errors.Is(err, os.ErrNotExist) {
		// Keep installations made before public history was introduced readable.
		raw, err = os.ReadFile(upgradePublicStatusPath(root, stateDir))
	}
	if errors.Is(err, os.ErrNotExist) {
		writeJSON(w, http.StatusOK, map[string]any{"items": []any{}, "total": 0})
		return
	}
	if err != nil {
		writeUpgradeError(w, err)
		return
	}
	var items []json.RawMessage
	if err := json.Unmarshal(raw, &items); err != nil {
		var item map[string]any
		if singleErr := json.Unmarshal(raw, &item); singleErr == nil {
			items = []json.RawMessage{raw}
		} else {
			writeAPIError(w, http.StatusServiceUnavailable, "UPGRADE_STATE_INVALID", "升级状态文件无效，请使用升级恢复命令处理")
			return
		}
	}
	if items == nil {
		writeAPIError(w, http.StatusServiceUnavailable, "UPGRADE_STATE_INVALID", "升级状态文件无效，请使用升级恢复命令处理")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items, "total": len(items)})
}

func (a *businessAPI) importUpgrade(w http.ResponseWriter, r *http.Request) {
	root, stateDir, err := upgradePaths()
	if err != nil {
		writeUpgradeError(w, err)
		return
	}
	if runtime := upgradeRuntimeState(root, stateDir); runtime["versionDrift"] == true {
		writeAPIError(w, http.StatusConflict, "UPGRADE_VERSION_DRIFT", "检测到磁盘程序、运行程序或安装记录版本不一致；请先重新启动 A100 或完成 Deb 安装恢复后再升级")
		return
	}
	importDir, err := upgradeImportDir(root, stateDir)
	if err != nil {
		writeUpgradeError(w, err)
		return
	}
	if err := os.MkdirAll(importDir, 0700); err != nil {
		writeUpgradeError(w, err)
		return
	}
	if err := cleanupOrphanedImportMetadata(importDir); err != nil {
		writeUpgradeError(w, err)
		return
	}
	if pending, err := pendingImportedUpgrade(importDir); err != nil {
		writeUpgradeError(w, err)
		return
	} else if pending != nil {
		writeAPIError(w, http.StatusConflict, "UPGRADE_PENDING_IMPORT", "已有已校验的升级包待安装或取消，请先处理后再导入")
		return
	}
	if r.ContentLength > 0 {
		available, err := availableDiskBytes(importDir)
		if err != nil {
			writeUpgradeError(w, err)
			return
		}
		if r.ContentLength > available-minimumImportFreeBytes {
			writeAPIError(w, http.StatusInsufficientStorage, "UPGRADE_IMPORT_SPACE_INSUFFICIENT", "磁盘空间不足，无法安全导入升级包")
			return
		}
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxOfflineUpgradeBytes+1)
	file, header, err := r.FormFile("file")
	if err != nil {
		writeAPIError(w, http.StatusBadRequest, "UPGRADE_PACKAGE_REQUIRED", "请选择有效的 .zip 离线升级包")
		return
	}
	defer file.Close()
	if !strings.HasSuffix(strings.ToLower(header.Filename), ".zip") {
		writeAPIError(w, http.StatusBadRequest, "UPGRADE_PACKAGE_TYPE_INVALID", "离线升级包必须是 .zip 文件")
		return
	}
	id, err := newUpgradeID()
	if err != nil {
		writeUpgradeError(w, err)
		return
	}
	packagePath := filepath.Join(importDir, id+".zip")
	target, err := os.OpenFile(packagePath, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		writeUpgradeError(w, err)
		return
	}
	keepImportedPackage := false
	defer func() {
		if keepImportedPackage {
			return
		}
		if cleanupErr := discardUnverifiedImportedUpgrade(importDir, id); cleanupErr != nil {
			// The upload is not usable until its verification record is written.
			// Keep cleanup failures in the server log rather than hiding the
			// original import error from the user.
			log.Printf("[WARN] offline upgrade import cleanup failed: %v", cleanupErr)
		}
	}()
	bytesWritten, copyErr := io.Copy(target, io.LimitReader(file, maxOfflineUpgradeBytes+1))
	closeErr := target.Close()
	if bytesWritten > maxOfflineUpgradeBytes {
		writeAPIError(w, http.StatusRequestEntityTooLarge, "UPGRADE_PACKAGE_TOO_LARGE", "离线升级包超过允许大小")
		return
	}
	if copyErr != nil || closeErr != nil {
		writeAPIError(w, http.StatusInsufficientStorage, "UPGRADE_IMPORT_WRITE_FAILED", "升级包写入失败，请检查磁盘空间和目录权限")
		return
	}
	helper, err := upgradeHelper(root)
	if err != nil {
		writeUpgradeError(w, err)
		return
	}
	verification, err := exec.CommandContext(r.Context(), helper, "verify", "--package", packagePath, "--root", root, "--state-dir", stateDir).Output()
	if err != nil {
		recordAPIErrorReason(w, "package_verification_failed")
		log.Printf("[WARN] offline upgrade import rejected: package verification failed")
		if strings.Contains(strings.ToLower(upgradeVerificationReason(err)), "package customer profile does not match installation identity") {
			writeAPIError(w, http.StatusBadRequest, "UPGRADE_CUSTOMER_MISMATCH", upgradeCustomerMismatchMessage)
			return
		}
		writeAPIError(w, http.StatusBadRequest, "UPGRADE_PACKAGE_REJECTED", "离线升级包校验失败："+offlineUpgradeVerificationFailureMessage(err))
		return
	}
	entry := importedUpgrade{ID: id, PackagePath: packagePath, ImportedAt: time.Now().UTC().Format(time.RFC3339Nano), Verification: json.RawMessage(verification)}
	if err := saveImportedUpgrade(importDir, entry); err != nil {
		writeUpgradeError(w, err)
		return
	}
	keepImportedPackage = true
	writeJSON(w, http.StatusOK, map[string]any{"uploadId": id, "phase": "verified", "statusCode": "UPGRADE_VERIFIED", "verification": json.RawMessage(verification), "message": "升级包校验通过，请确认安装"})
}

func (a *businessAPI) cancelImportedUpgrade(w http.ResponseWriter, _ *http.Request, id string) {
	if !upgradeIDPattern.MatchString(id) {
		writeAPIError(w, http.StatusBadRequest, "UPGRADE_UPLOAD_INVALID", "升级包标识无效")
		return
	}
	root, stateDir, err := upgradePaths()
	if err != nil {
		writeUpgradeError(w, err)
		return
	}
	importDir, err := upgradeImportDir(root, stateDir)
	if err != nil {
		writeUpgradeError(w, err)
		return
	}
	if upgradeTransactionActive(stateDir, id) {
		writeAPIError(w, http.StatusConflict, "UPGRADE_TRANSACTION_ACTIVE", "该升级包已进入安装流程，不能取消")
		return
	}
	if err := removeImportedUpgrade(importDir, id); err != nil {
		if errors.Is(err, os.ErrNotExist) {
			writeAPIError(w, http.StatusNotFound, "UPGRADE_PACKAGE_NOT_FOUND", "未找到可取消的升级包")
			return
		}
		writeUpgradeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"uploadId": id, "message": "已取消导入的升级包"})
}

func (a *businessAPI) installUpgrade(w http.ResponseWriter, r *http.Request) {
	var request struct {
		UploadID string `json:"uploadId"`
	}
	if err := decodeJSONBody(w, r, &request); err != nil {
		return
	}
	if !upgradeIDPattern.MatchString(request.UploadID) {
		writeAPIError(w, http.StatusBadRequest, "UPGRADE_UPLOAD_INVALID", "升级包标识无效")
		return
	}
	root, stateDir, err := upgradePaths()
	if err != nil {
		writeUpgradeError(w, err)
		return
	}
	if runtime := upgradeRuntimeState(root, stateDir); runtime["versionDrift"] == true {
		writeAPIError(w, http.StatusConflict, "UPGRADE_VERSION_DRIFT", "检测到磁盘程序、运行程序或安装记录版本不一致；请先重新启动 A100 或完成 Deb 安装恢复后再升级")
		return
	}
	importDir, err := upgradeImportDir(root, stateDir)
	if err != nil {
		writeUpgradeError(w, err)
		return
	}
	entry, err := loadImportedUpgrade(importDir, request.UploadID)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			recordAPIErrorReason(w, "import_metadata_missing")
		} else {
			recordAPIErrorReason(w, "import_metadata_invalid")
		}
		writeAPIError(w, http.StatusNotFound, "UPGRADE_PACKAGE_NOT_FOUND", "未找到已校验的升级包，请重新导入")
		return
	}
	if _, err := os.Stat(entry.PackagePath); err != nil {
		if errors.Is(err, os.ErrNotExist) {
			recordAPIErrorReason(w, "verified_package_missing")
		} else {
			recordAPIErrorReason(w, "verified_package_unavailable")
		}
		writeAPIError(w, http.StatusNotFound, "UPGRADE_PACKAGE_NOT_FOUND", "已校验的升级包已不存在，请重新导入")
		return
	}
	helper, err := upgradeHelper(root)
	if err != nil {
		writeUpgradeError(w, err)
		return
	}
	launcher := upgradeRuntimeLauncher(root)
	arguments := []string{"install", "--background", "--transaction-id", entry.ID, "--package", entry.PackagePath, "--root", root, "--state-dir", stateDir, "--web-pid", fmt.Sprint(os.Getpid()), "--launcher", launcher}
	ctx, cancel := context.WithTimeout(r.Context(), upgradeHelperStartTimeout)
	defer cancel()
	command := exec.CommandContext(ctx, helper, arguments...)
	usesSudoAuthorization := root == systemUpgradeRoot && os.Geteuid() != 0
	if usesSudoAuthorization {
		authorizer, err := upgradeAuthorizer(root)
		if err != nil {
			writeUpgradeError(w, err)
			return
		}
		// The Deb grants the installation user NOPASSWD access to this one
		// root-owned authorizer only. It accepts only the fixed transaction
		// argument contract below, then execs the stable Helper as root.
		command = exec.CommandContext(ctx, "sudo", append([]string{"-n", authorizer}, arguments...)...)
	}
	// This short-lived command returns only after PolicyKit has authorized the
	// operation and Helper has durably written the accepted transaction. The
	// actual install runs in its detached worker. Do not expose command output:
	// it can contain filesystem paths or other host diagnostics.
	if output, err := command.Output(); err != nil {
		if errors.Is(ctx.Err(), context.DeadlineExceeded) {
			recordAPIErrorReason(w, "helper_authorization_timeout")
			writeAPIError(w, http.StatusGatewayTimeout, "UPGRADE_HELPER_START_TIMEOUT", "管理员授权或升级服务启动超时；升级未开始，请检查升级日志后重试")
			return
		}
		failure := classifyUpgradeStartFailure(output, err, usesSudoAuthorization)
		recordAPIErrorReason(w, failure.reason)
		log.Printf("[ERROR] offline upgrade start rejected: transaction=%s code=%s reason=%s exit_code=%d errno=%d", entry.ID, failure.code, failure.reason, failure.exitCode, failure.errno)
		writeAPIError(w, failure.status, failure.code, failure.message)
		return
	}
	writeJSON(w, http.StatusAccepted, map[string]any{"phase": "accepted", "uploadId": entry.ID, "message": "正在升级，当前页面将在新版本服务恢复后自动刷新"})
}

func upgradeRuntimeLauncher(root string) string {
	launcher := filepath.Join(root, "scripts", "sta100.sh")
	if root != systemUpgradeRoot {
		return launcher
	}
	stable := "/usr/libexec/a100-private-ai-assistant/a100-runtime-launcher"
	if info, err := os.Stat(stable); err == nil && info.Mode().IsRegular() && info.Mode()&0111 != 0 {
		return stable
	}
	return launcher
}

type upgradeStartFailure struct {
	status   int
	code     string
	reason   string
	message  string
	exitCode int
	errno    int
}

// Helper stdout is a fixed diagnostic protocol. Never log sudo stderr,
// command lines or arbitrary Helper error text (they may contain secrets).
func classifyUpgradeStartFailure(output []byte, err error, usesSudoAuthorization bool) upgradeStartFailure {
	f := upgradeStartFailure{http.StatusServiceUnavailable, "UPGRADE_HELPER_START_FAILED", "helper_start_failed", "升级服务启动失败；请检查 A100 Web 日志中的错误码和失败阶段", -1, 0}
	var exitError *exec.ExitError
	if errors.As(err, &exitError) {
		f.exitCode = exitError.ExitCode()
	}
	var report struct {
		Code  string `json:"errorCode"`
		Stage string `json:"stage"`
		Errno int    `json:"errno"`
	}
	if json.Unmarshal(output, &report) == nil {
		messages := map[string]string{
			"UPGRADE_WEB_IDENTITY_INVALID":    "无法确认当前 A100 Web 进程归属；升级未开始，请检查 Web 日志",
			"UPGRADE_INSTALLATION_INVALID":    "安装身份记录缺失或无效；升级未开始，请重新安装支持离线升级的完整 Deb",
			"UPGRADE_PACKAGE_UNAVAILABLE":     "升级服务无法读取导入的包；请检查 .upgrade/incoming 权限后重新导入",
			"UPGRADE_STATE_PERMISSION_DENIED": "升级服务无权访问 .upgrade/state；请检查安装目录权限及管理员授权",
			"UPGRADE_STATE_WRITE_FAILED":      "升级状态无法写入；请检查磁盘空间及 .upgrade/state 权限",
			"UPGRADE_TRANSACTION_CONFLICT":    "已有升级事务正在执行或需要恢复；请查看升级状态和日志，不要重复安装",
			"UPGRADE_WORKER_START_FAILED":     "独立升级任务无法启动；请检查 .upgrade/state/upgrade-helper.log",
		}
		stages := map[string]bool{"web_identity": true, "installation": true, "package": true, "state": true, "lock": true, "transaction": true, "accepted": true, "worker": true}
		if message, ok := messages[report.Code]; ok && stages[report.Stage] {
			f.code, f.reason, f.message, f.errno = report.Code, "helper_"+report.Stage, message, report.Errno
			if report.Code == "UPGRADE_TRANSACTION_CONFLICT" {
				f.status = http.StatusConflict
			}
			return f
		}
	}
	if errors.Is(err, exec.ErrNotFound) {
		f.code, f.reason, f.message = "UPGRADE_AUTH_EXECUTABLE_MISSING", "authorization_command_missing", "未安装 sudo 或升级组件；请重新安装完整 Deb"
	} else if usesSudoAuthorization && exitError != nil {
		f.code, f.reason, f.message = "UPGRADE_SUDO_NOT_AUTHORIZED", "sudo_authorization_missing", "当前安装用户未获得离线升级权限；请重新安装完整 Deb 后重试"
	} else if exitError != nil && exitError.ExitCode() == 126 {
		f.code, f.reason, f.message = "UPGRADE_AUTH_CANCELLED", "authorization_cancelled", "管理员授权已取消；升级未开始，可以重新确认安装"
	} else if exitError != nil && exitError.ExitCode() == 127 {
		f.code, f.reason, f.message = "UPGRADE_AUTH_UNAVAILABLE", "authorization_unavailable", "升级授权工具不可用；请检查完整 Deb 安装和 sudo 配置"
	}
	return f
}

func upgradeImportDir(root, stateDir string) (string, error) {
	if stateDir != filepath.Join(root, ".upgrade", "state") {
		return "", errors.New("升级导入目录不是受支持的安装状态目录")
	}
	return filepath.Join(root, ".upgrade", "incoming"), nil
}

func upgradePublicStatusPath(_ string, stateDir string) string {
	return filepath.Join(stateDir, "public-status.json")
}

func upgradePaths() (string, string, error) {
	executable, err := os.Executable()
	if err != nil {
		return "", "", err
	}
	executable, err = filepath.EvalSymlinks(executable)
	if err != nil {
		return "", "", err
	}
	return resolveUpgradePaths(executable, os.Getenv("A100_UPGRADE_STATE_DIR"))
}

func resolveUpgradePaths(executable, configuredState string) (string, string, error) {
	if filepath.Base(executable) != "a100-web" || filepath.Base(filepath.Dir(executable)) != "bin" {
		return "", "", errors.New("当前 Web 不是受支持安装的一部分，不能执行原地离线升级")
	}
	root := filepath.Dir(filepath.Dir(executable))
	state := strings.TrimSpace(configuredState)
	if state == "" {
		state = filepath.Join(root, ".upgrade", "state")
	}
	state = filepath.Clean(state)
	if state != filepath.Join(root, ".upgrade", "state") {
		return "", "", errors.New("升级状态目录不是受支持的安装状态目录")
	}
	return root, state, nil
}

func upgradeHelper(root string) (string, error) {
	candidates := []string{strings.TrimSpace(os.Getenv("STA100_UPGRADE_HELPER"))}
	if root == systemUpgradeRoot {
		candidates = append(candidates, "/usr/libexec/a100-private-ai-assistant/a100-upgrade-helper")
	}
	candidates = append(candidates, filepath.Join(root, "bin", "a100-upgrade-helper"))
	for _, candidate := range candidates {
		if candidate == "" {
			continue
		}
		info, err := os.Stat(candidate)
		if err == nil && info.Mode().IsRegular() && info.Mode()&0111 != 0 {
			return candidate, nil
		}
	}
	return "", errors.New("未安装 a100-upgrade-helper；请安装支持离线升级的完整 A100 包")
}

func upgradeAuthorizer(root string) (string, error) {
	if root != systemUpgradeRoot {
		return "", errors.New("当前安装不需要系统升级授权程序")
	}
	info, err := os.Stat(systemUpgradeAuthorizer)
	if err != nil || !info.Mode().IsRegular() || info.Mode()&0111 == 0 {
		return "", errors.New("未安装受限 sudo 升级授权程序；请重新安装支持离线升级的完整 A100 包")
	}
	return systemUpgradeAuthorizer, nil
}

func saveImportedUpgrade(directory string, entry importedUpgrade) error {
	if err := os.MkdirAll(directory, 0700); err != nil {
		return err
	}
	raw, err := json.Marshal(entry)
	if err != nil {
		return err
	}
	temporary := filepath.Join(directory, entry.ID+".json.tmp")
	if err := os.WriteFile(temporary, raw, 0600); err != nil {
		return err
	}
	return os.Rename(temporary, filepath.Join(directory, entry.ID+".json"))
}

func pendingImportedUpgrade(directory string) (*importedUpgrade, error) {
	entries, err := os.ReadDir(directory)
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	for _, entry := range entries {
		name := entry.Name()
		if entry.IsDir() || !strings.HasSuffix(name, ".json") || !upgradeIDPattern.MatchString(strings.TrimSuffix(name, ".json")) {
			continue
		}
		id := strings.TrimSuffix(name, ".json")
		imported, err := loadImportedUpgrade(directory, id)
		if err != nil {
			return nil, err
		}
		if info, err := os.Stat(imported.PackagePath); err == nil && info.Mode().IsRegular() {
			return &imported, nil
		} else if err != nil {
			return nil, err
		}
	}
	return nil, nil
}

func cleanupOrphanedImportMetadata(directory string) error {
	entries, err := os.ReadDir(directory)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	for _, entry := range entries {
		name := entry.Name()
		if entry.IsDir() || !strings.HasSuffix(name, ".json") || !upgradeIDPattern.MatchString(strings.TrimSuffix(name, ".json")) {
			continue
		}
		id := strings.TrimSuffix(name, ".json")
		if _, err := os.Stat(filepath.Join(directory, id+".zip")); errors.Is(err, os.ErrNotExist) {
			if err := os.Remove(filepath.Join(directory, name)); err != nil && !errors.Is(err, os.ErrNotExist) {
				return err
			}
		} else if err != nil {
			return err
		}
	}
	return nil
}

func removeImportedUpgrade(directory, id string) error {
	metadata := filepath.Join(directory, id+".json")
	packagePath := filepath.Join(directory, id+".zip")
	if _, err := os.Stat(metadata); err != nil {
		return err
	}
	if err := os.Remove(packagePath); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	return os.Remove(metadata)
}

// discardUnverifiedImportedUpgrade is used only before an upload has become a
// verified, pending upgrade. All targets are derived from the generated ID,
// never from a browser-supplied path.
func discardUnverifiedImportedUpgrade(directory, id string) error {
	if !upgradeIDPattern.MatchString(id) {
		return errors.New("invalid generated upgrade upload identifier")
	}
	for _, name := range []string{id + ".zip", id + ".json", id + ".json.tmp"} {
		if err := os.Remove(filepath.Join(directory, name)); err != nil && !errors.Is(err, os.ErrNotExist) {
			return err
		}
	}
	return syncUpgradeImportDir(directory)
}

func syncUpgradeImportDir(directory string) error {
	file, err := os.Open(directory)
	if err != nil {
		return err
	}
	defer file.Close()
	return file.Sync()
}

func upgradeTransactionActive(stateDir, id string) bool {
	raw, err := os.ReadFile(filepath.Join(stateDir, "public-status.json"))
	if err != nil {
		return false
	}
	var status struct {
		ID    string `json:"id"`
		Phase string `json:"phase"`
	}
	return json.Unmarshal(raw, &status) == nil && status.ID == id && status.Phase != "" && status.Phase != "committed" && status.Phase != "rolled_back" && status.Phase != "failed"
}

func availableDiskBytes(path string) (int64, error) {
	var stats syscall.Statfs_t
	if err := syscall.Statfs(path, &stats); err != nil {
		return 0, err
	}
	return int64(stats.Bavail) * int64(stats.Bsize), nil
}

func upgradeStatusStale(value string) bool {
	updatedAt, err := time.Parse(time.RFC3339Nano, value)
	return err == nil && time.Since(updatedAt) > 2*time.Minute
}

func upgradeRuntimeState(root, stateDir string) map[string]any {
	runtime := map[string]any{"runningVersion": appVersion}
	if digest, err := digestPath("/proc/self/exe"); err == nil {
		runtime["runningBinarySha256"] = digest
	}
	if digest, err := digestPath(filepath.Join(root, "bin", "a100-web")); err == nil {
		runtime["diskBinarySha256"] = digest
	}
	for _, name := range []string{"installed-release-public.json", "deb-release.json"} {
		if raw, err := os.ReadFile(filepath.Join(stateDir, name)); err == nil {
			var record map[string]any
			if json.Unmarshal(raw, &record) == nil {
				runtime[strings.TrimSuffix(name, ".json")] = record
			}
		}
	}
	running, _ := runtime["runningBinarySha256"].(string)
	disk, _ := runtime["diskBinarySha256"].(string)
	drift := running != "" && disk != "" && running != disk
	if installed, ok := runtime["installed-release-public"].(map[string]any); ok {
		if expected, _ := installed["binarySha256"].(string); expected != "" && disk != "" && expected != disk {
			drift = true
		}
	}
	runtime["versionDrift"] = drift
	return runtime
}

func digestPath(path string) (string, error) {
	file, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer file.Close()
	hash := sha256.New()
	if _, err := io.Copy(hash, file); err != nil {
		return "", err
	}
	return fmt.Sprintf("%x", hash.Sum(nil)), nil
}

func loadImportedUpgrade(directory, id string) (importedUpgrade, error) {
	var entry importedUpgrade
	raw, err := os.ReadFile(filepath.Join(directory, id+".json"))
	if err != nil {
		return entry, err
	}
	if err := json.Unmarshal(raw, &entry); err != nil {
		return entry, err
	}
	if entry.ID != id {
		return entry, errors.New("invalid imported package metadata")
	}
	// PackagePath is deliberately excluded from persisted metadata. Derive it
	// from the validated upload ID and controlled import directory instead of
	// trusting a path serialized by the Web process.
	entry.PackagePath = filepath.Join(directory, id+".zip")
	return entry, nil
}

func newUpgradeID() (string, error) {
	var value [12]byte
	if _, err := rand.Read(value[:]); err != nil {
		return "", err
	}
	return hex.EncodeToString(value[:]), nil
}

func upgradeHealthURL(r *http.Request) string {
	host := r.Host
	if host == "" {
		host = "127.0.0.1:18080"
	}
	if !strings.Contains(host, ":") {
		host += ":18080"
	}
	return "http://127.0.0.1:" + strings.Split(host, ":")[len(strings.Split(host, ":"))-1] + "/api/health"
}

func commandError(err error) string {
	var exitError *exec.ExitError
	if errors.As(err, &exitError) && len(exitError.Stderr) > 0 {
		return strings.TrimSpace(string(exitError.Stderr))
	}
	return err.Error()
}

func upgradeVerificationReason(err error) string {
	return strings.TrimSpace(commandError(err))
}

// Keep package verification errors stable and localizable. Helper stderr is
// intentionally kept in the server log only: it can contain implementation
// detail and otherwise produces mixed Chinese/English UI messages.
func offlineUpgradeVerificationFailureMessage(err error) string {
	detail := strings.ToLower(upgradeVerificationReason(err))
	switch {
	case strings.Contains(detail, "package size is invalid"):
		return "升级包大小无效"
	case strings.Contains(detail, "unsupported offline upgrade package format"):
		return "升级包格式不受支持"
	case strings.Contains(detail, "signature") || strings.Contains(detail, "signing key"):
		return "升级包签名校验失败"
	case strings.Contains(detail, "architecture"):
		return "升级包架构与当前设备不匹配"
	case strings.Contains(detail, "customer profile"):
		return "升级包客户配置与当前安装不匹配"
	case strings.Contains(detail, "local tool protocol"):
		return "升级包与当前本地工具协议不兼容"
	case strings.Contains(detail, "checksum") || strings.Contains(detail, "digest") || strings.Contains(detail, "payload changed"):
		return "升级包摘要校验失败"
	case strings.Contains(detail, "zip") || strings.Contains(detail, "archive") || strings.Contains(detail, "manifest"):
		return "升级包内容无效"
	default:
		return "升级包校验失败，请确认选择的是完整且匹配当前设备的离线升级包"
	}
}

func writeUpgradeError(w http.ResponseWriter, err error) {
	writeAPIError(w, http.StatusServiceUnavailable, "UPGRADE_UNAVAILABLE", "离线升级服务不可用："+err.Error())
}
