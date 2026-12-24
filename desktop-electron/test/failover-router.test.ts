import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FailoverRouter } from '../src/main/llm/failover-router';
import { LlmHttpError, type CanonicalMessage, type LlmAdapter } from '../src/main/llm/types';
import type { FailoverEvent, LlmProviderConfig } from '../src/shared/protocol';

const providers: LlmProviderConfig[] = [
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

describe('FailoverRouter', () => {
  it('continues seamlessly on the next provider preserving canonical history when HTTP 429 occurs', async () => {
    let seenHistory: CanonicalMessage[] = [];
    const events: FailoverEvent[] = [];

    const geminiAdapter: LlmAdapter = {
      async complete() {
        throw new LlmHttpError('Quota exceeded', 429, 'RESOURCE_EXHAUSTED');
      },
    };
    const openAiAdapter: LlmAdapter = {
      async complete(provider, request) {
        seenHistory = request.messages;
        if (provider.id === 'p-openrouter') {
          return { text: 'Continuado pelo OpenRouter!', toolCalls: [] };
        }
        return { text: 'NVIDIA', toolCalls: [] };
      },
    };

    const router = new FailoverRouter({
      getProviders: () => providers,
      adapters: { gemini: geminiAdapter, 'openai-compatible': openAiAdapter },
      now: () => 1_000_000,
    });
    router.on('failover', (e) => events.push(e));

    const history: CanonicalMessage[] = [
      { role: 'system', content: 'Você é Mercury.' },
      { role: 'user', content: 'Execute ls e resuma.' },
      { role: 'assistant', content: '', toolCalls: [{ id: 'c1', name: 'run_terminal', args: { command: 'ls' } }] },
      { role: 'tool', toolCallId: 'c1', name: 'run_terminal', content: 'README.md\nsrc/' },
    ];

    const res = await router.completeWithFailover('task-1', { messages: history, tools: [] });
    assert.equal(res.provider.id, 'p-openrouter');
    assert.equal(res.response.text, 'Continuado pelo OpenRouter!');
    assert.equal(events.length, 1);
    assert.equal(events[0].fromProviderId, 'p-gemini');
    assert.equal(events[0].toProviderId, 'p-openrouter');
    assert.equal(seenHistory.length, 4);
    assert.equal(seenHistory[3].role, 'tool');

    // Public list masks API keys and shows cooldown on Gemini
    const pub = router.listPublicProviders();
    const gemPub = pub.find((p) => p.id === 'p-gemini')!;
    assert.equal(gemPub.hasApiKey, true);
    assert.ok(!('apiKey' in gemPub));
    assert.ok((gemPub.cooldownUntil ?? 0) > 1_000_000);
  });

  it('cascades through all providers when first two fail', async () => {
    const router = new FailoverRouter({
      getProviders: () => providers,
      adapters: {
        gemini: {
          async complete() {
            throw new LlmHttpError('Rate limit', 429);
          },
        },
        'openai-compatible': {
          async complete(provider) {
            if (provider.id === 'p-openrouter') {
              throw new LlmHttpError('Bad gateway', 502);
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
    assert.equal(res.provider.id, 'p-nvidia');
    assert.equal(res.failovers.length, 2);
  });
});
