"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createMercuryRuntime = createMercuryRuntime;
const agent_runner_1 = require("./agent/agent-runner");
const config_store_1 = require("./config-store");
const input_1 = require("./linux/input");
const screen_1 = require("./linux/screen");
const terminal_1 = require("./linux/terminal");
const windows_1 = require("./linux/windows");
const failover_router_1 = require("./llm/failover-router");
const logger_1 = require("./logger");
const permission_manager_1 = require("./permissions/permission-manager");
const remote_server_1 = require("./server/remote-server");
function createMercuryRuntime(options = {}) {
    const logger = new logger_1.MercuryLogger();
    const configStore = new config_store_1.ConfigStore(options.configPath);
    const screen = new screen_1.ScreenController();
    if (options.electronCapture) {
        screen.setElectronCapture(options.electronCapture);
    }
    const input = new input_1.InputController(screen);
    const windows = new windows_1.WindowController();
    const terminal = new terminal_1.TerminalController();
    const permissions = new permission_manager_1.PermissionManager();
    const router = new failover_router_1.FailoverRouter({
        getProviders: () => configStore.getProviders(),
    });
    const agent = new agent_runner_1.AgentRunner({
        configStore,
        router,
        permissions,
        toolbox: { screen, input, windows, terminal },
    });
    const server = new remote_server_1.MercuryRemoteServer({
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
