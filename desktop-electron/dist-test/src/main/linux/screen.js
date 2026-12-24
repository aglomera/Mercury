"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ScreenController = void 0;
const node_child_process_1 = require("node:child_process");
const promises_1 = __importDefault(require("node:fs/promises"));
const node_os_1 = __importDefault(require("node:os"));
const node_path_1 = __importDefault(require("node:path"));
const node_util_1 = require("node:util");
const execFileAsync = (0, node_util_1.promisify)(node_child_process_1.execFile);
class ScreenController {
    electronCapture;
    lastDimensions = { width: 1920, height: 1080 };
    setElectronCapture(fn) {
        this.electronCapture = fn;
    }
    getLastDimensions() {
        return { ...this.lastDimensions };
    }
    async capture(options = {}) {
        const maxWidth = Math.max(320, Math.min(2560, options.maxWidth ?? 1280));
        const quality = Math.max(30, Math.min(95, options.quality ?? 70));
        if (this.electronCapture) {
            try {
                const frame = await this.electronCapture({ maxWidth, quality });
                if (frame.width > 0 && frame.height > 0) {
                    this.lastDimensions = { width: frame.width, height: frame.height };
                }
                return frame;
            }
            catch {
                // Fall through to CLI capture helpers on Linux
            }
        }
        const tmpFile = node_path_1.default.join(node_os_1.default.tmpdir(), `mercury-shot-${Date.now()}-${Math.random().toString(16).slice(2)}.jpg`);
        try {
            const isWayland = Boolean(process.env.WAYLAND_DISPLAY && !process.env.DISPLAY);
            if (isWayland) {
                await execFileAsync('grim', ['-t', 'jpeg', '-q', String(quality), tmpFile], { timeout: 10_000 });
            }
            else {
                try {
                    await execFileAsync('scrot', ['-q', String(quality), '-o', tmpFile], { timeout: 10_000 });
                }
                catch {
                    await execFileAsync('import', ['-window', 'root', '-quality', String(quality), tmpFile], { timeout: 10_000 });
                }
            }
            const buf = await promises_1.default.readFile(tmpFile);
            const dims = await this.probeResolution();
            this.lastDimensions = dims;
            return {
                mimeType: 'image/jpeg',
                width: dims.width,
                height: dims.height,
                base64: buf.toString('base64'),
                capturedAt: new Date().toISOString(),
            };
        }
        catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            throw new Error(`Falha ao capturar tela. Verifique se há sessão gráfica ativa e scrot/grim/import instalado. Detalhe: ${msg}`);
        }
        finally {
            await promises_1.default.rm(tmpFile, { force: true }).catch(() => { });
        }
    }
    async probeResolution() {
        try {
            const { stdout } = await execFileAsync('xdotool', ['getdisplaygeometry'], { timeout: 3000 });
            const parts = stdout.trim().split(/\s+/).map((n) => Number.parseInt(n, 10));
            if (parts.length === 2 && parts[0] > 0 && parts[1] > 0) {
                return { width: parts[0], height: parts[1] };
            }
        }
        catch {
            // Keep last known dimensions
        }
        return this.lastDimensions;
    }
}
exports.ScreenController = ScreenController;
