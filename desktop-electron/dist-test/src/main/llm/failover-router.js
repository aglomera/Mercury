"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FailoverRouter = void 0;
const node_events_1 = require("node:events");
const config_store_1 = require("../config-store");
const gemini_1 = require("./adapters/gemini");
const openai_compat_1 = require("./adapters/openai-compat");
const error_classifier_1 = require("./error-classifier");
function isLocalEndpoint(baseUrl) {
    return /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])/i.test(baseUrl.trim());
}
class FailoverRouter extends node_events_1.EventEmitter {
    getProviders;
    adapters;
    runtime = new Map();
    now;
    constructor(options) {
        super();
        this.getProviders = options.getProviders;
        this.adapters = {
            gemini: options.adapters?.gemini ?? new gemini_1.GeminiAdapter(),
            'openai-compatible': options.adapters?.['openai-compatible'] ?? new openai_compat_1.OpenAiCompatAdapter(),
        };
        this.now = options.now ?? (() => Date.now());
    }
    listPublicProviders() {
        const now = this.now();
        return this.getProviders().map((provider) => {
            const state = this.runtime.get(provider.id);
            const activeCooldown = state?.cooldownUntil && state.cooldownUntil > now ? state.cooldownUntil : undefined;
            return (0, config_store_1.toPublicProvider)(provider, {
                cooldownUntil: activeCooldown,
                lastError: state?.lastError,
            });
        });
    }
    clearCooldown(providerId) {
        if (providerId) {
            this.runtime.delete(providerId);
        }
        else {
            this.runtime.clear();
        }
    }
    async completeWithFailover(taskId, request, preferredProviderId) {
        const allEnabled = this.getProviders().filter((p) => {
            if (!p.enabled)
                return false;
            // Local endpoints (Ollama / LM Studio) may not require an API key
            return p.apiKey.trim().length > 0 || isLocalEndpoint(p.baseUrl);
        });
        if (allEnabled.length === 0) {
            throw new Error('Nenhum provedor de LLM está habilitado com chave de API configurada. Adicione uma chave em "LLMs".');
        }
        const now = this.now();
        const ready = [];
        const cooling = [];
        for (const provider of allEnabled) {
            const cooldownUntil = this.runtime.get(provider.id)?.cooldownUntil ?? 0;
            if (cooldownUntil > now) {
                cooling.push(provider);
            }
            else {
                ready.push(provider);
            }
        }
        // Prefer continuing with the provider currently running the task if it is ready,
        // otherwise walk the user's priority order, and finally retry cooling providers as a last resort.
        const candidates = [...ready, ...cooling];
        if (preferredProviderId) {
            const idx = candidates.findIndex((p) => p.id === preferredProviderId && (this.runtime.get(p.id)?.cooldownUntil ?? 0) <= now);
            if (idx > 0) {
                const [preferred] = candidates.splice(idx, 1);
                candidates.unshift(preferred);
            }
        }
        const failovers = [];
        const errors = [];
        for (let i = 0; i < candidates.length; i += 1) {
            const provider = candidates[i];
            const adapter = this.adapters[provider.kind];
            try {
                const response = await adapter.complete(provider, request);
                this.runtime.set(provider.id, { cooldownUntil: undefined, lastError: undefined });
                return { provider, response, failovers };
            }
            catch (err) {
                const classified = (0, error_classifier_1.classifyLlmError)(err);
                if (!classified.shouldFailover) {
                    throw err;
                }
                const cooldownUntil = this.now() + classified.cooldownMs;
                this.runtime.set(provider.id, {
                    cooldownUntil,
                    lastError: classified.reason,
                });
                errors.push(`${provider.name} (${provider.model}): ${classified.reason}`);
                const nextProvider = candidates[i + 1];
                if (nextProvider) {
                    const event = {
                        taskId,
                        fromProviderId: provider.id,
                        fromName: provider.name,
                        fromModel: provider.model,
                        toProviderId: nextProvider.id,
                        toName: nextProvider.name,
                        toModel: nextProvider.model,
                        reason: classified.reason,
                        statusCode: classified.statusCode,
                        timestamp: new Date(this.now()).toISOString(),
                    };
                    failovers.push(event);
                    this.emit('failover', event);
                }
            }
        }
        throw new Error(`Todos os provedores de LLM falharam:\n${errors.map((e) => `- ${e}`).join('\n')}`);
    }
    async testProvider(id) {
        const provider = this.getProviders().find((p) => p.id === id);
        if (!provider) {
            return { ok: false, latencyMs: 0, error: 'Provedor não encontrado.' };
        }
        const adapter = this.adapters[provider.kind];
        const start = this.now();
        try {
            const response = await adapter.complete(provider, {
                messages: [
                    { role: 'system', content: 'Responda apenas com: OK' },
                    { role: 'user', content: 'Teste de conectividade Mercury.' },
                ],
                tools: [],
            });
            this.runtime.set(provider.id, { cooldownUntil: undefined, lastError: undefined });
            return {
                ok: true,
                latencyMs: this.now() - start,
                reply: response.text || 'OK',
            };
        }
        catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            this.runtime.set(provider.id, { lastError: msg });
            return {
                ok: false,
                latencyMs: this.now() - start,
                error: msg,
            };
        }
    }
}
exports.FailoverRouter = FailoverRouter;
