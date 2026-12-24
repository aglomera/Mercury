import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import type { LogEntry } from '../shared/protocol';

export class MercuryLogger extends EventEmitter {
  private readonly entries: LogEntry[] = [];
  private readonly maxEntries: number;

  constructor(maxEntries = 300) {
    super();
    this.maxEntries = maxEntries;
  }

  info(scope: string, message: string): void {
    this.push('info', scope, message);
  }

  warn(scope: string, message: string): void {
    this.push('warn', scope, message);
  }

  error(scope: string, message: string): void {
    this.push('error', scope, message);
  }

  list(): LogEntry[] {
    return [...this.entries];
  }

  private push(level: LogEntry['level'], scope: string, message: string): void {
    const entry: LogEntry = {
      id: crypto.randomUUID(),
      level,
      scope,
      message,
      timestamp: new Date().toISOString(),
    };
    this.entries.push(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries.shift();
    }
    this.emit('entry', entry);
    const prefix = `[${entry.timestamp}] [${level.toUpperCase()}] [${scope}]`;
    if (level === 'error') {
      console.error(prefix, message);
    } else if (level === 'warn') {
      console.warn(prefix, message);
    } else {
      console.log(prefix, message);
    }
  }
}
