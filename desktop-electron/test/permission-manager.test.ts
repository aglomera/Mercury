import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PermissionManager } from '../src/main/permissions/permission-manager';
import type { PermissionRequest } from '../src/shared/protocol';

describe('PermissionManager', () => {
  it('immediately allows actions in full_autonomy mode', async () => {
    const pm = new PermissionManager();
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
    assert.equal(res.allowed, true);
    assert.equal(res.promotedToFullAutonomy, false);
  });

  it('pauses in always_ask and allows once when approved', async () => {
    const pm = new PermissionManager();
    let req!: PermissionRequest;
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
    assert.equal(req.toolName, 'open_app');
    assert.equal(res.allowed, true);
    assert.equal(res.promotedToFullAutonomy, false);
  });

  it('promotes task and resolves queued requests on allow_task', async () => {
    const pm = new PermissionManager();
    const seen: PermissionRequest[] = [];
    pm.on('requested', (r: PermissionRequest) => {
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
    assert.equal(r1.allowed, true);
    assert.equal(r1.promotedToFullAutonomy, true);
    assert.equal(r2.allowed, true);
    assert.equal(r2.promotedToFullAutonomy, true);
  });

  it('returns denial reason when rejected', async () => {
    const pm = new PermissionManager();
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
    assert.equal(res.allowed, false);
    assert.equal(res.reason, 'Não apague esse arquivo');
  });
});
