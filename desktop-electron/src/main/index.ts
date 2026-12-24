import path from 'node:path';
import {
  app,
  BrowserWindow,
  desktopCapturer,
  ipcMain,
  Menu,
  nativeImage,
  Tray,
} from 'electron';
import type {
  AutonomyMode,
  LlmProviderInput,
  PermissionDecision,
  ScreenFrame,
} from '../shared/protocol';
import { createMercuryRuntime, type MercuryHostRuntime } from './host-runtime';
import { LLM_PRESETS } from './llm/presets';
import { buildPairingInfo } from './network-info';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let runtime: MercuryHostRuntime | null = null;
let isQuitting = false;

async function captureWithElectron(options: { maxWidth: number; quality: number }): Promise<ScreenFrame> {
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: {
      width: options.maxWidth,
      height: Math.round((options.maxWidth * 9) / 16),
    },
  });
  const primary = sources[0];
  if (!primary) {
    throw new Error('Nenhuma tela disponível via Electron desktopCapturer.');
  }
  const size = primary.thumbnail.getSize();
  const jpegBuffer = primary.thumbnail.toJPEG(options.quality);
  return {
    mimeType: 'image/jpeg',
    width: size.width,
    height: size.height,
    base64: jpegBuffer.toString('base64'),
    capturedAt: new Date().toISOString(),
  };
}

function sendToRenderer(event: string, data: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('mercury:event', { event, data });
  }
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 920,
    minHeight: 620,
    title: 'Mercury Desktop Host',
    backgroundColor: '#0b0e14',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  void mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  mainWindow.on('close', (evt) => {
    if (!isQuitting && tray) {
      evt.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function createTray(): void {
  const icon = nativeImage.createEmpty();
  try {
    tray = new Tray(icon);
    tray.setToolTip('Mercury — Controle Remoto & Agente IA');
    const menu = Menu.buildFromTemplate([
      {
        label: 'Abrir Mercury',
        click: () => {
          if (mainWindow) {
            mainWindow.show();
            mainWindow.focus();
          } else {
            createWindow();
          }
        },
      },
      {
        label: 'Parar agente (Emergência)',
        click: () => runtime?.agent.stop(),
      },
      { type: 'separator' },
      {
        label: 'Sair',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);
    tray.setContextMenu(menu);
  } catch {
    tray = null;
  }
}

function registerIpc(rt: MercuryHostRuntime): void {
  const getDashboard = () => ({
    status: rt.server.getStatus(),
    config: {
      deviceName: rt.configStore.get().deviceName,
      bindHost: rt.configStore.get().bindHost,
      port: rt.configStore.get().port,
      wolPort: rt.configStore.get().wolPort,
      defaultMode: rt.configStore.get().defaultMode,
      maxAgentSteps: rt.configStore.get().maxAgentSteps,
      askForReadOnlyTools: rt.configStore.get().askForReadOnlyTools,
      configPath: rt.configStore.getPath(),
    },
    pairing: buildPairingInfo(rt.configStore.get()),
    logs: rt.logger.list().slice(-80),
  });

  ipcMain.handle('mercury:get-dashboard', () => getDashboard());
  ipcMain.handle('mercury:get-presets', () => LLM_PRESETS);
  ipcMain.handle('mercury:get-pairing-info', () => buildPairingInfo(rt.configStore.get()));

  ipcMain.handle('mercury:regenerate-token', () => {
    const token = rt.configStore.regenerateToken();
    rt.logger.warn('security', 'Token de pareamento regenerado. Reconecte seus dispositivos Android.');
    return { token, pairing: buildPairingInfo(rt.configStore.get()) };
  });

  ipcMain.handle('mercury:update-general', (_evt, patch: Record<string, unknown>) => {
    rt.configStore.updateGeneral(patch);
    rt.logger.info('config', 'Configurações gerais atualizadas (reinicie se alterou porta ou bind).');
    return getDashboard();
  });

  ipcMain.handle('mercury:upsert-provider', (_evt, input: LlmProviderInput) => {
    rt.configStore.upsertProvider(input);
    const providers = rt.router.listPublicProviders();
    rt.server.broadcast('llm.config_changed', { providers });
    rt.logger.info('llm', `Provedor salvo: ${input.name} (${input.model})`);
    return providers;
  });

  ipcMain.handle('mercury:delete-provider', (_evt, id: string) => {
    rt.configStore.deleteProvider(id);
    const providers = rt.router.listPublicProviders();
    rt.server.broadcast('llm.config_changed', { providers });
    return providers;
  });

  ipcMain.handle('mercury:reorder-providers', (_evt, ids: string[]) => {
    rt.configStore.reorderProviders(ids);
    const providers = rt.router.listPublicProviders();
    rt.server.broadcast('llm.config_changed', { providers });
    return providers;
  });

  ipcMain.handle('mercury:test-provider', (_evt, id: string) => rt.router.testProvider(id));

  ipcMain.handle('mercury:clear-cooldowns', () => {
    rt.router.clearCooldown();
    const providers = rt.router.listPublicProviders();
    rt.server.broadcast('llm.config_changed', { providers });
    return providers;
  });

  ipcMain.handle(
    'mercury:start-task',
    (_evt, payload: { prompt: string; mode: AutonomyMode; includeScreenshot: boolean }) =>
      rt.agent.start(payload),
  );
  ipcMain.handle('mercury:stop-task', () => ({ stopped: rt.agent.stop() }));
  ipcMain.handle('mercury:set-task-mode', (_evt, mode: AutonomyMode) => {
    rt.agent.setTaskMode(mode);
    return rt.agent.getActiveTask();
  });
  ipcMain.handle(
    'mercury:respond-permission',
    (_evt, payload: { requestId: string; decision: PermissionDecision; reason?: string }) => ({
      ok: rt.permissions.respond(payload.requestId, payload.decision, payload.reason),
    }),
  );

  rt.agent.on('updated', (task) => sendToRenderer('agent.updated', { task }));
  rt.permissions.on('requested', (request) => sendToRenderer('permission.requested', { request }));
  rt.permissions.on('resolved', (payload) => sendToRenderer('permission.resolved', payload));
  rt.router.on('failover', (event) => sendToRenderer('llm.failover', event));
  rt.logger.on('entry', (entry) => sendToRenderer('system.log', { entry }));
}

app.whenReady().then(async () => {
  runtime = createMercuryRuntime({ electronCapture: captureWithElectron });
  registerIpc(runtime);
  await runtime.server.start();
  createWindow();
  createTray();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('before-quit', async () => {
  isQuitting = true;
  if (runtime) {
    await runtime.shutdown();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && !tray) {
    app.quit();
  }
});
