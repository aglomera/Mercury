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
const config_store_1 = require("../src/main/config-store");
(0, node_test_1.describe)('ConfigStore', () => {
    (0, node_test_1.it)('initializes with Gemini, OpenRouter, and NVIDIA Build presets and a secure token', () => {
        const dir = node_fs_1.default.mkdtempSync(node_path_1.default.join(node_os_1.default.tmpdir(), 'mercury-cfg-'));
        const filePath = node_path_1.default.join(dir, 'config.json');
        try {
            const store = new config_store_1.ConfigStore(filePath);
            const cfg = store.get();
            strict_1.default.ok(cfg.pairingToken.length >= 32);
            const presets = cfg.llmProviders.map((p) => p.preset);
            strict_1.default.deepEqual(presets, ['gemini', 'openrouter', 'nvidia']);
            const mode = node_fs_1.default.statSync(filePath).mode & 0o777;
            strict_1.default.equal(mode, 0o600);
        }
        finally {
            node_fs_1.default.rmSync(dir, { recursive: true, force: true });
        }
    });
    (0, node_test_1.it)('preserves stored API key when updating with empty apiKey and supports reordering', () => {
        const dir = node_fs_1.default.mkdtempSync(node_path_1.default.join(node_os_1.default.tmpdir(), 'mercury-cfg-'));
        const filePath = node_path_1.default.join(dir, 'config.json');
        try {
            const store = new config_store_1.ConfigStore(filePath);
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
            strict_1.default.equal(updated.apiKey, 'sk-or-v1-secret-9999');
            strict_1.default.equal(updated.model, 'deepseek/deepseek-chat-v3-0324:free');
            strict_1.default.equal((0, config_store_1.maskSecret)(updated.apiKey), 'sk-o••••9999');
            const reordered = store.reorderProviders(['preset-nvidia', 'preset-openrouter', 'preset-gemini']);
            strict_1.default.deepEqual(reordered.map((p) => p.id), ['preset-nvidia', 'preset-openrouter', 'preset-gemini']);
        }
        finally {
            node_fs_1.default.rmSync(dir, { recursive: true, force: true });
        }
    });
});
