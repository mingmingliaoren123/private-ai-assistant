package main

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

const maxOfflineUpgradeBytes int64 = 8 << 30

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
		writeAPIError(w, http.StatusNotFound, "UPGRADE_PACKAGE_NOT_FOUND", "未找到已校验的升级包，请重新导入")
		return
	}
	if _, err := os.Stat(entry.PackagePath); err != nil {
		writeAPIError(w, http.StatusNotFound, "UPGRADE_PACKAGE_NOT_FOUND", "已校验的升级包已不存在，请重新导入")
		return
	}
	helper, err := upgradeHelper(root)
	if err != nil {
		writeUpgradeError(w, err)
		return
	}
	launcher := filepath.Join(root, "scripts", "sta100.sh")
	arguments := []string{"install", "--package", entry.PackagePath, "--root", root, "--state-dir", stateDir, "--web-pid", fmt.Sprint(os.Getpid()), "--launcher", launcher, "--health-url", upgradeHealthURL(r)}
	command := exec.Command(helper, arguments...)
	if isDebUpgradeState(root, stateDir) && os.Geteuid() != 0 {
		command = exec.Command("pkexec", append([]string{helper}, arguments...)...)
	}
	command.Stdout = io.Discard
	command.Stderr = io.Discard
	if err := command.Start(); err != nil {
		writeUpgradeError(w, err)
		return
	}
	if err := command.Process.Release(); err != nil {
		writeUpgradeError(w, err)
		return
	}
	writeJSON(w, http.StatusAccepted, map[string]any{"phase": "accepted", "uploadId": entry.ID, "message": "正在升级，当前页面将在新版本服务恢复后自动刷新"})
}

func isDebUpgradeState(root, stateDir string) bool {
	return root == "/opt/a100-private-ai-assistant" && stateDir == "/var/lib/a100-private-ai-assistant/upgrades"
}

func upgradeImportDir(root, stateDir string) (string, error) {
	if isDebUpgradeState(root, stateDir) {
		return "/var/lib/a100-private-ai-assistant/incoming", nil
	}
	if stateDir != filepath.Join(root, "upgrade-state") {
		return "", errors.New("升级导入目录不是受支持的安装状态目录")
	}
	return filepath.Join(stateDir, "packages"), nil
}

func upgradePublicStatusPath(root, stateDir string) string {
	if isDebUpgradeState(root, stateDir) {
		return filepath.Join(stateDir, "public-status.json")
	}
	return filepath.Join(stateDir, "current.json")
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
		if root == "/opt/a100-private-ai-assistant" {
			// Debian installations keep upgrade state outside /opt. Retain this
			// fallback for old desktop entries and manual starts that do not pass
			// the environment variable supplied by the current launcher.
			state = "/var/lib/a100-private-ai-assistant/upgrades"
		} else {
			state = filepath.Join(root, "upgrade-state")
		}
	}
	state = filepath.Clean(state)
	if state != filepath.Join(root, "upgrade-state") {
		// The Debian installation keeps upgrade transactions outside /opt,
		// because that is the directory an update replaces in place.
		if root != "/opt/a100-private-ai-assistant" || state != "/var/lib/a100-private-ai-assistant/upgrades" {
			return "", "", errors.New("升级状态目录不是受支持的安装状态目录")
		}
	} else {
		relative, err := filepath.Rel(root, state)
		if err != nil || relative == ".." || strings.HasPrefix(relative, ".."+string(os.PathSeparator)) {
			return "", "", errors.New("升级状态目录必须位于当前 A100 安装目录中")
		}
	}
	return root, state, nil
}

func upgradeHelper(root string) (string, error) {
	candidates := []string{strings.TrimSpace(os.Getenv("STA100_UPGRADE_HELPER"))}
	if root == "/opt/a100-private-ai-assistant" {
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
