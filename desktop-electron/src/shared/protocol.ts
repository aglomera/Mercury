export type AutonomyMode = 'always_ask' | 'full_autonomy';

export type PermissionDecision = 'allow_once' | 'allow_task' | 'deny';

export type LlmProviderKind = 'gemini' | 'openai-compatible';

export interface LlmProviderConfig {
  id: string;
  name: string;
  preset: 'gemini' | 'openrouter' | 'nvidia' | 'custom';
  kind: LlmProviderKind;
  baseUrl: string;
  model: string;
  apiKey: string;
  enabled: boolean;
  priority: number;
  timeoutMs: number;
  maxTokens?: number;
  temperature?: number;
  headers?: Record<string, string>;
}

export interface LlmProviderPublic extends Omit<LlmProviderConfig, 'apiKey'> {
  hasApiKey: boolean;
  apiKeyMasked: string;
  cooldownUntil?: number;
  lastError?: string;
}

export interface LlmProviderInput {
  id?: string;
  name: string;
  preset?: 'gemini' | 'openrouter' | 'nvidia' | 'custom';
  kind: LlmProviderKind;
  baseUrl: string;
  model: string;
  /** Leave empty/undefined when editing to preserve the existing stored API key. */
  apiKey?: string;
  enabled?: boolean;
  priority?: number;
  timeoutMs?: number;
  maxTokens?: number;
  temperature?: number;
  headers?: Record<string, string>;
}

export interface NetworkInterfaceInfo {
  name: string;
  ip: string;
  netmask: string;
  mac: string;
  broadcast: string;
}

export interface PairingInfo {
  deviceName: string;
  host: string;
  port: number;
  token: string;
  wolPort: number;
  mac: string;
  broadcast: string;
  interfaces: NetworkInterfaceInfo[];
}

export interface LinuxCapabilities {
  platform: string;
  sessionType: 'x11' | 'wayland' | 'headless' | 'unknown';
  display: string | null;
  waylandDisplay: string | null;
  screenCapture: 'electron' | 'scrot' | 'grim' | 'import' | 'none';
  inputControl: 'xdotool' | 'ydotool' | 'none';
  windowControl: 'wmctrl' | 'xdotool' | 'none';
  clipboard: 'xclip' | 'wl-copy' | 'none';
  tools: Record<string, boolean>;
  warnings: string[];
}

export interface WindowInfo {
  id: string;
  title: string;
  desktop: string;
  pid?: number;
  wmClass?: string;
}

export interface ScreenFrame {
  mimeType: string;
  width: number;
  height: number;
  base64: string;
  capturedAt: string;
}

export interface PermissionRequest {
  id: string;
  taskId: string;
  toolName: string;
  summary: string;
  args: Record<string, unknown>;
  risk: 'low' | 'medium' | 'high';
  createdAt: string;
}

export interface FailoverEvent {
  taskId: string;
  fromProviderId: string;
  fromName: string;
  fromModel: string;
  toProviderId: string;
  toName: string;
  toModel: string;
  reason: string;
  statusCode?: number;
  timestamp: string;
}

export type AgentTaskStatus = 'idle' | 'running' | 'waiting_permission' | 'completed' | 'failed' | 'stopped';

export interface AgentStep {
  id: string;
  type: 'thought' | 'tool_call' | 'tool_result' | 'permission' | 'failover' | 'error' | 'assistant_message' | 'user_message';
  title: string;
  detail?: string;
  providerName?: string;
  model?: string;
  timestamp: string;
}

export interface AgentTaskSnapshot {
  id: string;
  prompt: string;
  status: AgentTaskStatus;
  mode: AutonomyMode;
  activeProviderId?: string;
  activeProviderName?: string;
  activeModel?: string;
  failovers: FailoverEvent[];
  steps: AgentStep[];
  startedAt: string;
  finishedAt?: string;
  finalAnswer?: string;
  error?: string;
}

export interface LogEntry {
  id: string;
  level: 'info' | 'warn' | 'error';
  scope: string;
  message: string;
  timestamp: string;
}

export interface SystemStatus {
  deviceName: string;
  version: string;
  bindHost: string;
  port: number;
  wolPort: number;
  defaultMode: AutonomyMode;
  connectedClients: number;
  capabilities: LinuxCapabilities;
  network: NetworkInterfaceInfo[];
  activeTask: AgentTaskSnapshot | null;
  pendingPermissions: PermissionRequest[];
  providers: LlmProviderPublic[];
  streamingScreen: boolean;
}

export interface ServerConfig {
  deviceName: string;
  bindHost: string;
  port: number;
  wolPort: number;
  pairingToken: string;
  defaultMode: AutonomyMode;
  maxAgentSteps: number;
  permissionTimeoutMs: number;
  askForReadOnlyTools: boolean;
  llmProviders: LlmProviderConfig[];
}

export interface RpcRequest {
  id?: string;
  type: string;
  payload?: Record<string, unknown>;
}

export interface RpcResponse {
  type: 'response';
  replyTo?: string;
  ok: boolean;
  data?: unknown;
  error?: string | null;
}

export interface RpcEvent {
  type: 'event';
  event: string;
  timestamp: string;
  data: unknown;
}
