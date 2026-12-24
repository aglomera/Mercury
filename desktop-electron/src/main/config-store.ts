import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  AutonomyMode,
  LlmProviderConfig,
  LlmProviderInput,
  LlmProviderPublic,
  ServerConfig,
} from '../shared/protocol';
import { createDefaultProviders } from './llm/presets';

export function maskSecret(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 8) return '•'.repeat(trimmed.length);
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

export function toPublicProvider(
  provider: LlmProviderConfig,
  runtime?: { cooldownUntil?: number; lastError?: string },
): LlmProviderPublic {
  const { apiKey, ...rest } = provider;
  return {
    ...rest,
    hasApiKey: apiKey.trim().length > 0,
    apiKeyMasked: maskSecret(apiKey),
    cooldownUntil: runtime?.cooldownUntil,
    lastError: runtime?.lastError,
  };
}

export function getDefaultConfigPath(): string {
  const xdg = process.env.XDG_CONFIG_HOME;
  const base = xdg && xdg.trim() ? xdg : path.join(os.homedir(), '.config');
  return path.join(base, 'mercury', 'config.json');
}

export class ConfigStore {
  private readonly filePath: string;
  private config: ServerConfig;

  constructor(filePath = getDefaultConfigPath()) {
    this.filePath = filePath;
    this.config = this.loadOrCreate();
  }

  getPath(): string {
    return this.filePath;
  }

  get(): ServerConfig {
    return structuredClone(this.config);
  }

  getProviders(): LlmProviderConfig[] {
    return [...this.config.llmProviders]
      .sort((a, b) => a.priority - b.priority)
      .map((p) => structuredClone(p));
  }

  updateGeneral(patch: Partial<Pick<
    ServerConfig,
    'deviceName' | 'bindHost' | 'port' | 'wolPort' | 'defaultMode' | 'maxAgentSteps' | 'permissionTimeoutMs' | 'askForReadOnlyTools'
  >>): ServerConfig {
    if (patch.deviceName !== undefined) {
      this.config.deviceName = patch.deviceName.trim() || os.hostname();
    }
    if (patch.bindHost !== undefined) {
      this.config.bindHost = patch.bindHost.trim() || '0.0.0.0';
    }
    if (patch.port !== undefined && Number.isInteger(patch.port) && patch.port > 0 && patch.port <= 65535) {
      this.config.port = patch.port;
    }
    if (patch.wolPort !== undefined && Number.isInteger(patch.wolPort) && patch.wolPort > 0 && patch.wolPort <= 65535) {
      this.config.wolPort = patch.wolPort;
    }
    if (patch.defaultMode === 'always_ask' || patch.defaultMode === 'full_autonomy') {
      this.config.defaultMode = patch.defaultMode;
    }
    if (patch.maxAgentSteps !== undefined && patch.maxAgentSteps >= 1 && patch.maxAgentSteps <= 100) {
      this.config.maxAgentSteps = Math.floor(patch.maxAgentSteps);
    }
    if (patch.permissionTimeoutMs !== undefined && patch.permissionTimeoutMs >= 10_000) {
      this.config.permissionTimeoutMs = Math.floor(patch.permissionTimeoutMs);
    }
    if (patch.askForReadOnlyTools !== undefined) {
      this.config.askForReadOnlyTools = Boolean(patch.askForReadOnlyTools);
    }
    this.save();
    return this.get();
  }

  setDefaultMode(mode: AutonomyMode): ServerConfig {
    return this.updateGeneral({ defaultMode: mode });
  }

  regenerateToken(): string {
    this.config.pairingToken = crypto.randomBytes(24).toString('hex');
    this.save();
    return this.config.pairingToken;
  }

  upsertProvider(input: LlmProviderInput): LlmProviderConfig {
    const existingIndex = input.id
      ? this.config.llmProviders.findIndex((p) => p.id === input.id)
      : -1;
    const baseUrl = input.baseUrl.trim().replace(/\/+$/, '');
    const model = input.model.trim();
    const name = input.name.trim();

    if (!name) throw new Error('Nome do provedor é obrigatório.');
    if (!baseUrl) throw new Error('Endereço da API (baseUrl) é obrigatório.');
    if (!model) throw new Error('Modelo é obrigatório.');

    if (existingIndex >= 0) {
      const current = this.config.llmProviders[existingIndex];
      const nextApiKey =
        input.apiKey !== undefined && input.apiKey.trim().length > 0
          ? input.apiKey.trim()
          : current.apiKey;
      const updated: LlmProviderConfig = {
        ...current,
        name,
        preset: input.preset ?? current.preset,
        kind: input.kind,
        baseUrl,
        model,
        apiKey: nextApiKey,
        enabled: input.enabled ?? current.enabled,
        priority: input.priority ?? current.priority,
        timeoutMs: input.timeoutMs ?? current.timeoutMs,
        maxTokens: input.maxTokens ?? current.maxTokens,
        temperature: input.temperature ?? current.temperature,
        headers: input.headers ?? current.headers,
      };
      this.config.llmProviders[existingIndex] = updated;
      this.normalizePriorities();
      this.save();
      return structuredClone(updated);
    }

    const nextPriority = this.config.llmProviders.length;
    const created: LlmProviderConfig = {
      id: input.id?.trim() || `llm-${crypto.randomUUID().slice(0, 8)}`,
      name,
      preset: input.preset ?? 'custom',
      kind: input.kind,
      baseUrl,
      model,
      apiKey: input.apiKey?.trim() ?? '',
      enabled: input.enabled ?? true,
      priority: input.priority ?? nextPriority,
      timeoutMs: input.timeoutMs ?? 60_000,
      maxTokens: input.maxTokens ?? 4096,
      temperature: input.temperature ?? 0.2,
      headers: input.headers ?? {},
    };
    this.config.llmProviders.push(created);
    this.normalizePriorities();
    this.save();
    return structuredClone(created);
  }

  deleteProvider(id: string): boolean {
    const before = this.config.llmProviders.length;
    this.config.llmProviders = this.config.llmProviders.filter((p) => p.id !== id);
    if (this.config.llmProviders.length === before) return false;
    this.normalizePriorities();
    this.save();
    return true;
  }

  reorderProviders(ids: string[]): LlmProviderConfig[] {
    const byId = new Map(this.config.llmProviders.map((p) => [p.id, p]));
    const reordered: LlmProviderConfig[] = [];
    for (const id of ids) {
      const found = byId.get(id);
      if (found) {
        reordered.push(found);
        byId.delete(id);
      }
    }
    for (const remaining of byId.values()) {
      reordered.push(remaining);
    }
    reordered.forEach((p, idx) => {
      p.priority = idx;
    });
    this.config.llmProviders = reordered;
    this.save();
    return this.getProviders();
  }

  private normalizePriorities(): void {
    this.config.llmProviders
      .sort((a, b) => a.priority - b.priority)
      .forEach((p, idx) => {
        p.priority = idx;
      });
  }

  private createDefaultConfig(): ServerConfig {
    return {
      deviceName: os.hostname() || 'Debian-Mercury',
      bindHost: '0.0.0.0',
      port: 4545,
      wolPort: 9,
      pairingToken: crypto.randomBytes(24).toString('hex'),
      defaultMode: 'always_ask',
      maxAgentSteps: 25,
      permissionTimeoutMs: 5 * 60 * 1000,
      askForReadOnlyTools: false,
      llmProviders: createDefaultProviders(),
    };
  }

  private loadOrCreate(): ServerConfig {
    if (!fs.existsSync(this.filePath)) {
      this.config = this.createDefaultConfig();
      this.save();
      return this.config;
    }

    const raw = fs.readFileSync(this.filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<ServerConfig>;
    const fallback = this.createDefaultConfig();
    const merged: ServerConfig = {
      ...fallback,
      ...parsed,
      llmProviders: Array.isArray(parsed.llmProviders) && parsed.llmProviders.length > 0
        ? parsed.llmProviders
        : fallback.llmProviders,
    };
    if (!merged.pairingToken || merged.pairingToken.length < 16) {
      merged.pairingToken = crypto.randomBytes(24).toString('hex');
    }
    this.config = merged;
    this.normalizePriorities();
    return merged;
  }

  private save(): void {
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const tmpPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.config, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpPath, this.filePath);
    try {
      fs.chmodSync(this.filePath, 0o600);
    } catch {
      // Ignore chmod issues on filesystems that don't enforce POSIX bits
    }
  }
}
