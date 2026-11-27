package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestAddedProviderProbesUsePinnedEndpointsAndNativeModelIDs(t *testing.T) {
	cases := []struct{ provider, key, wireID, endpoint string }{
		{provider: "cerebras", key: "cerebras/gpt-oss-120b", wireID: "gpt-oss-120b", endpoint: "https://api.cerebras.ai/v1"},
		{provider: "cerebras", key: "cerebras/llama3.1-8b", wireID: "llama3.1-8b", endpoint: "https://api.cerebras.ai/v1"},
		{provider: "cerebras", key: "cerebras/qwen-3-235b-a22b-instruct-2507", wireID: "qwen-3-235b-a22b-instruct-2507", endpoint: "https://api.cerebras.ai/v1"},
		{provider: "cerebras", key: "cerebras/zai-glm-4.7", wireID: "zai-glm-4.7", endpoint: "https://api.cerebras.ai/v1"},
		{provider: "chutes", key: "chutes/chutesai/Mistral-Small-3.1-24B-Instruct-2503", wireID: "chutesai/Mistral-Small-3.1-24B-Instruct-2503", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/chutesai/Mistral-Small-3.2-24B-Instruct-2506", wireID: "chutesai/Mistral-Small-3.2-24B-Instruct-2506", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/deepseek-ai/DeepSeek-R1-0528-TEE", wireID: "deepseek-ai/DeepSeek-R1-0528-TEE", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/deepseek-ai/DeepSeek-R1-Distill-Llama-70B", wireID: "deepseek-ai/DeepSeek-R1-Distill-Llama-70B", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/deepseek-ai/DeepSeek-V3", wireID: "deepseek-ai/DeepSeek-V3", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/deepseek-ai/DeepSeek-V3-0324-TEE", wireID: "deepseek-ai/DeepSeek-V3-0324-TEE", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/deepseek-ai/DeepSeek-V3.1-TEE", wireID: "deepseek-ai/DeepSeek-V3.1-TEE", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/deepseek-ai/DeepSeek-V3.1-Terminus-TEE", wireID: "deepseek-ai/DeepSeek-V3.1-Terminus-TEE", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/deepseek-ai/DeepSeek-V3.2-TEE", wireID: "deepseek-ai/DeepSeek-V3.2-TEE", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/MiniMaxAI/MiniMax-M2.5-TEE", wireID: "MiniMaxAI/MiniMax-M2.5-TEE", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/moonshotai/Kimi-K2.5-TEE", wireID: "moonshotai/Kimi-K2.5-TEE", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/NousResearch/DeepHermes-3-Mistral-24B-Preview", wireID: "NousResearch/DeepHermes-3-Mistral-24B-Preview", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/NousResearch/Hermes-4-14B", wireID: "NousResearch/Hermes-4-14B", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/NousResearch/Hermes-4-405B-FP8-TEE", wireID: "NousResearch/Hermes-4-405B-FP8-TEE", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/nvidia/NVIDIA-Nemotron-3-Nano-30B-A3B-BF16-TEE", wireID: "nvidia/NVIDIA-Nemotron-3-Nano-30B-A3B-BF16-TEE", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/openai/gpt-oss-120b-TEE", wireID: "openai/gpt-oss-120b-TEE", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/openai/gpt-oss-20b", wireID: "openai/gpt-oss-20b", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/Qwen/Qwen2.5-72B-Instruct", wireID: "Qwen/Qwen2.5-72B-Instruct", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/Qwen/Qwen2.5-Coder-32B-Instruct", wireID: "Qwen/Qwen2.5-Coder-32B-Instruct", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/Qwen/Qwen2.5-VL-32B-Instruct", wireID: "Qwen/Qwen2.5-VL-32B-Instruct", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/Qwen/Qwen3-14B", wireID: "Qwen/Qwen3-14B", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/Qwen/Qwen3-235B-A22B-Instruct-2507-TEE", wireID: "Qwen/Qwen3-235B-A22B-Instruct-2507-TEE", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/Qwen/Qwen3-235B-A22B-Thinking-2507", wireID: "Qwen/Qwen3-235B-A22B-Thinking-2507", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/Qwen/Qwen3-30B-A3B", wireID: "Qwen/Qwen3-30B-A3B", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/Qwen/Qwen3-32B", wireID: "Qwen/Qwen3-32B", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/Qwen/Qwen3-Coder-Next-TEE", wireID: "Qwen/Qwen3-Coder-Next-TEE", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/Qwen/Qwen3-Next-80B-A3B-Instruct", wireID: "Qwen/Qwen3-Next-80B-A3B-Instruct", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/Qwen/Qwen3-VL-235B-A22B-Instruct", wireID: "Qwen/Qwen3-VL-235B-A22B-Instruct", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/Qwen/Qwen3.5-397B-A17B-TEE", wireID: "Qwen/Qwen3.5-397B-A17B-TEE", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/Qwen/Qwen3Guard-Gen-0.6B", wireID: "Qwen/Qwen3Guard-Gen-0.6B", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/rednote-hilab/dots.ocr", wireID: "rednote-hilab/dots.ocr", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/tngtech/DeepSeek-TNG-R1T2-Chimera", wireID: "tngtech/DeepSeek-TNG-R1T2-Chimera", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/tngtech/R1T2-Chimera-Speed", wireID: "tngtech/R1T2-Chimera-Speed", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/unsloth/gemma-3-12b-it", wireID: "unsloth/gemma-3-12b-it", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/unsloth/gemma-3-27b-it", wireID: "unsloth/gemma-3-27b-it", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/unsloth/gemma-3-4b-it", wireID: "unsloth/gemma-3-4b-it", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/unsloth/Llama-3.2-1B-Instruct", wireID: "unsloth/Llama-3.2-1B-Instruct", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/unsloth/Llama-3.2-3B-Instruct", wireID: "unsloth/Llama-3.2-3B-Instruct", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/unsloth/Mistral-Nemo-Instruct-2407", wireID: "unsloth/Mistral-Nemo-Instruct-2407", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/unsloth/Mistral-Small-24B-Instruct-2501", wireID: "unsloth/Mistral-Small-24B-Instruct-2501", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/XiaomiMiMo/MiMo-V2-Flash-TEE", wireID: "XiaomiMiMo/MiMo-V2-Flash-TEE", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/zai-org/GLM-4.6-FP8", wireID: "zai-org/GLM-4.6-FP8", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/zai-org/GLM-4.6-TEE", wireID: "zai-org/GLM-4.6-TEE", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/zai-org/GLM-4.6V", wireID: "zai-org/GLM-4.6V", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/zai-org/GLM-4.7-FP8", wireID: "zai-org/GLM-4.7-FP8", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/zai-org/GLM-4.7-TEE", wireID: "zai-org/GLM-4.7-TEE", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "chutes", key: "chutes/zai-org/GLM-5-TEE", wireID: "zai-org/GLM-5-TEE", endpoint: "https://llm.chutes.ai/v1"},
		{provider: "deepinfra", key: "deepinfra/deepseek-ai/DeepSeek-V3.2", wireID: "deepseek-ai/DeepSeek-V3.2", endpoint: "https://api.deepinfra.com/v1/openai"},
		{provider: "deepinfra", key: "deepinfra/deepseek-ai/DeepSeek-V4-Flash", wireID: "deepseek-ai/DeepSeek-V4-Flash", endpoint: "https://api.deepinfra.com/v1/openai"},
		{provider: "deepinfra", key: "deepinfra/meta-llama/Llama-3.3-70B-Instruct-Turbo", wireID: "meta-llama/Llama-3.3-70B-Instruct-Turbo", endpoint: "https://api.deepinfra.com/v1/openai"},
		{provider: "deepinfra", key: "deepinfra/MiniMaxAI/MiniMax-M2.5", wireID: "MiniMaxAI/MiniMax-M2.5", endpoint: "https://api.deepinfra.com/v1/openai"},
		{provider: "deepinfra", key: "deepinfra/moonshotai/Kimi-K2.5", wireID: "moonshotai/Kimi-K2.5", endpoint: "https://api.deepinfra.com/v1/openai"},
		{provider: "deepinfra", key: "deepinfra/nvidia/NVIDIA-Nemotron-3-Super-120B-A12B", wireID: "nvidia/NVIDIA-Nemotron-3-Super-120B-A12B", endpoint: "https://api.deepinfra.com/v1/openai"},
		{provider: "deepinfra", key: "deepinfra/stepfun-ai/Step-3.5-Flash", wireID: "stepfun-ai/Step-3.5-Flash", endpoint: "https://api.deepinfra.com/v1/openai"},
		{provider: "deepinfra", key: "deepinfra/zai-org/GLM-5.1", wireID: "zai-org/GLM-5.1", endpoint: "https://api.deepinfra.com/v1/openai"},
		{provider: "fireworks", key: "fireworks/accounts/fireworks/models/kimi-k2p6", wireID: "accounts/fireworks/models/kimi-k2p6", endpoint: "https://api.fireworks.ai/inference/v1"},
		{provider: "fireworks", key: "fireworks/accounts/fireworks/routers/kimi-k2p5-turbo", wireID: "accounts/fireworks/routers/kimi-k2p5-turbo", endpoint: "https://api.fireworks.ai/inference/v1"},
		{provider: "gmi", key: "gmi/anthropic/claude-sonnet-4.6", wireID: "anthropic/claude-sonnet-4.6", endpoint: "https://api.gmi-serving.com/v1"},
		{provider: "gmi", key: "gmi/deepseek-ai/DeepSeek-V3.2", wireID: "deepseek-ai/DeepSeek-V3.2", endpoint: "https://api.gmi-serving.com/v1"},
		{provider: "gmi", key: "gmi/google/gemini-3.1-flash-lite", wireID: "google/gemini-3.1-flash-lite", endpoint: "https://api.gmi-serving.com/v1"},
		{provider: "gmi", key: "gmi/moonshotai/Kimi-K2.5", wireID: "moonshotai/Kimi-K2.5", endpoint: "https://api.gmi-serving.com/v1"},
		{provider: "gmi", key: "gmi/openai/gpt-5.4", wireID: "openai/gpt-5.4", endpoint: "https://api.gmi-serving.com/v1"},
		{provider: "gmi", key: "gmi/zai-org/GLM-5.1-FP8", wireID: "zai-org/GLM-5.1-FP8", endpoint: "https://api.gmi-serving.com/v1"},
		{provider: "groq", key: "groq/compound", wireID: "groq/compound", endpoint: "https://api.groq.com/openai/v1"},
		{provider: "groq", key: "groq/compound-mini", wireID: "groq/compound-mini", endpoint: "https://api.groq.com/openai/v1"},
		{provider: "groq", key: "groq/llama-3.1-8b-instant", wireID: "llama-3.1-8b-instant", endpoint: "https://api.groq.com/openai/v1"},
		{provider: "groq", key: "groq/llama-3.3-70b-versatile", wireID: "llama-3.3-70b-versatile", endpoint: "https://api.groq.com/openai/v1"},
		{provider: "groq", key: "groq/meta-llama/llama-4-scout-17b-16e-instruct", wireID: "meta-llama/llama-4-scout-17b-16e-instruct", endpoint: "https://api.groq.com/openai/v1"},
		{provider: "groq", key: "groq/openai/gpt-oss-120b", wireID: "openai/gpt-oss-120b", endpoint: "https://api.groq.com/openai/v1"},
		{provider: "groq", key: "groq/openai/gpt-oss-20b", wireID: "openai/gpt-oss-20b", endpoint: "https://api.groq.com/openai/v1"},
		{provider: "groq", key: "groq/openai/gpt-oss-safeguard-20b", wireID: "openai/gpt-oss-safeguard-20b", endpoint: "https://api.groq.com/openai/v1"},
		{provider: "groq", key: "groq/qwen/qwen3-32b", wireID: "qwen/qwen3-32b", endpoint: "https://api.groq.com/openai/v1"},
		{provider: "kilocode", key: "kilocode/kilo/auto", wireID: "kilo/auto", endpoint: "https://api.kilo.ai/api/gateway"},
		{provider: "qianfan", key: "qianfan/deepseek-v3.2", wireID: "deepseek-v3.2", endpoint: "https://qianfan.baidubce.com/v2"},
		{provider: "qianfan", key: "qianfan/ernie-5.0-thinking-preview", wireID: "ernie-5.0-thinking-preview", endpoint: "https://qianfan.baidubce.com/v2"},
		{provider: "qwen-oauth", key: "qwen-oauth/glm-4.7", wireID: "glm-4.7", endpoint: "https://portal.qwen.ai/v1"},
		{provider: "qwen-oauth", key: "qwen-oauth/glm-5", wireID: "glm-5", endpoint: "https://portal.qwen.ai/v1"},
		{provider: "qwen-oauth", key: "qwen-oauth/kimi-k2.5", wireID: "kimi-k2.5", endpoint: "https://portal.qwen.ai/v1"},
		{provider: "qwen-oauth", key: "qwen-oauth/MiniMax-M2.5", wireID: "MiniMax-M2.5", endpoint: "https://portal.qwen.ai/v1"},
		{provider: "qwen-oauth", key: "qwen-oauth/qwen3-coder-next", wireID: "qwen3-coder-next", endpoint: "https://portal.qwen.ai/v1"},
		{provider: "qwen-oauth", key: "qwen-oauth/qwen3-coder-plus", wireID: "qwen3-coder-plus", endpoint: "https://portal.qwen.ai/v1"},
		{provider: "qwen-oauth", key: "qwen-oauth/qwen3-max-2026-01-23", wireID: "qwen3-max-2026-01-23", endpoint: "https://portal.qwen.ai/v1"},
		{provider: "qwen-oauth", key: "qwen-oauth/qwen3.5-plus", wireID: "qwen3.5-plus", endpoint: "https://portal.qwen.ai/v1"},
		{provider: "qwen-oauth", key: "qwen-oauth/qwen3.6-plus", wireID: "qwen3.6-plus", endpoint: "https://portal.qwen.ai/v1"},
		{provider: "stepfun", key: "stepfun/step-3.5-flash", wireID: "step-3.5-flash", endpoint: "https://api.stepfun.ai/v1"},
		{provider: "stepfun-plan", key: "stepfun-plan/step-3.5-flash", wireID: "step-3.5-flash", endpoint: "https://api.stepfun.ai/step_plan/v1"},
		{provider: "stepfun-plan", key: "stepfun-plan/step-3.5-flash-2603", wireID: "step-3.5-flash-2603", endpoint: "https://api.stepfun.ai/step_plan/v1"},
		{provider: "tencent-tokenhub", key: "tencent-tokenhub/hy3-preview", wireID: "hy3-preview", endpoint: "https://tokenhub.tencentmaas.com/v1"},
		{provider: "venice", key: "venice/claude-opus-4-6", wireID: "claude-opus-4-6", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/claude-sonnet-4-6", wireID: "claude-sonnet-4-6", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/deepseek-v3.2", wireID: "deepseek-v3.2", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/gemini-3-1-pro-preview", wireID: "gemini-3-1-pro-preview", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/gemini-3-flash-preview", wireID: "gemini-3-flash-preview", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/gemini-3-pro-preview", wireID: "gemini-3-pro-preview", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/google-gemma-3-27b-it", wireID: "google-gemma-3-27b-it", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/grok-41-fast", wireID: "grok-41-fast", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/hermes-3-llama-3.1-405b", wireID: "hermes-3-llama-3.1-405b", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/kimi-k2-5", wireID: "kimi-k2-5", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/kimi-k2-thinking", wireID: "kimi-k2-thinking", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/llama-3.2-3b", wireID: "llama-3.2-3b", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/llama-3.3-70b", wireID: "llama-3.3-70b", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/minimax-m21", wireID: "minimax-m21", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/minimax-m25", wireID: "minimax-m25", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/mistral-31-24b", wireID: "mistral-31-24b", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/nvidia-nemotron-3-nano-30b-a3b", wireID: "nvidia-nemotron-3-nano-30b-a3b", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/olafangensan-glm-4.7-flash-heretic", wireID: "olafangensan-glm-4.7-flash-heretic", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/openai-gpt-4o-2024-11-20", wireID: "openai-gpt-4o-2024-11-20", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/openai-gpt-4o-mini-2024-07-18", wireID: "openai-gpt-4o-mini-2024-07-18", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/openai-gpt-52", wireID: "openai-gpt-52", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/openai-gpt-52-codex", wireID: "openai-gpt-52-codex", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/openai-gpt-53-codex", wireID: "openai-gpt-53-codex", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/openai-gpt-54", wireID: "openai-gpt-54", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/openai-gpt-oss-120b", wireID: "openai-gpt-oss-120b", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/qwen3-235b-a22b-instruct-2507", wireID: "qwen3-235b-a22b-instruct-2507", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/qwen3-235b-a22b-thinking-2507", wireID: "qwen3-235b-a22b-thinking-2507", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/qwen3-4b", wireID: "qwen3-4b", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/qwen3-5-35b-a3b", wireID: "qwen3-5-35b-a3b", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/qwen3-coder-480b-a35b-instruct", wireID: "qwen3-coder-480b-a35b-instruct", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/qwen3-coder-480b-a35b-instruct-turbo", wireID: "qwen3-coder-480b-a35b-instruct-turbo", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/qwen3-next-80b", wireID: "qwen3-next-80b", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/qwen3-vl-235b-a22b", wireID: "qwen3-vl-235b-a22b", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/venice-uncensored", wireID: "venice-uncensored", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/zai-org-glm-4.6", wireID: "zai-org-glm-4.6", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/zai-org-glm-4.7", wireID: "zai-org-glm-4.7", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/zai-org-glm-4.7-flash", wireID: "zai-org-glm-4.7-flash", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "venice", key: "venice/zai-org-glm-5", wireID: "zai-org-glm-5", endpoint: "https://api.venice.ai/api/v1"},
		{provider: "zai", key: "zai/glm-4.5", wireID: "glm-4.5", endpoint: "https://api.z.ai/api/paas/v4"},
		{provider: "zai", key: "zai/glm-4.5-air", wireID: "glm-4.5-air", endpoint: "https://api.z.ai/api/paas/v4"},
		{provider: "zai", key: "zai/glm-4.5-flash", wireID: "glm-4.5-flash", endpoint: "https://api.z.ai/api/paas/v4"},
		{provider: "zai", key: "zai/glm-4.5v", wireID: "glm-4.5v", endpoint: "https://api.z.ai/api/paas/v4"},
		{provider: "zai", key: "zai/glm-4.6", wireID: "glm-4.6", endpoint: "https://api.z.ai/api/paas/v4"},
		{provider: "zai", key: "zai/glm-4.6v", wireID: "glm-4.6v", endpoint: "https://api.z.ai/api/paas/v4"},
		{provider: "zai", key: "zai/glm-4.7", wireID: "glm-4.7", endpoint: "https://api.z.ai/api/paas/v4"},
		{provider: "zai", key: "zai/glm-4.7-flash", wireID: "glm-4.7-flash", endpoint: "https://api.z.ai/api/paas/v4"},
		{provider: "zai", key: "zai/glm-4.7-flashx", wireID: "glm-4.7-flashx", endpoint: "https://api.z.ai/api/paas/v4"},
		{provider: "zai", key: "zai/glm-5", wireID: "glm-5", endpoint: "https://api.z.ai/api/paas/v4"},
		{provider: "zai", key: "zai/glm-5-turbo", wireID: "glm-5-turbo", endpoint: "https://api.z.ai/api/paas/v4"},
		{provider: "zai", key: "zai/glm-5.1", wireID: "glm-5.1", endpoint: "https://api.z.ai/api/paas/v4"},
		{provider: "zai", key: "zai/glm-5.2", wireID: "glm-5.2", endpoint: "https://api.z.ai/api/paas/v4"},
		{provider: "zai", key: "zai/glm-5v-turbo", wireID: "glm-5v-turbo", endpoint: "https://api.z.ai/api/paas/v4"},
	}
	for _, tc := range cases {
		t.Run(tc.key, func(t *testing.T) {
			model := strings.TrimPrefix(tc.key, tc.provider+"/")
			target, err := modelProbeTarget(tc.provider, model, "test-provider-token", "auto", nil)
			if err != nil || target.kind != "openai" || len(target.baseURLs) != 1 || target.baseURLs[0] != tc.endpoint || target.model != tc.wireID {
				t.Fatalf("wrong native probe target: %#v, %v", target, err)
			}
			called := false
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				called = true
				if r.URL.Path != "/custom/v1/chat/completions" || r.Header.Get("Authorization") != "Bearer test-provider-token" {
					t.Error("wrong endpoint/auth")
				}
				var payload struct {
					Model    string
					Messages []struct{ Role, Content string }
					Stream   bool
				}
				if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
					t.Error(err)
				}
				if payload.Model != tc.wireID || len(payload.Messages) != 1 || payload.Messages[0].Content != "ping" || payload.Stream {
					t.Errorf("wrong probe payload: %#v", payload)
				}
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"pong"}}]}`))
			}))
			defer server.Close()
			endpoint, err := probeModelProvider(context.Background(), tc.key, "test-provider-token", "auto", map[string]string{tc.provider: server.URL + "/custom/v1"})
			if err != nil || !called || endpoint != server.URL+"/custom/v1" {
				t.Fatalf("override/real call failed: %s %v", endpoint, err)
			}
		})
	}
}

func TestAddedProviderProbeFailuresRemainFailures(t *testing.T) {
	for _, status := range []int{http.StatusUnauthorized, http.StatusPaymentRequired, http.StatusForbidden, http.StatusNotFound} {
		t.Run(http.StatusText(status), func(t *testing.T) {
			calls := 0
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				calls++
				w.WriteHeader(status)
				_, _ = w.Write([]byte(`{"error":"test failure"}`))
			}))
			defer server.Close()
			_, err := probeModelProvider(context.Background(), "zai/glm-5.2", "test-provider-token", "auto", map[string]string{"zai": server.URL})
			if err == nil || calls != 1 {
				t.Fatalf("provider failure accepted/retried: calls=%d error=%v", calls, err)
			}
		})
	}
}
