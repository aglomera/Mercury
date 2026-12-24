"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.TerminalController = void 0;
const node_crypto_1 = __importDefault(require("node:crypto"));
const node_os_1 = __importDefault(require("node:os"));
const node_child_process_1 = require("node:child_process");
const node_events_1 = require("node:events");
const DEFAULT_OUTPUT_LIMIT = 32_000;
function trimOutput(text, limit = DEFAULT_OUTPUT_LIMIT) {
    if (text.length <= limit)
        return text;
    const omitted = text.length - limit;
    return `${text.slice(0, Math.floor(limit * 0.4))}\n...[+${omitted} caracteres omitidos]...\n${text.slice(-Math.floor(limit * 0.55))}`;
}
class TerminalController extends node_events_1.EventEmitter {
    sessions = new Map();
    activeOneShots = new Set();
    async exec(command, options = {}) {
        const cwd = options.cwd?.trim() || node_os_1.default.homedir();
        const timeoutMs = Math.max(1000, Math.min(300_000, options.timeoutMs ?? 30_000));
        const shell = process.env.SHELL || '/bin/bash';
        return new Promise((resolve) => {
            const child = (0, node_child_process_1.spawn)(shell, ['-lc', command], {
                cwd,
                env: process.env,
                stdio: ['pipe', 'pipe', 'pipe'],
            });
            this.activeOneShots.add(child);
            let stdout = '';
            let stderr = '';
            let timedOut = false;
            const timer = setTimeout(() => {
                timedOut = true;
                child.kill('SIGTERM');
                setTimeout(() => {
                    if (!child.killed)
                        child.kill('SIGKILL');
                }, 2000).unref();
            }, timeoutMs);
            child.stdout.on('data', (chunk) => {
                stdout += chunk.toString('utf8');
            });
            child.stderr.on('data', (chunk) => {
                stderr += chunk.toString('utf8');
            });
            child.on('error', (err) => {
                clearTimeout(timer);
                this.activeOneShots.delete(child);
                resolve({
                    command,
                    cwd,
                    stdout: trimOutput(stdout),
                    stderr: trimOutput(`${stderr}\n${err.message}`),
                    exitCode: 1,
                    signal: null,
                    timedOut,
                });
            });
            child.on('close', (exitCode, signal) => {
                clearTimeout(timer);
                this.activeOneShots.delete(child);
                resolve({
                    command,
                    cwd,
                    stdout: trimOutput(stdout),
                    stderr: trimOutput(stderr),
                    exitCode,
                    signal,
                    timedOut,
                });
            });
        });
    }
    startSession(cwd = node_os_1.default.homedir()) {
        const sessionId = `term-${node_crypto_1.default.randomUUID().slice(0, 8)}`;
        const shell = process.env.SHELL || '/bin/bash';
        const child = (0, node_child_process_1.spawn)(shell, ['-i'], {
            cwd,
            env: { ...process.env, TERM: 'xterm-256color' },
            stdio: ['pipe', 'pipe', 'pipe'],
        });
        const session = { id: sessionId, cwd, process: child };
        this.sessions.set(sessionId, session);
        child.stdout.on('data', (chunk) => {
            this.emit('output', {
                sessionId,
                stream: 'stdout',
                text: chunk.toString('utf8'),
                cwd: session.cwd,
            });
        });
        child.stderr.on('data', (chunk) => {
            this.emit('output', {
                sessionId,
                stream: 'stderr',
                text: chunk.toString('utf8'),
                cwd: session.cwd,
            });
        });
        child.on('close', (exitCode, signal) => {
            this.sessions.delete(sessionId);
            this.emit('exit', { sessionId, exitCode, signal });
        });
        this.emit('output', {
            sessionId,
            stream: 'system',
            text: `Sessão ${sessionId} iniciada em ${cwd}\n`,
            cwd,
        });
        return { sessionId, cwd };
    }
    sendInput(sessionId, data) {
        const session = this.sessions.get(sessionId);
        if (!session)
            throw new Error(`Sessão de terminal não encontrada: ${sessionId}`);
        session.process.stdin.write(data);
    }
    interruptSession(sessionId) {
        const session = this.sessions.get(sessionId);
        if (!session)
            return;
        session.process.stdin.write('\x03');
        session.process.kill('SIGINT');
    }
    closeSession(sessionId) {
        const session = this.sessions.get(sessionId);
        if (!session)
            return;
        session.process.kill('SIGTERM');
        this.sessions.delete(sessionId);
    }
    interruptActiveOneShots() {
        for (const child of this.activeOneShots) {
            child.kill('SIGINT');
        }
    }
    shutdown() {
        this.interruptActiveOneShots();
        for (const session of this.sessions.values()) {
            session.process.kill('SIGTERM');
        }
        this.sessions.clear();
    }
}
exports.TerminalController = TerminalController;
