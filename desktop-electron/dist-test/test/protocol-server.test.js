"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = __importDefault(require("node:fs"));
const node_os_1 = __importDefault(require("node:os"));
const node_path_1 = __importDefault(require("node:path"));
const node_test_1 = require("node:test");
const ws_1 = require("ws");
const host_runtime_1 = require("../src/main/host-runtime");
function sendRpc(ws, id, type, payload = {}) {
    return new Promise((resolve, reject) => {
        const onMessage = (raw) => {
            const msg = JSON.parse(raw.toString('utf8'));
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
(0, node_test_1.describe)('MercuryRemoteServer', () => {
    (0, node_test_1.it)('authenticates clients, blocks invalid tokens, runs RPCs, and masks LLM secrets', async () => {
        const dir = node_fs_1.default.mkdtempSync(node_path_1.default.join(node_os_1.default.tmpdir(), 'mercury-srv-'));
        const rt = (0, host_runtime_1.createMercuryRuntime)({ configPath: node_path_1.default.join(dir, 'config.json') });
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
            const health = await fetch(`http://127.0.0.1:${port}/api/health`).then((r) => r.json());
            strict_1.default.equal(health.ok, true);
            // Invalid token rejected on WS auth
            const badWs = new ws_1.WebSocket(`ws://127.0.0.1:${port}/ws`);
            await new Promise((resolve) => badWs.once('open', () => resolve()));
            const badRes = await sendRpc(badWs, 'a1', 'auth', { token: 'wrong-token' });
            strict_1.default.equal(badRes.ok, false);
            badWs.close();
            // Valid token succeeds
            const ws = new ws_1.WebSocket(`ws://127.0.0.1:${port}/ws`);
            await new Promise((resolve) => ws.once('open', () => resolve()));
            const authRes = await sendRpc(ws, '1', 'auth', { token, clientName: 'Test Android', platform: 'android' });
            strict_1.default.equal(authRes.ok, true);
            const pingRes = await sendRpc(ws, '2', 'ping');
            strict_1.default.equal(pingRes.ok, true);
            strict_1.default.equal(pingRes.data?.pong, true);
            const execRes = await sendRpc(ws, '3', 'terminal.exec', { command: 'echo mercury-ok' });
            strict_1.default.equal(execRes.ok, true);
            strict_1.default.match(String(execRes.data?.stdout), /mercury-ok/);
            const llmRes = await sendRpc(ws, '4', 'llm.list');
            strict_1.default.equal(llmRes.ok, true);
            const serialized = JSON.stringify(llmRes.data);
            strict_1.default.ok(!serialized.includes('AIzaSyTESTSECRET123456'), 'Raw API key must never be sent over WebSocket');
            ws.close();
        }
        finally {
            await rt.shutdown();
            node_fs_1.default.rmSync(dir, { recursive: true, force: true });
        }
    });
});
