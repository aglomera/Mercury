"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MercuryRemoteServer = void 0;
const node_crypto_1 = __importDefault(require("node:crypto"));
const node_http_1 = __importDefault(require("node:http"));
const node_url_1 = require("node:url");
const ws_1 = require("ws");
const capabilities_1 = require("../linux/capabilities");
const network_info_1 = require("../network-info");
function safeTokenEquals(provided, expected) {
    const a = Buffer.from(provided, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || a.length === 0)
        return false;
    return node_crypto_1.default.timingSafeEqual(a, b);
}
class MercuryRemoteServer {
    deps;
    httpServer = null;
    wss = null;
    clients = new Map();
    streamTimer = null;
    streamInFlight = false;
    boundPort = 0;
    constructor(deps) {
        this.deps = deps;
        this.wireEvents();
    }
    wireEvents() {
        this.deps.terminal.on('output', (payload) => this.broadcast('terminal.output', payload));
        this.deps.terminal.on('exit', (payload) => this.broadcast('terminal.exit', payload));
        this.deps.agent.on('updated', (task) => this.broadcast('agent.updated', { task }));
        this.deps.agent.on('step', (payload) => this.broadcast('agent.step', payload));
        this.deps.permissions.on('requested', (request) => this.broadcast('permission.requested', { request }));
        this.deps.permissions.on('resolved', (payload) => this.broadcast('permission.resolved', payload));
        this.deps.router.on('failover', (event) => this.broadcast('llm.failover', event));
        this.deps.logger.on('entry', (entry) => this.broadcast('system.log', { entry }));
    }
    getPort() {
        return this.boundPort;
    }
    getConnectedClientCount() {
        let count = 0;
        for (const meta of this.clients.values()) {
            if (meta.authenticated)
                count += 1;
        }
        return count;
    }
    isStreamingScreen() {
        return this.streamTimer !== null;
    }
    getStatus() {
        const cfg = this.deps.configStore.get();
        return {
            deviceName: cfg.deviceName,
            version: '0.1.0',
            bindHost: cfg.bindHost,
            port: this.boundPort || cfg.port,
            wolPort: cfg.wolPort,
            defaultMode: cfg.defaultMode,
            connectedClients: this.getConnectedClientCount(),
            capabilities: (0, capabilities_1.detectLinuxCapabilities)(this.deps.hasElectronDesktopCapturer),
            network: (0, network_info_1.listNetworkInterfaces)(),
            activeTask: this.deps.agent.getActiveTask(),
            pendingPermissions: this.deps.permissions.listPending(),
            providers: this.deps.router.listPublicProviders(),
            streamingScreen: this.isStreamingScreen(),
        };
    }
    async start() {
        const cfg = this.deps.configStore.get();
        this.httpServer = node_http_1.default.createServer((req, res) => this.handleHttp(req, res));
        this.wss = new ws_1.WebSocketServer({ server: this.httpServer, path: '/ws', maxPayload: 12 * 1024 * 1024 });
        this.wss.on('connection', (ws, req) => this.handleConnection(ws, req));
        await new Promise((resolve, reject) => {
            this.httpServer.once('error', reject);
            this.httpServer.listen(cfg.port, cfg.bindHost, () => resolve());
        });
        const addr = this.httpServer.address();
        this.boundPort = typeof addr === 'object' && addr ? addr.port : cfg.port;
        this.deps.logger.info('server', `Mercury escutando em ${cfg.bindHost}:${this.boundPort} (WS /ws)`);
        return { host: cfg.bindHost, port: this.boundPort };
    }
    async stop() {
        this.stopScreenStream();
        for (const [ws, meta] of this.clients.entries()) {
            if (meta.authTimer)
                clearTimeout(meta.authTimer);
            ws.close(1001, 'Server shutting down');
        }
        this.clients.clear();
        if (this.wss) {
            await new Promise((resolve) => this.wss.close(() => resolve()));
            this.wss = null;
        }
        if (this.httpServer) {
            await new Promise((resolve) => this.httpServer.close(() => resolve()));
            this.httpServer = null;
        }
    }
    broadcast(event, data) {
        const msg = {
            type: 'event',
            event,
            timestamp: new Date().toISOString(),
            data,
        };
        const serialized = JSON.stringify(msg);
        for (const [ws, meta] of this.clients.entries()) {
            if (meta.authenticated && ws.readyState === ws_1.WebSocket.OPEN) {
                ws.send(serialized);
            }
        }
    }
    handleHttp(req, res) {
        const url = new node_url_1.URL(req.url ?? '/', 'http://localhost');
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        if (url.pathname === '/api/health' && req.method === 'GET') {
            res.writeHead(200);
            res.end(JSON.stringify({
                ok: true,
                service: 'mercury-desktop',
                version: '0.1.0',
                deviceName: this.deps.configStore.get().deviceName,
            }));
            return;
        }
        if (url.pathname === '/api/status' && req.method === 'GET') {
            const auth = req.headers.authorization ?? '';
            const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
            if (!safeTokenEquals(token, this.deps.configStore.get().pairingToken)) {
                res.writeHead(401);
                res.end(JSON.stringify({ ok: false, error: 'Token inválido.' }));
                return;
            }
            res.writeHead(200);
            res.end(JSON.stringify({ ok: true, status: this.getStatus() }));
            return;
        }
        res.writeHead(404);
        res.end(JSON.stringify({ ok: false, error: 'Rota não encontrada.' }));
    }
    handleConnection(ws, req) {
        const parsedUrl = new node_url_1.URL(req.url ?? '/ws', 'http://localhost');
        const queryToken = parsedUrl.searchParams.get('token') ?? '';
        const tokenOk = safeTokenEquals(queryToken, this.deps.configStore.get().pairingToken);
        const meta = {
            authenticated: tokenOk,
            clientName: parsedUrl.searchParams.get('client') ?? 'Mercury Client',
            platform: parsedUrl.searchParams.get('platform') ?? 'unknown',
        };
        if (!tokenOk) {
            meta.authTimer = setTimeout(() => {
                if (!meta.authenticated && ws.readyState === ws_1.WebSocket.OPEN) {
                    ws.close(4001, 'Authentication timeout');
                }
            }, 5000);
        }
        else {
            this.deps.logger.info('ws', `Cliente autenticado via token: ${meta.clientName}`);
        }
        this.clients.set(ws, meta);
        ws.on('message', async (raw) => {
            let request;
            try {
                request = JSON.parse(raw.toString('utf8'));
            }
            catch {
                this.send(ws, { type: 'response', ok: false, error: 'JSON inválido.' });
                return;
            }
            if (!meta.authenticated) {
                if (request.type !== 'auth') {
                    this.send(ws, {
                        type: 'response',
                        replyTo: request.id,
                        ok: false,
                        error: 'Autenticação necessária.',
                    });
                    return;
                }
                const provided = String(request.payload?.token ?? '');
                if (!safeTokenEquals(provided, this.deps.configStore.get().pairingToken)) {
                    this.send(ws, {
                        type: 'response',
                        replyTo: request.id,
                        ok: false,
                        error: 'Token de pareamento inválido.',
                    });
                    ws.close(4003, 'Invalid token');
                    return;
                }
                meta.authenticated = true;
                meta.clientName = String(request.payload?.clientName ?? 'Mercury Client');
                meta.platform = String(request.payload?.platform ?? 'android');
                if (meta.authTimer) {
                    clearTimeout(meta.authTimer);
                    meta.authTimer = undefined;
                }
                this.deps.logger.info('ws', `Cliente conectado: ${meta.clientName} (${meta.platform})`);
                this.send(ws, {
                    type: 'response',
                    replyTo: request.id,
                    ok: true,
                    data: { status: this.getStatus() },
                });
                return;
            }
            try {
                const data = await this.dispatch(request.type, request.payload ?? {});
                this.send(ws, { type: 'response', replyTo: request.id, ok: true, data });
            }
            catch (err) {
                const msg = err instanceof Error ? err.message : String(err);
                this.send(ws, { type: 'response', replyTo: request.id, ok: false, error: msg });
            }
        });
        ws.on('close', () => {
            if (meta.authTimer)
                clearTimeout(meta.authTimer);
            this.clients.delete(ws);
            if (this.getConnectedClientCount() === 0) {
                this.stopScreenStream();
            }
        });
    }
    send(ws, payload) {
        if (ws.readyState === ws_1.WebSocket.OPEN) {
            ws.send(JSON.stringify(payload));
        }
    }
    startScreenStream(fps = 2, quality = 55, maxWidth = 1024) {
        this.stopScreenStream();
        const clampedFps = Math.max(0.5, Math.min(10, fps));
        const intervalMs = Math.round(1000 / clampedFps);
        this.streamTimer = setInterval(async () => {
            if (this.streamInFlight || this.getConnectedClientCount() === 0)
                return;
            this.streamInFlight = true;
            try {
                const frame = await this.deps.screen.capture({ quality, maxWidth });
                this.broadcast('screen.frame', frame);
            }
            catch (err) {
                const msg = err instanceof Error ? err.message : String(err);
                this.deps.logger.warn('screen', msg);
            }
            finally {
                this.streamInFlight = false;
            }
        }, intervalMs);
    }
    stopScreenStream() {
        if (this.streamTimer) {
            clearInterval(this.streamTimer);
            this.streamTimer = null;
        }
    }
    async dispatch(type, payload) {
        switch (type) {
            case 'ping':
                return { pong: true, time: new Date().toISOString() };
            case 'system.status':
                return this.getStatus();
            case 'system.pairing_info':
                return (0, network_info_1.buildPairingInfo)(this.deps.configStore.get());
            case 'screen.capture':
                return this.deps.screen.capture({
                    quality: typeof payload.quality === 'number' ? payload.quality : 65,
                    maxWidth: typeof payload.maxWidth === 'number' ? payload.maxWidth : 1280,
                });
            case 'screen.stream.start':
                this.startScreenStream(typeof payload.fps === 'number' ? payload.fps : 2, typeof payload.quality === 'number' ? payload.quality : 55, typeof payload.maxWidth === 'number' ? payload.maxWidth : 1024);
                return { streaming: true };
            case 'screen.stream.stop':
                this.stopScreenStream();
                return { streaming: false };
            case 'input.mouse_move':
                return this.deps.input.moveMouse(Number(payload.x), Number(payload.y), Boolean(payload.normalized));
            case 'input.mouse_click':
                return this.deps.input.clickMouse({
                    x: typeof payload.x === 'number' ? payload.x : undefined,
                    y: typeof payload.y === 'number' ? payload.y : undefined,
                    button: payload.button ?? 'left',
                    clicks: typeof payload.clicks === 'number' ? payload.clicks : 1,
                    normalized: Boolean(payload.normalized),
                });
            case 'input.mouse_drag':
                await this.deps.input.dragMouse({
                    fromX: Number(payload.fromX),
                    fromY: Number(payload.fromY),
                    toX: Number(payload.toX),
                    toY: Number(payload.toY),
                    button: payload.button ?? 'left',
                    normalized: Boolean(payload.normalized),
                });
                return { ok: true };
            case 'input.mouse_scroll':
                await this.deps.input.scroll(Number(payload.deltaY ?? 0), Number(payload.deltaX ?? 0));
                return { ok: true };
            case 'input.key_type':
                await this.deps.input.typeText(String(payload.text ?? ''));
                return { ok: true };
            case 'input.key_press':
                await this.deps.input.pressKeys(Array.isArray(payload.keys) ? payload.keys.map(String) : []);
                return { ok: true };
            case 'windows.list':
                return this.deps.windows.listWindows();
            case 'windows.focus':
                await this.deps.windows.focusWindow(String(payload.id ?? ''));
                return { ok: true };
            case 'windows.close':
                await this.deps.windows.closeWindow(String(payload.id ?? ''));
                return { ok: true };
            case 'apps.launch':
                return this.deps.windows.launchApp(String(payload.command ?? ''), Array.isArray(payload.args) ? payload.args.map(String) : []);
            case 'terminal.exec':
                return this.deps.terminal.exec(String(payload.command ?? ''), {
                    cwd: typeof payload.cwd === 'string' ? payload.cwd : undefined,
                    timeoutMs: typeof payload.timeoutMs === 'number' ? payload.timeoutMs : undefined,
                });
            case 'terminal.start':
                return this.deps.terminal.startSession(typeof payload.cwd === 'string' ? payload.cwd : undefined);
            case 'terminal.input':
                this.deps.terminal.sendInput(String(payload.sessionId ?? ''), String(payload.data ?? ''));
                return { ok: true };
            case 'terminal.interrupt':
                this.deps.terminal.interruptSession(String(payload.sessionId ?? ''));
                return { ok: true };
            case 'terminal.close':
                this.deps.terminal.closeSession(String(payload.sessionId ?? ''));
                return { ok: true };
            case 'agent.start':
                return this.deps.agent.start({
                    prompt: String(payload.prompt ?? ''),
                    mode: payload.mode === 'full_autonomy' || payload.mode === 'always_ask' ? payload.mode : undefined,
                    includeScreenshot: Boolean(payload.includeScreenshot),
                });
            case 'agent.stop':
                return { stopped: this.deps.agent.stop(typeof payload.taskId === 'string' ? payload.taskId : undefined) };
            case 'agent.state':
                return { task: this.deps.agent.getActiveTask(), pending: this.deps.permissions.listPending() };
            case 'agent.set_mode': {
                const mode = payload.mode === 'full_autonomy' ? 'full_autonomy' : 'always_ask';
                const scope = payload.scope === 'global' ? 'global' : 'task';
                if (scope === 'global') {
                    this.deps.configStore.setDefaultMode(mode);
                }
                this.deps.agent.setTaskMode(mode);
                return { mode, scope };
            }
            case 'permission.list':
                return this.deps.permissions.listPending();
            case 'permission.respond': {
                const decision = payload.decision;
                if (decision !== 'allow_once' && decision !== 'allow_task' && decision !== 'deny') {
                    throw new Error('Decisão de permissão inválida.');
                }
                const ok = this.deps.permissions.respond(String(payload.requestId ?? ''), decision, typeof payload.reason === 'string' ? payload.reason : undefined);
                return { ok };
            }
            case 'llm.list':
                return this.deps.router.listPublicProviders();
            case 'llm.upsert': {
                const input = payload.provider;
                if (!input)
                    throw new Error('Dados do provedor ausentes.');
                this.deps.configStore.upsertProvider(input);
                const providers = this.deps.router.listPublicProviders();
                this.broadcast('llm.config_changed', { providers });
                return providers;
            }
            case 'llm.delete': {
                this.deps.configStore.deleteProvider(String(payload.id ?? ''));
                const providers = this.deps.router.listPublicProviders();
                this.broadcast('llm.config_changed', { providers });
                return providers;
            }
            case 'llm.reorder': {
                const ids = Array.isArray(payload.ids) ? payload.ids.map(String) : [];
                this.deps.configStore.reorderProviders(ids);
                const providers = this.deps.router.listPublicProviders();
                this.broadcast('llm.config_changed', { providers });
                return providers;
            }
            case 'llm.test':
                return this.deps.router.testProvider(String(payload.id ?? ''));
            default:
                throw new Error(`Comando desconhecido: ${type}`);
        }
    }
}
exports.MercuryRemoteServer = MercuryRemoteServer;
