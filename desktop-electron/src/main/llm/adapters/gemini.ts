import crypto from 'node:crypto';
import type { LlmProviderConfig } from '../../../shared/protocol';
import {
  LlmHttpError,
  type CanonicalMessage,
  type LlmAdapter,
  type LlmCompletionRequest,
  type LlmCompletionResponse,
  type ToolCall,
} from '../types';

function resolveGeminiUrl(baseUrl: string, model: string): string {
  const clean = baseUrl.trim().replace(/\/+$/, '');
  const encodedModel = encodeURIComponent(model.trim().replace(/^models\//, ''));
  return `${clean}/models/${encodedModel}:generateContent`;
}

function buildGeminiPayload(request: LlmCompletionRequest, provider: LlmProviderConfig): Record<string, unknown> {
  const systemParts: Array<{ text: string }> = [];
  const contents: Array<{ role: 'user' | 'model'; parts: Array<Record<string, unknown>> }> = [];

  const pushTurn = (role: 'user' | 'model', parts: Array<Record<string, unknown>>) => {
    if (parts.length === 0) return;
    const last = contents[contents.length - 1];
    if (last && last.role === role) {
      last.parts.push(...parts);
    } else {
      contents.push({ role, parts });
    }
  };

  for (const msg of request.messages) {
    if (msg.role === 'system') {
      if (msg.content.trim()) {
        systemParts.push({ text: msg.content });
      }
    } else if (msg.role === 'user') {
      const parts: Array<Record<string, unknown>> = [{ text: msg.content }];
      if (msg.images) {
        for (const img of msg.images) {
          parts.push({
            inlineData: {
              mimeType: img.mimeType,
              data: img.base64,
            },
          });
        }
      }
      pushTurn('user', parts);
    } else if (msg.role === 'assistant') {
      const parts: Array<Record<string, unknown>> = [];
      if (msg.content.trim()) {
        parts.push({ text: msg.content });
      }
      if (msg.toolCalls) {
        for (const tc of msg.toolCalls) {
          parts.push({
            functionCall: {
              name: tc.name,
              args: tc.args ?? {},
            },
          });
        }
      }
      pushTurn('model', parts);
    } else if (msg.role === 'tool') {
      const parts: Array<Record<string, unknown>> = [
        {
          functionResponse: {
            name: msg.name,
            response: { result: msg.content },
          },
        },
      ];
      if (msg.image) {
        parts.push({
          inlineData: {
            mimeType: msg.image.mimeType,
            data: msg.image.base64,
          },
        });
      }
      pushTurn('user', parts);
    }
  }

  const payload: Record<string, unknown> = {
    contents,
    generationConfig: {
      temperature: provider.temperature ?? 0.2,
      ...(provider.maxTokens ? { maxOutputTokens: provider.maxTokens } : {}),
    },
  };

  if (systemParts.length > 0) {
    payload.systemInstruction = { parts: systemParts };
  }

  if (request.tools.length > 0) {
    payload.tools = [
      {
        functionDeclarations: request.tools.map((tool) => ({
          name: tool.name,
          description: tool.description,
          parameters: tool.parameters,
        })),
      },
    ];
  }

  return payload;
}

export class GeminiAdapter implements LlmAdapter {
  private readonly fetchFn: typeof fetch;

  constructor(fetchFn: typeof fetch = fetch) {
    this.fetchFn = fetchFn;
  }

  async complete(provider: LlmProviderConfig, request: LlmCompletionRequest): Promise<LlmCompletionResponse> {
    if (!provider.apiKey.trim()) {
      throw new LlmHttpError(`Chave da API ausente para ${provider.name}.`, 401);
    }

    const url = resolveGeminiUrl(provider.baseUrl, provider.model);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-goog-api-key': provider.apiKey.trim(),
      ...(provider.headers ?? {}),
    };

    const timeoutController = new AbortController();
    const timeoutId = setTimeout(() => timeoutController.abort(), provider.timeoutMs || 60_000);
    const onExternalAbort = () => timeoutController.abort();
    request.signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const response = await this.fetchFn(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(buildGeminiPayload(request, provider)),
        signal: timeoutController.signal,
      });

      const rawText = await response.text();
      if (!response.ok) {
        throw new LlmHttpError(
          `HTTP ${response.status} de ${provider.name}: ${rawText.slice(0, 300)}`,
          response.status,
          rawText,
        );
      }

      const data = JSON.parse(rawText) as {
        candidates?: Array<{
          finishReason?: string;
          content?: {
            parts?: Array<{
              text?: string;
              functionCall?: { name?: string; args?: Record<string, unknown> };
            }>;
          };
        }>;
        usageMetadata?: {
          promptTokenCount?: number;
          candidatesTokenCount?: number;
        };
      };

      const candidate = data.candidates?.[0];
      const parts = candidate?.content?.parts ?? [];
      const textParts: string[] = [];
      const toolCalls: ToolCall[] = [];

      for (const part of parts) {
        if (typeof part.text === 'string' && part.text.trim()) {
          textParts.push(part.text);
        }
        if (part.functionCall?.name) {
          toolCalls.push({
            id: `gem_${crypto.randomUUID().slice(0, 12)}`,
            name: part.functionCall.name,
            args:
              part.functionCall.args && typeof part.functionCall.args === 'object'
                ? part.functionCall.args
                : {},
          });
        }
      }

      return {
        text: textParts.join('\n').trim(),
        toolCalls,
        finishReason: candidate?.finishReason,
        usage: data.usageMetadata
          ? {
              inputTokens: data.usageMetadata.promptTokenCount,
              outputTokens: data.usageMetadata.candidatesTokenCount,
            }
          : undefined,
      };
    } catch (err) {
      if (request.signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new LlmHttpError(`Timeout após ${provider.timeoutMs}ms em ${provider.name}`);
      }
      throw err;
    } finally {
      clearTimeout(timeoutId);
      request.signal?.removeEventListener('abort', onExternalAbort);
    }
  }
}
