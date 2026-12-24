import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { WebSocket, type RawData } from 'ws';
import { createMercuryRuntime } from '../src/main/host-runtime';

function sendRpc(ws: WebSocket, id: string, type: string, payload: Record<string, unknown> = {}): Promise<{
  ok: boolean;
  data?: Record<string, unknown>;
  error?: string;
}> {
  return new Promise((resolve, reject) => {
    const onMessage = (raw: RawData) => {
      const msg = JSON.parse(raw.toString('utf8')) as {
        type: string;
        replyTo?: string;
        ok: boolean;
        data?: Record<string, unknown>;
        error?: string;
      };
      if (msg.type === 'response' && msg.replyTo === id) {
        ws.off('message', onMessage);
        resolve(msg);
      }
    };
    ws.on('message', onMessage);
    ws.once('error', reject);
    ws.send(JSON.stringify({ id, type, payload }));
  });
}

describe('MercuryRemoteServer', () => {
  it('authenticates clients, blocks invalid tokens, runs RPCs, and masks LLM secrets', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mercury-srv-'));
    const rt = createMercuryRuntime({ configPath: path.join(dir, 'config.json') });
    rt.configStore.updateGeneral({ bindHost: '127.0.0.1', port: 0 });
    rt.configStore.upsertProvider({
      id: 'preset-gemini',
      name: 'Google Gemini',
      kind: 'gemini',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      model: 'gemini-2.5-flash',
      apiKey: 'AIzaSyTESTSECRET123456',
    });

    const { port } = await rt.server.start();
    const token = rt.configStore.get().pairingToken;

    try {
      // Public health endpoint works
      const health = await fetch(`http://127.0.0.1:${port}/api/health`).then((r) => r.json() as Promise<{ ok: boolean }>);
      assert.equal(health.ok, true);

      // Invalid token rejected on WS auth
      const badWs = new WebSocket(`ws://127.0.0.1:${port}/ws`);
      await new Promise<void>((resolve) => badWs.once('open', () => resolve()));
      const badRes = await sendRpc(badWs, 'a1', 'auth', { token: 'wrong-token' });
      assert.equal(badRes.ok, false);
      badWs.close();

      // Valid token succeeds
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
      await new Promise<void>((resolve) => ws.once('open', () => resolve()));
      const authRes = await sendRpc(ws, '1', 'auth', { token, clientName: 'Test Android', platform: 'android' });
      assert.equal(authRes.ok, true);

      const pingRes = await sendRpc(ws, '2', 'ping');
      assert.equal(pingRes.ok, true);
      assert.equal(pingRes.data?.pong, true);

      const execRes = await sendRpc(ws, '3', 'terminal.exec', { command: 'echo mercury-ok' });
      assert.equal(execRes.ok, true);
      assert.match(String(execRes.data?.stdout), /mercury-ok/);

      const llmRes = await sendRpc(ws, '4', 'llm.list');
      assert.equal(llmRes.ok, true);
      const serialized = JSON.stringify(llmRes.data);
      assert.ok(!serialized.includes('AIzaSyTESTSECRET123456'), 'Raw API key must never be sent over WebSocket');

      ws.close();
    } finally {
      await rt.shutdown();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
