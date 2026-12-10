package orchestrator

import "strings"

const ModelCatalogVersion = "openclaw-2026.6.8"

type fixedProviderConfig struct {
	BaseURL             string
	API                 string
	NativeModelMetadata bool
}

// fixedProviderConfigs mirrors the provider-owned manifests in the pinned
// OpenClaw release. Explicit operator overrides already in openclaw.json win.
var fixedProviderConfigs = map[string]fixedProviderConfig{
	"anthropic":        {BaseURL: "https://api.anthropic.com", API: "anthropic-messages"},
	"byteplus":         {BaseURL: "https://ark.ap-southeast.bytepluses.com/api/v3", API: "openai-completions"},
	"byteplus-plan":    {BaseURL: "https://ark.ap-southeast.bytepluses.com/api/coding/v3", API: "openai-completions"},
	"deepseek":         {BaseURL: "https://api.deepseek.com", API: "openai-completions"},
	"google":           {BaseURL: "https://generativelanguage.googleapis.com/v1beta", API: "google-generative-ai", NativeModelMetadata: true},
	"minimax":          {BaseURL: "https://api.minimaxi.com/anthropic", API: "anthropic-messages"},
	"mistral":          {BaseURL: "https://api.mistral.ai/v1", API: "openai-completions"},
	"moonshot":         {BaseURL: "https://api.moonshot.ai/v1", API: "openai-completions"},
	"novita":           {BaseURL: "https://api.novita.ai/openai/v1", API: "openai-completions"},
	"nvidia":           {BaseURL: "https://integrate.api.nvidia.com/v1", API: "openai-completions"},
	"ollama-cloud":     {BaseURL: "https://ollama.com", API: "ollama"},
	"together":         {BaseURL: "https://api.together.xyz/v1", API: "openai-completions"},
	"volcengine":       {BaseURL: "https://ark.cn-beijing.volces.com/api/v3", API: "openai-completions"},
	"volcengine-plan":  {BaseURL: "https://ark.cn-beijing.volces.com/api/coding/v3", API: "openai-completions"},
	"xiaomi":           {BaseURL: "https://api.xiaomimimo.com/v1", API: "openai-completions"},
	"cerebras":         {BaseURL: "https://api.cerebras.ai/v1", API: "openai-completions", NativeModelMetadata: true},
	"chutes":           {BaseURL: "https://llm.chutes.ai/v1", API: "openai-completions", NativeModelMetadata: true},
	"deepinfra":        {BaseURL: "https://api.deepinfra.com/v1/openai", API: "openai-completions", NativeModelMetadata: true},
	"fireworks":        {BaseURL: "https://api.fireworks.ai/inference/v1", API: "openai-completions", NativeModelMetadata: true},
	"gmi":              {BaseURL: "https://api.gmi-serving.com/v1", API: "openai-completions", NativeModelMetadata: true},
	"groq":             {BaseURL: "https://api.groq.com/openai/v1", API: "openai-completions", NativeModelMetadata: true},
	"kilocode":         {BaseURL: "https://api.kilo.ai/api/gateway/", API: "openai-completions", NativeModelMetadata: true},
	"qianfan":          {BaseURL: "https://qianfan.baidubce.com/v2", API: "openai-completions", NativeModelMetadata: true},
	"qwen-oauth":       {BaseURL: "https://portal.qwen.ai/v1", API: "openai-completions", NativeModelMetadata: true},
	"stepfun":          {BaseURL: "https://api.stepfun.ai/v1", API: "openai-completions", NativeModelMetadata: true},
	"stepfun-plan":     {BaseURL: "https://api.stepfun.ai/step_plan/v1", API: "openai-completions", NativeModelMetadata: true},
	"tencent-tokenhub": {BaseURL: "https://tokenhub.tencentmaas.com/v1", API: "openai-completions", NativeModelMetadata: true},
	"venice":           {BaseURL: "https://api.venice.ai/api/v1", API: "openai-completions", NativeModelMetadata: true},
	"zai":              {BaseURL: "https://api.z.ai/api/paas/v4", API: "openai-completions", NativeModelMetadata: true},
	// OpenAI is bundled in OpenClaw 2026.6.8. Keep the Responses transport as
	// the native default so API-key and Codex OAuth profiles use the same route.
	"openai": {BaseURL: "https://api.openai.com/v1", API: "openai-responses", NativeModelMetadata: true},
}

// fixedModelCatalog keeps the existing A100 selections and adds the complete
// pinned catalogs of previously unlisted providers.
// Update this catalog together with the pinned OpenClaw version.
var fixedModelCatalog = []Model{
	// Text models from the pinned Google provider-catalog (OpenClaw 2026.6.8).
	{Key: "google/gemini-2.5-pro", Name: "Gemini 2.5 Pro", Input: "text+image", ContextWindow: 1048576, MaxTokens: 65536, Reasoning: true},
	{Key: "google/gemini-2.5-flash", Name: "Gemini 2.5 Flash", Input: "text+image", ContextWindow: 1048576, MaxTokens: 65536, Reasoning: true},
	{Key: "google/gemini-2.5-flash-lite", Name: "Gemini 2.5 Flash-Lite", Input: "text+image", ContextWindow: 1048576, MaxTokens: 65536, Reasoning: true},
	{Key: "google/gemini-3.1-pro-preview", Name: "Gemini 3.1 Pro Preview", Input: "text+image", ContextWindow: 1048576, MaxTokens: 65536, Reasoning: true},
	{Key: "google/gemini-3.1-flash-lite", Name: "Gemini 3.1 Flash Lite", Input: "text+image", ContextWindow: 1048576, MaxTokens: 65536, Reasoning: true},
	{Key: "google/gemini-3-flash-preview", Name: "Gemini 3 Flash Preview", Input: "text+image", ContextWindow: 1048576, MaxTokens: 65536, Reasoning: true},
	{Key: "openai/gpt-5.5", Name: "GPT-5.5", Input: "text+image", ContextWindow: 400000, MaxTokens: 128000, Reasoning: true},
	// Explicit custom-model metadata for the pinned 2026.6.8 runtime; this does
	// not change its built-in catalog or upgrade the OpenClaw package.
	// https://developers.openai.com/api/docs/models/gpt-6.1-terra
	// The legacy "minimal" level is not accepted by Terra. The runtime maps
	// "max" through xhigh, so expose only the faithfully representable levels.
	{Key: "openai/gpt-6.1-terra", Name: "GPT-6.1 Terra", Input: "text+image", ContextWindow: 1050000, MaxTokens: 128000, Reasoning: true,
		ThinkingLevelMap: map[string]any{"off": "none", "minimal": "low", "low": "low", "medium": "medium", "high": "high", "xhigh": "xhigh", "max": nil}},
	{Key: "openai/gpt-5.4-mini", Name: "GPT-5.4 mini", Input: "text+image", ContextWindow: 128000, MaxTokens: 65536, Reasoning: true},
	{Key: "openai/gpt-5.4-nano", Name: "GPT-5.4 nano", Input: "text+image", ContextWindow: 128000, MaxTokens: 32768, Reasoning: true},
	{Key: "openai/chat-latest", Name: "ChatGPT Instant (latest alias)", Input: "text", ContextWindow: 128000, MaxTokens: 65536, Reasoning: true, Tags: []string{"moving_alias"}},
	{Key: "deepseek/deepseek-chat", Name: "DeepSeek Chat", Input: "text", ContextWindow: 131072},
	{Key: "deepseek/deepseek-reasoner", Name: "DeepSeek Reasoner", Input: "text", ContextWindow: 131072},
	{Key: "deepseek/deepseek-v4-flash", Name: "DeepSeek V4 Flash", Input: "text", ContextWindow: 1000000, Tags: []string{"alias:DeepSeek"}},
	{Key: "deepseek/deepseek-v4-pro", Name: "DeepSeek V4 Pro", Input: "text", ContextWindow: 1000000, MaxTokens: 384000},
	{Key: "minimax/MiniMax-M4", Name: "MiniMax M4", Input: "text+image", ContextWindow: 1000000, MaxTokens: 131072, Reasoning: true},
	{Key: "minimax/MiniMax-M3", Name: "MiniMax M3", Input: "text+image", ContextWindow: 1000000, MaxTokens: 131072},
	{Key: "minimax/MiniMax-M2.7", Name: "MiniMax M2.7", Input: "text+image", ContextWindow: 1000000, MaxTokens: 131072},
	{Key: "minimax/MiniMax-M2.7-highspeed", Name: "MiniMax M2.7 Highspeed", Input: "text+image", ContextWindow: 1000000, MaxTokens: 131072},
	{Key: "anthropic/claude-fable-5", Name: "Claude Fable 5", Input: "text+image", ContextWindow: 1000000},
	{Key: "anthropic/claude-haiku-4-5", Name: "Claude Haiku 4.5", Input: "text+image", ContextWindow: 200000},
	{Key: "anthropic/claude-haiku-4-5-20251001", Name: "Claude Haiku 4.5", Input: "text+image", ContextWindow: 200000},
	{Key: "anthropic/claude-opus-4-6", Name: "Claude Opus 4.6", Input: "text+image", ContextWindow: 200000},
	{Key: "anthropic/claude-opus-4-7", Name: "Claude Opus 4.7", Input: "text+image", ContextWindow: 200000},
	{Key: "anthropic/claude-opus-4-8", Name: "Claude Opus 4.8", Input: "text+image", ContextWindow: 1048576},
	{Key: "anthropic/claude-sonnet-4-6", Name: "Claude Sonnet 4.6", Input: "text+image", ContextWindow: 200000},
	{Key: "byteplus/glm-4-7-251222", Name: "GLM 4.7", Input: "text+image", ContextWindow: 200000},
	{Key: "byteplus/kimi-k2-5-260127", Name: "Kimi K2.5", Input: "text+image", ContextWindow: 256000},
	{Key: "byteplus/seed-1-8-251228", Name: "Seed 1.8", Input: "text+image", ContextWindow: 256000},
	{Key: "byteplus-plan/ark-code-latest", Name: "Ark Coding Plan", Input: "text", ContextWindow: 256000},
	{Key: "byteplus-plan/doubao-seed-code", Name: "Doubao Seed Code", Input: "text", ContextWindow: 256000},
	{Key: "byteplus-plan/glm-4.7", Name: "GLM 4.7 Coding", Input: "text", ContextWindow: 200000},
	{Key: "byteplus-plan/kimi-k2-thinking", Name: "Kimi K2 Thinking", Input: "text", ContextWindow: 256000},
	{Key: "byteplus-plan/kimi-k2.5", Name: "Kimi K2.5 Coding", Input: "text", ContextWindow: 256000},
	{Key: "claude-cli/claude-opus-4-6", Name: "Claude Opus 4.6 (Claude CLI)", Input: "text+image", ContextWindow: 200000},
	{Key: "claude-cli/claude-opus-4-7", Name: "Claude Opus 4.7 (Claude CLI)", Input: "text+image", ContextWindow: 200000},
	{Key: "claude-cli/claude-opus-4-8", Name: "Claude Opus 4.8 (Claude CLI)", Input: "text+image", ContextWindow: 1048576},
	{Key: "claude-cli/claude-sonnet-4-6", Name: "Claude Sonnet 4.6 (Claude CLI)", Input: "text+image", ContextWindow: 200000},
	{Key: "github-copilot/claude-opus-4.6", Name: "Claude Opus 4.6", Input: "text+image", ContextWindow: 128000},
	{Key: "github-copilot/claude-opus-4.7", Name: "Claude Opus 4.7", Input: "text+image", ContextWindow: 128000},
	{Key: "github-copilot/claude-opus-4.8", Name: "Claude Opus 4.8", Input: "text+image", ContextWindow: 128000},
	{Key: "github-copilot/claude-sonnet-4.6", Name: "Claude Sonnet 4.6", Input: "text+image", ContextWindow: 128000},
	{Key: "github-copilot/gemini-2.5-pro", Name: "Gemini 2.5 Pro", Input: "text+image", ContextWindow: 128000},
	{Key: "github-copilot/gemini-3-flash", Name: "Gemini 3 Flash", Input: "text+image", ContextWindow: 128000},
	{Key: "github-copilot/gemini-3.1-pro", Name: "Gemini 3.1 Pro", Input: "text+image", ContextWindow: 128000},
	{Key: "github-copilot/goldeneye", Name: "Goldeneye", Input: "text", ContextWindow: 128000},
	{Key: "github-copilot/gpt-5.3-codex", Name: "GPT-5.3-Codex", Input: "text", ContextWindow: 128000},
	{Key: "github-copilot/gpt-5.4", Name: "GPT-5.4", Input: "text+image", ContextWindow: 128000},
	{Key: "github-copilot/gpt-5.4-mini", Name: "GPT-5.4 mini", Input: "text+image", ContextWindow: 128000},
	{Key: "github-copilot/gpt-5.4-nano", Name: "GPT-5.4 nano", Input: "text+image", ContextWindow: 128000},
	{Key: "github-copilot/gpt-5.5", Name: "GPT-5.5", Input: "text+image", ContextWindow: 400000},
	{Key: "github-copilot/raptor-mini", Name: "Raptor mini", Input: "text", ContextWindow: 128000},
	{Key: "mistral/codestral-latest", Name: "Codestral (latest)", Input: "text", ContextWindow: 256000},
	{Key: "mistral/devstral-medium-latest", Name: "Devstral 2 (latest)", Input: "text", ContextWindow: 262144},
	{Key: "mistral/magistral-small", Name: "Magistral Small", Input: "text", ContextWindow: 128000},
	{Key: "mistral/mistral-large-latest", Name: "Mistral Large (latest)", Input: "text+image", ContextWindow: 262144},
	{Key: "mistral/mistral-medium-2508", Name: "Mistral Medium 3.1", Input: "text+image", ContextWindow: 262144},
	{Key: "mistral/mistral-medium-3-5", Name: "Mistral Medium 3.5", Input: "text+image", ContextWindow: 262144},
	{Key: "mistral/mistral-small-latest", Name: "Mistral Small (latest)", Input: "text+image", ContextWindow: 128000},
	{Key: "mistral/pixtral-large-latest", Name: "Pixtral Large (latest)", Input: "text+image", ContextWindow: 128000},
	{Key: "novita/deepseek/deepseek-r1-0528", Name: "DeepSeek R1 0528", Input: "text", ContextWindow: 163840},
	{Key: "novita/deepseek/deepseek-v3-0324", Name: "DeepSeek V3 0324", Input: "text", ContextWindow: 163840},
	{Key: "novita/minimax/minimax-m2.7", Name: "MiniMax M2.7", Input: "text", ContextWindow: 1000000},
	{Key: "novita/moonshotai/kimi-k2.5", Name: "Kimi K2.5", Input: "text+image", ContextWindow: 262144},
	{Key: "novita/qwen/qwen3-235b-a22b-fp8", Name: "Qwen3 235B A22B FP8", Input: "text", ContextWindow: 262144},
	{Key: "novita/zai-org/glm-5", Name: "GLM-5", Input: "text", ContextWindow: 202752},
	{Key: "nvidia/minimaxai/minimax-m2.5", Name: "MiniMax M2.5", Input: "text", ContextWindow: 196608},
	{Key: "nvidia/minimaxai/minimax-m2.7", Name: "Minimax M2.7", Input: "text", ContextWindow: 196608},
	{Key: "nvidia/moonshotai/kimi-k2.5", Name: "Kimi K2.5", Input: "text", ContextWindow: 262144},
	{Key: "nvidia/nemotron-3-super-120b-a12b", Name: "NVIDIA Nemotron 3 Super 120B", Input: "text", ContextWindow: 1048576},
	{Key: "nvidia/nemotron-3-ultra-550b-a55b", Name: "NVIDIA Nemotron 3 Ultra 550B", Input: "text", ContextWindow: 1000000},
	{Key: "nvidia/z-ai/glm-5.1", Name: "GLM 5.1", Input: "text", ContextWindow: 202752},
	{Key: "nvidia/z-ai/glm5", Name: "GLM-5", Input: "text", ContextWindow: 202752},
	{Key: "ollama-cloud/glm-5.1:cloud", Name: "glm-5.1:cloud", Input: "text", ContextWindow: 128000},
	{Key: "ollama-cloud/kimi-k2.5:cloud", Name: "kimi-k2.5:cloud", Input: "text", ContextWindow: 128000},
	{Key: "ollama-cloud/minimax-m2.7:cloud", Name: "minimax-m2.7:cloud", Input: "text", ContextWindow: 128000},
	{Key: "together/deepseek-ai/DeepSeek-V4-Pro", Name: "DeepSeek V4 Pro", Input: "text", ContextWindow: 512000},
	{Key: "together/meta-llama/Llama-3.3-70B-Instruct-Turbo", Name: "Llama 3.3 70B Instruct Turbo", Input: "text", ContextWindow: 131072},
	{Key: "together/moonshotai/Kimi-K2.6", Name: "Kimi K2.6 FP4", Input: "text+image", ContextWindow: 262144},
	{Key: "together/Qwen/Qwen2.5-7B-Instruct-Turbo", Name: "Qwen2.5 7B Instruct Turbo", Input: "text", ContextWindow: 32768},
	{Key: "together/zai-org/GLM-5.1", Name: "GLM 5.1 FP4", Input: "text", ContextWindow: 202752},
	{Key: "volcengine/deepseek-v3-2-251201", Name: "DeepSeek V3.2", Input: "text+image", ContextWindow: 128000},
	{Key: "volcengine/doubao-seed-1-8-251228", Name: "Doubao Seed 1.8", Input: "text+image", ContextWindow: 256000},
	{Key: "volcengine/doubao-seed-code-preview-251028", Name: "doubao-seed-code-preview-251028", Input: "text+image", ContextWindow: 256000},
	{Key: "volcengine/glm-4-7-251222", Name: "GLM 4.7", Input: "text+image", ContextWindow: 200000},
	{Key: "volcengine/kimi-k2-5-260127", Name: "Kimi K2.5", Input: "text+image", ContextWindow: 256000},
	{Key: "volcengine-plan/ark-code-latest", Name: "Ark Coding Plan", Input: "text", ContextWindow: 256000},
	{Key: "volcengine-plan/doubao-seed-code", Name: "Doubao Seed Code", Input: "text", ContextWindow: 256000},
	{Key: "volcengine-plan/doubao-seed-code-preview-251028", Name: "Doubao Seed Code Preview", Input: "text", ContextWindow: 256000},
	{Key: "volcengine-plan/glm-4.7", Name: "GLM 4.7 Coding", Input: "text", ContextWindow: 200000},
	{Key: "volcengine-plan/kimi-k2-thinking", Name: "Kimi K2 Thinking", Input: "text", ContextWindow: 256000},
	{Key: "volcengine-plan/kimi-k2.5", Name: "Kimi K2.5 Coding", Input: "text", ContextWindow: 256000},
	{Key: "xiaomi/mimo-v2-flash", Name: "Xiaomi MiMo V2 Flash", Input: "text", ContextWindow: 262144},
	{Key: "xiaomi/mimo-v2-omni", Name: "Xiaomi MiMo V2 Omni", Input: "text+image", ContextWindow: 262144},
	{Key: "xiaomi/mimo-v2-pro", Name: "Xiaomi MiMo V2 Pro", Input: "text", ContextWindow: 1048576},
	{Key: "moonshot/kimi-k2.7-code", Name: "Kimi K2.7 Code", Input: "text+image", ContextWindow: 262144},
	{Key: "cerebras/gpt-oss-120b", Name: "GPT OSS 120B", Input: "text", ContextWindow: 128000, MaxTokens: 8192, Reasoning: true},
	{Key: "cerebras/llama3.1-8b", Name: "Llama 3.1 8B", Input: "text", ContextWindow: 128000, MaxTokens: 8192},
	{Key: "cerebras/qwen-3-235b-a22b-instruct-2507", Name: "Qwen 3 235B Instruct", Input: "text", ContextWindow: 128000, MaxTokens: 8192},
	{Key: "cerebras/zai-glm-4.7", Name: "Z.ai GLM 4.7", Input: "text", ContextWindow: 128000, MaxTokens: 8192, Reasoning: true},
	{Key: "chutes/chutesai/Mistral-Small-3.1-24B-Instruct-2503", Name: "chutesai/Mistral-Small-3.1-24B-Instruct-2503", Input: "text+image", ContextWindow: 131072, MaxTokens: 131072},
	{Key: "chutes/chutesai/Mistral-Small-3.2-24B-Instruct-2506", Name: "chutesai/Mistral-Small-3.2-24B-Instruct-2506", Input: "text+image", ContextWindow: 131072, MaxTokens: 131072},
	{Key: "chutes/deepseek-ai/DeepSeek-R1-0528-TEE", Name: "deepseek-ai/DeepSeek-R1-0528-TEE", Input: "text", ContextWindow: 163840, MaxTokens: 65536, Reasoning: true},
	{Key: "chutes/deepseek-ai/DeepSeek-R1-Distill-Llama-70B", Name: "deepseek-ai/DeepSeek-R1-Distill-Llama-70B", Input: "text", ContextWindow: 131072, MaxTokens: 131072, Reasoning: true},
	{Key: "chutes/deepseek-ai/DeepSeek-V3", Name: "deepseek-ai/DeepSeek-V3", Input: "text", ContextWindow: 163840, MaxTokens: 163840},
	{Key: "chutes/deepseek-ai/DeepSeek-V3-0324-TEE", Name: "deepseek-ai/DeepSeek-V3-0324-TEE", Input: "text", ContextWindow: 163840, MaxTokens: 65536, Reasoning: true},
	{Key: "chutes/deepseek-ai/DeepSeek-V3.1-TEE", Name: "deepseek-ai/DeepSeek-V3.1-TEE", Input: "text", ContextWindow: 163840, MaxTokens: 65536, Reasoning: true},
	{Key: "chutes/deepseek-ai/DeepSeek-V3.1-Terminus-TEE", Name: "deepseek-ai/DeepSeek-V3.1-Terminus-TEE", Input: "text", ContextWindow: 163840, MaxTokens: 65536, Reasoning: true},
	{Key: "chutes/deepseek-ai/DeepSeek-V3.2-TEE", Name: "deepseek-ai/DeepSeek-V3.2-TEE", Input: "text", ContextWindow: 131072, MaxTokens: 65536, Reasoning: true},
	{Key: "chutes/MiniMaxAI/MiniMax-M2.5-TEE", Name: "MiniMaxAI/MiniMax-M2.5-TEE", Input: "text", ContextWindow: 196608, MaxTokens: 65536, Reasoning: true},
	{Key: "chutes/moonshotai/Kimi-K2.5-TEE", Name: "moonshotai/Kimi-K2.5-TEE", Input: "text+image", ContextWindow: 262144, MaxTokens: 65535, Reasoning: true},
	{Key: "chutes/NousResearch/DeepHermes-3-Mistral-24B-Preview", Name: "NousResearch/DeepHermes-3-Mistral-24B-Preview", Input: "text", ContextWindow: 32768, MaxTokens: 32768},
	{Key: "chutes/NousResearch/Hermes-4-14B", Name: "NousResearch/Hermes-4-14B", Input: "text", ContextWindow: 40960, MaxTokens: 40960, Reasoning: true},
	{Key: "chutes/NousResearch/Hermes-4-405B-FP8-TEE", Name: "NousResearch/Hermes-4-405B-FP8-TEE", Input: "text", ContextWindow: 131072, MaxTokens: 65536, Reasoning: true},
	{Key: "chutes/nvidia/NVIDIA-Nemotron-3-Nano-30B-A3B-BF16-TEE", Name: "nvidia/NVIDIA-Nemotron-3-Nano-30B-A3B-BF16-TEE", Input: "text", ContextWindow: 128000, MaxTokens: 4096, Reasoning: true},
	{Key: "chutes/openai/gpt-oss-120b-TEE", Name: "openai/gpt-oss-120b-TEE", Input: "text", ContextWindow: 131072, MaxTokens: 65536, Reasoning: true},
	{Key: "chutes/openai/gpt-oss-20b", Name: "openai/gpt-oss-20b", Input: "text", ContextWindow: 131072, MaxTokens: 131072, Reasoning: true},
	{Key: "chutes/Qwen/Qwen2.5-72B-Instruct", Name: "Qwen/Qwen2.5-72B-Instruct", Input: "text", ContextWindow: 32768, MaxTokens: 32768},
	{Key: "chutes/Qwen/Qwen2.5-Coder-32B-Instruct", Name: "Qwen/Qwen2.5-Coder-32B-Instruct", Input: "text", ContextWindow: 32768, MaxTokens: 32768},
	{Key: "chutes/Qwen/Qwen2.5-VL-32B-Instruct", Name: "Qwen/Qwen2.5-VL-32B-Instruct", Input: "text+image", ContextWindow: 16384, MaxTokens: 16384},
	{Key: "chutes/Qwen/Qwen3-14B", Name: "Qwen/Qwen3-14B", Input: "text", ContextWindow: 40960, MaxTokens: 40960, Reasoning: true},
	{Key: "chutes/Qwen/Qwen3-235B-A22B-Instruct-2507-TEE", Name: "Qwen/Qwen3-235B-A22B-Instruct-2507-TEE", Input: "text", ContextWindow: 262144, MaxTokens: 65536, Reasoning: true},
	{Key: "chutes/Qwen/Qwen3-235B-A22B-Thinking-2507", Name: "Qwen/Qwen3-235B-A22B-Thinking-2507", Input: "text", ContextWindow: 262144, MaxTokens: 262144, Reasoning: true},
	{Key: "chutes/Qwen/Qwen3-30B-A3B", Name: "Qwen/Qwen3-30B-A3B", Input: "text", ContextWindow: 40960, MaxTokens: 40960, Reasoning: true},
	{Key: "chutes/Qwen/Qwen3-32B", Name: "Qwen/Qwen3-32B", Input: "text", ContextWindow: 40960, MaxTokens: 40960, Reasoning: true},
	{Key: "chutes/Qwen/Qwen3-Coder-Next-TEE", Name: "Qwen/Qwen3-Coder-Next-TEE", Input: "text", ContextWindow: 262144, MaxTokens: 65536, Reasoning: true},
	{Key: "chutes/Qwen/Qwen3-Next-80B-A3B-Instruct", Name: "Qwen/Qwen3-Next-80B-A3B-Instruct", Input: "text", ContextWindow: 262144, MaxTokens: 262144},
	{Key: "chutes/Qwen/Qwen3-VL-235B-A22B-Instruct", Name: "Qwen/Qwen3-VL-235B-A22B-Instruct", Input: "text+image", ContextWindow: 262144, MaxTokens: 262144},
	{Key: "chutes/Qwen/Qwen3.5-397B-A17B-TEE", Name: "Qwen/Qwen3.5-397B-A17B-TEE", Input: "text+image", ContextWindow: 262144, MaxTokens: 65536, Reasoning: true},
	{Key: "chutes/Qwen/Qwen3Guard-Gen-0.6B", Name: "Qwen/Qwen3Guard-Gen-0.6B", Input: "text", ContextWindow: 128000, MaxTokens: 4096},
	{Key: "chutes/rednote-hilab/dots.ocr", Name: "rednote-hilab/dots.ocr", Input: "text+image", ContextWindow: 131072, MaxTokens: 131072},
	{Key: "chutes/tngtech/DeepSeek-TNG-R1T2-Chimera", Name: "tngtech/DeepSeek-TNG-R1T2-Chimera", Input: "text", ContextWindow: 163840, MaxTokens: 163840, Reasoning: true},
	{Key: "chutes/tngtech/R1T2-Chimera-Speed", Name: "tngtech/R1T2-Chimera-Speed", Input: "text", ContextWindow: 131072, MaxTokens: 65536, Reasoning: true},
	{Key: "chutes/unsloth/gemma-3-12b-it", Name: "unsloth/gemma-3-12b-it", Input: "text+image", ContextWindow: 131072, MaxTokens: 131072},
	{Key: "chutes/unsloth/gemma-3-27b-it", Name: "unsloth/gemma-3-27b-it", Input: "text+image", ContextWindow: 128000, MaxTokens: 65536},
	{Key: "chutes/unsloth/gemma-3-4b-it", Name: "unsloth/gemma-3-4b-it", Input: "text+image", ContextWindow: 96000, MaxTokens: 96000},
	{Key: "chutes/unsloth/Llama-3.2-1B-Instruct", Name: "unsloth/Llama-3.2-1B-Instruct", Input: "text", ContextWindow: 128000, MaxTokens: 4096},
	{Key: "chutes/unsloth/Llama-3.2-3B-Instruct", Name: "unsloth/Llama-3.2-3B-Instruct", Input: "text", ContextWindow: 128000, MaxTokens: 4096},
	{Key: "chutes/unsloth/Mistral-Nemo-Instruct-2407", Name: "unsloth/Mistral-Nemo-Instruct-2407", Input: "text", ContextWindow: 131072, MaxTokens: 131072},
	{Key: "chutes/unsloth/Mistral-Small-24B-Instruct-2501", Name: "unsloth/Mistral-Small-24B-Instruct-2501", Input: "text+image", ContextWindow: 32768, MaxTokens: 32768},
	{Key: "chutes/XiaomiMiMo/MiMo-V2-Flash-TEE", Name: "XiaomiMiMo/MiMo-V2-Flash-TEE", Input: "text", ContextWindow: 262144, MaxTokens: 65536, Reasoning: true},
	{Key: "chutes/zai-org/GLM-4.6-FP8", Name: "zai-org/GLM-4.6-FP8", Input: "text", ContextWindow: 202752, MaxTokens: 65535, Reasoning: true},
	{Key: "chutes/zai-org/GLM-4.6-TEE", Name: "zai-org/GLM-4.6-TEE", Input: "text", ContextWindow: 202752, MaxTokens: 65536, Reasoning: true},
	{Key: "chutes/zai-org/GLM-4.6V", Name: "zai-org/GLM-4.6V", Input: "text+image", ContextWindow: 131072, MaxTokens: 65536, Reasoning: true},
	{Key: "chutes/zai-org/GLM-4.7-FP8", Name: "zai-org/GLM-4.7-FP8", Input: "text", ContextWindow: 202752, MaxTokens: 65535, Reasoning: true},
	{Key: "chutes/zai-org/GLM-4.7-TEE", Name: "zai-org/GLM-4.7-TEE", Input: "text", ContextWindow: 202752, MaxTokens: 65535, Reasoning: true},
	{Key: "chutes/zai-org/GLM-5-TEE", Name: "zai-org/GLM-5-TEE", Input: "text", ContextWindow: 202752, MaxTokens: 65535, Reasoning: true},
	{Key: "deepinfra/deepseek-ai/DeepSeek-V3.2", Name: "DeepSeek V3.2", Input: "text", ContextWindow: 163840, MaxTokens: 163840, Compat: map[string]any{"supportsUsageInStreaming": true}},
	{Key: "deepinfra/deepseek-ai/DeepSeek-V4-Flash", Name: "DeepSeek V4 Flash", Input: "text", ContextWindow: 1048576, MaxTokens: 1048576, Reasoning: true, Compat: map[string]any{"supportsUsageInStreaming": true}},
	{Key: "deepinfra/meta-llama/Llama-3.3-70B-Instruct-Turbo", Name: "Llama 3.3 70B Instruct Turbo", Input: "text", ContextWindow: 131072, MaxTokens: 131072, Compat: map[string]any{"supportsUsageInStreaming": true}},
	{Key: "deepinfra/MiniMaxAI/MiniMax-M2.5", Name: "MiniMax M2.5", Input: "text", ContextWindow: 196608, MaxTokens: 196608, Reasoning: true, Compat: map[string]any{"supportsUsageInStreaming": true}},
	{Key: "deepinfra/moonshotai/Kimi-K2.5", Name: "Kimi K2.5", Input: "text+image", ContextWindow: 262144, MaxTokens: 262144, Reasoning: true, Compat: map[string]any{"supportsUsageInStreaming": true}},
	{Key: "deepinfra/nvidia/NVIDIA-Nemotron-3-Super-120B-A12B", Name: "NVIDIA Nemotron 3 Super 120B A12B", Input: "text", ContextWindow: 262144, MaxTokens: 262144, Reasoning: true, Compat: map[string]any{"supportsUsageInStreaming": true}},
	{Key: "deepinfra/stepfun-ai/Step-3.5-Flash", Name: "Step 3.5 Flash", Input: "text", ContextWindow: 262144, MaxTokens: 262144, Compat: map[string]any{"supportsUsageInStreaming": true}},
	{Key: "deepinfra/zai-org/GLM-5.1", Name: "GLM-5.1", Input: "text", ContextWindow: 202752, MaxTokens: 202752, Reasoning: true, Compat: map[string]any{"supportsUsageInStreaming": true}},
	{Key: "fireworks/accounts/fireworks/models/kimi-k2p6", Name: "Kimi K2.6", Input: "text+image", ContextWindow: 262144, MaxTokens: 262144},
	{Key: "fireworks/accounts/fireworks/routers/kimi-k2p5-turbo", Name: "Kimi K2.5 Turbo (Fire Pass)", Input: "text+image", ContextWindow: 256000, MaxTokens: 256000, Compat: map[string]any{"unsupportedToolSchemaKeywords": []string{"not"}}},
	{Key: "gmi/anthropic/claude-sonnet-4.6", Name: "Claude Sonnet 4.6", Input: "text+image", ContextWindow: 200000, MaxTokens: 64000},
	{Key: "gmi/deepseek-ai/DeepSeek-V3.2", Name: "DeepSeek V3.2", Input: "text", ContextWindow: 163840, MaxTokens: 65536},
	{Key: "gmi/google/gemini-3.1-flash-lite", Name: "Gemini 3.1 Flash Lite", Input: "text+image", ContextWindow: 1048576, MaxTokens: 65536},
	{Key: "gmi/moonshotai/Kimi-K2.5", Name: "Kimi K2.5", Input: "text+image", ContextWindow: 262144, MaxTokens: 65536, Reasoning: true},
	{Key: "gmi/openai/gpt-5.4", Name: "GPT-5.4", Input: "text+image", ContextWindow: 400000, MaxTokens: 128000, Reasoning: true},
	{Key: "gmi/zai-org/GLM-5.1-FP8", Name: "GLM-5.1 FP8", Input: "text", ContextWindow: 202752, MaxTokens: 65536, Reasoning: true},
	{Key: "groq/compound", Name: "Compound", Input: "text", ContextWindow: 131072, MaxTokens: 8192, Reasoning: true},
	{Key: "groq/compound-mini", Name: "Compound Mini", Input: "text", ContextWindow: 131072, MaxTokens: 8192, Reasoning: true},
	{Key: "groq/llama-3.1-8b-instant", Name: "Llama 3.1 8B Instant", Input: "text", ContextWindow: 131072, MaxTokens: 131072},
	{Key: "groq/llama-3.3-70b-versatile", Name: "Llama 3.3 70B Versatile", Input: "text", ContextWindow: 131072, MaxTokens: 32768},
	{Key: "groq/meta-llama/llama-4-scout-17b-16e-instruct", Name: "Llama 4 Scout 17B", Input: "text+image", ContextWindow: 131072, MaxTokens: 8192},
	{Key: "groq/openai/gpt-oss-120b", Name: "GPT OSS 120B", Input: "text", ContextWindow: 131072, MaxTokens: 65536, Reasoning: true},
	{Key: "groq/openai/gpt-oss-20b", Name: "GPT OSS 20B", Input: "text", ContextWindow: 131072, MaxTokens: 65536, Reasoning: true},
	{Key: "groq/openai/gpt-oss-safeguard-20b", Name: "Safety GPT OSS 20B", Input: "text", ContextWindow: 131072, MaxTokens: 65536, Reasoning: true},
	{Key: "groq/qwen/qwen3-32b", Name: "Qwen3 32B", Input: "text", ContextWindow: 131072, MaxTokens: 40960, Reasoning: true},
	{Key: "kilocode/kilo/auto", Name: "Kilo Auto", Input: "text+image", ContextWindow: 1000000, MaxTokens: 128000, Reasoning: true},
	{Key: "qianfan/deepseek-v3.2", Name: "DEEPSEEK V3.2", Input: "text", ContextWindow: 98304, MaxTokens: 32768, Reasoning: true},
	{Key: "qianfan/ernie-5.0-thinking-preview", Name: "ERNIE-5.0-Thinking-Preview", Input: "text+image", ContextWindow: 119000, MaxTokens: 64000, Reasoning: true},
	{Key: "qwen-oauth/glm-4.7", Name: "glm-4.7", Input: "text", ContextWindow: 202752, MaxTokens: 65536},
	{Key: "qwen-oauth/glm-5", Name: "glm-5", Input: "text", ContextWindow: 202752, MaxTokens: 65536},
	{Key: "qwen-oauth/kimi-k2.5", Name: "kimi-k2.5", Input: "text+image", ContextWindow: 262144, MaxTokens: 65536},
	{Key: "qwen-oauth/MiniMax-M2.5", Name: "MiniMax-M2.5", Input: "text", ContextWindow: 1000000, MaxTokens: 65536, Reasoning: true},
	{Key: "qwen-oauth/qwen3-coder-next", Name: "qwen3-coder-next", Input: "text", ContextWindow: 262144, MaxTokens: 65536},
	{Key: "qwen-oauth/qwen3-coder-plus", Name: "qwen3-coder-plus", Input: "text", ContextWindow: 1000000, MaxTokens: 65536},
	{Key: "qwen-oauth/qwen3-max-2026-01-23", Name: "qwen3-max-2026-01-23", Input: "text", ContextWindow: 262144, MaxTokens: 65536},
	{Key: "qwen-oauth/qwen3.5-plus", Name: "qwen3.5-plus", Input: "text+image", ContextWindow: 1000000, MaxTokens: 65536},
	{Key: "qwen-oauth/qwen3.6-plus", Name: "qwen3.6-plus", Input: "text+image", ContextWindow: 1000000, MaxTokens: 65536},
	{Key: "stepfun/step-3.5-flash", Name: "Step 3.5 Flash", Input: "text", ContextWindow: 262144, MaxTokens: 65536, Reasoning: true},
	{Key: "stepfun-plan/step-3.5-flash", Name: "Step 3.5 Flash", Input: "text", ContextWindow: 262144, MaxTokens: 65536, Reasoning: true},
	{Key: "stepfun-plan/step-3.5-flash-2603", Name: "Step 3.5 Flash 2603", Input: "text", ContextWindow: 262144, MaxTokens: 65536, Reasoning: true},
	{Key: "tencent-tokenhub/hy3-preview", Name: "Hy3 preview (TokenHub)", Input: "text", ContextWindow: 256000, MaxTokens: 64000, Reasoning: true, Compat: map[string]any{"supportsUsageInStreaming": true, "supportsReasoningEffort": true}},
	{Key: "venice/claude-opus-4-6", Name: "Claude Opus 4.6 (via Venice)", Input: "text+image", ContextWindow: 1000000, MaxTokens: 128000, Reasoning: true, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/claude-sonnet-4-6", Name: "Claude Sonnet 4.6 (via Venice)", Input: "text+image", ContextWindow: 1000000, MaxTokens: 64000, Reasoning: true, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/deepseek-v3.2", Name: "DeepSeek V3.2", Input: "text", ContextWindow: 160000, MaxTokens: 32768, Reasoning: true, Compat: map[string]any{"supportsUsageInStreaming": false, "supportsTools": false}},
	{Key: "venice/gemini-3-1-pro-preview", Name: "Gemini 3.1 Pro (via Venice)", Input: "text+image", ContextWindow: 1000000, MaxTokens: 32768, Reasoning: true, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/gemini-3-flash-preview", Name: "Gemini 3 Flash (via Venice)", Input: "text+image", ContextWindow: 256000, MaxTokens: 65536, Reasoning: true, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/gemini-3-pro-preview", Name: "Gemini 3 Pro (via Venice)", Input: "text+image", ContextWindow: 198000, MaxTokens: 32768, Reasoning: true, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/google-gemma-3-27b-it", Name: "Google Gemma 3 27B Instruct", Input: "text+image", ContextWindow: 198000, MaxTokens: 16384, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/grok-41-fast", Name: "Grok 4.1 Fast (via Venice)", Input: "text+image", ContextWindow: 1000000, MaxTokens: 30000, Reasoning: true, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/hermes-3-llama-3.1-405b", Name: "Hermes 3 Llama 3.1 405B", Input: "text", ContextWindow: 128000, MaxTokens: 16384, Compat: map[string]any{"supportsUsageInStreaming": false, "supportsTools": false}},
	{Key: "venice/kimi-k2-5", Name: "Kimi K2.5", Input: "text+image", ContextWindow: 256000, MaxTokens: 65536, Reasoning: true, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/kimi-k2-thinking", Name: "Kimi K2 Thinking", Input: "text", ContextWindow: 256000, MaxTokens: 65536, Reasoning: true, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/llama-3.2-3b", Name: "Llama 3.2 3B", Input: "text", ContextWindow: 128000, MaxTokens: 4096, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/llama-3.3-70b", Name: "Llama 3.3 70B", Input: "text", ContextWindow: 128000, MaxTokens: 4096, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/minimax-m21", Name: "MiniMax M2.1", Input: "text", ContextWindow: 198000, MaxTokens: 32768, Reasoning: true, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/minimax-m25", Name: "MiniMax M2.5", Input: "text", ContextWindow: 198000, MaxTokens: 32768, Reasoning: true, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/mistral-31-24b", Name: "Venice Medium (Mistral)", Input: "text+image", ContextWindow: 128000, MaxTokens: 4096, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/nvidia-nemotron-3-nano-30b-a3b", Name: "NVIDIA Nemotron 3 Nano 30B", Input: "text", ContextWindow: 128000, MaxTokens: 16384, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/olafangensan-glm-4.7-flash-heretic", Name: "GLM 4.7 Flash Heretic", Input: "text", ContextWindow: 128000, MaxTokens: 24000, Reasoning: true, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/openai-gpt-4o-2024-11-20", Name: "GPT-4o (via Venice)", Input: "text+image", ContextWindow: 128000, MaxTokens: 16384, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/openai-gpt-4o-mini-2024-07-18", Name: "GPT-4o Mini (via Venice)", Input: "text+image", ContextWindow: 128000, MaxTokens: 16384, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/openai-gpt-52", Name: "GPT-5.2 (via Venice)", Input: "text", ContextWindow: 256000, MaxTokens: 65536, Reasoning: true, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/openai-gpt-52-codex", Name: "GPT-5.2 Codex (via Venice)", Input: "text+image", ContextWindow: 256000, MaxTokens: 65536, Reasoning: true, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/openai-gpt-53-codex", Name: "GPT-5.3 Codex (via Venice)", Input: "text+image", ContextWindow: 400000, MaxTokens: 128000, Reasoning: true, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/openai-gpt-54", Name: "GPT-5.4 (via Venice)", Input: "text+image", ContextWindow: 1000000, MaxTokens: 131072, Reasoning: true, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/openai-gpt-oss-120b", Name: "OpenAI GPT OSS 120B", Input: "text", ContextWindow: 128000, MaxTokens: 16384, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/qwen3-235b-a22b-instruct-2507", Name: "Qwen3 235B Instruct", Input: "text", ContextWindow: 128000, MaxTokens: 16384, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/qwen3-235b-a22b-thinking-2507", Name: "Qwen3 235B Thinking", Input: "text", ContextWindow: 128000, MaxTokens: 16384, Reasoning: true, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/qwen3-4b", Name: "Venice Small (Qwen3 4B)", Input: "text", ContextWindow: 32000, MaxTokens: 4096, Reasoning: true, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/qwen3-5-35b-a3b", Name: "Qwen3.5 35B A3B", Input: "text+image", ContextWindow: 256000, MaxTokens: 65536, Reasoning: true, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/qwen3-coder-480b-a35b-instruct", Name: "Qwen3 Coder 480B", Input: "text", ContextWindow: 256000, MaxTokens: 65536, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/qwen3-coder-480b-a35b-instruct-turbo", Name: "Qwen3 Coder 480B Turbo", Input: "text", ContextWindow: 256000, MaxTokens: 65536, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/qwen3-next-80b", Name: "Qwen3 Next 80B", Input: "text", ContextWindow: 256000, MaxTokens: 16384, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/qwen3-vl-235b-a22b", Name: "Qwen3 VL 235B (Vision)", Input: "text+image", ContextWindow: 256000, MaxTokens: 16384, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/venice-uncensored", Name: "Venice Uncensored (Dolphin-Mistral)", Input: "text", ContextWindow: 32000, MaxTokens: 4096, Compat: map[string]any{"supportsUsageInStreaming": false, "supportsTools": false}},
	{Key: "venice/zai-org-glm-4.6", Name: "GLM 4.6", Input: "text", ContextWindow: 198000, MaxTokens: 16384, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/zai-org-glm-4.7", Name: "GLM 4.7", Input: "text", ContextWindow: 198000, MaxTokens: 16384, Reasoning: true, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/zai-org-glm-4.7-flash", Name: "GLM 4.7 Flash", Input: "text", ContextWindow: 128000, MaxTokens: 16384, Reasoning: true, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "venice/zai-org-glm-5", Name: "GLM 5", Input: "text", ContextWindow: 198000, MaxTokens: 32000, Reasoning: true, Compat: map[string]any{"supportsUsageInStreaming": false}},
	{Key: "zai/glm-4.5", Name: "GLM-4.5", Input: "text", ContextWindow: 131072, MaxTokens: 98304, Reasoning: true},
	{Key: "zai/glm-4.5-air", Name: "GLM-4.5 Air", Input: "text", ContextWindow: 131072, MaxTokens: 98304, Reasoning: true},
	{Key: "zai/glm-4.5-flash", Name: "GLM-4.5 Flash", Input: "text", ContextWindow: 131072, MaxTokens: 98304, Reasoning: true},
	{Key: "zai/glm-4.5v", Name: "GLM-4.5V", Input: "text+image", ContextWindow: 64000, MaxTokens: 16384, Reasoning: true},
	{Key: "zai/glm-4.6", Name: "GLM-4.6", Input: "text", ContextWindow: 204800, MaxTokens: 131072, Reasoning: true},
	{Key: "zai/glm-4.6v", Name: "GLM-4.6V", Input: "text+image", ContextWindow: 128000, MaxTokens: 32768, Reasoning: true},
	{Key: "zai/glm-4.7", Name: "GLM-4.7", Input: "text", ContextWindow: 204800, MaxTokens: 131072, Reasoning: true},
	{Key: "zai/glm-4.7-flash", Name: "GLM-4.7 Flash", Input: "text", ContextWindow: 200000, MaxTokens: 131072, Reasoning: true},
	{Key: "zai/glm-4.7-flashx", Name: "GLM-4.7 FlashX", Input: "text", ContextWindow: 200000, MaxTokens: 128000, Reasoning: true},
	{Key: "zai/glm-5", Name: "GLM-5", Input: "text", ContextWindow: 202800, MaxTokens: 131100, Reasoning: true},
	{Key: "zai/glm-5-turbo", Name: "GLM-5 Turbo", Input: "text", ContextWindow: 202800, MaxTokens: 131100, Reasoning: true},
	{Key: "zai/glm-5.1", Name: "GLM-5.1", Input: "text", ContextWindow: 202800, MaxTokens: 131100, Reasoning: true},
	{Key: "zai/glm-5.2", Name: "GLM-5.2", Input: "text", ContextWindow: 1000000, MaxTokens: 131072, Reasoning: true},
	{Key: "zai/glm-5v-turbo", Name: "GLM-5V Turbo", Input: "text+image", ContextWindow: 202800, MaxTokens: 131100, Reasoning: true},
}

func fixedModels() []Model {
	return append([]Model(nil), fixedModelCatalog...)
}

func fixedModelProvider(provider string) bool {
	for _, model := range fixedModelCatalog {
		modelProvider, _, _ := strings.Cut(model.Key, "/")
		if modelProvider == provider {
			return true
		}
	}
	return false
}

func fixedAPIKeyProvider(provider string) bool {
	switch provider {
	case "anthropic", "byteplus", "byteplus-plan", "deepseek", "google", "minimax", "mistral", "moonshot", "novita", "nvidia", "ollama-cloud", "openai", "together", "volcengine", "volcengine-plan", "xiaomi":
		return true
	case "cerebras", "chutes", "deepinfra", "fireworks", "gmi", "groq", "kilocode", "qianfan", "qwen-oauth", "stepfun", "stepfun-plan", "tencent-tokenhub", "venice", "zai":
		return true
	default:
		return false
	}
}

// ModelProviderEndpoint exposes the same pinned defaults used when saving
// configuration. Explicit operator endpoints are resolved by the caller.
func ModelProviderEndpoint(provider string) (string, string, bool) {
	config, found := fixedProviderConfigs[provider]
	return config.BaseURL, config.API, found
}

// ModelProbeTokenField follows pinned model compatibility metadata without
// changing the metadata or parameters used for ordinary conversations.
func ModelProbeTokenField(modelID string) string {
	model, _ := fixedCatalogModel(modelID)
	if model.Compat["maxTokensField"] == "max_completion_tokens" {
		return "max_completion_tokens"
	}
	return "max_tokens"
}

// ModelRequestID preserves provider-owned IDs whose leading namespace also
// appears in the UI key. OpenClaw lists these with a single provider prefix.
func ModelRequestID(modelID string) string {
	switch modelID {
	case "groq/compound":
		return "groq/compound"
	case "groq/compound-mini":
		return "groq/compound-mini"
	default:
		_, id, _ := strings.Cut(modelID, "/")
		return id
	}
}

func configuredCatalogModelKey(provider, id string) string {
	key := provider + "/" + id
	// Only the new Groq Compound rows use self-prefixed request IDs.
	if provider == "groq" && (id == "groq/compound" || id == "groq/compound-mini") {
		return id
	}
	return key
}
