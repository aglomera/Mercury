import type { LlmProviderConfig } from '../../shared/protocol';

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, Record<string, unknown>>;
    required?: string[];
  };
  readOnly?: boolean;
  risk?: 'low' | 'medium' | 'high';
}

export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface ImageAttachment {
  mimeType: string;
  base64: string;
}

export type CanonicalMessage =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string; images?: ImageAttachment[] }
  | { role: 'assistant'; content: string; toolCalls?: ToolCall[] }
  | {
      role: 'tool';
      toolCallId: string;
      name: string;
      content: string;
      image?: ImageAttachment;
    };

export interface LlmCompletionRequest {
  messages: CanonicalMessage[];
  tools: ToolDefinition[];
  signal?: AbortSignal;
}

export interface LlmCompletionResponse {
  text: string;
  toolCalls: ToolCall[];
  finishReason?: string;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
  };
}

export interface LlmAdapter {
  complete(provider: LlmProviderConfig, request: LlmCompletionRequest): Promise<LlmCompletionResponse>;
}

export class LlmHttpError extends Error {
  readonly statusCode?: number;
  readonly body?: string;

  constructor(message: string, statusCode?: number, body?: string) {
    super(message);
    this.name = 'LlmHttpError';
    this.statusCode = statusCode;
    this.body = body;
  }
}
