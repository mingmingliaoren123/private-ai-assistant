package orchestrator

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"
)

var errChannelAccountPending = errors.New("channel account is still connecting")

type channelProvisionedEvidence struct {
	identity string
	count    int
}

type channelMissingEvidence struct {
	identity string
	count    int
}

func (e *channelMissingEvidence) observe(ready bool, identity string, graceElapsed bool) bool {
	identity = strings.TrimSpace(identity)
	if !ready || !graceElapsed || identity == "" {
		e.identity = ""
		e.count = 0
		return false
	}
	if identity != e.identity {
		e.identity = identity
		e.count = 1
		return false
	}
	e.count++
	return e.count >= 3
}

func (e *channelProvisionedEvidence) observe(provisioned bool, identity string) bool {
	identity = strings.TrimSpace(identity)
	if !provisioned || identity == "" {
		e.identity = ""
		e.count = 0
		return false
	}
	if identity != e.identity {
		e.identity = identity
		e.count = 1
		return false
	}
	e.count++
	return e.count >= 2
}

func (s *Service) gatewayInstanceIdentity() string {
	if s.gatewayIdentity != nil {
		return s.gatewayIdentity()
	}
	if s.stateDirPath == "" {
		return ""
	}
	// OpenClaw 2026.6.8 uses a per-user native lock in os.tmpdir(), including
	// under systemd (which has no portable supervisor PID file). Match this
	// profile and the process start time; an old lock/PID must not supply ready
	// evidence for a replacement process or another OpenClaw installation.
	configPath := firstNonEmpty(s.configPath, filepath.Join(s.stateDirPath, "openclaw.json"))
	configPath, err := filepath.Abs(configPath)
	if err == nil {
		hash := fmt.Sprintf("%x", sha256.Sum256([]byte(configPath)))
		lockName := "gateway." + hash[:8] + ".lock"
		for _, tmpDir := range []string{os.TempDir(), "/tmp", filepath.Join(s.stateDirPath, "tmp")} {
			lockPath := filepath.Join(tmpDir, "openclaw-"+strconv.Itoa(os.Getuid()), lockName)
			if identity := nativeGatewayLockIdentity(lockPath, configPath); identity != "" {
				return identity
			}
		}
	}
	paths, _ := filepath.Glob(filepath.Join(s.stateDirPath, "tmp", "openclaw-*", "gateway.state.lock"))
	for _, path := range paths {
		raw, err := os.ReadFile(path)
		if err != nil {
			continue
		}
		var lock struct {
			PID       int    `json:"pid"`
			OwnerID   string `json:"ownerId"`
			CreatedAt string `json:"createdAt"`
			Port      int    `json:"port"`
		}
		if json.Unmarshal(raw, &lock) != nil || lock.PID <= 0 || lock.Port <= 0 {
			continue
		}
		if err := syscall.Kill(lock.PID, 0); err != nil {
			continue
		}
		if lock.OwnerID != "" {
			return lock.OwnerID
		}
		return fmt.Sprintf("%d:%s", lock.PID, lock.CreatedAt)
	}
	// Portable releases keep the Gateway supervisor PID in .run rather than
	// OpenClaw's native state lock directory. Use the actual Node child PID so
	// a Gateway restart cannot be mistaken for the same stable instance.
	releaseRoot := filepath.Dir(filepath.Dir(s.stateDirPath))
	pidPath := filepath.Join(releaseRoot, ".run", "openclaw-gateway.pid")
	rawPID, err := os.ReadFile(pidPath)
	if err == nil {
		if supervisorPID, parseErr := strconv.Atoi(strings.TrimSpace(string(rawPID))); parseErr == nil && supervisorPID > 0 {
			childrenRaw, childrenErr := os.ReadFile(fmt.Sprintf("/proc/%d/task/%d/children", supervisorPID, supervisorPID))
			if childrenErr == nil {
				for _, candidate := range strings.Fields(string(childrenRaw)) {
					childPID, parseErr := strconv.Atoi(candidate)
					if parseErr != nil || childPID <= 0 || syscall.Kill(childPID, 0) != nil {
						continue
					}
					cmdline, cmdErr := os.ReadFile(fmt.Sprintf("/proc/%d/cmdline", childPID))
					if cmdErr != nil || !strings.Contains(string(cmdline), "openclaw.mjs") {
						continue
					}
					return fmt.Sprintf("%d:%s", childPID, processStartTime(childPID))
				}
			}
		}
	}
	return ""
}

func nativeGatewayLockIdentity(lockPath, configPath string) string {
	raw, err := os.ReadFile(lockPath)
	if err != nil {
		return ""
	}
	var lock struct {
		PID        int         `json:"pid"`
		ConfigPath string      `json:"configPath"`
		StartTime  json.Number `json:"startTime"`
	}
	if json.Unmarshal(raw, &lock) != nil || lock.PID <= 0 || lock.ConfigPath != configPath || syscall.Kill(lock.PID, 0) != nil {
		return ""
	}
	startTime := processStartTime(lock.PID)
	if startTime == "" || lock.StartTime.String() != startTime {
		return ""
	}
	return fmt.Sprintf("%d:%s", lock.PID, startTime)
}

func processStartTime(pid int) string {
	raw, err := os.ReadFile(fmt.Sprintf("/proc/%d/stat", pid))
	if err != nil {
		return ""
	}
	line := string(raw)
	closeParen := strings.LastIndex(line, ")")
	if closeParen < 0 || closeParen+2 >= len(line) {
		return ""
	}
	fields := strings.Fields(line[closeParen+2:])
	// The suffix starts at field 3; starttime is field 22, index 19 here.
	if len(fields) <= 19 {
		return ""
	}
	return fields[19]
}

// applyChannelConfigMutation follows the same native config.get/config.patch
// contract as OpenClaw's own UI. When the control plane is not started yet it
// commits the same mutation atomically on disk, then the activation path starts
// the Gateway once without tearing down an already-running process.
func (s *Service) applyChannelConfigMutation(
	ctx context.Context,
	note string,
	mutate func(map[string]any) error,
) (bool, error) {
	if mutate == nil {
		return false, errors.New("channel config mutation is missing")
	}
	// A config.get/config.patch pair is one optimistic transaction. Serialize
	// application-owned writers so enable/disable, QR completion and account
	// binding cannot invalidate each other's baseHash between those two calls.
	s.configMu.Lock()
	defer s.configMu.Unlock()
	if s.gatewayStartupReady(ctx) {
		var lastErr error
		for attempt := 0; attempt < 5; attempt++ {
			if err := s.applyChannelConfigMutationNative(ctx, note, mutate); err == nil {
				return true, nil
			} else {
				lastErr = err
				lower := strings.ToLower(err.Error())
				// Some plugin lifecycle changes require an in-process Gateway
				// restart. OpenClaw commits the patch and schedules that restart,
				// but reports UNAVAILABLE to the caller. Accept only this explicit
				// committed response and only after verifying the desired mutation
				// is already present in the authoritative file.
				if channelConfigPatchCommittedForRestart(lower) && s.channelConfigMutationPersisted(mutate) {
					return true, nil
				}
				if channelGatewayRestarting(err) && s.channelConfigMutationPersisted(mutate) {
					// The patch was accepted and the old socket closed for restart.
					// Activation below waits for the replacement Gateway instance.
					return true, nil
				}
				if !strings.Contains(lower, "re-run config.get") && !strings.Contains(lower, "config changed") {
					return false, err
				}
			}
			delay := time.Duration(100*(1<<attempt)) * time.Millisecond
			select {
			case <-ctx.Done():
				return false, ctx.Err()
			case <-time.After(delay):
			}
		}
		return false, lastErr
	}
	return false, s.applyChannelConfigMutationFileLocked(mutate)
}

func channelConfigPatchCommittedForRestart(message string) bool {
	message = strings.ToLower(strings.TrimSpace(message))
	return strings.Contains(message, "config.patch persisted") &&
		(strings.Contains(message, "recovery restart is required") ||
			strings.Contains(message, "accepted for restart"))
}

func (s *Service) channelConfigMutationPersisted(mutate func(map[string]any) error) bool {
	if s.configPath == "" || mutate == nil {
		return false
	}
	raw, err := os.ReadFile(s.configPath)
	if err != nil {
		return false
	}
	root := map[string]any{}
	if err := json.Unmarshal(raw, &root); err != nil {
		return false
	}
	desired, err := cloneConfigMap(root)
	if err != nil || mutate(desired) != nil {
		return false
	}
	_, changed := createJSONMergePatch(root, desired)
	return !changed
}

func (s *Service) applyChannelConfigMutationNative(
	ctx context.Context,
	note string,
	mutate func(map[string]any) error,
) error {
	rawSnapshot, err := s.gatewayCall(ctx, "config.get", map[string]any{})
	if err != nil {
		return err
	}
	var snapshot nativeConfigSnapshot
	if err := json.Unmarshal(rawSnapshot, &snapshot); err != nil {
		return fmt.Errorf("%w: OpenClaw config.get: %v", ErrInvalidResponse, err)
	}
	if !snapshot.Valid || strings.TrimSpace(snapshot.Hash) == "" || snapshot.Config == nil {
		return fmt.Errorf("%w: OpenClaw config.get returned no writable snapshot", ErrInvalidResponse)
	}
	original, err := cloneConfigMap(snapshot.Config)
	if err != nil {
		return err
	}
	desired, err := cloneConfigMap(snapshot.Config)
	if err != nil {
		return err
	}
	if err := mutate(desired); err != nil {
		return err
	}
	patchValue, changed := createJSONMergePatch(original, desired)
	if !changed {
		return nil
	}
	patchObject, ok := patchValue.(map[string]any)
	if !ok {
		return fmt.Errorf("%w: channel config patch is not an object", ErrInvalidResponse)
	}
	patchJSON, err := json.Marshal(patchObject)
	if err != nil {
		return err
	}
	params := map[string]any{
		"baseHash": snapshot.Hash,
		"raw":      string(patchJSON),
		"note":     firstNonEmpty(strings.TrimSpace(note), "A100 Private AI Assistant channel configuration"),
	}
	if replacePaths := changedArrayPaths(original, desired, ""); len(replacePaths) > 0 {
		params["replacePaths"] = replacePaths
	}
	_, err = s.gatewayCall(ctx, "config.patch", params)
	return err
}

func (s *Service) applyChannelConfigMutationFile(mutate func(map[string]any) error) error {
	s.configMu.Lock()
	defer s.configMu.Unlock()
	return s.applyChannelConfigMutationFileLocked(mutate)
}

func (s *Service) applyChannelConfigMutationFileLocked(mutate func(map[string]any) error) error {
	if s.configPath == "" {
		return ErrUnavailable
	}
	raw, err := os.ReadFile(s.configPath)
	if err != nil {
		return err
	}
	root := map[string]any{}
	if strings.TrimSpace(string(raw)) != "" {
		if err := json.Unmarshal(raw, &root); err != nil {
			return fmt.Errorf("%w: OpenClaw configuration is invalid", ErrInvalidResponse)
		}
	}
	if err := mutate(root); err != nil {
		return err
	}
	data, err := json.MarshalIndent(root, "", "  ")
	if err != nil {
		return err
	}
	data = append(data, '\n')
	if bytes.Equal(raw, data) {
		return nil
	}
	return writeFileAtomic(s.configPath, data, 0o600)
}

func ensureChannelBindingInConfig(root map[string]any, channel, account, agent string) {
	bindings, _ := root["bindings"].([]any)
	for _, item := range bindings {
		binding, _ := item.(map[string]any)
		match, _ := binding["match"].(map[string]any)
		if match != nil && match["channel"] == channel && match["accountId"] == account {
			binding["agentId"] = agent
			root["bindings"] = bindings
			return
		}
	}
	root["bindings"] = append(bindings, map[string]any{
		"agentId": agent,
		"match":   map[string]any{"channel": channel, "accountId": account},
	})
}

func (s *Service) gatewayStartupReady(ctx context.Context) bool {
	return s.runStartupProbe(ctx)
}

func (s *Service) startGatewayAfterChannelConfig(ctx context.Context) error {
	s.configMu.Lock()
	defer s.configMu.Unlock()
	s.gatewayRecoveryMu.Lock()
	defer s.gatewayRecoveryMu.Unlock()
	if s.gatewayStartupReady(ctx) {
		return nil
	}
	launcher := s.releaseGatewayLauncher()
	if launcher == "" {
		_, err := s.run(ctx, nil, "gateway", "start")
		return err
	}
	command := exec.CommandContext(ctx, launcher, "start-gateway")
	command.Env = s.commandEnv()
	if output, err := command.CombinedOutput(); err != nil {
		return fmt.Errorf("A100 Private AI Assistant gateway start failed: %v: %s", err, tail(string(output), 800))
	}
	return nil
}

func (s *Service) activateChannelAccounts(ctx context.Context, channel string, accountIDs []string) error {
	if s.bin == "" || !isExecutable(s.bin) {
		return nil
	}
	if !s.gatewayStartupReady(ctx) {
		if err := s.startGatewayAfterChannelConfig(ctx); err != nil {
			return fmt.Errorf("%w: %v", errChannelAccountPending, err)
		}
		if err := s.WaitForGatewayRPC(ctx); err != nil {
			return fmt.Errorf("%w: %v", errChannelAccountPending, err)
		}
	}

	for _, accountID := range accountIDs {
		accountID = strings.TrimSpace(accountID)
		if accountID == "" {
			continue
		}
		startCtx, cancel := context.WithTimeout(ctx, 20*time.Second)
		_, err := s.gatewayCall(startCtx, "channels.start", map[string]any{
			"channel": channel, "accountId": accountID,
		})
		cancel()
		if err == nil || channelAccountAlreadyRunning(err) || errors.Is(err, context.DeadlineExceeded) || errors.Is(err, context.Canceled) {
			continue
		}
		// config.patch may have committed successfully and scheduled a Gateway
		// restart. The old WebSocket is then closed with 1012 while the new
		// process is still coming up. Treat that window as pending and verify
		// the account after the control plane is reachable again.
		if channelGatewayRestarting(err) {
			if waitErr := s.WaitForGatewayRPC(ctx); waitErr != nil {
				return fmt.Errorf("%w: Gateway 正在重启，等待恢复失败: %v", errChannelAccountPending, waitErr)
			}
			return s.waitForChannelAccountsReady(ctx, channel, accountIDs)
		}
		if !channelPluginMissingFromGateway(err) {
			return fmt.Errorf("启动通道账号 %s/%s 失败: %w", channel, accountID, err)
		}
		if channel == "feishu" {
			// A config patch can finish before the Feishu plugin registers on a
			// busy ARM host. Observe the existing account first; do not submit the
			// credentials or channels.start again during this window.
			waitCtx, waitCancel := context.WithTimeout(ctx, 30*time.Second)
			waitErr := s.waitForChannelAccountsReadyWithPluginCheck(waitCtx, channel, accountIDs, true)
			waitCancel()
			if waitErr == nil {
				return nil
			}
			if errors.Is(waitErr, context.Canceled) || errors.Is(waitErr, context.DeadlineExceeded) || !channelPluginMissingFromGateway(waitErr) {
				return waitErr
			}
			// Only confirmed absence on one stable, ready Gateway reaches the
			// existing single restart fallback and its ownership checks below.
		}
		if channel == "openclaw-weixin" {
			if enabled, configErr := s.weixinChannelEnabled(); configErr != nil {
				return configErr
			} else if !enabled {
				return errWeixinChannelDisabled
			}
			// The Gateway control plane can become reachable before a slow ARM
			// host finishes registering external plugins. Confirm the absence on
			// one stable, ready Gateway before using the single restart fallback.
			if waitErr := s.waitForChannelAccountsReady(ctx, channel, accountIDs); waitErr == nil {
				return nil
			} else if !channelPluginMissingFromGateway(waitErr) {
				return waitErr
			}
			if err := s.requireWeixinChannelEnabled(); err != nil {
				return err
			}
		}
		// A full process restart is reserved for the one case hot reload cannot
		// repair: the running Gateway has no registration for the packaged plugin.
		var restartErr error
		if channel == "openclaw-weixin" {
			restartErr = s.restartGatewayAfterWeixinConfig(ctx)
		} else {
			restartErr = s.restartGatewayAfterChannelConfig(ctx)
		}
		if restartErr != nil {
			if feishuConnectionTarget(ctx, channel) != nil && strings.Contains(restartErr.Error(), "A100_GATEWAY_RESTART_NOT_APPLIED:") {
				// Config is already saved. A deferred restart is not proof that
				// this account failed to connect. Reconcile read-only; never send
				// another start/restart request or relax connection evidence.
				return s.waitForChannelAccountsReady(ctx, channel, accountIDs)
			}
			return restartErr
		}
		if err := s.WaitForGatewayRPC(ctx); err != nil {
			return err
		}
		// A cold Gateway start automatically starts all enabled, configured
		// channel accounts. Repeating channels.start here races that startup and
		// can return INVALID_REQUEST even though the account is already online.
		return s.waitForChannelAccountsReady(ctx, channel, accountIDs)
	}
	if err := s.waitForChannelAccountsReady(ctx, channel, accountIDs); err != nil {
		return err
	}
	return nil
}

func channelPluginMissingFromGateway(err error) bool {
	lower := strings.ToLower(strings.TrimSpace(err.Error()))
	return strings.Contains(lower, "invalid channels.start channel") ||
		strings.Contains(lower, "unknown channel") ||
		strings.Contains(lower, "plugin is not loaded")
}

// channelGatewayRestarting identifies the expected local control-plane
// disconnect caused by a config patch or service restart. OpenClaw 6.8 can
// close the old listener before returning its 1012 frame, so the next RPC may
// observe a loopback connection refusal or TCP reset instead. Remote connection
// failures, generic EOFs, and timeouts remain real errors.
func channelGatewayRestarting(err error) bool {
	if err == nil {
		return false
	}
	lower := strings.ToLower(strings.TrimSpace(err.Error()))
	localRefusal := (strings.Contains(lower, "127.0.0.1") || strings.Contains(lower, "[::1]") || strings.Contains(lower, "localhost")) &&
		(strings.Contains(lower, "connection refused") || strings.Contains(lower, "connect: connection refused"))
	// gatewayCall retains the underlying network error. Require a real reset
	// from a loopback TCP peer, not matching words in a provider/API error.
	var opErr *net.OpError
	localReset := false
	if errors.Is(err, syscall.ECONNRESET) && errors.As(err, &opErr) {
		if addr, ok := opErr.Addr.(*net.TCPAddr); ok {
			localReset = addr.IP.IsLoopback()
		}
	}
	return localRefusal || localReset || strings.Contains(lower, "websocket: close 1012") ||
		strings.Contains(lower, "close 1012") && strings.Contains(lower, "restart") ||
		strings.Contains(lower, "service restart")
}
