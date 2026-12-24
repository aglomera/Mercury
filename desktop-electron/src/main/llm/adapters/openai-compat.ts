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

function resolveChatUrl(baseUrl: string): string {
  const clean = baseUrl.trim().replace(/\/+$/, '');
  if (clean.endsWith('/chat/completions')) {
    return clean;
  }
  return `${clean}/chat/completions`;
}

function buildMessages(messages: CanonicalMessage[]): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  const pendingImages: Array<{ label: string; mimeType: string; base64: string }> = [];

  const flushPendingImages = () => {
    if (pendingImages.length === 0) return;
    const contentParts: Array<Record<string, unknown>> = [];
    for (const img of pendingImages.splice(0, pendingImages.length)) {
      contentParts.push({ type: 'text', text: img.label });
      contentParts.push({
        type: 'image_url',
        image_url: { url: `data:${img.mimeType};base64,${img.base64}` },
      });
    }
    out.push({ role: 'user', content: contentParts });
  };

  for (const msg of messages) {
    if (msg.role === 'tool') {
      out.push({
        role: 'tool',
        tool_call_id: msg.toolCallId,
        content: msg.content,
      });
      if (msg.image) {
        pendingImages.push({
          label: `Captura de tela retornada pela ferramenta "${msg.name}":`,
          mimeType: msg.image.mimeType,
          base64: msg.image.base64,
        });
      }
      continue;
    }

    flushPendingImages();

    if (msg.role === 'system') {
      out.push({ role: 'system', content: msg.content });
    } else if (msg.role === 'user') {
      if (msg.images && msg.images.length > 0) {
        const parts: Array<Record<string, unknown>> = [{ type: 'text', text: msg.content }];
        for (const img of msg.images) {
          parts.push({
            type: 'image_url',
            image_url: { url: `data:${img.mimeType};base64,${img.base64}` },
          });
        }
        out.push({ role: 'user', content: parts });
      } else {
        out.push({ role: 'user', content: msg.content });
      }
    } else if (msg.role === 'assistant') {
      const entry: Record<string, unknown> = {
        role: 'assistant',
        content: msg.content || (msg.toolCalls?.length ? null : ''),
      };
      if (msg.toolCalls && msg.toolCalls.length > 0) {
        entry.tool_calls = msg.toolCalls.map((tc) => ({
          id: tc.id,
          type: 'function',
          function: {
            name: tc.name,
            arguments: JSON.stringify(tc.args ?? {}),
          },
        }));
      }
      out.push(entry);
    }
  }

  flushPendingImages();
  return out;
}

function safeParseArgs(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw !== 'string' || !raw.trim()) {
    return {};
  }
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return { raw };
  }
}

export class OpenAiCompatAdapter implements LlmAdapter {
  private readonly fetchFn: typeof fetch;

  constructor(fetchFn: typeof fetch = fetch) {
    this.fetchFn = fetchFn;
  }

  async complete(provider: LlmProviderConfig, request: LlmCompletionRequest): Promise<LlmCompletionResponse> {
    const url = resolveChatUrl(provider.baseUrl);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(provider.headers ?? {}),
    };
    if (provider.apiKey.trim()) {
      headers.Authorization = `Bearer ${provider.apiKey.trim()}`;
    }

    const body: Record<string, unknown> = {
      model: provider.model,
      messages: buildMessages(request.messages),
      temperature: provider.temperature ?? 0.2,
    };
    if (provider.maxTokens) {
      body.max_tokens = provider.maxTokens;
    }
    if (request.tools.length > 0) {
      body.tools = request.tools.map((tool) => ({
        type: 'function',
        function: {
          name: tool.name,
          description: tool.description,
          parameters: tool.parameters,
        },
      }));
      body.tool_choice = 'auto';
    }

    const timeoutController = new AbortController();
    const timeoutId = setTimeout(() => timeoutController.abort(), provider.timeoutMs || 60_000);
    const onExternalAbort = () => timeoutController.abort();
    request.signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const response = await this.fetchFn(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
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
        choices?: Array<{
          finish_reason?: string;
          message?: {
            content?: string | Array<{ type?: string; text?: string }>;
            tool_calls?: Array<{
              id?: string;
              function?: { name?: string; arguments?: string };
            }>;
          };
        }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };

      const choice = data.choices?.[0];
      if (!choice?.message) {
        throw new LlmHttpError(`Resposta vazia de ${provider.name}`, response.status, rawText);
      }

      const rawContent = choice.message.content;
      const text = Array.isArray(rawContent)
        ? rawContent.map((part) => part.text ?? '').join('\n').trim()
        : (rawContent ?? '').trim();

      const toolCalls: ToolCall[] = (choice.message.tool_calls ?? [])
        .filter((tc) => Boolean(tc.function?.name))
        .map((tc) => ({
          id: tc.id || `call_${crypto.randomUUID().slice(0, 12)}`,
          name: tc.function!.name!,
          args: safeParseArgs(tc.function?.arguments),
        }));

      return {
        text,
        toolCalls,
        finishReason: choice.finish_reason,
        usage: data.usage
          ? {
              inputTokens: data.usage.prompt_tokens,
              outputTokens: data.usage.completion_tokens,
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
