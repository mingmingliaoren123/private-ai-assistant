package main

import (
	"context"
	"crypto/rand"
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
	"time"
)

const maxOfflineUpgradeBytes int64 = 8 << 30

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
		if !allowMutation(w, r, http.MethodPost) {
			return
		}
		a.importUpgrade(w, r)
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
		writeJSON(w, http.StatusOK, map[string]any{"phase": "idle"})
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
	writeJSON(w, http.StatusOK, state)
}

func (a *businessAPI) upgradeHistory(w http.ResponseWriter, _ *http.Request) {
	root, stateDir, err := upgradePaths()
	if err != nil {
		writeUpgradeError(w, err)
		return
	}
	raw, err := os.ReadFile(upgradePublicStatusPath(root, stateDir))
	if errors.Is(err, os.ErrNotExist) {
		writeJSON(w, http.StatusOK, map[string]any{"items": []any{}, "total": 0})
		return
	}
	if err != nil {
		writeUpgradeError(w, err)
		return
	}
	var item map[string]any
	if err := json.Unmarshal(raw, &item); err != nil {
		writeAPIError(w, http.StatusServiceUnavailable, "UPGRADE_STATE_INVALID", "升级状态文件无效，请使用升级恢复命令处理")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": []any{item}, "total": 1})
}

func (a *businessAPI) importUpgrade(w http.ResponseWriter, r *http.Request) {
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
	if err := os.MkdirAll(importDir, 0700); err != nil {
		writeUpgradeError(w, err)
		return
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
	bytesWritten, copyErr := io.Copy(target, io.LimitReader(file, maxOfflineUpgradeBytes+1))
	closeErr := target.Close()
	if copyErr != nil || closeErr != nil || bytesWritten > maxOfflineUpgradeBytes {
		_ = os.Remove(packagePath)
		writeAPIError(w, http.StatusRequestEntityTooLarge, "UPGRADE_PACKAGE_TOO_LARGE", "离线升级包超过允许大小")
		return
	}
	helper, err := upgradeHelper(root)
	if err != nil {
		_ = os.Remove(packagePath)
		writeUpgradeError(w, err)
		return
	}
	verification, err := exec.CommandContext(r.Context(), helper, "verify", "--package", packagePath, "--root", root).Output()
	if err != nil {
		_ = os.Remove(packagePath)
		recordAPIErrorReason(w, "package_verification_failed")
		log.Printf("[WARN] offline upgrade import rejected: package verification failed")
		writeAPIError(w, http.StatusBadRequest, "UPGRADE_PACKAGE_REJECTED", "离线升级包校验失败："+commandError(err))
		return
	}
	entry := importedUpgrade{ID: id, PackagePath: packagePath, ImportedAt: time.Now().UTC().Format(time.RFC3339Nano), Verification: json.RawMessage(verification)}
	if err := saveImportedUpgrade(importDir, entry); err != nil {
		_ = os.Remove(packagePath)
		writeUpgradeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"uploadId": id, "verification": json.RawMessage(verification), "message": "升级包校验通过，请确认安装"})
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
	launcher := filepath.Join(root, "scripts", "sta100.sh")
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

func writeUpgradeError(w http.ResponseWriter, err error) {
	writeAPIError(w, http.StatusServiceUnavailable, "UPGRADE_UNAVAILABLE", "离线升级服务不可用："+err.Error())
}
