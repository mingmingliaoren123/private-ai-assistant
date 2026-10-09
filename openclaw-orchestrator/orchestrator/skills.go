package orchestrator

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

// Skills returns the OpenClaw skill inventory for the appliance UI.
//
// OpenClaw 2026.6.8 currently emits a very large precedence-collision scan in
// this release layout, and the synchronous `openclaw skills list --json`
// command can keep child helper processes alive long after the request is
// canceled. The UI must stay fast, so listing reads the actual bundled
// OpenClaw skill directory directly. Install actions still call the real CLI.
func (s *Service) Skills(ctx context.Context) (any, error) {
	_ = ctx
	if fallback := s.bundledSkillsFallback(nil); fallback != nil {
		return fallback, nil
	}
	return nil, ErrUnavailable
}

func (s *Service) InstallSkill(ctx context.Context, spec string) (any, error) {
	spec = strings.TrimSpace(spec)
	if spec == "" || len(spec) > 200 {
		return nil, fmt.Errorf("invalid skill spec")
	}
	out, err := s.run(ctx, nil, "skills", "install", "--agent", s.defaultSkillAgentID(), spec)
	if err != nil {
		return nil, err
	}
	return map[string]any{"installed": true, "spec": spec, "output": strings.TrimSpace(string(out))}, nil
}

func (s *Service) InstallMemoryPlugin(ctx context.Context, spec string) (any, error) {
	result, err := s.InstallSkill(ctx, spec)
	if err != nil {
		return nil, err
	}
	if err := s.DisableDefaultMemory(ctx); err != nil {
		return nil, err
	}
	return result, nil
}

func (s *Service) MemoryStatus(ctx context.Context) (map[string]any, error) {
	_ = ctx
	result := map[string]any{
		"defaultMemoryEnabled":  true,
		"memoryPluginInstalled": false,
		"memoryPluginEnabled":   false,
	}
	if s.configPath == "" {
		return result, ErrUnavailable
	}
	raw, err := os.ReadFile(s.configPath)
	if err != nil {
		return result, err
	}
	var config map[string]any
	if len(raw) > 0 {
		if err := json.Unmarshal(raw, &config); err != nil {
			return result, err
		}
	}
	if memory, ok := config["memory"].(map[string]any); ok {
		if enabled, ok := memory["enabled"].(bool); ok {
			result["defaultMemoryEnabled"] = enabled
		}
		if plugin := strings.TrimSpace(fmt.Sprint(memory["plugin"])); plugin == "memory-lancedb" {
			result["memoryPluginInstalled"] = s.memoryLanceDBPresent(config)
			result["memoryPluginEnabled"] = result["memoryPluginInstalled"].(bool) && memoryBool(memory["enabled"], true)
			result["plugin"] = plugin
		}
	}
	if s.memoryLanceDBPresent(config) {
		result["memoryPluginInstalled"] = true
		result["plugin"] = "memory-lancedb"
	}
	if entries, ok := ensureObjectRead(config, "plugins")["entries"].(map[string]any); ok {
		if entry, ok := entries["memory-lancedb"].(map[string]any); ok {
			result["memoryPluginInstalled"] = s.memoryLanceDBPresent(config)
			result["memoryPluginEnabled"] = result["memoryPluginInstalled"].(bool) && memoryBool(entry["enabled"], true)
			result["plugin"] = "memory-lancedb"
		}
	}
	if skills, err := s.Skills(ctx); err == nil && !result["memoryPluginInstalled"].(bool) {
		result["skills"] = skills
		// Do not infer an external plugin from generic memory-related skill text.
		result["memoryPluginInstalled"] = false
	}
	return result, nil
}

func ensureObjectRead(parent map[string]any, key string) map[string]any {
	if value, ok := parent[key].(map[string]any); ok {
		return value
	}
	return nil
}

func memoryBool(value any, fallback bool) bool {
	if b, ok := value.(bool); ok {
		return b
	}
	return fallback
}

func (s *Service) memoryLanceDBPresent(config map[string]any) bool {
	if s.pluginDir != "" {
		if info, err := os.Stat(filepath.Join(s.pluginDir, "memory-lancedb")); err == nil && info.IsDir() {
			return true
		}
	}
	if s.stateDirPath != "" {
		if info, err := os.Stat(filepath.Join(s.stateDirPath, "extensions", "memory-lancedb")); err == nil && info.IsDir() {
			return true
		}
	}
	return false
}

func (s *Service) SetMemoryPluginEnabled(ctx context.Context, enabled bool) error {
	err := s.WithOpenClawOperation(ctx, "memory-plugin", "memory-lancedb", func() error {
		s.configMu.Lock()
		defer s.configMu.Unlock()
		if s.configPath == "" {
			return ErrUnavailable
		}
		raw, err := os.ReadFile(s.configPath)
		if err != nil {
			return err
		}
		config := map[string]any{}
		if err := json.Unmarshal(raw, &config); err != nil {
			return fmt.Errorf("parse OpenClaw config: %w", err)
		}
		if !s.memoryLanceDBPresent(config) {
			return fmt.Errorf("memory-lancedb is not installed in this release")
		}
		plugins := ensureObject(config, "plugins")
		entries := ensureObject(plugins, "entries")
		entry := ensureObject(entries, "memory-lancedb")
		entry["enabled"] = enabled
		memory := ensureObject(config, "memory")
		memory["plugin"] = "memory-lancedb"
		memory["enabled"] = enabled
		data, err := json.MarshalIndent(config, "", "  ")
		if err != nil {
			return err
		}
		if err := writeFileAtomic(s.configPath, append(data, '\n'), 0600); err != nil {
			return err
		}
		return s.restartGatewayAfterChannelConfigLocked(ctx)
	})
	if err != nil {
		return err
	}
	return s.WaitForGatewayReady(ctx)
}

func (s *Service) defaultSkillAgentID() string {
	if s.configPath == "" {
		return "main"
	}
	raw, err := os.ReadFile(s.configPath)
	if err != nil {
		return "main"
	}
	var config struct {
		Agents struct {
			Defaults struct {
				SystemAgent struct {
					AgentID string `json:"agentId"`
				} `json:"systemAgent"`
			} `json:"defaults"`
			Entries map[string]any `json:"entries"`
		} `json:"agents"`
	}
	if json.Unmarshal(raw, &config) != nil {
		return "main"
	}
	if id := strings.TrimSpace(config.Agents.Defaults.SystemAgent.AgentID); id != "" {
		return id
	}
	if _, ok := config.Agents.Entries["main"]; ok {
		return "main"
	}
	for id := range config.Agents.Entries {
		if strings.TrimSpace(id) != "" {
			return id
		}
	}
	return "main"
}

func (s *Service) bundledSkillsFallback(cause error) map[string]any {
	if s.bin == "" {
		return nil
	}
	root := filepath.Clean(filepath.Join(filepath.Dir(s.bin), ".."))
	candidates := []string{filepath.Join(root, "skills"), filepath.Join(root, "skills", "skills")}
	seen := map[string]bool{}
	items := []map[string]any{}
	for _, dir := range candidates {
		entries, err := os.ReadDir(dir)
		if err != nil {
			continue
		}
		for _, entry := range entries {
			if !entry.IsDir() {
				continue
			}
			name := strings.TrimSpace(entry.Name())
			if name == "" || seen[name] {
				continue
			}
			skillPath := filepath.Join(dir, name, "SKILL.md")
			if info, err := os.Stat(skillPath); err != nil || info.IsDir() {
				continue
			}
			seen[name] = true
			items = append(items, map[string]any{
				"name":        name,
				"description": skillDescription(skillPath),
				"source":      "openclaw-bundled",
				"bundled":     true,
				"eligible":    true,
			})
		}
	}
	sort.Slice(items, func(i, j int) bool { return fmt.Sprint(items[i]["name"]) < fmt.Sprint(items[j]["name"]) })
	result := map[string]any{
		"source": "filesystem-fallback",
		"skills": items,
	}
	if cause != nil {
		result["error"] = tail(fmt.Sprint(cause), 500)
	}
	return result
}

func skillDescription(path string) string {
	raw, err := os.ReadFile(path)
	if err != nil {
		return ""
	}
	text := string(raw)
	for _, line := range strings.Split(text, "\n") {
		line = strings.TrimSpace(strings.TrimPrefix(line, "#"))
		if line != "" && !strings.EqualFold(line, "skill") {
			return line
		}
	}
	return ""
}

// DisableDefaultMemory turns off OpenClaw's built-in memory before a memory
// plugin is enabled, ensuring exactly one memory implementation is active.
func (s *Service) DisableDefaultMemory(ctx context.Context) error {
	_ = ctx
	if s.configPath == "" {
		return ErrUnavailable
	}
	raw, err := os.ReadFile(s.configPath)
	if err != nil {
		return err
	}
	var config map[string]any
	if len(raw) > 0 {
		if err := json.Unmarshal(raw, &config); err != nil {
			return err
		}
	}
	if config == nil {
		config = map[string]any{}
	}
	memory := ensureObject(config, "memory")
	memory["enabled"] = false
	data, err := json.MarshalIndent(config, "", "  ")
	if err != nil {
		return err
	}
	return writeFileAtomic(s.configPath, append(data, '\n'), 0600)
}

func memorySkillInstalled(value any) bool {
	switch typed := value.(type) {
	case []any:
		for _, item := range typed {
			if memorySkillInstalled(item) {
				return true
			}
		}
	case map[string]any:
		for _, key := range []string{"id", "name", "package", "source", "description"} {
			if strings.Contains(strings.ToLower(strings.TrimSpace(fmt.Sprint(typed[key]))), "memory") {
				return true
			}
		}
		for _, key := range []string{"skills", "items", "installed", "local", "global"} {
			if memorySkillInstalled(typed[key]) {
				return true
			}
		}
	}
	return false
}
