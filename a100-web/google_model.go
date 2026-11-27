package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"strings"
)

// Google uses its native generateContent protocol, never OpenAI Chat or a
// third-party Gemini reseller. The key stays in a header.
func probeGoogleModel(ctx context.Context, request modelProbeRequest, baseURL string) error {
	// Bound thinking as well as output so a short connectivity test cannot
	// spend the entire output budget on reasoning and falsely appear empty.
	options := map[string]any{"maxOutputTokens": 128, "thinkingConfig": map[string]any{"thinkingBudget": 0}}
	if strings.Contains(request.model, "2.5-pro") {
		options = map[string]any{"maxOutputTokens": 512, "thinkingConfig": map[string]any{"thinkingBudget": 128}}
	} else if strings.HasPrefix(request.model, "gemini-3") {
		options = map[string]any{"maxOutputTokens": 2048, "thinkingConfig": map[string]any{"thinkingLevel": "low"}}
	}
	data, err := json.Marshal(map[string]any{
		"contents":         []any{map[string]any{"role": "user", "parts": []any{map[string]string{"text": "Reply only OK."}}}},
		"generationConfig": options,
	})
	if err != nil {
		return err
	}
	return postModelProbe(ctx, baseURL, "/models/"+url.PathEscape(request.model)+":generateContent", data, map[string]string{"x-goog-api-key": request.apiKey})
}

func validateGoogleModelProbeResponse(body []byte) error {
	var result struct {
		Error      json.RawMessage `json:"error"`
		Candidates []struct {
			Content struct {
				Role  string `json:"role"`
				Parts []struct {
					Text string `json:"text"`
				} `json:"parts"`
			} `json:"content"`
		} `json:"candidates"`
	}
	if json.Unmarshal(body, &result) != nil {
		return fmt.Errorf("模型提供商返回了无效的模型响应，请检查服务入口或代理")
	}
	if len(result.Error) > 0 && string(result.Error) != "null" {
		return fmt.Errorf("Google Gemini: %s", result.Error)
	}
	for _, candidate := range result.Candidates {
		if candidate.Content.Role == "model" {
			for _, part := range candidate.Content.Parts {
				if strings.TrimSpace(part.Text) != "" {
					return nil
				}
			}
		}
	}
	// A safety block, token limit without output, or models.list response is
	// not proof of usable text generation. Do not mark it as passing.
	return fmt.Errorf("Google Gemini 未返回文本，请重试或选择其他文本模型")
}

func googleModelFailureMessage(err error) string {
	var networkErr net.Error
	if errors.Is(err, context.DeadlineExceeded) || (errors.As(err, &networkErr) && networkErr.Timeout()) {
		return "真实模型调用超时，请检查网络、提供商服务或模型响应状态"
	}
	if errors.As(err, &networkErr) {
		return "无法连接模型提供商，请检查设备网络、DNS 和联网策略"
	}
	detail := strings.ToLower(err.Error())
	var failure *modelProbeHTTPError
	status := 0
	if errors.As(err, &failure) {
		status = failure.status
	}
	switch {
	case strings.Contains(detail, "user location is not supported"), strings.Contains(detail, "unsupported country"), strings.Contains(detail, "region is not supported"):
		return "当前网络出口地区不支持 Google Gemini API，请检查网络出口是否位于受支持地区"
	case strings.Contains(detail, "api_key_invalid"), strings.Contains(detail, "api key not valid"), status == http.StatusUnauthorized:
		return "Google Gemini API Key 无效，请检查并更新 Key"
	case strings.Contains(detail, "service_disabled"), strings.Contains(detail, "accessnotconfigured"), strings.Contains(detail, "has not been used"), strings.Contains(detail, "api is disabled"):
		return "Google Gemini API 未启用，请在 Key 所属项目中启用 Generative Language API"
	case strings.Contains(detail, "quota"), strings.Contains(detail, "resource_exhausted"), status == http.StatusTooManyRequests:
		return "Google Gemini 配额不足或请求受限，请检查项目配额、计费状态，或稍后重试"
	case status == http.StatusForbidden:
		return "Google Gemini 拒绝访问，请检查 API Key 的项目权限和使用限制"
	case status == http.StatusNotFound:
		return "所选 Gemini 模型不存在或不支持文本生成，请选择其他模型后重试"
	case strings.Contains(detail, "google gemini 未返回文本"):
		return "Google Gemini 未返回文本，请重试或选择其他文本模型"
	default:
		return modelTestFailureMessage(err, "Google Gemini 调用失败，请检查 Key、项目权限和模型状态")
	}
}
