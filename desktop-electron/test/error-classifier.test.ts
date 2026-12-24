import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { classifyLlmError } from '../src/main/llm/error-classifier';
import { LlmHttpError } from '../src/main/llm/types';

describe('classifyLlmError', () => {
  it('fails over on HTTP 429 rate limit', () => {
    const result = classifyLlmError(new LlmHttpError('Too Many Requests', 429));
    assert.equal(result.shouldFailover, true);
    assert.equal(result.statusCode, 429);
    assert.ok(result.cooldownMs > 0);
  });

  it('fails over on HTTP 402 quota/credits exhausted', () => {
    const result = classifyLlmError(new LlmHttpError('Payment required', 402));
    assert.equal(result.shouldFailover, true);
    assert.equal(result.statusCode, 402);
  });

  it('fails over on RESOURCE_EXHAUSTED body', () => {
    const result = classifyLlmError(
      new LlmHttpError('API error', 400, '{"error":{"status":"RESOURCE_EXHAUSTED"}}'),
    );
    assert.equal(result.shouldFailover, true);
  });

  it('fails over on context length overflow', () => {
    const result = classifyLlmError(new Error('maximum context length exceeded'));
    assert.equal(result.shouldFailover, true);
  });

  it('fails over on 503 server error', () => {
    const result = classifyLlmError(new LlmHttpError('Unavailable', 503));
    assert.equal(result.shouldFailover, true);
    assert.equal(result.statusCode, 503);
  });

  it('does not fail over when aborted by user', () => {
    const result = classifyLlmError(new DOMException('Aborted', 'AbortError'));
    assert.equal(result.shouldFailover, false);
  });
});
