"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AgentRunner = void 0;
const node_crypto_1 = __importDefault(require("node:crypto"));
const node_events_1 = require("node:events");
const tools_1 = require("./tools");
const SYSTEM_PROMPT = `Você é o Mercury, um agente de IA que controla um computador Linux (Debian) para realizar tarefas do usuário.

Regras importantes:
- Responda sempre em português claro e objetivo.
- Você pode capturar a tela, mover/clicar/arrastar/rolar mouse, digitar, usar atalhos, listar/focar/fechar janelas, abrir aplicativos, executar comandos no terminal e ler/gravar arquivos.
- Antes de encerrar, confirme que a tarefa foi realmente concluída e explique brevemente o que você fez.
- Se uma ação for negada pelo usuário, respeite a recusa e adapte o plano ou pergunte como prosseguir.`;
class AgentRunner extends node_events_1.EventEmitter {
    configStore;
    router;
    permissions;
    toolbox;
    currentTask = null;
    activeAbortController = null;
    constructor(deps) {
        super();
        this.configStore = deps.configStore;
        this.router = deps.router;
        this.permissions = deps.permissions;
        this.toolbox = deps.toolbox;
        this.router.on('failover', (event) => {
            if (this.currentTask && this.currentTask.id === event.taskId) {
                this.currentTask.failovers.push(event);
                this.pushStep({
                    type: 'failover',
                    title: `Failover: ${event.fromName} → ${event.toName}`,
                    detail: `${event.reason} Continuando com ${event.toModel} a partir do estado atual.`,
                    providerName: event.toName,
                    model: event.toModel,
                });
                this.emitUpdate();
            }
        });
    }
    getActiveTask() {
        return this.currentTask ? structuredClone(this.currentTask) : null;
    }
    setTaskMode(mode) {
        if (!this.currentTask)
            return;
        if (this.currentTask.status !== 'running' && this.currentTask.status !== 'waiting_permission')
            return;
        this.currentTask.mode = mode;
        if (mode === 'full_autonomy') {
            this.permissions.approveAllForTask(this.currentTask.id);
        }
        this.pushStep({
            type: 'permission',
            title: mode === 'full_autonomy' ? 'Modo alterado: Liberdade total' : 'Modo alterado: Sempre pedir permissão',
        });
        this.emitUpdate();
    }
    stop(taskId) {
        if (!this.currentTask)
            return false;
        if (taskId && this.currentTask.id !== taskId)
            return false;
        if (this.activeAbortController) {
            this.activeAbortController.abort();
            this.activeAbortController = null;
        }
        this.permissions.cancelAll(this.currentTask.id, 'Parada de emergência acionada.');
        this.toolbox.terminal.interruptActiveOneShots();
        if (this.currentTask.status === 'running' || this.currentTask.status === 'waiting_permission') {
            this.currentTask.status = 'stopped';
            this.currentTask.finishedAt = new Date().toISOString();
            this.pushStep({ type: 'error', title: 'Tarefa interrompida pelo usuário.' });
            this.emitUpdate();
        }
        return true;
    }
    async start(options) {
        const prompt = options.prompt.trim();
        if (!prompt) {
            throw new Error('Descreva a tarefa para o agente Mercury.');
        }
        if (this.currentTask &&
            (this.currentTask.status === 'running' || this.currentTask.status === 'waiting_permission')) {
            throw new Error('Já existe uma tarefa em execução. Pare a tarefa atual antes de iniciar outra.');
        }
        const cfg = this.configStore.get();
        const taskId = `task-${node_crypto_1.default.randomUUID().slice(0, 8)}`;
        const mode = options.mode ?? cfg.defaultMode;
        const abortController = new AbortController();
        this.activeAbortController = abortController;
        this.currentTask = {
            id: taskId,
            prompt,
            status: 'running',
            mode,
            failovers: [],
            steps: [],
            startedAt: new Date().toISOString(),
        };
        this.pushStep({
            type: 'user_message',
            title: 'Tarefa recebida',
            detail: prompt,
        });
        this.emitUpdate();
        const snapshot = structuredClone(this.currentTask);
        void this.runLoop(taskId, prompt, Boolean(options.includeScreenshot), abortController.signal);
        return snapshot;
    }
    async runLoop(taskId, prompt, includeScreenshot, signal) {
        const cfg = this.configStore.get();
        const images = [];
        if (includeScreenshot) {
            try {
                const shot = await this.toolbox.screen.capture({ maxWidth: 1280, quality: 65 });
                images.push({ mimeType: shot.mimeType, base64: shot.base64 });
            }
            catch {
                // Proceed without screenshot on headless Linux
            }
        }
        const messages = [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: prompt, ...(images.length > 0 ? { images } : {}) },
        ];
        try {
            for (let iteration = 0; iteration < cfg.maxAgentSteps; iteration += 1) {
                if (signal.aborted || !this.currentTask || this.currentTask.id !== taskId) {
                    return;
                }
                const routed = await this.router.completeWithFailover(taskId, { messages, tools: tools_1.AGENT_TOOLS, signal }, this.currentTask.activeProviderId);
                if (signal.aborted || !this.currentTask || this.currentTask.id !== taskId) {
                    return;
                }
                this.currentTask.activeProviderId = routed.provider.id;
                this.currentTask.activeProviderName = routed.provider.name;
                this.currentTask.activeModel = routed.provider.model;
                const { text, toolCalls } = routed.response;
                messages.push({ role: 'assistant', content: text, toolCalls });
                if (text) {
                    this.pushStep({
                        type: 'assistant_message',
                        title: routed.provider.name,
                        detail: text,
                        providerName: routed.provider.name,
                        model: routed.provider.model,
                    });
                    this.emitUpdate();
                }
                if (toolCalls.length === 0) {
                    this.currentTask.status = 'completed';
                    this.currentTask.finalAnswer = text || 'Tarefa concluída.';
                    this.currentTask.finishedAt = new Date().toISOString();
                    this.emitUpdate();
                    return;
                }
                for (const call of toolCalls) {
                    if (signal.aborted || !this.currentTask || this.currentTask.id !== taskId) {
                        return;
                    }
                    const def = (0, tools_1.findToolDefinition)(call.name);
                    const summary = (0, tools_1.summarizeToolAction)(call.name, call.args);
                    this.pushStep({
                        type: 'tool_call',
                        title: summary,
                        detail: JSON.stringify(call.args),
                        providerName: routed.provider.name,
                        model: routed.provider.model,
                    });
                    const needsPrompt = this.currentTask.mode === 'always_ask' &&
                        !(def?.readOnly && !cfg.askForReadOnlyTools);
                    if (needsPrompt) {
                        this.currentTask.status = 'waiting_permission';
                        this.emitUpdate();
                    }
                    const permission = await this.permissions.check({
                        taskId,
                        toolName: call.name,
                        summary,
                        args: call.args,
                        risk: def?.risk ?? 'medium',
                        readOnly: def?.readOnly,
                        taskMode: this.currentTask.mode,
                        askForReadOnlyTools: cfg.askForReadOnlyTools,
                        timeoutMs: cfg.permissionTimeoutMs,
                        signal,
                    });
                    if (signal.aborted || !this.currentTask || this.currentTask.id !== taskId) {
                        return;
                    }
                    this.currentTask.status = 'running';
                    if (permission.promotedToFullAutonomy) {
                        this.currentTask.mode = 'full_autonomy';
                        this.pushStep({
                            type: 'permission',
                            title: 'Liberdade total concedida para esta tarefa.',
                        });
                    }
                    if (!permission.allowed) {
                        const deniedMsg = `Ação negada pelo usuário: ${permission.reason ?? 'sem motivo informado'}`;
                        this.pushStep({ type: 'permission', title: 'Ação negada', detail: deniedMsg });
                        this.emitUpdate();
                        messages.push({
                            role: 'tool',
                            toolCallId: call.id,
                            name: call.name,
                            content: deniedMsg,
                        });
                        continue;
                    }
                    try {
                        const result = await (0, tools_1.executeTool)(call.name, call.args, this.toolbox);
                        this.pushStep({
                            type: 'tool_result',
                            title: `Concluído: ${call.name}`,
                            detail: result.content.slice(0, 600),
                        });
                        this.emitUpdate();
                        messages.push({
                            role: 'tool',
                            toolCallId: call.id,
                            name: call.name,
                            content: result.content,
                            image: result.image,
                        });
                    }
                    catch (toolErr) {
                        const msg = toolErr instanceof Error ? toolErr.message : String(toolErr);
                        this.pushStep({
                            type: 'error',
                            title: `Erro em ${call.name}`,
                            detail: msg,
                        });
                        this.emitUpdate();
                        messages.push({
                            role: 'tool',
                            toolCallId: call.id,
                            name: call.name,
                            content: `ERRO: ${msg}`,
                        });
                    }
                }
            }
            if (this.currentTask && this.currentTask.id === taskId) {
                this.currentTask.status = 'failed';
                this.currentTask.error = `Limite máximo de ${cfg.maxAgentSteps} passos atingido.`;
                this.currentTask.finishedAt = new Date().toISOString();
                this.pushStep({ type: 'error', title: this.currentTask.error });
                this.emitUpdate();
            }
        }
        catch (err) {
            if (signal.aborted)
                return;
            const msg = err instanceof Error ? err.message : String(err);
            if (this.currentTask && this.currentTask.id === taskId) {
                this.currentTask.status = 'failed';
                this.currentTask.error = msg;
                this.currentTask.finishedAt = new Date().toISOString();
                this.pushStep({ type: 'error', title: 'Falha na tarefa', detail: msg });
                this.emitUpdate();
            }
        }
        finally {
            if (this.activeAbortController?.signal === signal) {
                this.activeAbortController = null;
            }
        }
    }
    pushStep(partial) {
        if (!this.currentTask)
            return;
        const step = {
            ...partial,
            id: `step-${node_crypto_1.default.randomUUID().slice(0, 8)}`,
            timestamp: new Date().toISOString(),
        };
        this.currentTask.steps.push(step);
        this.emit('step', { taskId: this.currentTask.id, step });
    }
    emitUpdate() {
        if (!this.currentTask)
            return;
        this.emit('updated', structuredClone(this.currentTask));
    }
}
exports.AgentRunner = AgentRunner;
