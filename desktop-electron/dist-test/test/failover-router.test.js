"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = require("node:test");
const failover_router_1 = require("../src/main/llm/failover-router");
const types_1 = require("../src/main/llm/types");
const providers = [
    {
        id: 'p-gemini',
        name: 'Gemini',
        preset: 'gemini',
        kind: 'gemini',
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
        model: 'gemini-2.5-flash',
        apiKey: 'gem-key-1234567890',
        enabled: true,
        priority: 0,
        timeoutMs: 10_000,
    },
    {
        id: 'p-openrouter',
        name: 'OpenRouter',
        preset: 'openrouter',
        kind: 'openai-compatible',
        baseUrl: 'https://openrouter.ai/api/v1',
        model: 'google/gemini-2.5-flash',
        apiKey: 'or-key-1234567890',
        enabled: true,
        priority: 1,
        timeoutMs: 10_000,
    },
    {
        id: 'p-nvidia',
        name: 'NVIDIA Build',
        preset: 'nvidia',
        kind: 'openai-compatible',
        baseUrl: 'https://integrate.api.nvidia.com/v1',
        model: 'meta/llama-3.3-70b-instruct',
        apiKey: 'nv-key-1234567890',
        enabled: true,
        priority: 2,
        timeoutMs: 10_000,
    },
];
(0, node_test_1.describe)('FailoverRouter', () => {
    (0, node_test_1.it)('continues seamlessly on the next provider preserving canonical history when HTTP 429 occurs', async () => {
        let seenHistory = [];
        const events = [];
        const geminiAdapter = {
            async complete() {
                throw new types_1.LlmHttpError('Quota exceeded', 429, 'RESOURCE_EXHAUSTED');
            },
        };
        const openAiAdapter = {
            async complete(provider, request) {
                seenHistory = request.messages;
                if (provider.id === 'p-openrouter') {
                    return { text: 'Continuado pelo OpenRouter!', toolCalls: [] };
                }
                return { text: 'NVIDIA', toolCalls: [] };
            },
        };
        const router = new failover_router_1.FailoverRouter({
            getProviders: () => providers,
            adapters: { gemini: geminiAdapter, 'openai-compatible': openAiAdapter },
            now: () => 1_000_000,
        });
        router.on('failover', (e) => events.push(e));
        const history = [
            { role: 'system', content: 'Você é Mercury.' },
            { role: 'user', content: 'Execute ls e resuma.' },
            { role: 'assistant', content: '', toolCalls: [{ id: 'c1', name: 'run_terminal', args: { command: 'ls' } }] },
            { role: 'tool', toolCallId: 'c1', name: 'run_terminal', content: 'README.md\nsrc/' },
        ];
        const res = await router.completeWithFailover('task-1', { messages: history, tools: [] });
        strict_1.default.equal(res.provider.id, 'p-openrouter');
        strict_1.default.equal(res.response.text, 'Continuado pelo OpenRouter!');
        strict_1.default.equal(events.length, 1);
        strict_1.default.equal(events[0].fromProviderId, 'p-gemini');
        strict_1.default.equal(events[0].toProviderId, 'p-openrouter');
        strict_1.default.equal(seenHistory.length, 4);
        strict_1.default.equal(seenHistory[3].role, 'tool');
        // Public list masks API keys and shows cooldown on Gemini
        const pub = router.listPublicProviders();
        const gemPub = pub.find((p) => p.id === 'p-gemini');
        strict_1.default.equal(gemPub.hasApiKey, true);
        strict_1.default.ok(!('apiKey' in gemPub));
        strict_1.default.ok((gemPub.cooldownUntil ?? 0) > 1_000_000);
    });
    (0, node_test_1.it)('cascades through all providers when first two fail', async () => {
        const router = new failover_router_1.FailoverRouter({
            getProviders: () => providers,
            adapters: {
                gemini: {
                    async complete() {
                        throw new types_1.LlmHttpError('Rate limit', 429);
                    },
                },
                'openai-compatible': {
                    async complete(provider) {
                        if (provider.id === 'p-openrouter') {
                            throw new types_1.LlmHttpError('Bad gateway', 502);
                        }
                        return { text: 'Assumido por NVIDIA Build', toolCalls: [] };
                    },
                },
            },
        });
        const res = await router.completeWithFailover('task-2', {
            messages: [{ role: 'user', content: 'oi' }],
            tools: [],
        });
        strict_1.default.equal(res.provider.id, 'p-nvidia');
        strict_1.default.equal(res.failovers.length, 2);
    });
});
