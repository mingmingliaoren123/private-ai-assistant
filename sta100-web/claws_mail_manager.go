package main

import (
	"debug/elf"
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"syscall"
)

// clawsMailManager controls the optional local Claws Mail desktop client.
type clawsMailManager struct {
	mu      sync.Mutex
	cmd     *exec.Cmd
	rootDir string
}

func newClawsMailManager() *clawsMailManager {
	return &clawsMailManager{}
}

func envOr(k, d string) string {
	if v := strings.TrimSpace(os.Getenv(k)); v != "" {
		return v
	}
	return d
}

func (m *clawsMailManager) status() map[string]any {
	m.mu.Lock()
	defer m.mu.Unlock()
	running := processAlive(m.cmd)
	bin := m.binaryPath()
	installed := bin != "" && fileExists(bin) && binaryMatchesHost(bin)
	var pid any
	if running {
		pid = m.cmd.Process.Pid
	}
	return map[string]any{
		"id":               "claws-mail",
		"name":             "Claws Mail",
		"installed":        installed,
		"running":          running,
		"url":              "",
		"pid":              pid,
		"runtimeAvailable": installed,
	}
}
func processAlive(cmd *exec.Cmd) bool {
	if cmd == nil || cmd.Process == nil || cmd.Process.Signal(syscall.Signal(0)) != nil {
		return false
	}
	state, err := os.ReadFile(filepath.Join("/proc", strconv.Itoa(cmd.Process.Pid), "stat"))
	return err == nil && !strings.Contains(string(state), ") Z")
}
func fileExists(p string) bool {
	st, e := os.Stat(p)
	return e == nil && !st.IsDir()
}

func (m *clawsMailManager) start() error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if processAlive(m.cmd) {
		return nil
	}
	bin := m.binaryPath()
	if bin == "" || !fileExists(bin) {
		return fmt.Errorf("Claws Mail is not installed for linux-%s in this release", runtime.GOARCH)
	}
	if !binaryMatchesHost(bin) {
		return fmt.Errorf("Claws Mail binary architecture does not match linux-%s", runtime.GOARCH)
	}
	// Keep every mutable Claws Mail file under data/. The application root can
	// be read-only when installed from a DEB under /opt.
	configDir := clawsMailConfigDir(m.root())
	homeDir := filepath.Join(configDir, "home")
	for _, dir := range []string{configDir, homeDir} {
		if err := os.MkdirAll(dir, 0o700); err != nil {
			return fmt.Errorf("create Claws Mail config directory: %w", err)
		}
	}
	clawsrc := filepath.Join(configDir, "clawsrc")
	if _, err := os.Stat(clawsrc); os.IsNotExist(err) {
		if err := os.WriteFile(clawsrc, []byte("# Claws Mail preferences\n"), 0o600); err != nil {
			return fmt.Errorf("initialize Claws Mail preferences: %w", err)
		}
	}
	m.cmd = exec.Command(bin, "--alternate-config-dir", configDir)
	m.cmd.Env = os.Environ()
	// Preserve the graphical desktop session when A100 itself was launched
	// from a terminal/launcher. Claws Mail is a native GTK application.
	m.cmd.Env = append(m.cmd.Env,
		"HOME="+homeDir,
		"XDG_CONFIG_HOME="+filepath.Join(homeDir, ".config"),
		"XDG_CACHE_HOME="+filepath.Join(homeDir, ".cache"),
		"XDG_DATA_HOME="+filepath.Join(homeDir, ".local", "share"),
	)
	for _, key := range []string{"DISPLAY", "WAYLAND_DISPLAY", "XDG_RUNTIME_DIR", "DBUS_SESSION_BUS_ADDRESS", "XAUTHORITY"} {
		if value := os.Getenv(key); value != "" {
			m.cmd.Env = append(m.cmd.Env, key+"="+value)
		}
	}
	libDir := filepath.Join(m.root(), "apps", "claws-mail", "3.17.5", "usr", "lib", clawsMailLibDir())
	libDirGeneric := filepath.Join(m.root(), "apps", "claws-mail", "3.17.5", "usr", "lib")
	ldLibraryPath := libDir + ":" + libDirGeneric
	if existing := strings.TrimSpace(os.Getenv("LD_LIBRARY_PATH")); existing != "" {
		ldLibraryPath += ":" + existing
	}
	m.cmd.Env = append(m.cmd.Env, "LD_LIBRARY_PATH="+ldLibraryPath)
	m.cmd.Stdout, m.cmd.Stderr = os.Stdout, os.Stderr
	return m.cmd.Start()
}

func (m *clawsMailManager) binaryPath() string {
	bin := strings.TrimSpace(os.Getenv("CLAWS_MAIL_BIN"))
	if bin == "" {
		bin = filepath.Join(m.root(), "apps", "claws-mail", "3.17.5", "usr", "bin", "claws-mail")
	}
	if !strings.ContainsRune(bin, '/') {
		resolved, err := exec.LookPath(bin)
		if err != nil {
			return ""
		}
		return resolved
	}
	return bin
}

func clawsMailLibDir() string {
	switch runtime.GOARCH {
	case "amd64":
		return "x86_64-linux-gnu"
	case "arm64":
		return "aarch64-linux-gnu"
	default:
		return runtime.GOARCH + "-linux-gnu"
	}
}

func binaryMatchesHost(path string) bool {
	file, err := elf.Open(path)
	if err != nil {
		// A user-supplied wrapper script is valid; the kernel will report any
		// execution error when it is actually started.
		return true
	}
	defer file.Close()
	switch runtime.GOARCH {
	case "amd64":
		return file.Machine == elf.EM_X86_64
	case "arm64":
		return file.Machine == elf.EM_AARCH64
	default:
		return true
	}
}

func (m *clawsMailManager) root() string {
	if m.rootDir != "" {
		return m.rootDir
	}
	if exe, err := os.Executable(); err == nil {
		// sta100-web lives in <release>/bin; resolve the release root even
		// when launched by a desktop entry or systemd with another cwd.
		return filepath.Dir(filepath.Dir(exe))
	}
	root, _ := os.Getwd()
	return root
}
func (m *clawsMailManager) stop() error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.cmd == nil || m.cmd.Process == nil {
		return nil
	}
	err := m.cmd.Process.Kill()
	m.cmd = nil
	return err
}

func (a *businessAPI) appsRouter(w http.ResponseWriter, r *http.Request, parts []string) {
	if len(parts) == 0 || parts[0] == "" {
		writeJSON(w, http.StatusOK, map[string]any{"apps": []any{}})
		return
	}
	if parts[0] != "mail" {
		writeAPIError(w, http.StatusNotFound, "APP_NOT_FOUND", "Application not found")
		return
	}
	m := a.mailApp
	if m == nil {
		writeAPIError(w, http.StatusInternalServerError, "APP_UNAVAILABLE", "Application manager unavailable")
		return
	}
	if len(parts) == 1 && r.Method == http.MethodGet {
		writeJSON(w, http.StatusOK, m.status())
		return
	}
	if len(parts) < 2 {
		writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Unsupported method")
		return
	}
	action := parts[1]
	var err error
	switch action {
	case "start":
		err = m.start()
	case "stop":
		err = m.stop()
	case "install":
		writeJSON(w, http.StatusOK, m.status())
		return
	case "uninstall":
		err = m.stop()
	case "health":
		writeJSON(w, http.StatusOK, map[string]any{"ok": m.status()["running"]})
		return
	case "metrics":
		writeJSON(w, http.StatusOK, map[string]any{"cpu": 0, "memory": 0, "note": "Metrics available while running"})
		return
	default:
		writeAPIError(w, http.StatusNotFound, "APP_ACTION_NOT_FOUND", "Application action not found")
		return
	}
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "APP_OPERATION_FAILED", err.Error())
		return
	}
	writeJSON(w, http.StatusOK, m.status())
}
