import { AgentRunner } from './agent/agent-runner';
import { ConfigStore } from './config-store';
import { InputController } from './linux/input';
import { ScreenController, type ElectronCaptureFn } from './linux/screen';
import { TerminalController } from './linux/terminal';
import { WindowController } from './linux/windows';
import { FailoverRouter } from './llm/failover-router';
import { MercuryLogger } from './logger';
import { PermissionManager } from './permissions/permission-manager';
import { MercuryRemoteServer } from './server/remote-server';

export interface MercuryHostRuntime {
  configStore: ConfigStore;
  logger: MercuryLogger;
  screen: ScreenController;
  input: InputController;
  windows: WindowController;
  terminal: TerminalController;
  permissions: PermissionManager;
  router: FailoverRouter;
  agent: AgentRunner;
  server: MercuryRemoteServer;
  shutdown: () => Promise<void>;
}

export function createMercuryRuntime(options: {
  configPath?: string;
  electronCapture?: ElectronCaptureFn;
} = {}): MercuryHostRuntime {
  const logger = new MercuryLogger();
  const configStore = new ConfigStore(options.configPath);
  const screen = new ScreenController();
  if (options.electronCapture) {
    screen.setElectronCapture(options.electronCapture);
  }
  const input = new InputController(screen);
  const windows = new WindowController();
  const terminal = new TerminalController();
  const permissions = new PermissionManager();
  const router = new FailoverRouter({
    getProviders: () => configStore.getProviders(),
  });
  const agent = new AgentRunner({
    configStore,
    router,
    permissions,
    toolbox: { screen, input, windows, terminal },
  });

  const server = new MercuryRemoteServer({
    configStore,
    logger,
    screen,
    input,
    windows,
    terminal,
    permissions,
    router,
    agent,
    hasElectronDesktopCapturer: Boolean(options.electronCapture),
  });

  const shutdown = async () => {
    agent.stop();
    permissions.cancelAll(undefined, 'Servidor Mercury encerrado.');
    terminal.shutdown();
    await server.stop();
  };

  return {
    configStore,
    logger,
    screen,
    input,
    windows,
    terminal,
    permissions,
    router,
    agent,
    server,
    shutdown,
  };
}
