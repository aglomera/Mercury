import crypto from 'node:crypto';
import os from 'node:os';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { EventEmitter } from 'node:events';

export interface ExecResult {
  command: string;
  cwd: string;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  timedOut: boolean;
}

interface InteractiveSession {
  id: string;
  cwd: string;
  process: ChildProcessWithoutNullStreams;
}

const DEFAULT_OUTPUT_LIMIT = 32_000;

function trimOutput(text: string, limit = DEFAULT_OUTPUT_LIMIT): string {
  if (text.length <= limit) return text;
  const omitted = text.length - limit;
  return `${text.slice(0, Math.floor(limit * 0.4))}\n...[+${omitted} caracteres omitidos]...\n${text.slice(-Math.floor(limit * 0.55))}`;
}

export class TerminalController extends EventEmitter {
  private readonly sessions = new Map<string, InteractiveSession>();
  private readonly activeOneShots = new Set<ChildProcessWithoutNullStreams>();

  async exec(command: string, options: { cwd?: string; timeoutMs?: number } = {}): Promise<ExecResult> {
    const cwd = options.cwd?.trim() || os.homedir();
    const timeoutMs = Math.max(1000, Math.min(300_000, options.timeoutMs ?? 30_000));
    const shell = process.env.SHELL || '/bin/bash';

    return new Promise<ExecResult>((resolve) => {
      const child = spawn(shell, ['-lc', command], {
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
          if (!child.killed) child.kill('SIGKILL');
        }, 2000).unref();
      }, timeoutMs);

      child.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString('utf8');
      });
      child.stderr.on('data', (chunk: Buffer) => {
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

  startSession(cwd = os.homedir()): { sessionId: string; cwd: string } {
    const sessionId = `term-${crypto.randomUUID().slice(0, 8)}`;
    const shell = process.env.SHELL || '/bin/bash';
    const child = spawn(shell, ['-i'], {
      cwd,
      env: { ...process.env, TERM: 'xterm-256color' },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const session: InteractiveSession = { id: sessionId, cwd, process: child };
    this.sessions.set(sessionId, session);

    child.stdout.on('data', (chunk: Buffer) => {
      this.emit('output', {
        sessionId,
        stream: 'stdout',
        text: chunk.toString('utf8'),
        cwd: session.cwd,
      });
    });
    child.stderr.on('data', (chunk: Buffer) => {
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

  sendInput(sessionId: string, data: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) throw new Error(`Sessão de terminal não encontrada: ${sessionId}`);
    session.process.stdin.write(data);
  }

  interruptSession(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    session.process.stdin.write('\x03');
    session.process.kill('SIGINT');
  }

  closeSession(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    session.process.kill('SIGTERM');
    this.sessions.delete(sessionId);
  }

  interruptActiveOneShots(): void {
    for (const child of this.activeOneShots) {
      child.kill('SIGINT');
    }
  }

  shutdown(): void {
    this.interruptActiveOneShots();
    for (const session of this.sessions.values()) {
      session.process.kill('SIGTERM');
    }
    this.sessions.clear();
  }
}
