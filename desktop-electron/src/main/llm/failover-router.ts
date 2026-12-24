import { EventEmitter } from 'node:events';
import type {
  FailoverEvent,
  LlmProviderConfig,
  LlmProviderKind,
  LlmProviderPublic,
} from '../../shared/protocol';
import { toPublicProvider } from '../config-store';
import { GeminiAdapter } from './adapters/gemini';
import { OpenAiCompatAdapter } from './adapters/openai-compat';
import { classifyLlmError } from './error-classifier';
import type { LlmAdapter, LlmCompletionRequest, LlmCompletionResponse } from './types';

interface ProviderRuntimeState {
  cooldownUntil?: number;
  lastError?: string;
}

export interface RoutedCompletionResult {
  provider: LlmProviderConfig;
  response: LlmCompletionResponse;
  failovers: FailoverEvent[];
}

export interface FailoverRouterOptions {
  getProviders: () => LlmProviderConfig[];
  adapters?: Partial<Record<LlmProviderKind, LlmAdapter>>;
  now?: () => number;
}

function isLocalEndpoint(baseUrl: string): boolean {
  return /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])/i.test(baseUrl.trim());
}

export class FailoverRouter extends EventEmitter {
  private readonly getProviders: () => LlmProviderConfig[];
  private readonly adapters: Record<LlmProviderKind, LlmAdapter>;
  private readonly runtime = new Map<string, ProviderRuntimeState>();
  private readonly now: () => number;

  constructor(options: FailoverRouterOptions) {
    super();
    this.getProviders = options.getProviders;
    this.adapters = {
      gemini: options.adapters?.gemini ?? new GeminiAdapter(),
      'openai-compatible': options.adapters?.['openai-compatible'] ?? new OpenAiCompatAdapter(),
    };
    this.now = options.now ?? (() => Date.now());
  }

  listPublicProviders(): LlmProviderPublic[] {
    const now = this.now();
    return this.getProviders().map((provider) => {
      const state = this.runtime.get(provider.id);
      const activeCooldown = state?.cooldownUntil && state.cooldownUntil > now ? state.cooldownUntil : undefined;
      return toPublicProvider(provider, {
        cooldownUntil: activeCooldown,
        lastError: state?.lastError,
      });
    });
  }

  clearCooldown(providerId?: string): void {
    if (providerId) {
      this.runtime.delete(providerId);
    } else {
      this.runtime.clear();
    }
  }

  async completeWithFailover(
    taskId: string,
    request: LlmCompletionRequest,
    preferredProviderId?: string,
  ): Promise<RoutedCompletionResult> {
    const allEnabled = this.getProviders().filter((p) => {
      if (!p.enabled) return false;
      // Local endpoints (Ollama / LM Studio) may not require an API key
      return p.apiKey.trim().length > 0 || isLocalEndpoint(p.baseUrl);
    });

    if (allEnabled.length === 0) {
      throw new Error(
        'Nenhum provedor de LLM está habilitado com chave de API configurada. Adicione uma chave em "LLMs".',
      );
    }

    const now = this.now();
    const ready: LlmProviderConfig[] = [];
    const cooling: LlmProviderConfig[] = [];

    for (const provider of allEnabled) {
      const cooldownUntil = this.runtime.get(provider.id)?.cooldownUntil ?? 0;
      if (cooldownUntil > now) {
        cooling.push(provider);
      } else {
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

    const failovers: FailoverEvent[] = [];
    const errors: string[] = [];

    for (let i = 0; i < candidates.length; i += 1) {
      const provider = candidates[i];
      const adapter = this.adapters[provider.kind];

      try {
        const response = await adapter.complete(provider, request);
        this.runtime.set(provider.id, { cooldownUntil: undefined, lastError: undefined });
        return { provider, response, failovers };
      } catch (err) {
        const classified = classifyLlmError(err);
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
          const event: FailoverEvent = {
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

  async testProvider(id: string): Promise<{ ok: boolean; latencyMs: number; reply?: string; error?: string }> {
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
    } catch (err) {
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
