import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import type { AutonomyMode, PermissionDecision, PermissionRequest } from '../../shared/protocol';

interface PendingEntry {
  request: PermissionRequest;
  resolve: (result: { allowed: boolean; promotedToFullAutonomy: boolean; reason?: string }) => void;
  timer: NodeJS.Timeout;
}

export interface RequestPermissionInput {
  taskId: string;
  toolName: string;
  summary: string;
  args: Record<string, unknown>;
  risk: PermissionRequest['risk'];
  readOnly?: boolean;
  taskMode: AutonomyMode;
  askForReadOnlyTools: boolean;
  timeoutMs: number;
  signal?: AbortSignal;
}

export class PermissionManager extends EventEmitter {
  private readonly pending = new Map<string, PendingEntry>();

  listPending(): PermissionRequest[] {
    return Array.from(this.pending.values()).map((entry) => entry.request);
  }

  async check(input: RequestPermissionInput): Promise<{
    allowed: boolean;
    promotedToFullAutonomy: boolean;
    reason?: string;
  }> {
    if (input.signal?.aborted) {
      return { allowed: false, promotedToFullAutonomy: false, reason: 'Tarefa cancelada.' };
    }

    if (input.taskMode === 'full_autonomy') {
      return { allowed: true, promotedToFullAutonomy: false };
    }

    if (input.readOnly && !input.askForReadOnlyTools) {
      return { allowed: true, promotedToFullAutonomy: false };
    }

    const request: PermissionRequest = {
      id: `perm-${crypto.randomUUID().slice(0, 8)}`,
      taskId: input.taskId,
      toolName: input.toolName,
      summary: input.summary,
      args: input.args,
      risk: input.risk,
      createdAt: new Date().toISOString(),
    };

    return new Promise((resolve) => {
      const cleanup = () => {
        const entry = this.pending.get(request.id);
        if (entry) {
          clearTimeout(entry.timer);
          this.pending.delete(request.id);
        }
        input.signal?.removeEventListener('abort', onAbort);
      };

      const onAbort = () => {
        cleanup();
        this.emit('resolved', {
          requestId: request.id,
          decision: 'deny' as PermissionDecision,
          reason: 'Tarefa interrompida pelo usuário.',
          resolvedAt: new Date().toISOString(),
        });
        resolve({ allowed: false, promotedToFullAutonomy: false, reason: 'Tarefa interrompida pelo usuário.' });
      };

      const timer = setTimeout(() => {
        cleanup();
        this.emit('resolved', {
          requestId: request.id,
          decision: 'deny' as PermissionDecision,
          reason: 'Tempo limite para aprovação expirado.',
          resolvedAt: new Date().toISOString(),
        });
        resolve({ allowed: false, promotedToFullAutonomy: false, reason: 'Tempo limite para aprovação expirado.' });
      }, Math.max(5_000, input.timeoutMs));

      input.signal?.addEventListener('abort', onAbort, { once: true });
      this.pending.set(request.id, { request, resolve, timer });
      this.emit('requested', request);
    });
  }

  respond(requestId: string, decision: PermissionDecision, reason?: string): boolean {
    const entry = this.pending.get(requestId);
    if (!entry) return false;

    clearTimeout(entry.timer);
    this.pending.delete(requestId);

    const taskId = entry.request.taskId;
    const resolvedAt = new Date().toISOString();
    this.emit('resolved', { requestId, decision, reason, resolvedAt });

    if (decision === 'allow_once') {
      entry.resolve({ allowed: true, promotedToFullAutonomy: false });
      return true;
    }

    if (decision === 'allow_task') {
      entry.resolve({ allowed: true, promotedToFullAutonomy: true });
      // Auto-approve any other queued requests belonging to this exact task
      for (const [otherId, otherEntry] of Array.from(this.pending.entries())) {
        if (otherEntry.request.taskId === taskId) {
          clearTimeout(otherEntry.timer);
          this.pending.delete(otherId);
          this.emit('resolved', {
            requestId: otherId,
            decision: 'allow_task',
            reason: 'Liberado automaticamente pela autonomia total da tarefa.',
            resolvedAt,
          });
          otherEntry.resolve({ allowed: true, promotedToFullAutonomy: true });
        }
      }
      return true;
    }

    entry.resolve({
      allowed: false,
      promotedToFullAutonomy: false,
      reason: reason?.trim() || 'Ação negada pelo usuário.',
    });
    return true;
  }

  approveAllForTask(taskId: string): void {
    const resolvedAt = new Date().toISOString();
    for (const [id, entry] of Array.from(this.pending.entries())) {
      if (entry.request.taskId !== taskId) continue;
      clearTimeout(entry.timer);
      this.pending.delete(id);
      this.emit('resolved', {
        requestId: id,
        decision: 'allow_task',
        reason: 'Modo autonomia total ativado.',
        resolvedAt,
      });
      entry.resolve({ allowed: true, promotedToFullAutonomy: true });
    }
  }

  cancelAll(taskId?: string, reason = 'Parada de emergência acionada.'): void {
    const resolvedAt = new Date().toISOString();
    for (const [id, entry] of Array.from(this.pending.entries())) {
      if (taskId && entry.request.taskId !== taskId) continue;
      clearTimeout(entry.timer);
      this.pending.delete(id);
      this.emit('resolved', {
        requestId: id,
        decision: 'deny',
        reason,
        resolvedAt,
      });
      entry.resolve({ allowed: false, promotedToFullAutonomy: false, reason });
    }
  }
}
