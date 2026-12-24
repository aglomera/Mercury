import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { ConfigStore, maskSecret } from '../src/main/config-store';

describe('ConfigStore', () => {
  it('initializes with Gemini, OpenRouter, and NVIDIA Build presets and a secure token', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mercury-cfg-'));
    const filePath = path.join(dir, 'config.json');
    try {
      const store = new ConfigStore(filePath);
      const cfg = store.get();
      assert.ok(cfg.pairingToken.length >= 32);
      const presets = cfg.llmProviders.map((p) => p.preset);
      assert.deepEqual(presets, ['gemini', 'openrouter', 'nvidia']);

      const mode = fs.statSync(filePath).mode & 0o777;
      assert.equal(mode, 0o600);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('preserves stored API key when updating with empty apiKey and supports reordering', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mercury-cfg-'));
    const filePath = path.join(dir, 'config.json');
    try {
      const store = new ConfigStore(filePath);
      store.upsertProvider({
        id: 'preset-openrouter',
        name: 'OpenRouter Custom',
        kind: 'openai-compatible',
        baseUrl: 'https://openrouter.ai/api/v1',
        model: 'anthropic/claude-sonnet-4',
        apiKey: 'sk-or-v1-secret-9999',
      });

      // Edit model without re-sending key
      const updated = store.upsertProvider({
        id: 'preset-openrouter',
        name: 'OpenRouter Custom',
        kind: 'openai-compatible',
        baseUrl: 'https://openrouter.ai/api/v1',
        model: 'deepseek/deepseek-chat-v3-0324:free',
      });
      assert.equal(updated.apiKey, 'sk-or-v1-secret-9999');
      assert.equal(updated.model, 'deepseek/deepseek-chat-v3-0324:free');
      assert.equal(maskSecret(updated.apiKey), 'sk-o••••9999');

      const reordered = store.reorderProviders(['preset-nvidia', 'preset-openrouter', 'preset-gemini']);
      assert.deepEqual(reordered.map((p) => p.id), ['preset-nvidia', 'preset-openrouter', 'preset-gemini']);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
