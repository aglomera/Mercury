"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PermissionManager = void 0;
const node_crypto_1 = __importDefault(require("node:crypto"));
const node_events_1 = require("node:events");
class PermissionManager extends node_events_1.EventEmitter {
    pending = new Map();
    listPending() {
        return Array.from(this.pending.values()).map((entry) => entry.request);
    }
    async check(input) {
        if (input.signal?.aborted) {
            return { allowed: false, promotedToFullAutonomy: false, reason: 'Tarefa cancelada.' };
        }
        if (input.taskMode === 'full_autonomy') {
            return { allowed: true, promotedToFullAutonomy: false };
        }
        if (input.readOnly && !input.askForReadOnlyTools) {
            return { allowed: true, promotedToFullAutonomy: false };
        }
        const request = {
            id: `perm-${node_crypto_1.default.randomUUID().slice(0, 8)}`,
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
                    decision: 'deny',
                    reason: 'Tarefa interrompida pelo usuário.',
                    resolvedAt: new Date().toISOString(),
                });
                resolve({ allowed: false, promotedToFullAutonomy: false, reason: 'Tarefa interrompida pelo usuário.' });
            };
            const timer = setTimeout(() => {
                cleanup();
                this.emit('resolved', {
                    requestId: request.id,
                    decision: 'deny',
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
    respond(requestId, decision, reason) {
        const entry = this.pending.get(requestId);
        if (!entry)
            return false;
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
    approveAllForTask(taskId) {
        const resolvedAt = new Date().toISOString();
        for (const [id, entry] of Array.from(this.pending.entries())) {
            if (entry.request.taskId !== taskId)
                continue;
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
    cancelAll(taskId, reason = 'Parada de emergência acionada.') {
        const resolvedAt = new Date().toISOString();
        for (const [id, entry] of Array.from(this.pending.entries())) {
            if (taskId && entry.request.taskId !== taskId)
                continue;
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
exports.PermissionManager = PermissionManager;
