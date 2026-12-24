"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.WindowController = void 0;
const node_child_process_1 = require("node:child_process");
const node_util_1 = require("node:util");
const execFileAsync = (0, node_util_1.promisify)(node_child_process_1.execFile);
class WindowController {
    async listWindows() {
        try {
            const { stdout } = await execFileAsync('wmctrl', ['-lpx'], { timeout: 5000 });
            return stdout
                .split('\n')
                .map((line) => line.trim())
                .filter(Boolean)
                .map((line) => {
                const match = line.match(/^(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(.*)$/);
                if (!match) {
                    return null;
                }
                const [, id, desktop, pidStr, wmClass, , title] = match;
                const pid = Number.parseInt(pidStr, 10);
                return {
                    id,
                    desktop,
                    pid: Number.isNaN(pid) ? undefined : pid,
                    wmClass,
                    title: title.trim() || wmClass,
                };
            })
                .filter((item) => item !== null);
        }
        catch {
            return this.listWindowsWithXdotool();
        }
    }
    async listWindowsWithXdotool() {
        try {
            const { stdout } = await execFileAsync('xdotool', ['search', '--onlyvisible', '--name', '.'], {
                timeout: 5000,
            });
            const ids = stdout.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 40);
            const result = [];
            for (const id of ids) {
                try {
                    const { stdout: title } = await execFileAsync('xdotool', ['getwindowname', id], { timeout: 2000 });
                    if (title.trim()) {
                        result.push({ id, title: title.trim(), desktop: '0' });
                    }
                }
                catch {
                    // Skip transient windows
                }
            }
            return result;
        }
        catch {
            return [];
        }
    }
    async focusWindow(id) {
        if (!id.trim())
            throw new Error('ID da janela inválido.');
        try {
            await execFileAsync('wmctrl', ['-ia', id], { timeout: 5000 });
        }
        catch {
            await execFileAsync('xdotool', ['windowactivate', '--sync', id], { timeout: 5000 });
        }
    }
    async closeWindow(id) {
        if (!id.trim())
            throw new Error('ID da janela inválido.');
        try {
            await execFileAsync('wmctrl', ['-ic', id], { timeout: 5000 });
        }
        catch {
            await execFileAsync('xdotool', ['windowclose', id], { timeout: 5000 });
        }
    }
    async launchApp(command, args = []) {
        const trimmed = command.trim();
        if (!trimmed) {
            throw new Error('Informe o nome ou comando do aplicativo.');
        }
        if (trimmed.includes('\n') || trimmed.includes('\0')) {
            throw new Error('Comando inválido.');
        }
        const child = (0, node_child_process_1.spawn)(trimmed, args, {
            detached: true,
            stdio: 'ignore',
            shell: false,
            env: process.env,
        });
        await new Promise((resolve, reject) => {
            child.once('error', reject);
            child.once('spawn', () => resolve());
        });
        child.unref();
        return { launched: [trimmed, ...args].join(' '), pid: child.pid };
    }
}
exports.WindowController = WindowController;
