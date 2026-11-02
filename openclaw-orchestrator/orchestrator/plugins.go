package orchestrator

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

func (s *Service) Plugins(ctx context.Context) ([]Plugin, error) {
	_ = ctx
	enabled := s.pluginEnabledState()
	items := fixedPlugins()
	for index := range items {
		if configured, ok := enabled[items[index].ID]; ok {
			items[index].Enabled = configured
		}
		items[index].Status = map[bool]string{true: "enabled", false: "disabled"}[items[index].Enabled]
	}
	sort.Slice(items, func(i, j int) bool { return items[i].ID < items[j].ID })
	return items, nil
}

func (s *Service) Channels(ctx context.Context) ([]Channel, error) {
	items := fixedChannels()
	enabled := s.pluginEnabledState()
	// A successful inventory query is the only authority that may remove
	// leftover state. This migrates releases that removed a plugin before
	// channel cleanup existed, without deleting credentials during a temporary
	// gateway/CLI outage.
	inventory, inventoryErr := s.channelPluginInventoryFast(ctx)
	if inventoryErr == nil {
		if err := s.reconcileUninstalledChannelStates(inventory); err != nil {
			return nil, err
		}
	}
	// OpenClaw's Gateway inventory may omit disabled bundled extensions. Merge
	// physical release evidence so a bundled-but-disabled channel remains
	// installed in the A100 UI (notably Telegram on a clean 2026.6.8 state).
	inventory = mergeChannelInventory(inventory, s.packagedChannelInventory())
	inventory = s.filterManagedChannelInventory(inventory)
	// Keep this inventory endpoint read-only. Writing bindings while rendering
	// the channel page bypasses the Gateway's baseHash transaction and can make
	// the next enable/disable or QR write conflict with its loaded revision.
	sort.Slice(items, func(i, j int) bool { return items[i].ID < items[j].ID })
	for index := range items {
		pluginID, installSpec, bindingMode := channelIntegrationMetadata(items[index].ID)
		items[index].PluginID = pluginID
		items[index].InstallSpec = installSpec
		items[index].BindingMode = bindingMode
		// Bundled channels are part of the portable release
		// itself: they can only be enabled/disabled, never installed/uninstalled.
		items[index].CanInstall = installSpec != ""
		items[index].CanUninstall = false
		// plugins.entries is indexed by the OpenClaw plugin ID, which is not
		// necessarily the same as the channel ID (for example WeChat).
		items[index].Enabled = enabled[pluginID]
		if items[index].Enabled {
			items[index].Installed = true
		}
		if len(inventory) > 0 {
			if existing, ok := findChannelPlugin(inventory, items[index].ID, pluginID); ok {
				items[index].PluginID = existing.ID
				items[index].Installed = true
				// The config records the requested lifecycle state immediately,
				// while a running Gateway can briefly return its previous plugin
				// snapshot. Prefer an explicit persisted value so the channel page
				// reflects a completed enable/disable action without a manual refresh.
				if configuredEnabled, exists := enabled[pluginID]; exists {
					items[index].Enabled = configuredEnabled
				} else {
					items[index].Enabled = existing.Enabled || existing.Status == "loaded"
				}
				items[index].Origin = existing.Origin
				// Channels without an install spec are release-owned/bundled even
				// when an older inventory reports them as installable. In
				// particular Feishu/Lark must retain its existing enable/disable
				// control and must never expose an uninstall action.
				if installSpec == "" {
					items[index].Origin = "bundled"
				}
				items[index].CanUninstall = installSpec != "" && existing.Origin != "bundled"
			} else {
				items[index].Installed = false
				items[index].Enabled = false
				items[index].Origin = "installable"
			}
		}
		// The persisted OpenClaw config is authoritative for account
		// identities. Keep exposing it even when plugin inventory/status is
		// temporarily unavailable during a Gateway restart; otherwise the UI
		// falls back to a single synthetic `default` account and hides real
		// multi-account bindings.
		items[index].Configured, items[index].AccountCount = s.configuredChannelState(items[index].ID)
		items[index].Accounts = s.configuredChannelAccounts(items[index].ID)
		// A configured installable channel remains
		// uninstallable even when the plugin inventory omits it during a
		// transient Gateway restart.
		if items[index].Installed && installSpec != "" && items[index].Origin != "bundled" {
			items[index].CanUninstall = true
		}
		if items[index].Configured || items[index].AccountCount > 0 {
			items[index].Status = "configured"
		} else if items[index].Installed {
			items[index].Status = "installed"
		} else {
			// A bundled channel may be disabled and absent from the enabled
			// inventory, but it is still not installable from the UI.
			if items[index].Origin == "bundled" {
				items[index].Status = "bundled"
			} else {
				items[index].Status = "installable"
			}
		}
	}
	return items, nil
}

func (s *Service) reconcileUninstalledChannelStates(inventory []pluginInventoryEntry) error {
	for _, item := range fixedChannels() {
		pluginID, installSpec, _ := channelIntegrationMetadata(item.ID)
		if installSpec == "" {
			continue
		}
		if _, installed := findChannelPlugin(inventory, item.ID, pluginID); installed {
			continue
		}
		if err := s.clearUninstalledChannelState(item.ID); err != nil {
			return fmt.Errorf("清理已卸载通道 %s 的账户状态失败: %w", item.ID, err)
		}
	}
	return nil
}

func (s *Service) filterManagedChannelInventory(inventory []pluginInventoryEntry) []pluginInventoryEntry {
	managed := append([]pluginInventoryEntry(nil), inventory...)
	// STA-100 ships these third-party plugins as immutable offline profile
	// extensions. OpenClaw correctly reports profile extensions as "global",
	// but the application lifecycle is bundled: operators may enable/disable
	// them and must not remove the release-owned files from the channel page.
	for index := range managed {
		switch managed[index].ID {
		case "openclaw-weixin", "wecom-openclaw-plugin", "whatsapp":
			managed[index].Origin = "bundled"
		}
	}
	return managed
}

func mergeChannelInventory(primary, packaged []pluginInventoryEntry) []pluginInventoryEntry {
	merged := append([]pluginInventoryEntry(nil), primary...)
	for _, candidate := range packaged {
		if _, found := findChannelPlugin(merged, firstChannelID(candidate), candidate.ID); !found {
			merged = append(merged, candidate)
		}
	}
	return merged
}

func firstChannelID(plugin pluginInventoryEntry) string {
	if len(plugin.ChannelIDs) > 0 {
		return plugin.ChannelIDs[0]
	}
	return plugin.ID
}

func (s *Service) feishuExplicitlyInstalled() bool {
	// Archive/path installs are materialized under the profile extension root.
	// Requiring the manifest avoids treating a directory left by an interrupted
	// uninstall as an installed plugin.
	if s.stateDirPath != "" {
		if isRegularFile(filepath.Join(s.stateDirPath, "extensions", "feishu", "openclaw.plugin.json")) {
			return true
		}
		// npm installs use a hashed project directory. Check the actual package,
		// not merely the project directory: OpenClaw can leave an empty project
		// directory behind after uninstalling a managed package.
		pattern := filepath.Join(s.stateDirPath, "npm", "projects", "*", "node_modules", "@openclaw", "feishu", "openclaw.plugin.json")
		if matches, _ := filepath.Glob(pattern); len(matches) > 0 {
			return true
		}
	}
	// Legacy OpenClaw versions kept a pending install record in the authored
	// config until the installed-plugin index had been committed.
	if s.configPath == "" {
		return false
	}
	raw, err := os.ReadFile(s.configPath)
	if err != nil {
		return false
	}
	var root struct {
		Plugins struct {
			Installs map[string]any `json:"installs"`
		} `json:"plugins"`
	}
	if json.Unmarshal(raw, &root) != nil {
		return false
	}
	_, ok := root.Plugins.Installs["feishu"]
	return ok
}

func (s *Service) feishuBundledPluginPresent() bool {
	roots := make([]string, 0, 4)
	if s.bin != "" {
		openclawRoot := filepath.Dir(filepath.Dir(s.bin))
		roots = append(roots,
			filepath.Join(openclawRoot, "extensions", "feishu"),
			filepath.Join(openclawRoot, "dist", "extensions", "feishu"),
			filepath.Join(openclawRoot, "dist-runtime", "extensions", "feishu"),
		)
	}
	if s.pluginDir != "" {
		roots = append(roots, filepath.Join(s.pluginDir, "feishu"))
	}
	for _, root := range roots {
		if isRegularFile(filepath.Join(root, "openclaw.plugin.json")) {
			return true
		}
	}
	return false
}

func isRegularFile(path string) bool {
	info, err := os.Stat(path)
	return err == nil && info.Mode().IsRegular()
}

// normalizeExternalizedFeishuState keeps compatibility with releases that
// temporarily shipped Feishu as an external plugin. A current bundled plugin
// is detected first, so its enabled state and account configuration are kept.
func (s *Service) normalizeExternalizedFeishuState() error {
	if s.configPath == "" || s.feishuExplicitlyInstalled() || s.feishuBundledPluginPresent() {
		return nil
	}
	s.configMu.Lock()
	defer s.configMu.Unlock()

	raw, err := os.ReadFile(s.configPath)
	if os.IsNotExist(err) {
		return nil
	}
	if err != nil {
		return err
	}
	var config map[string]any
	if err := json.Unmarshal(raw, &config); err != nil {
		return fmt.Errorf("parse OpenClaw config: %w", err)
	}
	plugins, _ := config["plugins"].(map[string]any)
	entries, _ := plugins["entries"].(map[string]any)
	if entries == nil {
		return nil
	}
	if _, exists := entries["feishu"]; !exists {
		return nil
	}
	delete(entries, "feishu")
	data, err := json.MarshalIndent(config, "", "  ")
	if err != nil {
		return err
	}
	return writeFileAtomic(s.configPath, append(data, '\n'), 0o600)
}

func (s *Service) configuredChannelAccounts(channel string) []string {
	// WhatsApp stores its actual linked identities outside openclaw.json. An
	// enabled channel entry alone is not a bound account; only a valid managed
	// credential directory represents a link that OpenClaw can run.
	if channel == "whatsapp" {
		return s.whatsAppCredentialAccountIDs()
	}
	if s.configPath == "" {
		return nil
	}
	b, err := os.ReadFile(s.configPath)
	if err != nil {
		return nil
	}
	var root struct {
		Channels map[string]map[string]any `json:"channels"`
	}
	if json.Unmarshal(b, &root) != nil {
		return nil
	}
	entry, ok := root.Channels[channel]
	if !ok {
		// The Tencent Weixin plugin persists QR-login accounts in its own
		// state file rather than under channels.
		if channel == "openclaw-weixin" {
			return s.weixinAccountIDs()
		}
		return nil
	}
	accounts, _ := entry["accounts"].(map[string]any)
	ids := make([]string, 0, len(accounts))
	// OpenClaw permits the first Feishu account to live at the channel's
	// top level while additional accounts live under `accounts`. Preserve
	// that implicit default account when both shapes are present.
	topConfigured := configuredChannelObject(entry)
	if topConfigured {
		ids = append(ids, "default")
	}
	for id := range accounts {
		if strings.TrimSpace(id) != "" && !(id == "default" && topConfigured) {
			ids = append(ids, id)
		}
	}
	// OpenClaw's single-account channels keep credentials directly under
	// channels.<id> instead of creating an accounts object.  Expose that
	// implicit account as `default` so the UI shows the account it is using.
	if len(ids) == 0 && topConfigured {
		ids = append(ids, "default")
	}
	sort.Strings(ids)
	if channel == "openclaw-weixin" {
		// Include accounts created by the plugin's QR-login store as well as
		// any native OpenClaw account entries, without duplicates. This store
		// belongs only to WeChat and must never be merged into Feishu accounts.
		seen := make(map[string]bool, len(ids))
		for _, id := range ids {
			seen[id] = true
		}
		for _, id := range s.weixinAccountIDs() {
			if !seen[id] {
				ids = append(ids, id)
				seen[id] = true
			}
		}
		sort.Strings(ids)
	}
	return ids
}

func (s *Service) weixinAccountIDs() []string {
	if s.configPath == "" {
		return nil
	}
	b, err := os.ReadFile(filepath.Join(filepath.Dir(s.configPath), "openclaw-weixin", "accounts.json"))
	if err != nil {
		return nil
	}
	var ids []string
	if json.Unmarshal(b, &ids) != nil {
		return nil
	}
	seen := make(map[string]bool, len(ids))
	out := make([]string, 0, len(ids))
	for _, id := range ids {
		id = strings.TrimSpace(id)
		if id != "" && !seen[id] {
			out = append(out, id)
			seen[id] = true
		}
	}
	sort.Strings(out)
	return out
}

func (s *Service) ensureWeixinAccountBindings() {
	accountIDs := s.weixinAccountIDs()
	hasConcreteAccount := false
	for _, accountID := range accountIDs {
		if accountID != "default" {
			hasConcreteAccount = true
		}
		_ = s.ensureChannelBinding("openclaw-weixin", accountID, "main")
	}
	// `default` was used by older builds as a QR-login placeholder.  Once the
	// plugin has a concrete persisted identity it is stale and can be removed;
	// keeping it makes the configuration misleading and can mask future
	// account-binding mistakes.
	if hasConcreteAccount {
		_ = s.removeChannelBinding("openclaw-weixin", "default")
	}
}

type pluginInventoryEntry struct {
	ID          string   `json:"id"`
	Name        string   `json:"name"`
	Description string   `json:"description"`
	Version     string   `json:"version"`
	Origin      string   `json:"origin"`
	Status      string   `json:"status"`
	State       string   `json:"state"`
	Installed   *bool    `json:"installed"`
	Enabled     bool     `json:"enabled"`
	ChannelIDs  []string `json:"channelIds"`
	ProviderIDs []string `json:"providerIds"`
}

func channelIntegrationMetadata(channel string) (pluginID, installSpec, bindingMode string) {
	metadata := map[string][3]string{
		"a2a":                  {"a2a", "", "config"},
		"buzz":                 {"buzz", "@openclaw/buzz@2026.6.8", "config"},
		"wecom":                {"wecom-openclaw-plugin", "", "config"},
		"yuanbao":              {"openclaw-plugin-yuanbao", "openclaw-plugin-yuanbao@2.18.2", "config"},
		"openclaw-weixin":      {"openclaw-weixin", "", "login"},
		"openclaw-zaloclawbot": {"openclaw-zaloclawbot", "@zalo-platforms/openclaw-zaloclawbot@0.1.4", "login"},
		"clickclack":           {"clickclack", "@openclaw/clickclack@2026.6.8", "config"},
		"discord":              {"discord", "@openclaw/discord@2026.6.8", "config"},
		"feishu":               {"feishu", "", "qr"},
		"googlechat":           {"googlechat", "@openclaw/googlechat@2026.6.8", "config"},
		"imessage":             {"imessage", "@openclaw/imessage@2026.6.8", "config"},
		"irc":                  {"irc", "@openclaw/irc@2026.6.8", "config"},
		"line":                 {"line", "@openclaw/line@2026.6.8", "config"},
		"matrix":               {"matrix", "@openclaw/matrix@2026.6.8", "config"},
		"mattermost":           {"mattermost", "@openclaw/mattermost@2026.6.8", "config"},
		"msteams":              {"msteams", "@openclaw/msteams@2026.6.8", "config"},
		"nextcloud-talk":       {"nextcloud-talk", "@openclaw/nextcloud-talk@2026.6.8", "config"},
		"nostr":                {"nostr", "@openclaw/nostr@2026.6.8", "config"},
		"qqbot":                {"openclaw-qqbot", "@tencent-connect/openclaw-qqbot@2.0.1", "config"},
		"raft":                 {"raft", "@openclaw/raft@2026.6.8", "config"},
		"reef":                 {"reef", "", "config"},
		"signal":               {"signal", "@openclaw/signal@2026.6.8", "config"},
		"slack":                {"slack", "@openclaw/slack@2026.6.8", "config"},
		"sms":                  {"sms", "@openclaw/sms@2026.6.8", "config"},
		"synology-chat":        {"synology-chat", "@openclaw/synology-chat@2026.6.8", "config"},
		"telegram":             {"telegram", "", "token"},
		"tlon":                 {"tlon", "@openclaw/tlon@2026.6.8", "config"},
		"twitch":               {"twitch", "@openclaw/twitch@2026.6.8", "config"},
		"whatsapp":             {"whatsapp", "@openclaw/whatsapp@2026.6.8", "login"},
		"zalo":                 {"zalo", "@openclaw/zalo@2026.6.8", "config"},
		"zalouser":             {"zalouser", "@openclaw/zalouser@2026.6.8", "config"},
	}
	channel = strings.TrimSpace(strings.ToLower(channel))
	if value, ok := metadata[channel]; ok {
		return value[0], value[1], value[2]
	}
	return channel, "", "config"
}

func (s *Service) pluginInventory(ctx context.Context) ([]pluginInventoryEntry, error) {
	s.pluginMu.Lock()
	if len(s.pluginCache) > 0 && time.Since(s.pluginAt) < 5*time.Second {
		items := append([]pluginInventoryEntry(nil), s.pluginCache...)
		s.pluginMu.Unlock()
		return items, nil
	}
	s.pluginMu.Unlock()

	out, err := s.runReadOnlyCLI(ctx, "plugins-list", 3*time.Second, "plugins", "list", "--json")
	if err != nil {
		return nil, err
	}
	var response struct {
		Plugins []pluginInventoryEntry `json:"plugins"`
	}
	if err := json.Unmarshal(out, &response); err != nil {
		return nil, fmt.Errorf("%w: plugins list: %v", ErrInvalidResponse, err)
	}
	s.pluginMu.Lock()
	s.pluginCache = append([]pluginInventoryEntry(nil), response.Plugins...)
	s.pluginAt = time.Now()
	s.pluginMu.Unlock()
	return response.Plugins, nil
}

// channelPluginInventoryFast keeps the frequently-polled channel page off the
// Node.js CLI. OpenClaw 2026.6.8 does not expose plugins.list over Gateway RPC,
// so probing that newer method only produces INVALID_REQUEST noise and extra
// WebSocket work on constrained devices. The portable release tree plus the
// profile extension tree are authoritative for this fixed channel surface;
// lifecycle mutations still use pluginInventory for a CLI-backed verification.
func (s *Service) channelPluginInventoryFast(ctx context.Context) ([]pluginInventoryEntry, error) {
	_ = ctx
	s.pluginMu.Lock()
	cached := append([]pluginInventoryEntry(nil), s.pluginCache...)
	cachedAt := s.pluginAt
	s.pluginMu.Unlock()
	if len(cached) > 0 && time.Since(cachedAt) < 5*time.Second {
		return cached, nil
	}
	return s.packagedChannelInventory(), nil
}

// packagedChannelInventory is a conservative first-boot fallback. It only
// reports plugins that are physically present in the portable release (or are
// explicitly enabled/configured); it is never used to remove persisted state.
func (s *Service) packagedChannelInventory() []pluginInventoryEntry {
	enabled := s.pluginEnabledState()
	items := make([]pluginInventoryEntry, 0, len(fixedChannelCatalog))
	for _, channel := range fixedChannelCatalog {
		pluginID, _, _ := channelIntegrationMetadata(channel.ID)
		present := enabled[pluginID]
		origin := "installable"
		candidates := make([]string, 0, 5)
		if strings.TrimSpace(s.pluginDir) != "" {
			candidates = append(candidates, filepath.Join(s.pluginDir, pluginID), filepath.Join(s.pluginDir, channel.ID))
		}
		if strings.TrimSpace(s.bin) != "" {
			openclawRoot := filepath.Clean(filepath.Join(filepath.Dir(s.bin), ".."))
			for _, extensionsRoot := range []string{
				filepath.Join(openclawRoot, "dist", "extensions"),
				filepath.Join(openclawRoot, "extensions"),
			} {
				candidates = append(candidates, filepath.Join(extensionsRoot, pluginID), filepath.Join(extensionsRoot, channel.ID))
			}
		}
		if strings.TrimSpace(s.stateDirPath) != "" {
			candidates = append(candidates, filepath.Join(s.stateDirPath, "extensions", pluginID))
		}
		for _, candidate := range candidates {
			if info, err := os.Stat(filepath.Clean(candidate)); err == nil && info.IsDir() {
				present = true
				if strings.Contains(filepath.Clean(candidate), string(filepath.Separator)+"openclaw"+string(filepath.Separator)+"dist"+string(filepath.Separator)+"extensions"+string(filepath.Separator)) ||
					strings.Contains(filepath.Clean(candidate), string(filepath.Separator)+"openclaw"+string(filepath.Separator)+"extensions"+string(filepath.Separator)) {
					origin = "bundled"
				}
				break
			}
		}
		configured, _ := s.configuredChannelState(channel.ID)
		// A configured bundled channel without its packaged plugin is not an
		// installation; this also prevents legacy account state from creating a
		// phantom bundled entry during first-boot fallback.
		if !present && (!configured || origin == "bundled" || channel.Origin == "bundled") {
			continue
		}
		items = append(items, pluginInventoryEntry{
			ID: pluginID, Origin: origin, Status: map[bool]string{true: "enabled", false: "installed"}[enabled[pluginID]],
			Enabled: enabled[pluginID], ChannelIDs: []string{channel.ID},
		})
	}
	return items
}

func (s *Service) invalidatePluginInventory() {
	s.pluginMu.Lock()
	s.pluginCache = nil
	s.pluginAt = time.Time{}
	s.pluginMu.Unlock()
	s.invalidateReadOnlyCLI("plugins-list")
}

func findChannelPlugin(inventory []pluginInventoryEntry, channel string, pluginID string) (pluginInventoryEntry, bool) {
	channel = strings.TrimSpace(strings.ToLower(channel))
	for _, item := range inventory {
		if item.ID == pluginID {
			return item, true
		}
		for _, channelID := range item.ChannelIDs {
			if strings.EqualFold(channelID, channel) {
				return item, true
			}
		}
	}
	return pluginInventoryEntry{}, false
}

func (s *Service) InstallChannel(ctx context.Context, channel, packageSpec string) (map[string]any, error) {
	channel = strings.TrimSpace(strings.ToLower(channel))
	if !supportedChannel(channel) {
		return nil, fmt.Errorf("%w: %s is not supported by the bundled OpenClaw 2026.6.8 channel catalog", ErrInvalidChannel, channel)
	}
	pluginID, defaultSpec, _ := channelIntegrationMetadata(channel)
	if pluginID == "" {
		return nil, fmt.Errorf("%w: channel id is empty", ErrInvalidChannel)
	}
	spec := strings.TrimSpace(packageSpec)
	if spec != "" && spec != defaultSpec {
		return nil, fmt.Errorf("%w: installation package is fixed by the bundled OpenClaw 2026.6.8 catalog", ErrInvalidChannel)
	}
	inventory, err := s.pluginInventory(ctx)
	if err != nil {
		return nil, fmt.Errorf("读取 OpenClaw 插件目录失败: %w", err)
	}
	if existing, ok := findChannelPlugin(inventory, channel, pluginID); ok {
		if existing.Enabled || existing.Status == "loaded" {
			return channelPluginResult(channel, existing, "already_enabled", "通道插件已经安装并启用"), nil
		}
		if _, err := s.run(ctx, nil, "plugins", "enable", existing.ID); err != nil {
			return nil, fmt.Errorf("启用 OpenClaw 通道插件失败: %w", err)
		}
		verified, err := s.verifyChannelPlugin(ctx, channel, existing.ID, true)
		if err != nil {
			return nil, err
		}
		return channelPluginResult(channel, verified, "enabled", "通道插件已启用并通过 OpenClaw 目录复核"), nil
	}
	spec = defaultSpec
	if spec == "" {
		return nil, fmt.Errorf("%w: OpenClaw 2026.6.8 did not expose its bundled %s channel for installation or enablement", ErrInvalidChannel, channel)
	}
	installSpec := spec
	if channel == "feishu" {
		installSpec = "npm:" + spec
	}
	if _, err := s.run(ctx, nil, "plugins", "install", "--accept-capabilities", installSpec, "--force"); err != nil {
		return nil, fmt.Errorf("安装 OpenClaw 通道插件失败: %w", err)
	}
	// Installing an external plugin changes the managed plugin index. Ask the
	// live Gateway to refresh that index through its native control plane; this
	// is cheaper and safer on ARM than restarting the whole Gateway process.
	s.refreshGatewayPluginMetadata(ctx)
	s.invalidatePluginInventory()
	installed, err := s.verifyChannelPlugin(ctx, channel, pluginID, false)
	if err != nil {
		return nil, fmt.Errorf("OpenClaw 安装命令完成，但安装结果复核失败: %w", err)
	}
	if _, err := s.run(ctx, nil, "plugins", "enable", installed.ID); err != nil {
		return nil, fmt.Errorf("安装后启用 OpenClaw 通道插件失败: %w", err)
	}
	verified, err := s.verifyChannelPlugin(ctx, channel, installed.ID, true)
	if err != nil {
		return nil, err
	}
	result := channelPluginResult(channel, verified, "installed", "通道插件已安装、启用并通过 OpenClaw 目录复核")
	result["installSpec"] = spec
	return result, nil
}

func supportedChannel(channel string) bool {
	for _, item := range fixedChannelCatalog {
		if item.ID == channel {
			return true
		}
	}
	return false
}

func (s *Service) UninstallChannel(ctx context.Context, channel string) (map[string]any, error) {
	channel = strings.TrimSpace(strings.ToLower(channel))
	if !supportedChannel(channel) {
		return nil, fmt.Errorf("%w: %s is not enabled in the A100 Private AI Assistant channel catalog", ErrInvalidChannel, channel)
	}
	pluginID, _, _ := channelIntegrationMetadata(channel)
	inventory, err := s.pluginInventory(ctx)
	if err != nil {
		return nil, fmt.Errorf("读取 OpenClaw 插件目录失败: %w", err)
	}
	existing, ok := findChannelPlugin(inventory, channel, pluginID)
	if !ok {
		if err := s.clearUninstalledChannelState(channel); err != nil {
			return nil, fmt.Errorf("清理已卸载通道的账户状态失败: %w", err)
		}
		return map[string]any{"updated": true, "channel": channel, "action": "already_uninstalled", "message": "通道插件当前未安装"}, nil
	}
	if existing.Origin == "bundled" {
		if _, err := s.run(ctx, nil, "plugins", "disable", existing.ID); err != nil {
			return nil, fmt.Errorf("停用 OpenClaw 内置通道插件失败: %w", err)
		}
		verified, err := s.verifyChannelPlugin(ctx, channel, existing.ID, false)
		if err != nil {
			return nil, err
		}
		result := channelPluginResult(channel, verified, "disabled", "内置通道不能删除，已停用并通过 OpenClaw 目录复核")
		result["verifiedDisabled"] = !verified.Enabled && verified.Status != "loaded"
		return result, nil
	}
	if _, err := s.run(ctx, nil, "plugins", "uninstall", existing.ID, "--force"); err != nil {
		return nil, fmt.Errorf("卸载 OpenClaw 通道插件失败: %w", err)
	}
	s.refreshGatewayPluginMetadata(ctx)
	s.invalidatePluginInventory()
	after, err := s.pluginInventory(ctx)
	if err != nil {
		return nil, fmt.Errorf("卸载命令完成，但无法复核 OpenClaw 插件目录: %w", err)
	}
	if _, ok := findChannelPlugin(after, channel, existing.ID); ok {
		return nil, fmt.Errorf("卸载命令完成，但 OpenClaw 插件目录仍显示该通道已安装")
	}
	if err := s.clearUninstalledChannelState(channel); err != nil {
		return nil, fmt.Errorf("卸载已完成，但清理通道账户状态失败: %w", err)
	}
	result := channelPluginResult(channel, existing, "uninstalled", "通道插件已卸载并通过 OpenClaw 目录复核")
	result["verified"] = true
	return result, nil
}

func (s *Service) refreshGatewayPluginMetadata(ctx context.Context) {
	refreshCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	_, _ = s.gatewayCall(refreshCtx, "plugins.refresh", map[string]any{})
}

// clearUninstalledChannelState removes state owned by an uninstallable
// channel. Leaving bindings or the WeChat QR account store behind makes a
// removed channel appear configured and can route future events to stale IDs.
func (s *Service) clearUninstalledChannelState(channel string) error {
	if s.configPath == "" {
		return nil
	}
	raw, err := os.ReadFile(s.configPath)
	if err != nil && !os.IsNotExist(err) {
		return err
	}
	if err == nil {
		var config map[string]any
		if err := json.Unmarshal(raw, &config); err != nil {
			return fmt.Errorf("parse OpenClaw config: %w", err)
		}
		changed := false
		if channels, ok := config["channels"].(map[string]any); ok {
			if _, exists := channels[channel]; exists {
				delete(channels, channel)
				changed = true
			}
		}
		if bindings, ok := config["bindings"].([]any); ok {
			filtered := make([]any, 0, len(bindings))
			for _, binding := range bindings {
				entry, _ := binding.(map[string]any)
				match, _ := entry["match"].(map[string]any)
				if strings.EqualFold(strings.TrimSpace(toString(match["channel"])), channel) {
					changed = true
					continue
				}
				filtered = append(filtered, binding)
			}
			if changed {
				config["bindings"] = filtered
			}
		}
		if changed {
			data, err := json.MarshalIndent(config, "", "  ")
			if err != nil {
				return err
			}
			if err := writeFileAtomic(s.configPath, append(data, '\n'), 0o600); err != nil {
				return err
			}
		}
	}
	if channel == "openclaw-weixin" {
		// This directory is exclusively the Tencent plugin's QR credential and
		// account index; retaining it makes a removed plugin look configured.
		if err := os.RemoveAll(filepath.Join(filepath.Dir(s.configPath), "openclaw-weixin")); err != nil {
			return err
		}
	}
	return nil
}

func (s *Service) verifyChannelPlugin(ctx context.Context, channel, pluginID string, requireEnabled bool) (pluginInventoryEntry, error) {
	s.invalidatePluginInventory()
	inventory, err := s.pluginInventory(ctx)
	if err != nil {
		return pluginInventoryEntry{}, fmt.Errorf("复核 OpenClaw 插件目录失败: %w", err)
	}
	existing, ok := findChannelPlugin(inventory, channel, pluginID)
	if !ok {
		return pluginInventoryEntry{}, fmt.Errorf("未在 OpenClaw 插件目录中找到通道 %s", channel)
	}
	if requireEnabled && !existing.Enabled && existing.Status != "loaded" {
		return pluginInventoryEntry{}, fmt.Errorf("通道 %s 已安装但未启用，OpenClaw 返回状态为 %s", channel, existing.Status)
	}
	return existing, nil
}

func channelPluginResult(channel string, plugin pluginInventoryEntry, action, message string) map[string]any {
	return map[string]any{
		"updated": true, "verified": true, "installed": true, "channel": channel, "pluginId": plugin.ID,
		"pluginName": plugin.Name, "version": plugin.Version, "origin": plugin.Origin,
		"enabled": plugin.Enabled || plugin.Status == "loaded", "status": plugin.Status,
		"action": action, "message": message,
	}
}

func summarizeChannelStatus(status map[string]any, channel string) (configured, running bool, accountCount int, lastError string) {
	if channels, ok := status["channels"].(map[string]any); ok {
		if item, ok := channels[channel].(map[string]any); ok {
			configured, _ = item["configured"].(bool)
			running, _ = item["running"].(bool)
			lastError, _ = item["lastError"].(string)
		}
	}
	if accounts, ok := status["channelAccounts"].(map[string]any); ok {
		if list, ok := accounts[channel].([]any); ok {
			for _, raw := range list {
				account, ok := raw.(map[string]any)
				if !ok {
					continue
				}
				accountConfigured, _ := account["configured"].(bool)
				if accountConfigured {
					accountCount++
				}
				if lastError == "" {
					lastError, _ = account["lastError"].(string)
				}
				if accountConfigured {
					configured = true
				}
				if accountRunning, _ := account["running"].(bool); accountRunning {
					running = true
				}
			}
		}
	}
	return configured, running, accountCount, strings.TrimSpace(lastError)
}

func (s *Service) SetPluginEnabled(ctx context.Context, pluginID string, enabled bool) error {
	pluginID = strings.TrimSpace(strings.ToLower(pluginID))
	if !providerPattern.MatchString(pluginID) {
		return errors.New("invalid plugin id")
	}
	command := "disable"
	if enabled {
		command = "enable"
	}
	return s.WithOpenClawOperation(ctx, "plugin-lifecycle", pluginID, func() error {
		err := s.WithConfigMutation(func() error {
			_, err := s.run(ctx, nil, "plugins", command, pluginID)
			return err
		})
		if err != nil {
			return err
		}
		s.invalidatePluginInventory()
		s.refreshGatewayPluginMetadata(ctx)
		return nil
	})
}

// SetChannelEnabled follows the Gateway's native config.get/config.patch path
// so plugin and channel state hot-reload without starting another Node.js CLI.
// The generic plugin lifecycle API remains unchanged for non-channel plugins.
func (s *Service) SetChannelEnabled(ctx context.Context, channel string, enabled bool) error {
	channel = strings.TrimSpace(strings.ToLower(channel))
	if !supportedChannel(channel) {
		return fmt.Errorf("%w: %s is not enabled in the A100 Private AI Assistant channel catalog", ErrInvalidChannel, channel)
	}
	pluginID, _, _ := channelIntegrationMetadata(channel)
	if strings.TrimSpace(pluginID) == "" {
		return fmt.Errorf("%w: %s has no OpenClaw plugin mapping", ErrInvalidChannel, channel)
	}
	_, err := s.applyChannelConfigMutation(ctx, "A100 Private AI Assistant channel lifecycle update", func(root map[string]any) error {
		plugins := ensureObject(root, "plugins")
		entries := ensureObject(plugins, "entries")
		ensureObject(entries, pluginID)["enabled"] = enabled
		channels := ensureObject(root, "channels")
		ensureObject(channels, channel)["enabled"] = enabled
		return nil
	})
	if err != nil {
		return err
	}
	if channel == "openclaw-weixin" && !enabled {
		// A QR bridge can outlive the dialog that created it. Once the user
		// explicitly disables Weixin, stop those stale sessions before they can
		// re-enable or restart the channel during delayed QR completion.
		s.CancelActiveWeixinLogins()
	}
	s.invalidatePluginInventory()
	return nil
}

func (s *Service) ChannelStatus(ctx context.Context, channel string) (map[string]any, error) {
	channel = strings.TrimSpace(strings.ToLower(channel))
	if !supportedChannel(channel) {
		return nil, fmt.Errorf("%w: %s is not enabled in the A100 Private AI Assistant channel catalog", ErrInvalidChannel, channel)
	}
	pluginID, _, _ := channelIntegrationMetadata(channel)
	inventory, _ := s.channelPluginInventoryFast(ctx)
	inventory = mergeChannelInventory(inventory, s.packagedChannelInventory())
	inventory = s.filterManagedChannelInventory(inventory)
	installed := false
	enabled := false
	origin := "installable"
	if existing, ok := findChannelPlugin(inventory, channel, pluginID); ok {
		installed = true
		enabled = existing.Enabled || existing.Status == "loaded"
		origin = existing.Origin
	}
	if channel == "feishu" && !installed && s.feishuExplicitlyInstalled() {
		// The Gateway may still be serving its pre-install registry snapshot.
		// Keep the channel install state accurate while its metadata refresh is
		// being applied.
		installed = true
		enabled = s.pluginEnabledState()[pluginID]
		origin = "global"
	}
	if !installed {
		configured, accountCount := s.configuredChannelState(channel)
		return map[string]any{
			"queryState":   "not_installed",
			"queryMessage": "OpenClaw 通道尚未安装，先安装后再查看连接状态。",
			"channels": map[string]any{
				channel: map[string]any{
					"configured": configured,
					"running":    false,
					"installed":  false,
					"enabled":    false,
					"origin":     origin,
					"label":      "未安装",
					"message":    "OpenClaw 通道尚未安装，先安装后再查看连接状态。",
				},
			},
			"channelAccounts": map[string]any{
				channel: s.channelAccountEntries(channel, accountCount, configured),
			},
		}, nil
	}
	result, err := s.channelStatusSnapshot(ctx, channel)
	if err != nil {
		configured, accountCount := s.configuredChannelState(channel)
		queryState := "failed"
		queryMessage := "OpenClaw 通道状态查询失败，请检查 OpenClaw 服务后重试。"
		label := "状态查询失败"
		if !enabled {
			label = "已停用"
			queryMessage = "OpenClaw 通道已安装，但当前处于停用状态。"
		}
		if errors.Is(err, context.DeadlineExceeded) {
			if installed {
				queryState = "timeout"
				queryMessage = "OpenClaw 通道状态查询超时，暂时无法确认通道真实状态，请稍后重试。"
			}
		} else if errors.Is(err, context.Canceled) {
			if installed {
				queryState = "canceled"
				queryMessage = "通道状态查询已取消，请稍后重试。"
			}
		}
		return map[string]any{
			"queryState":     queryState,
			"queryMessage":   queryMessage,
			"queryError":     err.Error(),
			"queryErrorText": tail(err.Error(), 300),
			"channels": map[string]any{
				channel: map[string]any{
					"configured": configured,
					"running":    false,
					"installed":  installed,
					"enabled":    enabled,
					"origin":     origin,
					"label":      label,
					"message":    queryMessage,
				},
			},
			"channelAccounts": map[string]any{
				channel: s.channelAccountEntries(channel, accountCount, configured),
			},
		}, nil
	}
	// A gateway restart following a QR authorization can briefly return a stale
	// "not configured" result. The configuration file is the authoritative
	// record for credentials that have already been written successfully.
	s.mergeConfiguredChannelState(result, channel)
	return result, nil
}

func (s *Service) mergeConfiguredChannelState(result map[string]any, channel string) {
	configured, accountCount := s.configuredChannelState(channel)
	if !configured {
		return
	}
	channels, _ := result["channels"].(map[string]any)
	if channels == nil {
		channels = map[string]any{}
		result["channels"] = channels
	}
	entry, _ := channels[channel].(map[string]any)
	if entry == nil {
		entry = map[string]any{}
		channels[channel] = entry
	}
	entry["configured"] = true

	accounts, _ := result["channelAccounts"].(map[string]any)
	if accounts == nil {
		accounts = map[string]any{}
		result["channelAccounts"] = accounts
	}
	entries, _ := accounts[channel].([]any)
	// Live status may expose only one account (often `default`) even when
	// OpenClaw's persisted configuration contains multiple accounts. Merge the
	// configured IDs into the live result so the UI always shows every account.
	configuredIDs := s.configuredChannelAccounts(channel)
	seen := make(map[string]bool, len(entries)+len(configuredIDs))
	for _, raw := range entries {
		account, ok := raw.(map[string]any)
		if !ok {
			continue
		}
		accountID := strings.TrimSpace(fmt.Sprint(account["accountId"]))
		if accountID == "" || accountID == "<nil>" {
			accountID = strings.TrimSpace(fmt.Sprint(account["id"]))
		}
		if accountID != "" && accountID != "<nil>" {
			seen[accountID] = true
		}
	}
	for _, accountID := range configuredIDs {
		if accountID == "" || seen[accountID] {
			continue
		}
		entries = append(entries, map[string]any{
			"accountId": accountID, "configured": true, "running": false,
		})
		seen[accountID] = true
	}
	if len(entries) == 0 || len(entries) < accountCount {
		for _, raw := range s.channelAccountEntries(channel, accountCount, true) {
			account, ok := raw.(map[string]any)
			if !ok {
				continue
			}
			accountID := strings.TrimSpace(fmt.Sprint(account["accountId"]))
			if accountID == "" || accountID == "<nil>" || seen[accountID] {
				continue
			}
			entries = append(entries, raw)
			seen[accountID] = true
			if len(entries) >= accountCount {
				break
			}
		}
	}
	accounts[channel] = entries
	// Some OpenClaw 6.8 channel implementations omit or lag the channel-level
	// running bit while their account runtime is already live. Account-level
	// readiness is authoritative for the UI summary and avoids showing a
	// successfully connected QR channel as merely "bound".
	for _, raw := range entries {
		account, ok := raw.(map[string]any)
		if !ok {
			continue
		}
		if running, _ := account["running"].(bool); running {
			entry["running"] = true
			break
		}
	}
}

// channelAccountEntries keeps the concrete account IDs visible to the web UI.
// Most channels store IDs in channels.<id>.accounts, while the WeChat plugin
// stores QR-login IDs in its own accounts.json file.  Falling back to generic
// placeholders is only necessary when neither source exposes an ID yet.
func (s *Service) channelAccountEntries(channel string, count int, configured bool) []any {
	ids := s.configuredChannelAccounts(channel)
	if len(ids) == 0 {
		return channelAccountPlaceholders(count, configured)
	}
	entries := make([]any, 0, len(ids)+1)
	for _, id := range ids {
		entries = append(entries, map[string]any{"accountId": id, "configured": true, "running": false})
	}
	for len(entries) < count {
		entries = append(entries, map[string]any{"accountId": fmt.Sprintf("account-%d", len(entries)+1), "configured": true, "running": false})
	}
	return entries
}

func (s *Service) configuredChannelState(channel string) (bool, int) {
	if s.configPath == "" {
		return false, 0
	}
	raw, err := os.ReadFile(s.configPath)
	if err != nil {
		return false, 0
	}
	var config map[string]any
	if json.Unmarshal(raw, &config) != nil {
		return false, 0
	}
	channels, ok := config["channels"].(map[string]any)
	if !ok {
		if channel == "openclaw-weixin" {
			ids := s.weixinAccountIDs()
			return len(ids) > 0, len(ids)
		}
		return false, 0
	}
	channelConfig, ok := channels[channel].(map[string]any)
	if !ok {
		if channel == "openclaw-weixin" {
			ids := s.weixinAccountIDs()
			return len(ids) > 0, len(ids)
		}
		return false, 0
	}
	if channel == "whatsapp" {
		count := len(s.configuredChannelAccounts(channel))
		return count > 0, count
	}
	topConfigured := configuredChannelObject(channelConfig)
	count := len(s.configuredChannelAccounts(channel))
	if count == 0 && topConfigured {
		count = 1
	}
	if channel == "openclaw-weixin" {
		pluginCount := len(s.weixinAccountIDs())
		if pluginCount > count {
			count = pluginCount
		}
	}
	return count > 0, count
}

func configuredChannelValue(value any) bool {
	switch typed := value.(type) {
	case string:
		return strings.TrimSpace(typed) != ""
	case map[string]any:
		if strings.EqualFold(strings.TrimSpace(fmt.Sprint(typed["source"])), "env") {
			name := strings.TrimSpace(fmt.Sprint(typed["id"]))
			return name != "" && os.Getenv(name) != ""
		}
		return len(typed) > 0
	default:
		return value != nil
	}
}

// configuredChannelObject recognises credentials for both OpenClaw's
// single-account channel shape (channels.<id>.token/appId/...) and its
// multi-account shape (channels.<id>.accounts.<accountId>.<credential>).  The
// exact credential names differ by plugin, so keep the allow-list focused on
// values that identify or authenticate an account and ignore policy/metadata
// fields such as enabled, allowFrom and groupPolicy.
func configuredChannelObject(values map[string]any) bool {
	credentialKeys := map[string]bool{
		"token": true, "botToken": true, "appToken": true, "appId": true,
		"appSecret": true, "clientId": true, "clientSecret": true,
		"apiKey": true, "accessToken": true, "userAccessToken": true,
		"signingSecret": true, "verificationToken": true, "secret": true,
		"password": true, "phoneNumber": true, "account": true, "cookie": true,
	}
	for key, value := range values {
		if key == "accounts" || !credentialKeys[key] {
			continue
		}
		if configuredChannelValue(value) {
			return true
		}
	}
	return false
}

func channelAccountPlaceholders(count int, configured bool) []any {
	if count < 1 && !configured {
		return []any{map[string]any{"accountId": "default", "configured": false, "running": false, "lastError": "not configured"}}
	}
	accounts := make([]any, 0, count)
	for index := 0; index < count; index++ {
		accountID := "default"
		if count > 1 {
			accountID = fmt.Sprintf("account-%d", index+1)
		}
		accounts = append(accounts, map[string]any{"accountId": accountID, "configured": true, "running": false})
	}
	return accounts
}

func (s *Service) AddChannelAccount(ctx context.Context, request ChannelAccountRequest) (map[string]any, error) {
	request.Channel = strings.TrimSpace(strings.ToLower(request.Channel))
	request.Account = strings.TrimSpace(request.Account)
	request.Name = strings.TrimSpace(request.Name)
	if !supportedChannel(request.Channel) {
		return nil, fmt.Errorf("%w: %s is not enabled in the A100 Private AI Assistant channel catalog", ErrInvalidChannel, request.Channel)
	}
	// Telegram's native setup contract writes botToken, not the generic token
	// key. The generic CLI's --token-file form persists a file path, so passing
	// it a request-scoped temporary file would leave a broken credential after
	// the request ends. Persist this one well-defined channel configuration
	// atomically instead.
	if request.Channel == "telegram" {
		return s.addTelegramAccount(ctx, request)
	}
	// The official WeCom plugin stores Bot credentials as botId + secret.
	// OpenClaw's generic token flag does not map token to botId for this plugin.
	if request.Channel == "wecom" {
		return s.addWeComAccount(ctx, request)
	}
	// A2A and Reef expose structured schemas rather than token flags. Write
	// the validated native channel object through OpenClaw config set.
	if len(request.Config) > 0 {
		payload, err := json.Marshal(request.Config)
		if err != nil {
			return nil, fmt.Errorf("encode channel config: %w", err)
		}
		out, err := s.run(ctx, nil, "config", "set", "channels."+request.Channel, string(payload), "--strict-json", "--merge")
		if err != nil {
			return nil, err
		}
		result := map[string]any{"updated": true, "channel": request.Channel}
		if strings.TrimSpace(string(out)) != "" {
			result["output"] = strings.TrimSpace(string(out))
		}
		return s.finalizeConfiguredChannelAccount(ctx, request, result)
	}
	args := []string{"channels", "add", "--channel", request.Channel}
	addPair := func(flag, value string) {
		value = strings.TrimSpace(value)
		if value != "" {
			args = append(args, flag, value)
		}
	}
	addPair("--account", request.Account)
	addPair("--name", request.Name)
	addPair("--url", request.URL)
	addPair("--base-url", request.BaseURL)
	addPair("--http-url", request.HTTPURL)
	addPair("--cli-path", request.CLIPath)
	addPair("--db-path", request.DBPath)
	addPair("--service", request.Service)
	addPair("--region", request.Region)
	addPair("--password", request.Password)
	if request.UseEnv {
		args = append(args, "--use-env")
	}

	cleanup := func() {}
	if strings.TrimSpace(request.Token) != "" {
		path, remove, err := writeSecretTempFile("openclaw-channel-token-", request.Token)
		if err != nil {
			return nil, err
		}
		cleanup = remove
		args = append(args, "--token-file", path)
	}
	if strings.TrimSpace(request.Secret) != "" {
		path, remove, err := writeSecretTempFile("openclaw-channel-secret-", request.Secret)
		if err != nil {
			cleanup()
			return nil, err
		}
		previous := cleanup
		cleanup = func() { previous(); remove() }
		args = append(args, "--secret-file", path)
	}
	defer cleanup()

	out, err := s.run(ctx, nil, args...)
	if err != nil {
		return nil, err
	}
	result := map[string]any{"updated": true, "channel": request.Channel}
	if trimmed := strings.TrimSpace(string(out)); trimmed != "" {
		var parsed any
		if json.Unmarshal(out, &parsed) == nil {
			result["openclaw"] = parsed
		} else {
			result["output"] = trimmed
		}
	}
	return s.finalizeConfiguredChannelAccount(ctx, request, result)
}

func (s *Service) addWeComAccount(ctx context.Context, request ChannelAccountRequest) (map[string]any, error) {
	account := firstNonEmpty(strings.TrimSpace(request.Account), "default")
	if !agentIDPattern.MatchString(account) {
		return nil, errors.New("invalid WeCom account id")
	}
	botID := strings.TrimSpace(request.Token)
	secret := strings.TrimSpace(request.Secret)
	if botID == "" || secret == "" {
		return nil, errors.New("WeCom Bot ID and Secret are required")
	}
	previous, err := s.weComConfigSnapshot()
	if err != nil {
		return nil, fmt.Errorf("读取企业微信原配置失败: %w", err)
	}
	if s.bin != "" && isExecutable(s.bin) {
		// Refresh before config.patch can restart the Gateway. A cold start must
		// see this profile extension in the persisted plugin registry.
		if _, err := s.run(ctx, nil, "plugins", "registry", "--refresh"); err != nil {
			return nil, fmt.Errorf("刷新企业微信插件注册表失败: %w", err)
		}
	}
	_, err = s.applyChannelConfigMutation(ctx, "A100 Private AI Assistant WeCom account binding", func(root map[string]any) error {
		plugins := ensureObject(root, "plugins")
		entries := ensureObject(plugins, "entries")
		ensureObject(entries, "wecom-openclaw-plugin")["enabled"] = true
		channels := ensureObject(root, "channels")
		wecom := ensureObject(channels, "wecom")
		wecom["enabled"] = true
		if account == "default" {
			wecom["botId"] = botID
			wecom["secret"] = secret
		} else {
			accounts := ensureObject(wecom, "accounts")
			entry := ensureObject(accounts, account)
			entry["enabled"] = true
			entry["botId"] = botID
			entry["secret"] = secret
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	// A running WeCom task keeps its prior Bot session and may report itself as
	// already running after its credentials change. Recreate an existing live
	// Gateway so the authenticated status below is for this saved configuration.
	// A stopped/cold Gateway is started by activation below; development and
	// file-only callers have no runtime to restart.
	if s.bin != "" && isExecutable(s.bin) && s.gatewayStartupReady(ctx) {
		if err := s.restartGatewayAfterWeComConfig(ctx); err != nil {
			return nil, fmt.Errorf("重启企业微信连接失败: %w", err)
		}
	}
	result, err := s.finalizeConfiguredChannelAccount(ctx, request, map[string]any{
		"updated": true,
		"channel": "wecom",
	})
	if err == nil {
		return result, nil
	}
	if errors.Is(err, ErrChannelConflict) {
		result["connectionConflict"] = true
		result["message"] = weComConnectionConflictMessage
		return result, nil
	}
	// A slow/restarting Gateway does not invalidate persisted credentials. Only
	// an explicit authentication rejection warrants reverting them; otherwise
	// retain the account so it can finish connecting or be corrected in place.
	if !errors.Is(err, ErrChannelAuth) {
		return nil, err
	}
	if rollbackErr := s.restoreWeComConfig(previous); rollbackErr != nil {
		return nil, fmt.Errorf("%w（恢复保存前企业微信配置失败: %v）", err, rollbackErr)
	}
	if s.bin != "" && isExecutable(s.bin) {
		// ARM Gateway restart waits can take close to the launcher's 180 second
		// readiness window. Leave a small margin so the request context does not
		// kill the launcher before its own bounded recovery check completes.
		restartCtx, cancel := context.WithTimeout(context.Background(), 210*time.Second)
		// The rollback must only prove that the owned Gateway restarted. Its
		// aggregate /readyz result can still include the rejected WeCom account
		// while the plugin is releasing it, so do not turn an authentication
		// error into a long Gateway-restart wait.
		restartErr := s.restartGatewayAfterWeComConfig(restartCtx)
		cancel()
		if restartErr != nil {
			return nil, fmt.Errorf("%w（已恢复保存前配置，但 Gateway 恢复失败: %v）", err, restartErr)
		}
	}
	return nil, err
}

type weComConfigSnapshot struct {
	channel       map[string]any
	channelExists bool
	plugin        map[string]any
	pluginExists  bool
	bindings      []any
}

func (s *Service) weComConfigSnapshot() (weComConfigSnapshot, error) {
	snapshot := weComConfigSnapshot{}
	if strings.TrimSpace(s.configPath) == "" {
		return snapshot, ErrUnavailable
	}
	raw, err := os.ReadFile(s.configPath)
	if err != nil {
		return snapshot, err
	}
	root := map[string]any{}
	if err := json.Unmarshal(raw, &root); err != nil {
		return snapshot, err
	}
	if channels, _ := root["channels"].(map[string]any); channels != nil {
		if value, ok := channels["wecom"].(map[string]any); ok {
			snapshot.channel, err = cloneConfigMap(value)
			snapshot.channelExists = true
			if err != nil {
				return weComConfigSnapshot{}, err
			}
		}
	}
	if plugins, _ := root["plugins"].(map[string]any); plugins != nil {
		if entries, _ := plugins["entries"].(map[string]any); entries != nil {
			if value, ok := entries["wecom-openclaw-plugin"].(map[string]any); ok {
				snapshot.plugin, err = cloneConfigMap(value)
				snapshot.pluginExists = true
				if err != nil {
					return weComConfigSnapshot{}, err
				}
			}
		}
	}
	if bindings, ok := root["bindings"].([]any); ok {
		encoded, marshalErr := json.Marshal(bindings)
		if marshalErr != nil {
			return weComConfigSnapshot{}, marshalErr
		}
		if err := json.Unmarshal(encoded, &snapshot.bindings); err != nil {
			return weComConfigSnapshot{}, err
		}
	}
	return snapshot, nil
}

func (s *Service) restoreWeComConfig(snapshot weComConfigSnapshot) error {
	return s.applyChannelConfigMutationFile(func(root map[string]any) error {
		channels := ensureObject(root, "channels")
		if snapshot.channelExists {
			channels["wecom"] = snapshot.channel
		} else {
			delete(channels, "wecom")
		}
		plugins := ensureObject(root, "plugins")
		entries := ensureObject(plugins, "entries")
		if snapshot.pluginExists {
			entries["wecom-openclaw-plugin"] = snapshot.plugin
		} else {
			delete(entries, "wecom-openclaw-plugin")
		}
		root["bindings"] = snapshot.bindings
		return nil
	})
}

func (s *Service) finalizeConfiguredChannelAccount(ctx context.Context, request ChannelAccountRequest, result map[string]any) (map[string]any, error) {
	account := firstNonEmpty(strings.TrimSpace(request.Account), "default")
	if err := s.ensureChannelBinding(request.Channel, account, "main"); err != nil {
		return nil, fmt.Errorf("写入通道账号路由失败: %w", err)
	}
	result["account"] = account
	if err := s.activateChannelAccounts(ctx, request.Channel, []string{account}); err != nil {
		if isChannelAccountReadinessPending(err) {
			result["connecting"] = true
			result["message"] = channelAccountConnectingMessage
			if strings.EqualFold(strings.TrimSpace(request.Channel), "wecom") {
				result["message"] = "企业微信配置已保存，连接尚未确认；请稍后查看通道状态，无需重复保存。"
			}
			return result, nil
		}
		return nil, err
	}
	result["ready"] = true
	result["message"] = "通道账号连接已就绪"
	return result, nil
}

func (s *Service) addTelegramAccount(ctx context.Context, request ChannelAccountRequest) (map[string]any, error) {
	account := firstNonEmpty(strings.TrimSpace(request.Account), "default")
	if !agentIDPattern.MatchString(account) {
		return nil, errors.New("invalid Telegram account id")
	}
	token := strings.TrimSpace(request.Token)
	if token == "" {
		return nil, errors.New("Telegram Bot Token is required")
	}
	if strings.TrimSpace(request.Secret) != "" {
		return nil, errors.New("Telegram webhook secret is only valid with an explicitly configured webhook URL and is not managed by this form")
	}
	_, err := s.applyChannelConfigMutation(ctx, "A100 Private AI Assistant Telegram account binding", func(root map[string]any) error {
		channels := ensureObject(root, "channels")
		telegram := ensureObject(channels, "telegram")
		telegram["enabled"] = true
		configureTelegramNetwork(telegram)
		if account == "default" {
			telegram["botToken"] = token
			if name := strings.TrimSpace(request.Name); name != "" {
				telegram["name"] = name
			}
		} else {
			accounts := ensureObject(telegram, "accounts")
			entry := ensureObject(accounts, account)
			entry["enabled"] = true
			entry["botToken"] = token
			if name := strings.TrimSpace(request.Name); name != "" {
				entry["name"] = name
			}
		}
		ensureChannelBindingInConfig(root, "telegram", account, "main")
		return nil
	})
	if err != nil {
		return nil, err
	}
	result := map[string]any{
		"updated": true, "channel": "telegram", "account": account,
		"message": "Telegram Bot Token has been written. OpenClaw uses long polling by default; approve the first DM pairing request before messages can receive replies.",
	}
	if err := s.activateChannelAccounts(ctx, "telegram", []string{account}); err != nil {
		if isChannelAccountReadinessPending(err) {
			result["connecting"] = true
			result["message"] = channelAccountConnectingMessage
			return result, nil
		}
		return nil, err
	}
	result["ready"] = true
	return result, nil
}

// ReconnectTelegram reactivates an already persisted Telegram account without
// requiring the user to paste the Bot Token again. It is deliberately scoped
// to the Telegram channel and a validated account id; no arbitrary command or
// shell input is accepted from the web UI.
func (s *Service) ReconnectTelegram(ctx context.Context, account string) (map[string]any, error) {
	account, err := normalizeTelegramPairingAccount(account)
	if err != nil {
		return nil, err
	}
	configured := s.configuredChannelAccounts("telegram")
	found := false
	for _, candidate := range configured {
		if candidate == account {
			found = true
			break
		}
	}
	if !found {
		return nil, fmt.Errorf("Telegram account %s is not configured", account)
	}
	if _, err := s.applyChannelConfigMutation(ctx, "A100 Private AI Assistant Telegram network compatibility", func(root map[string]any) error {
		configureTelegramNetwork(ensureObject(ensureObject(root, "channels"), "telegram"))
		return nil
	}); err != nil {
		return nil, err
	}
	result := map[string]any{"channel": "telegram", "account": account, "updated": false}
	if err := s.activateChannelAccounts(ctx, "telegram", []string{account}); err != nil {
		if isChannelAccountReadinessPending(err) {
			result["connecting"] = true
			result["message"] = channelAccountConnectingMessage
			return result, nil
		}
		return nil, err
	}
	result["ready"] = true
	result["message"] = "Telegram 通道已重新连接"
	return result, nil
}

// configureTelegramNetwork keeps an existing proxy untouched while avoiding
// Node's broken-family selection on hosts with an unusable IPv6 route.
func configureTelegramNetwork(telegram map[string]any) {
	network := ensureObject(telegram, "network")
	network["autoSelectFamily"] = false
	network["dnsResultOrder"] = "ipv4first"
}

func (s *Service) DeleteChannelAccount(ctx context.Context, channel, account string) (map[string]any, error) {
	channel = strings.TrimSpace(strings.ToLower(channel))
	account = strings.TrimSpace(account)
	if !supportedChannel(channel) {
		return nil, fmt.Errorf("%w: %s is not enabled in the A100 Private AI Assistant channel catalog", ErrInvalidChannel, channel)
	}
	if account == "" {
		return nil, errors.New("invalid channel account")
	}
	out, err := s.run(ctx, nil, "config", "unset", fmt.Sprintf("channels.%s.accounts.%s", channel, account))
	if err != nil {
		return nil, err
	}
	result := map[string]any{"updated": true, "channel": channel, "account": account}
	if trimmed := strings.TrimSpace(string(out)); trimmed != "" {
		result["output"] = trimmed
	}
	stopCtx, cancel := context.WithTimeout(ctx, 8*time.Second)
	_, stopErr := s.gatewayCall(stopCtx, "channels.stop", map[string]any{"channel": channel, "accountId": account})
	cancel()
	if stopErr != nil && !errors.Is(stopErr, context.DeadlineExceeded) && !errors.Is(stopErr, context.Canceled) && !channelPluginMissingFromGateway(stopErr) {
		result["stopWarning"] = tail(stopErr.Error(), 300)
	}
	if _, err := s.applyChannelConfigMutation(ctx, "A100 Private AI Assistant channel account binding removal", func(root map[string]any) error {
		removeChannelBindingFromConfig(root, channel, account)
		return nil
	}); err != nil {
		return nil, fmt.Errorf("通道账号已删除，但清理账号路由失败: %w", err)
	}
	return result, nil
}

func (s *Service) LoginChannel(ctx context.Context, channel, account string) (map[string]any, error) {
	channel = strings.TrimSpace(strings.ToLower(channel))
	account = strings.TrimSpace(account)
	if !supportedChannel(channel) {
		return nil, fmt.Errorf("%w: %s is not enabled in the A100 Private AI Assistant channel catalog", ErrInvalidChannel, channel)
	}
	args := []string{"channels", "login", "--channel", channel}
	if account != "" {
		args = append(args, "--account", account)
	}
	out, err := s.run(ctx, nil, args...)
	if err != nil {
		// Login wizards for QR based channels are interactive.  When called
		// from the web API there is no TTY, so surface an actionable error
		// instead of leaving the request hanging until the gateway timeout.
		if errors.Is(err, context.DeadlineExceeded) || errors.Is(ctx.Err(), context.DeadlineExceeded) {
			return nil, fmt.Errorf("channel %s requires an interactive OpenClaw login terminal; run `openclaw channels login --channel %s --account %s` once, then refresh status", channel, channel, account)
		}
		return nil, err
	}
	result := map[string]any{"updated": true, "channel": channel}
	if account != "" {
		result["account"] = account
	}
	if trimmed := strings.TrimSpace(string(out)); trimmed != "" {
		result["output"] = trimmed
	}
	return result, nil
}

func writeSecretTempFile(pattern, value string) (string, func(), error) {
	file, err := os.CreateTemp("", pattern+"*.txt")
	if err != nil {
		return "", func() {}, fmt.Errorf("create secret temp file: %w", err)
	}
	path := file.Name()
	remove := func() { _ = os.Remove(path) }
	if err := file.Chmod(0o600); err != nil {
		file.Close()
		remove()
		return "", func() {}, fmt.Errorf("secure secret temp file: %w", err)
	}
	if _, err := io.WriteString(file, strings.TrimSpace(value)); err != nil {
		file.Close()
		remove()
		return "", func() {}, fmt.Errorf("write secret temp file: %w", err)
	}
	if err := file.Close(); err != nil {
		remove()
		return "", func() {}, fmt.Errorf("close secret temp file: %w", err)
	}
	return path, remove, nil
}

func (s *Service) pluginEnabledState() map[string]bool {
	// Telegram is bundled with OpenClaw 2026.6.8 and is enabled on a fresh
	// A100 installation. An explicit persisted false value still wins, so a
	// user who disables the channel does not see it re-enabled on restart.
	result := map[string]bool{"telegram": true}
	if s.configPath == "" {
		return result
	}
	data, err := os.ReadFile(s.configPath)
	if err != nil {
		return result
	}
	var config struct {
		Plugins struct {
			Entries map[string]struct {
				Enabled *bool `json:"enabled"`
			} `json:"entries"`
		} `json:"plugins"`
		Channels map[string]struct {
			Enabled *bool `json:"enabled"`
		} `json:"channels"`
	}
	if json.Unmarshal(data, &config) != nil {
		return result
	}
	for id, entry := range config.Plugins.Entries {
		if entry.Enabled != nil {
			result[id] = *entry.Enabled
		}
	}
	if _, configured := config.Plugins.Entries["telegram"]; !configured {
		if telegram, ok := config.Channels["telegram"]; ok && telegram.Enabled != nil {
			result["telegram"] = *telegram.Enabled
		}
	}
	return result
}
