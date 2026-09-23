package orchestrator

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// providerPluginIDs maps the API-key providers exposed by STA-100 to their
// official external OpenClaw plugins. Providers absent from this map are
// bundled with OpenClaw and require no separate installation.
var providerPluginIDs = map[string]string{
	"byteplus":        "byteplus",
	"byteplus-plan":   "byteplus",
	"cohere":          "cohere",
	"meta":            "meta",
	"mistral":         "mistral",
	"moonshot":        "moonshot",
	"novita":          "novita",
	"volcengine":      "volcengine",
	"volcengine-plan": "volcengine",
	"xiaomi":          "xiaomi",
}

// EnsureProviderPlugin makes an external provider usable in the same
// OpenClaw state directory as the model configuration. Selecting a provider
// in STA-100 is the explicit operator action that accepts its declared plugin
// capabilities; there is intentionally no separate UI confirmation.
func (s *Service) EnsureProviderPlugin(ctx context.Context, provider string) error {
	_, err := s.EnsureProviderPluginState(ctx, provider)
	return err
}

// EnsureProviderPluginState returns whether the running Gateway must be
// restarted because this call installed or enabled an external provider.
// An already loaded plugin needs no repeated capability-consent mutation.
func (s *Service) EnsureProviderPluginState(ctx context.Context, provider string) (bool, error) {
	provider = strings.TrimSpace(strings.ToLower(provider))
	pluginID, needed := providerPluginIDs[provider]
	if !needed {
		return false, nil
	}

	inventory, err := s.providerPluginInventory(ctx)
	if err != nil {
		return false, fmt.Errorf("读取 OpenClaw 提供商插件状态失败: %w", err)
	}
	changed := false
	if _, installed := findProviderPlugin(inventory, provider, pluginID); !installed {
		archive, err := s.providerPluginArchive(pluginID)
		if err != nil {
			return false, err
		}
		if err := s.runConfigMutationWithRetry(ctx, "plugins", "install", archive, "--force", "--accept-capabilities"); err != nil {
			return false, fmt.Errorf("安装 OpenClaw 提供商插件 %s 失败: %w", pluginID, err)
		}
		changed = true
		s.invalidatePluginInventory()
		inventory, err = s.pluginInventory(ctx)
		if err != nil {
			return false, fmt.Errorf("复核 OpenClaw 提供商插件状态失败: %w", err)
		}
	}

	plugin, installed := findProviderPlugin(inventory, provider, pluginID)
	if !installed {
		return false, fmt.Errorf("OpenClaw 提供商插件 %s 安装后未被识别", pluginID)
	}
	// Installation already accepts declared capabilities. Repeat enable only
	// when inventory says the plugin is not currently loaded; doing this for
	// every model test adds several CLI scans and rewrites unchanged config.
	if plugin.Origin != "bundled" && !providerPluginLoaded(plugin) {
		if err := s.runConfigMutationWithRetry(ctx, "plugins", "enable", plugin.ID, "--accept-capabilities"); err != nil {
			return false, fmt.Errorf("启用 OpenClaw 提供商插件 %s 失败: %w", plugin.ID, err)
		}
		changed = true
		s.invalidatePluginInventory()
		inventory, err = s.pluginInventory(ctx)
		if err != nil {
			return false, fmt.Errorf("复核 OpenClaw 提供商插件状态失败: %w", err)
		}
		plugin, installed = findProviderPlugin(inventory, provider, pluginID)
	}
	if !installed || !providerPluginLoaded(plugin) {
		return false, fmt.Errorf("OpenClaw 提供商插件 %s 未处于可用状态", pluginID)
	}
	return changed, nil
}

// providerPluginInventory uses the CLI-backed cache for OpenClaw 2026.6.8.
// That Gateway does not implement plugins.list; probing it first adds an
// INVALID_REQUEST WebSocket round trip and then performs the same CLI scan,
// which is particularly expensive on constrained ARM hosts.
func (s *Service) providerPluginInventory(ctx context.Context) ([]pluginInventoryEntry, error) {
	return s.pluginInventory(ctx)
}

// gatewayFirstPluginInventory serves both provider and channel status pages.
// The CLI fallback remains available during first boot and Gateway recovery.
func (s *Service) gatewayFirstPluginInventory(ctx context.Context) ([]pluginInventoryEntry, error) {
	raw, gatewayErr := s.gatewayCall(ctx, "plugins.list", map[string]any{})
	if gatewayErr == nil {
		var response struct {
			Plugins []pluginInventoryEntry `json:"plugins"`
		}
		if err := json.Unmarshal(raw, &response); err == nil {
			for index := range response.Plugins {
				if response.Plugins[index].Status == "" {
					response.Plugins[index].Status = response.Plugins[index].State
				}
			}
			return response.Plugins, nil
		}
	}
	return s.pluginInventory(ctx)
}

func findProviderPlugin(inventory []pluginInventoryEntry, provider, pluginID string) (pluginInventoryEntry, bool) {
	for _, plugin := range inventory {
		if pluginExplicitlyNotInstalled(plugin) {
			continue
		}
		if plugin.ID == pluginID {
			return plugin, true
		}
		for _, providerID := range plugin.ProviderIDs {
			if strings.EqualFold(strings.TrimSpace(providerID), provider) {
				return plugin, true
			}
		}
	}
	return pluginInventoryEntry{}, false
}

func pluginExplicitlyNotInstalled(plugin pluginInventoryEntry) bool {
	return (plugin.Installed != nil && !*plugin.Installed) || strings.EqualFold(strings.TrimSpace(plugin.State), "not-installed")
}

func providerPluginLoaded(plugin pluginInventoryEntry) bool {
	if !plugin.Enabled {
		return false
	}
	return strings.EqualFold(strings.TrimSpace(plugin.Status), "loaded") ||
		strings.EqualFold(strings.TrimSpace(plugin.State), "enabled")
}

func (s *Service) providerPluginArchive(pluginID string) (string, error) {
	if s.stateDirPath == "" {
		return "", ErrUnavailable
	}
	releaseRoot := filepath.Clean(filepath.Join(s.stateDirPath, "..", ".."))
	archive := filepath.Join(releaseRoot, "offline-provider-plugins", pluginID+".tgz")
	info, err := os.Stat(archive)
	if err != nil || info.IsDir() {
		return "", fmt.Errorf("缺少提供商 %s 的离线 OpenClaw 插件包；请使用完整 A100 Private AI Assistant 发布包重新部署", pluginID)
	}
	return archive, nil
}
