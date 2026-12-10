package main

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"
)

const miniMaxM4IncompleteMessage = "MiniMax M4 测试未收到完整正文，可能已耗尽测试输出预算，请稍后重试"

func probeMiniMaxM4Model(ctx context.Context, request modelProbeRequest, baseURL string) error {
	// Only M4 uses the current China API hostname. Keep stored region selection,
	// older models and operator-owned endpoints unchanged.
	if strings.TrimRight(baseURL, "/") == "https://api.minimaxi.com/anthropic" {
		baseURL = "https://api.minimax.cn/anthropic"
	}
	payload, err := json.Marshal(map[string]any{
		"model": "MiniMax-M4", "max_tokens": 4096,
		"thinking": map[string]string{"type": "adaptive"},
		"messages": []map[string]string{{"role": "user", "content": "Reply with exactly OK."}},
	})
	if err != nil {
		return err
	}
	// Omit effort to use MiniMax's default (max). Thinking consumes the output
	// budget too. Do not retry or expand it automatically on this paid probe.
	return postModelProbeWithPolicy(ctx, baseURL, "/v1/messages", payload, map[string]string{
		"X-Api-Key": request.apiKey, "anthropic-version": "2023-06-01",
	}, 90*time.Second, 1, 1<<20, func(body []byte) error {
		err := validateMiniMaxM4Probe(body)
		if err != nil && request.apiKey != "" {
			return fmt.Errorf("%s", strings.ReplaceAll(err.Error(), request.apiKey, "[REDACTED]"))
		}
		return err
	})
}

func validateMiniMaxM4Probe(body []byte) error {
	if err := validateModelProbeResponse("/v1/messages", body); err != nil {
		return err
	}
	var message struct {
		StopReason string `json:"stop_reason"`
		Content    []struct {
			Type string `json:"type"`
			Text string `json:"text"`
		} `json:"content"`
	}
	if err := json.Unmarshal(body, &message); err != nil {
		return err
	}
	if message.StopReason == "end_turn" || message.StopReason == "stop_sequence" {
		for _, block := range message.Content {
			if block.Type == "text" && strings.TrimSpace(block.Text) != "" {
				return nil
			}
		}
	}
	return fmt.Errorf("%s", miniMaxM4IncompleteMessage)
}
