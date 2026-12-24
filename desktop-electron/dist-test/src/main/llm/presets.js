"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LLM_PRESETS = void 0;
exports.createDefaultProviders = createDefaultProviders;
exports.LLM_PRESETS = [
    {
        preset: 'gemini',
        label: 'Google Gemini',
        kind: 'gemini',
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
        defaultModel: 'gemini-2.5-flash',
        suggestedModels: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
        description: 'API nativa do Google AI Studio com suporte a imagens e function calling.',
    },
    {
        preset: 'openrouter',
        label: 'OpenRouter',
        kind: 'openai-compatible',
        baseUrl: 'https://openrouter.ai/api/v1',
        defaultModel: 'google/gemini-2.5-flash',
        suggestedModels: [
            'google/gemini-2.5-flash',
            'anthropic/claude-sonnet-4',
            'openai/gpt-4.1-mini',
            'deepseek/deepseek-chat-v3-0324:free',
            'meta-llama/llama-3.3-70b-instruct:free',
        ],
        description: 'Gateway compatível com OpenAI — digite qualquer ID de modelo do OpenRouter.',
        headers: {
            'HTTP-Referer': 'https://github.com/aglomera/Mercury',
            'X-Title': 'Mercury Remote Agent',
        },
    },
    {
        preset: 'nvidia',
        label: 'NVIDIA Build',
        kind: 'openai-compatible',
        baseUrl: 'https://integrate.api.nvidia.com/v1',
        defaultModel: 'meta/llama-3.3-70b-instruct',
        suggestedModels: [
            'meta/llama-3.3-70b-instruct',
            'nvidia/llama-3.1-nemotron-70b-instruct',
            'mistralai/mistral-large-2-instruct',
            'qwen/qwen2.5-coder-32b-instruct',
        ],
        description: 'Endpoints NVIDIA NIM (build.nvidia.com) compatíveis com API OpenAI.',
    },
    {
        preset: 'custom',
        label: 'API Personalizada (OpenAI-Compat)',
        kind: 'openai-compatible',
        baseUrl: 'http://127.0.0.1:11434/v1',
        defaultModel: 'qwen2.5:7b',
        suggestedModels: ['qwen2.5:7b', 'llama3.2', 'deepseek-r1:8b'],
        description: 'Qualquer API compatível com Chat Completions (Ollama, LM Studio, Groq, vLLM, etc.).',
    },
];
function createDefaultProviders() {
    return [
        {
            id: 'preset-gemini',
            name: 'Google Gemini',
            preset: 'gemini',
            kind: 'gemini',
            baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
            model: 'gemini-2.5-flash',
            apiKey: '',
            enabled: true,
            priority: 0,
            timeoutMs: 60_000,
            maxTokens: 4096,
            temperature: 0.2,
            headers: {},
        },
        {
            id: 'preset-openrouter',
            name: 'OpenRouter',
            preset: 'openrouter',
            kind: 'openai-compatible',
            baseUrl: 'https://openrouter.ai/api/v1',
            model: 'google/gemini-2.5-flash',
            apiKey: '',
            enabled: true,
            priority: 1,
            timeoutMs: 60_000,
            maxTokens: 4096,
            temperature: 0.2,
            headers: {
                'HTTP-Referer': 'https://github.com/aglomera/Mercury',
                'X-Title': 'Mercury Remote Agent',
            },
        },
        {
            id: 'preset-nvidia',
            name: 'NVIDIA Build',
            preset: 'nvidia',
            kind: 'openai-compatible',
            baseUrl: 'https://integrate.api.nvidia.com/v1',
            model: 'meta/llama-3.3-70b-instruct',
            apiKey: '',
            enabled: true,
            priority: 2,
            timeoutMs: 60_000,
            maxTokens: 4096,
            temperature: 0.2,
            headers: {},
        },
    ];
}
