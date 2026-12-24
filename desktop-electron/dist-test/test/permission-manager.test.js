"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = require("node:test");
const permission_manager_1 = require("../src/main/permissions/permission-manager");
(0, node_test_1.describe)('PermissionManager', () => {
    (0, node_test_1.it)('immediately allows actions in full_autonomy mode', async () => {
        const pm = new permission_manager_1.PermissionManager();
        const res = await pm.check({
            taskId: 't1',
            toolName: 'run_terminal',
            summary: 'ls',
            args: { command: 'ls' },
            risk: 'high',
            taskMode: 'full_autonomy',
            askForReadOnlyTools: false,
            timeoutMs: 10_000,
        });
        strict_1.default.equal(res.allowed, true);
        strict_1.default.equal(res.promotedToFullAutonomy, false);
    });
    (0, node_test_1.it)('pauses in always_ask and allows once when approved', async () => {
        const pm = new permission_manager_1.PermissionManager();
        let req;
        pm.once('requested', (r) => {
            req = r;
            setImmediate(() => pm.respond(r.id, 'allow_once'));
        });
        const res = await pm.check({
            taskId: 't1',
            toolName: 'open_app',
            summary: 'Abrir firefox',
            args: { command: 'firefox' },
            risk: 'medium',
            taskMode: 'always_ask',
            askForReadOnlyTools: false,
            timeoutMs: 10_000,
        });
        strict_1.default.equal(req.toolName, 'open_app');
        strict_1.default.equal(res.allowed, true);
        strict_1.default.equal(res.promotedToFullAutonomy, false);
    });
    (0, node_test_1.it)('promotes task and resolves queued requests on allow_task', async () => {
        const pm = new permission_manager_1.PermissionManager();
        const seen = [];
        pm.on('requested', (r) => {
            seen.push(r);
            if (seen.length === 2) {
                pm.respond(seen[0].id, 'allow_task');
            }
        });
        const p1 = pm.check({
            taskId: 't-batch',
            toolName: 'mouse_click',
            summary: 'Clique 1',
            args: {},
            risk: 'medium',
            taskMode: 'always_ask',
            askForReadOnlyTools: false,
            timeoutMs: 10_000,
        });
        const p2 = pm.check({
            taskId: 't-batch',
            toolName: 'keyboard_type',
            summary: 'Digitar',
            args: { text: 'abc' },
            risk: 'medium',
            taskMode: 'always_ask',
            askForReadOnlyTools: false,
            timeoutMs: 10_000,
        });
        const [r1, r2] = await Promise.all([p1, p2]);
        strict_1.default.equal(r1.allowed, true);
        strict_1.default.equal(r1.promotedToFullAutonomy, true);
        strict_1.default.equal(r2.allowed, true);
        strict_1.default.equal(r2.promotedToFullAutonomy, true);
    });
    (0, node_test_1.it)('returns denial reason when rejected', async () => {
        const pm = new permission_manager_1.PermissionManager();
        pm.once('requested', (r) => {
            setImmediate(() => pm.respond(r.id, 'deny', 'Não apague esse arquivo'));
        });
        const res = await pm.check({
            taskId: 't-deny',
            toolName: 'run_terminal',
            summary: 'rm teste',
            args: { command: 'rm teste' },
            risk: 'high',
            taskMode: 'always_ask',
            askForReadOnlyTools: false,
            timeoutMs: 10_000,
        });
        strict_1.default.equal(res.allowed, false);
        strict_1.default.equal(res.reason, 'Não apague esse arquivo');
    });
});
