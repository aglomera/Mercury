import { contextBridge, ipcRenderer } from 'electron';
import type {
  AutonomyMode,
  LlmProviderInput,
  PermissionDecision,
} from '../shared/protocol';

const mercuryApi = {
  getDashboard: () => ipcRenderer.invoke('mercury:get-dashboard'),
  getPresets: () => ipcRenderer.invoke('mercury:get-presets'),
  getPairingInfo: () => ipcRenderer.invoke('mercury:get-pairing-info'),
  regenerateToken: () => ipcRenderer.invoke('mercury:regenerate-token'),
  updateGeneral: (patch: Record<string, unknown>) => ipcRenderer.invoke('mercury:update-general', patch),

  upsertProvider: (provider: LlmProviderInput) => ipcRenderer.invoke('mercury:upsert-provider', provider),
  deleteProvider: (id: string) => ipcRenderer.invoke('mercury:delete-provider', id),
  reorderProviders: (ids: string[]) => ipcRenderer.invoke('mercury:reorder-providers', ids),
  testProvider: (id: string) => ipcRenderer.invoke('mercury:test-provider', id),
  clearCooldowns: () => ipcRenderer.invoke('mercury:clear-cooldowns'),

  startTask: (payload: { prompt: string; mode: AutonomyMode; includeScreenshot: boolean }) =>
    ipcRenderer.invoke('mercury:start-task', payload),
  stopTask: () => ipcRenderer.invoke('mercury:stop-task'),
  setTaskMode: (mode: AutonomyMode) => ipcRenderer.invoke('mercury:set-task-mode', mode),
  respondPermission: (requestId: string, decision: PermissionDecision, reason?: string) =>
    ipcRenderer.invoke('mercury:respond-permission', { requestId, decision, reason }),

  onEvent: (callback: (payload: { event: string; data: unknown }) => void): (() => void) => {
    const listener = (_evt: Electron.IpcRendererEvent, payload: { event: string; data: unknown }) => {
      callback(payload);
    };
    ipcRenderer.on('mercury:event', listener);
    return () => ipcRenderer.removeListener('mercury:event', listener);
  },
};

contextBridge.exposeInMainWorld('mercury', mercuryApi);
