package orchestrator

import (
	"context"
	"strings"
)

// Private to a QR binding operation; other channel flows retain their native
// readiness policy. No secret or old message activity is used as evidence.
type feishuBindingConnection struct {
	accountID string
	appID     string
	domain    string
	webhook   bool
}

type feishuBindingConnectionKey struct{}

func newFeishuBindingConnection(accountID, appID, domain string) *feishuBindingConnection {
	return &feishuBindingConnection{
		accountID: firstNonEmpty(strings.TrimSpace(accountID), "default"),
		appID:     strings.TrimSpace(appID),
		domain:    firstNonEmpty(strings.TrimSpace(domain), "feishu"),
	}
}

func withFeishuBindingConnection(ctx context.Context, target *feishuBindingConnection) context.Context {
	if target == nil {
		return ctx
	}
	return context.WithValue(ctx, feishuBindingConnectionKey{}, target)
}

func feishuConnectionTarget(ctx context.Context, channel string) *feishuBindingConnection {
	if channel != "feishu" {
		return nil
	}
	target, _ := ctx.Value(feishuBindingConnectionKey{}).(*feishuBindingConnection)
	// Webhook delivery has no SDK WebSocket handshake. Keep its existing
	// verification flow; QR bindings use WebSocket unless explicitly configured.
	if target != nil && target.webhook {
		return nil
	}
	return target
}

func (target *feishuBindingConnection) ready(status map[string]any) bool {
	account := target.account(status)
	connected, _ := account["a100ConnectionReady"].(bool)
	return connected && strings.TrimSpace(jsonString(account["lastError"])) == "" && channelAccountIsReady(account)
}

func (target *feishuBindingConnection) account(status map[string]any) map[string]any {
	if target == nil || target.appID == "" {
		return nil
	}
	accounts, _ := status["channelAccounts"].(map[string]any)
	entries, _ := accounts["feishu"].([]any)
	for _, raw := range entries {
		account, _ := raw.(map[string]any)
		if jsonString(account["accountId"]) != target.accountID {
			continue
		}
		if jsonString(account["a100ConnectionAppId"]) == target.appID && jsonString(account["a100ConnectionDomain"]) == target.domain {
			return account
		}
	}
	return nil
}
