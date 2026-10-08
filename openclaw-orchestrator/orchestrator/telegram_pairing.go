package orchestrator

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
)

// TelegramPairingRequest is the non-secret subset of an OpenClaw DM pairing
// request that the A100 channel UI needs to display.
type TelegramPairingRequest struct {
	Code       string         `json:"code"`
	ID         string         `json:"id"`
	CreatedAt  string         `json:"createdAt"`
	LastSeenAt string         `json:"lastSeenAt,omitempty"`
	Meta       map[string]any `json:"meta,omitempty"`
}

func normalizeTelegramPairingAccount(account string) (string, error) {
	account = firstNonEmpty(strings.TrimSpace(strings.ToLower(account)), "default")
	if !agentIDPattern.MatchString(account) {
		return "", ErrInvalidPairing
	}
	return account, nil
}

func normalizeTelegramPairingCode(code string) (string, error) {
	code = strings.ToUpper(strings.TrimSpace(code))
	if len(code) != 8 {
		return "", ErrInvalidPairing
	}
	for _, char := range code {
		if !strings.ContainsRune("ABCDEFGHJKLMNPQRSTUVWXYZ23456789", char) {
			return "", ErrInvalidPairing
		}
	}
	return code, nil
}

// ListTelegramPairing invokes only OpenClaw's fixed Telegram pairing command;
// no caller-controlled command name or argument shape is accepted.
func (s *Service) ListTelegramPairing(ctx context.Context, account string) ([]TelegramPairingRequest, error) {
	account, err := normalizeTelegramPairingAccount(account)
	if err != nil {
		return nil, err
	}
	out, err := s.run(ctx, nil, "pairing", "list", "--channel", "telegram", "--account", account, "--json")
	if err != nil {
		return nil, err
	}
	var result struct {
		Channel  string                   `json:"channel"`
		Requests []TelegramPairingRequest `json:"requests"`
	}
	if err := json.Unmarshal(out, &result); err != nil || !strings.EqualFold(strings.TrimSpace(result.Channel), "telegram") {
		return nil, ErrInvalidResponse
	}
	if result.Requests == nil {
		result.Requests = []TelegramPairingRequest{}
	}
	return result.Requests, nil
}

// TelegramApprovedSenders reads OpenClaw's structured allowFrom store for one
// validated Telegram account. The default account also inherits the legacy
// unscoped store, matching OpenClaw's own pairing behavior.
func (s *Service) TelegramApprovedSenders(account string) ([]string, error) {
	account, err := normalizeTelegramPairingAccount(account)
	if err != nil {
		return nil, err
	}
	if s.stateDirPath == "" {
		return []string{}, nil
	}
	credentialDir := filepath.Join(s.stateDirPath, "credentials")
	paths := []string{filepath.Join(credentialDir, "telegram-"+account+"-allowFrom.json")}
	if account == "default" {
		paths = append(paths, filepath.Join(credentialDir, "telegram-allowFrom.json"))
	}
	seen := make(map[string]bool)
	approved := make([]string, 0)
	for _, path := range paths {
		raw, readErr := os.ReadFile(path)
		if errors.Is(readErr, os.ErrNotExist) {
			continue
		}
		if readErr != nil {
			return nil, readErr
		}
		var store struct {
			AllowFrom []string `json:"allowFrom"`
		}
		if json.Unmarshal(raw, &store) != nil {
			continue
		}
		for _, sender := range store.AllowFrom {
			sender = strings.TrimSpace(sender)
			if sender == "" || sender == "*" || seen[sender] {
				continue
			}
			seen[sender] = true
			approved = append(approved, sender)
		}
	}
	return approved, nil
}

// ApproveTelegramPairing approves one validated Telegram DM pairing code and
// asks OpenClaw to notify the requester through the same account.
func (s *Service) ApproveTelegramPairing(ctx context.Context, account, code string) (map[string]any, error) {
	account, err := normalizeTelegramPairingAccount(account)
	if err != nil {
		return nil, err
	}
	code, err = normalizeTelegramPairingCode(code)
	if err != nil {
		return nil, err
	}
	if _, err := s.run(ctx, nil, "pairing", "approve", "--channel", "telegram", code, "--account", account, "--notify"); err != nil {
		var commandErr *commandError
		if errors.As(err, &commandErr) && strings.Contains(strings.ToLower(commandErr.stderr), "no pending pairing request") {
			return nil, ErrInvalidPairing
		}
		return nil, err
	}
	return map[string]any{
		"approved": true,
		"channel":  "telegram",
		"account":  account,
	}, nil
}
