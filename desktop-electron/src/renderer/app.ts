interface LlmProviderPublic {
  id: string;
  name: string;
  preset: 'gemini' | 'openrouter' | 'nvidia' | 'custom';
  kind: 'gemini' | 'openai-compatible';
  baseUrl: string;
  model: string;
  enabled: boolean;
  priority: number;
  timeoutMs: number;
  maxTokens?: number;
  headers?: Record<string, string>;
  hasApiKey: boolean;
  apiKeyMasked: string;
  cooldownUntil?: number;
  lastError?: string;
}

interface PresetTemplate {
  preset: 'gemini' | 'openrouter' | 'nvidia' | 'custom';
  label: string;
  kind: 'gemini' | 'openai-compatible';
  baseUrl: string;
  defaultModel: string;
  suggestedModels: string[];
  description: string;
  headers?: Record<string, string>;
}

interface PermissionRequest {
  id: string;
  taskId: string;
  toolName: string;
  summary: string;
  args: Record<string, unknown>;
  risk: 'low' | 'medium' | 'high';
  createdAt: string;
}

interface AgentStep {
  id: string;
  type: string;
  title: string;
  detail?: string;
  providerName?: string;
  model?: string;
  timestamp: string;
}

interface AgentTask {
  id: string;
  prompt: string;
  status: string;
  mode: 'always_ask' | 'full_autonomy';
  activeProviderName?: string;
  activeModel?: string;
  failovers: Array<{ fromName: string; toName: string; reason: string; toModel: string }>;
  steps: AgentStep[];
}

interface LogEntry {
  level: string;
  scope: string;
  message: string;
  timestamp: string;
}

interface DashboardData {
  status: {
    deviceName: string;
    bindHost: string;
    port: number;
    wolPort: number;
    defaultMode: 'always_ask' | 'full_autonomy';
    connectedClients: number;
    capabilities: {
      sessionType: string;
      screenCapture: string;
      inputControl: string;
      windowControl: string;
      clipboard: string;
      warnings: string[];
    };
    network: Array<{ name: string; ip: string; netmask: string; mac: string; broadcast: string }>;
    activeTask: AgentTask | null;
    pendingPermissions: PermissionRequest[];
    providers: LlmProviderPublic[];
  };
  config: {
    deviceName: string;
    bindHost: string;
    port: number;
    wolPort: number;
    defaultMode: 'always_ask' | 'full_autonomy';
    maxAgentSteps: number;
    askForReadOnlyTools: boolean;
    configPath: string;
  };
  pairing: Record<string, unknown> & { host: string; port: number; mac: string; broadcast: string; wolPort: number };
  logs: LogEntry[];
}

interface MercuryBridge {
  getDashboard: () => Promise<DashboardData>;
  getPresets: () => Promise<PresetTemplate[]>;
  regenerateToken: () => Promise<{ token: string; pairing: DashboardData['pairing'] }>;
  updateGeneral: (patch: Record<string, unknown>) => Promise<DashboardData>;
  upsertProvider: (provider: Record<string, unknown>) => Promise<LlmProviderPublic[]>;
  deleteProvider: (id: string) => Promise<LlmProviderPublic[]>;
  reorderProviders: (ids: string[]) => Promise<LlmProviderPublic[]>;
  testProvider: (id: string) => Promise<{ ok: boolean; latencyMs: number; reply?: string; error?: string }>;
  clearCooldowns: () => Promise<LlmProviderPublic[]>;
  startTask: (payload: { prompt: string; mode: string; includeScreenshot: boolean }) => Promise<AgentTask>;
  stopTask: () => Promise<{ stopped: boolean }>;
  setTaskMode: (mode: string) => Promise<AgentTask | null>;
  respondPermission: (requestId: string, decision: string, reason?: string) => Promise<{ ok: boolean }>;
  onEvent: (cb: (payload: { event: string; data: unknown }) => void) => () => void;
}

const api = (window as unknown as { mercury: MercuryBridge }).mercury;

let state: {
  dashboard: DashboardData | null;
  presets: PresetTemplate[];
  providers: LlmProviderPublic[];
  pending: PermissionRequest[];
  task: AgentTask | null;
  logs: LogEntry[];
} = {
  dashboard: null,
  presets: [],
  providers: [],
  pending: [],
  task: null,
  logs: [],
};

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toast(msg: string): void {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 2800);
}

function el<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

function renderOverview(): void {
  const d = state.dashboard;
  if (!d) return;
  el('kpi-endpoint').textContent = `ws://${d.pairing.host}:${d.pairing.port}/ws`;
  el('kpi-clients').textContent = `${d.status.connectedClients} cliente(s) conectado(s)`;
  el('kpi-mac').textContent = d.pairing.mac || 'Não detectado';
  el('kpi-broadcast').textContent = `Broadcast ${d.pairing.broadcast}:${d.pairing.wolPort}`;
  el('kpi-mode').textContent =
    d.status.defaultMode === 'full_autonomy' ? 'Liberdade total' : 'Sempre perguntar';
  const readyCount = state.providers.filter((p) => p.enabled && (p.hasApiKey || p.baseUrl.includes('127.0.0.1') || p.baseUrl.includes('localhost'))).length;
  el('kpi-llm-active').textContent = `${readyCount} API(s) pronta(s) na fila`;

  el('pairing-json').textContent = JSON.stringify(
    {
      deviceName: d.pairing.deviceName,
      host: d.pairing.host,
      port: d.pairing.port,
      token: d.pairing.token,
      mac: d.pairing.mac,
      broadcast: d.pairing.broadcast,
      wolPort: d.pairing.wolPort,
      useTls: false,
    },
    null,
    2,
  );

  const caps = d.status.capabilities;
  el('cap-badges').innerHTML = [
    ['Sessão', caps.sessionType],
    ['Tela', caps.screenCapture],
    ['Mouse/Teclado', caps.inputControl],
    ['Janelas', caps.windowControl],
    ['Clipboard', caps.clipboard],
  ]
    .map(([k, v]) => `<span class="pill ${v === 'none' ? 'pill-warn' : 'pill-ok'}">${esc(k)}: ${esc(v)}</span>`)
    .join('');

  el('cap-warnings').innerHTML = caps.warnings.map((w) => `<li>${esc(w)}</li>`).join('');

  const netList = el('net-list');
  netList.innerHTML = d.status.network
    .map(
      (n) => `
      <div class="provider-card">
        <div>
          <strong>${esc(n.name)}</strong>
          <div class="muted small mono">${esc(n.ip)} / ${esc(n.netmask)}</div>
        </div>
        <div class="small mono muted">
          MAC: ${esc(n.mac || '—')} • Broadcast: ${esc(n.broadcast)}
        </div>
      </div>`,
    )
    .join('');

  (el<HTMLInputElement>('cfg-device-name')).value = d.config.deviceName;
  (el<HTMLInputElement>('cfg-bind-host')).value = d.config.bindHost;
  (el<HTMLInputElement>('cfg-port')).value = String(d.config.port);
  (el<HTMLInputElement>('cfg-wol-port')).value = String(d.config.wolPort);
  (el<HTMLSelectElement>('cfg-default-mode')).value = d.config.defaultMode;
  (el<HTMLInputElement>('cfg-max-steps')).value = String(d.config.maxAgentSteps);
  (el<HTMLInputElement>('cfg-ask-readonly')).checked = d.config.askForReadOnlyTools;
  el('cfg-path').textContent = `Arquivo: ${d.config.configPath}`;
}

function renderAgent(): void {
  const t = state.task;
  const active = t && (t.status === 'running' || t.status === 'waiting_permission');
  (el<HTMLButtonElement>('btn-emergency-stop')).disabled = !active;
  (el<HTMLButtonElement>('btn-toggle-live-mode')).disabled = !active;

  const badge = el('agent-status-badge');
  badge.textContent = t
    ? `${t.status}${t.activeProviderName ? ` • ${t.activeProviderName}` : ''}`
    : 'Ocioso';
  badge.className = `pill ${t?.status === 'waiting_permission' ? 'pill-warn' : t?.status === 'running' ? 'pill-ok' : t?.status === 'failed' ? 'pill-danger' : ''}`;

  const toggleBtn = el<HTMLButtonElement>('btn-toggle-live-mode');
  if (t) {
    toggleBtn.textContent = t.mode === 'full_autonomy' ? 'Voltar a perguntar' : 'Liberar tarefa inteira';
  }

  const banner = el('failover-banner');
  if (t && t.failovers.length > 0) {
    const last = t.failovers[t.failovers.length - 1];
    banner.textContent = `Failover ativo: ${last.fromName} atingiu limite/erro (${last.reason}) → ${last.toName} (${last.toModel}) assumiu a tarefa.`;
    banner.classList.remove('hidden');
  } else {
    banner.classList.add('hidden');
  }

  const permContainer = el('pending-permissions');
  permContainer.innerHTML = state.pending
    .map(
      (p) => `
      <div class="perm-card">
        <div class="row between wrap">
          <strong>Permissão necessária: ${esc(p.summary)}</strong>
          <span class="pill pill-warn">Risco: ${esc(p.risk)}</span>
        </div>
        <pre class="code-box">${esc(JSON.stringify(p.args, null, 2))}</pre>
        <div class="row wrap">
          <button class="btn btn-primary btn-sm" data-perm="${esc(p.id)}" data-decision="allow_once">Permitir uma vez</button>
          <button class="btn btn-sm" data-perm="${esc(p.id)}" data-decision="allow_task">Liberar tarefa inteira</button>
          <button class="btn btn-danger btn-sm" data-perm="${esc(p.id)}" data-decision="deny">Negar</button>
        </div>
      </div>`,
    )
    .join('');

  permContainer.querySelectorAll<HTMLButtonElement>('button[data-perm]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.perm!;
      const decision = btn.dataset.decision!;
      await api.respondPermission(id, decision);
    });
  });

  const stepsBox = el('agent-steps');
  if (!t || t.steps.length === 0) {
    stepsBox.innerHTML = '<div class="muted small">Nenhuma tarefa iniciada ainda.</div>';
    return;
  }

  stepsBox.innerHTML = t.steps
    .map(
      (s) => `
      <div class="step-item ${esc(s.type)}">
        <div class="row between">
          <strong>${esc(s.title)}</strong>
          <span class="muted small">${esc(s.providerName ? `${s.providerName} • ` : '')}${new Date(s.timestamp).toLocaleTimeString('pt-BR')}</span>
        </div>
        ${s.detail ? `<div class="small muted mono" style="margin-top:4px;white-space:pre-wrap;">${esc(s.detail)}</div>` : ''}
      </div>`,
    )
    .join('');
}

function renderLlms(): void {
  const list = el('llm-list');
  if (state.providers.length === 0) {
    list.innerHTML = '<div class="muted small">Nenhum provedor cadastrado.</div>';
    return;
  }

  const now = Date.now();
  list.innerHTML = state.providers
    .map((p, idx) => {
      const cooling = p.cooldownUntil && p.cooldownUntil > now;
      const statusBadge = !p.enabled
        ? '<span class="pill">Desabilitado</span>'
        : cooling
          ? `<span class="pill pill-warn">Cooldown</span>`
          : p.hasApiKey || p.baseUrl.includes('127.0.0.1') || p.baseUrl.includes('localhost')
            ? '<span class="pill pill-ok">Pronto</span>'
            : '<span class="pill pill-danger">Sem API Key</span>';
      return `
        <div class="provider-card ${p.enabled ? '' : 'disabled'}">
          <div style="min-width:220px;flex:1;">
            <div class="row wrap">
              <strong>#${idx + 1} ${esc(p.name)}</strong>
              ${statusBadge}
              <span class="pill">${esc(p.kind)}</span>
            </div>
            <div class="small muted mono" style="margin-top:4px;">${esc(p.model)} • ${esc(p.baseUrl)}</div>
            <div class="small muted">${p.hasApiKey ? `Chave: ${esc(p.apiKeyMasked)}` : 'Sem chave configurada'}${p.lastError ? ` • Último erro: ${esc(p.lastError)}` : ''}</div>
          </div>
          <div class="row wrap">
            <button class="btn btn-sm" data-move="up" data-idx="${idx}" ${idx === 0 ? 'disabled' : ''}>▲</button>
            <button class="btn btn-sm" data-move="down" data-idx="${idx}" ${idx === state.providers.length - 1 ? 'disabled' : ''}>▼</button>
            <button class="btn btn-sm" data-test="${esc(p.id)}">Testar</button>
            <button class="btn btn-sm" data-edit="${esc(p.id)}">Editar</button>
            <button class="btn btn-danger btn-sm" data-del="${esc(p.id)}">Excluir</button>
          </div>
        </div>`;
    })
    .join('');

  list.querySelectorAll<HTMLButtonElement>('button[data-move]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const idx = Number(btn.dataset.idx);
      const dir = btn.dataset.move === 'up' ? -1 : 1;
      const ids = state.providers.map((p) => p.id);
      const target = idx + dir;
      if (target < 0 || target >= ids.length) return;
      [ids[idx], ids[target]] = [ids[target], ids[idx]];
      state.providers = await api.reorderProviders(ids);
      renderLlms();
      renderOverview();
    });
  });

  list.querySelectorAll<HTMLButtonElement>('button[data-test]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.test!;
      btn.disabled = true;
      btn.textContent = 'Testando...';
      const res = await api.testProvider(id);
      toast(res.ok ? `OK em ${res.latencyMs}ms: ${res.reply}` : `Erro: ${res.error}`);
      btn.disabled = false;
      btn.textContent = 'Testar';
      await refreshDashboard();
    });
  });

  list.querySelectorAll<HTMLButtonElement>('button[data-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = state.providers.find((item) => item.id === btn.dataset.edit);
      if (!p) return;
      el<HTMLInputElement>('llm-id').value = p.id;
      el<HTMLInputElement>('llm-preset').value = p.preset;
      el<HTMLInputElement>('llm-name').value = p.name;
      el<HTMLSelectElement>('llm-kind').value = p.kind;
      el<HTMLInputElement>('llm-base-url').value = p.baseUrl;
      el<HTMLInputElement>('llm-model').value = p.model;
      el<HTMLInputElement>('llm-api-key').value = '';
      el<HTMLInputElement>('llm-timeout').value = String(p.timeoutMs);
      el<HTMLInputElement>('llm-max-tokens').value = String(p.maxTokens ?? 4096);
      el<HTMLTextAreaElement>('llm-headers').value = p.headers ? JSON.stringify(p.headers) : '';
      el<HTMLInputElement>('llm-enabled').checked = p.enabled;
      el('llm-form-title').textContent = `Editando: ${p.name}`;
      fillModelSuggestions(p.preset);
    });
  });

  list.querySelectorAll<HTMLButtonElement>('button[data-del]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.del!;
      state.providers = await api.deleteProvider(id);
      renderLlms();
      renderOverview();
      toast('Provedor removido.');
    });
  });
}

function fillModelSuggestions(presetName: string): void {
  const datalist = el('model-suggestions');
  const tpl = state.presets.find((p) => p.preset === presetName);
  datalist.innerHTML = (tpl?.suggestedModels ?? []).map((m) => `<option value="${esc(m)}"></option>`).join('');
}

function renderPresets(): void {
  const container = el('preset-buttons');
  container.innerHTML = state.presets
    .map((p) => `<button type="button" class="btn btn-sm" data-preset="${esc(p.preset)}">+ ${esc(p.label)}</button>`)
    .join('');

  container.querySelectorAll<HTMLButtonElement>('button[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tpl = state.presets.find((p) => p.preset === btn.dataset.preset);
      if (!tpl) return;
      el<HTMLInputElement>('llm-id').value = '';
      el<HTMLInputElement>('llm-preset').value = tpl.preset;
      el<HTMLInputElement>('llm-name').value = tpl.label;
      el<HTMLSelectElement>('llm-kind').value = tpl.kind;
      el<HTMLInputElement>('llm-base-url').value = tpl.baseUrl;
      el<HTMLInputElement>('llm-model').value = tpl.defaultModel;
      el<HTMLInputElement>('llm-api-key').value = '';
      el<HTMLTextAreaElement>('llm-headers').value = tpl.headers ? JSON.stringify(tpl.headers) : '';
      el<HTMLInputElement>('llm-enabled').checked = true;
      el('llm-form-title').textContent = `Novo: ${tpl.label}`;
      fillModelSuggestions(tpl.preset);
    });
  });
}

function renderLogs(): void {
  el('logs-box').textContent = state.logs
    .slice(-120)
    .map((l) => `[${new Date(l.timestamp).toLocaleTimeString('pt-BR')}] [${l.level.toUpperCase()}] [${l.scope}] ${l.message}`)
    .join('\n');
}

function clearLlmForm(): void {
  el<HTMLFormElement>('llm-form').reset();
  el<HTMLInputElement>('llm-id').value = '';
  el<HTMLInputElement>('llm-preset').value = 'custom';
  el('llm-form-title').textContent = 'Adicionar API de LLM';
}

async function refreshDashboard(): Promise<void> {
  state.dashboard = await api.getDashboard();
  state.providers = state.dashboard.status.providers;
  state.pending = state.dashboard.status.pendingPermissions;
  state.task = state.dashboard.status.activeTask;
  state.logs = state.dashboard.logs;
  renderOverview();
  renderAgent();
  renderLlms();
  renderLogs();
}

function setupEvents(): void {
  document.querySelectorAll<HTMLButtonElement>('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.nav-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
      btn.classList.add('active');
      el(`tab-${btn.dataset.tab}`).classList.add('active');
    });
  });

  el('btn-refresh').addEventListener('click', () => void refreshDashboard());
  el('btn-copy-pairing').addEventListener('click', async () => {
    await navigator.clipboard.writeText(el('pairing-json').textContent ?? '');
    toast('JSON de pareamento copiado.');
  });
  el('btn-regen-token').addEventListener('click', async () => {
    await api.regenerateToken();
    await refreshDashboard();
    toast('Novo token de pareamento gerado.');
  });

  el('btn-emergency-stop').addEventListener('click', async () => {
    await api.stopTask();
    toast('Parada de emergência enviada.');
  });
  el('btn-toggle-live-mode').addEventListener('click', async () => {
    if (!state.task) return;
    const next = state.task.mode === 'full_autonomy' ? 'always_ask' : 'full_autonomy';
    await api.setTaskMode(next);
  });

  el<HTMLFormElement>('agent-form').addEventListener('submit', async (evt) => {
    evt.preventDefault();
    const prompt = el<HTMLTextAreaElement>('agent-prompt').value.trim();
    const mode = (document.querySelector<HTMLInputElement>('input[name="taskMode"]:checked')?.value ?? 'always_ask');
    const includeScreenshot = el<HTMLInputElement>('agent-include-shot').checked;
    try {
      state.task = await api.startTask({ prompt, mode, includeScreenshot });
      el<HTMLTextAreaElement>('agent-prompt').value = '';
      renderAgent();
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err));
    }
  });

  el('btn-clear-cooldowns').addEventListener('click', async () => {
    state.providers = await api.clearCooldowns();
    renderLlms();
    toast('Cooldowns limpos.');
  });

  el('btn-llm-cancel').addEventListener('click', clearLlmForm);

  el<HTMLFormElement>('llm-form').addEventListener('submit', async (evt) => {
    evt.preventDefault();
    let headers: Record<string, string> = {};
    const rawHeaders = el<HTMLTextAreaElement>('llm-headers').value.trim();
    if (rawHeaders) {
      try {
        headers = JSON.parse(rawHeaders) as Record<string, string>;
      } catch {
        toast('Headers extras precisam ser um JSON válido.');
        return;
      }
    }

    try {
      state.providers = await api.upsertProvider({
        id: el<HTMLInputElement>('llm-id').value || undefined,
        preset: el<HTMLInputElement>('llm-preset').value,
        name: el<HTMLInputElement>('llm-name').value,
        kind: el<HTMLSelectElement>('llm-kind').value,
        baseUrl: el<HTMLInputElement>('llm-base-url').value,
        model: el<HTMLInputElement>('llm-model').value,
        apiKey: el<HTMLInputElement>('llm-api-key').value || undefined,
        timeoutMs: Number(el<HTMLInputElement>('llm-timeout').value) || 60000,
        maxTokens: Number(el<HTMLInputElement>('llm-max-tokens').value) || 4096,
        headers,
        enabled: el<HTMLInputElement>('llm-enabled').checked,
      });
      clearLlmForm();
      renderLlms();
      renderOverview();
      toast('Provedor de LLM salvo.');
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err));
    }
  });

  el<HTMLFormElement>('settings-form').addEventListener('submit', async (evt) => {
    evt.preventDefault();
    state.dashboard = await api.updateGeneral({
      deviceName: el<HTMLInputElement>('cfg-device-name').value,
      bindHost: el<HTMLInputElement>('cfg-bind-host').value,
      port: Number(el<HTMLInputElement>('cfg-port').value),
      wolPort: Number(el<HTMLInputElement>('cfg-wol-port').value),
      defaultMode: el<HTMLSelectElement>('cfg-default-mode').value,
      maxAgentSteps: Number(el<HTMLInputElement>('cfg-max-steps').value),
      askForReadOnlyTools: el<HTMLInputElement>('cfg-ask-readonly').checked,
    });
    renderOverview();
    toast('Configurações salvas.');
  });

  api.onEvent(({ event, data }) => {
    if (event === 'agent.updated') {
      const payload = data as { task: AgentTask };
      state.task = payload.task;
      renderAgent();
    } else if (event === 'permission.requested') {
      const payload = data as { request: PermissionRequest };
      state.pending = [...state.pending.filter((p) => p.id !== payload.request.id), payload.request];
      renderAgent();
      toast(`Permissão solicitada: ${payload.request.summary}`);
    } else if (event === 'permission.resolved') {
      const payload = data as { requestId: string };
      state.pending = state.pending.filter((p) => p.id !== payload.requestId);
      renderAgent();
    } else if (event === 'llm.failover') {
      const payload = data as { fromName: string; toName: string };
      toast(`Failover: ${payload.fromName} → ${payload.toName}`);
      void refreshDashboard();
    } else if (event === 'system.log') {
      const payload = data as { entry: LogEntry };
      state.logs.push(payload.entry);
      renderLogs();
    }
  });
}

async function init(): Promise<void> {
  state.presets = await api.getPresets();
  renderPresets();
  setupEvents();
  await refreshDashboard();
}

void init();
