package orchestrator

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
)

// BuiltinMemoryStatus is independent of the existing external memory API.
// The default memory slot in OpenClaw is memory-core; none disables it.
func (s *Service) BuiltinMemoryStatus(ctx context.Context) (map[string]any, error) {
	installed := s.builtinMemoryPresent()
	result := map[string]any{"plugin": "memory-core", "installed": installed, "enabled": false}
	raw, err := os.ReadFile(s.configPath)
	if os.IsNotExist(err) {
		result["enabled"] = installed
		return result, nil
	}
	if err != nil {
		return nil, err
	}
	var config map[string]any
	if err := json.Unmarshal(raw, &config); err != nil {
		return nil, fmt.Errorf("parse OpenClaw memory configuration: %w", err)
	}
	plugins := ensureObjectRead(config, "plugins")
	slot, specified := ensureObjectRead(plugins, "slots")["memory"]
	entry := ensureObjectRead(ensureObjectRead(plugins, "entries"), "memory-core")
	allowed := true
	if allow, ok := plugins["allow"].([]any); ok && len(allow) > 0 {
		allowed = memoryListContains(allow, "memory-core")
	}
	if deny, ok := plugins["deny"].([]any); ok && memoryListContains(deny, "memory-core") {
		allowed = false
	}
	result["enabled"] = installed && allowed && (!specified || slot == "memory-core") && memoryBool(entry["enabled"], true) && memoryBool(plugins["enabled"], true)
	return result, nil
}

func memoryListContains(list []any, target string) bool {
	for _, value := range list {
		if value == target {
			return true
		}
	}
	return false
}

func (s *Service) builtinMemoryPresent() bool {
	info, err := os.Stat(filepath.Join(s.pluginDir, "memory-core", "openclaw.plugin.json"))
	return s.pluginDir != "" && err == nil && info.Mode().IsRegular()
}

func (s *Service) SetBuiltinMemoryEnabled(ctx context.Context, enabled bool) error {
	lease, err := s.acquireOperation("memory-core", "memory-core")
	if err != nil {
		return err
	}
	defer lease.Release()
	if err := s.RequireGatewayReady(ctx); err != nil {
		return err
	}
	if !s.builtinMemoryPresent() {
		return fmt.Errorf("memory-core is not included in this release")
	}
	if err := s.WithConfigMutation(func() error {
		raw, err := os.ReadFile(s.configPath)
		if err != nil {
			return err
		}
		var config map[string]any
		if err := json.Unmarshal(raw, &config); err != nil {
			return err
		}
		if config == nil {
			return fmt.Errorf("invalid OpenClaw configuration")
		}
		plugins := ensureObject(config, "plugins")
		if enabled && !memoryBool(plugins["enabled"], true) {
			return fmt.Errorf("OpenClaw plugins are globally disabled; enable plugins before enabling memory-core")
		}
		if enabled {
			if allow, ok := plugins["allow"].([]any); ok && len(allow) > 0 && !memoryListContains(allow, "memory-core") {
				plugins["allow"] = append(allow, "memory-core")
			}
			if deny, ok := plugins["deny"].([]any); ok {
				filtered := make([]any, 0, len(deny))
				for _, value := range deny {
					if value != "memory-core" {
						filtered = append(filtered, value)
					}
				}
				plugins["deny"] = filtered
			}
		}
		slots := ensureObject(plugins, "slots")
		if enabled {
			slots["memory"] = "memory-core"
		} else {
			slots["memory"] = "none"
		}
		ensureObject(ensureObject(plugins, "entries"), "memory-core")["enabled"] = enabled
		data, err := json.MarshalIndent(config, "", "  ")
		if err != nil {
			return err
		}
		return writeFileAtomic(s.configPath, append(data, '\n'), 0o600)
	}); err != nil {
		return err
	}
	if err := s.RestartGatewayForConfig(ctx); err != nil {
		return err
	}
	return s.WaitForGatewayReady(ctx)
}
