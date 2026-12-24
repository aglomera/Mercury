"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.InputController = void 0;
const node_child_process_1 = require("node:child_process");
const node_util_1 = require("node:util");
const execFileAsync = (0, node_util_1.promisify)(node_child_process_1.execFile);
const BUTTON_CODE = {
    left: '1',
    middle: '2',
    right: '3',
};
const KEY_ALIAS_XDOTOOL = {
    ctrl: 'ctrl',
    control: 'ctrl',
    alt: 'alt',
    shift: 'shift',
    super: 'super',
    meta: 'super',
    win: 'super',
    enter: 'Return',
    return: 'Return',
    esc: 'Escape',
    escape: 'Escape',
    tab: 'Tab',
    space: 'space',
    backspace: 'BackSpace',
    delete: 'Delete',
    del: 'Delete',
    up: 'Up',
    down: 'Down',
    left: 'Left',
    right: 'Right',
    home: 'Home',
    end: 'End',
    pageup: 'Page_Up',
    pagedown: 'Page_Down',
};
function mapKeyForXdotool(key) {
    const lower = key.trim().toLowerCase();
    return KEY_ALIAS_XDOTOOL[lower] ?? key.trim();
}
class InputController {
    screen;
    constructor(screen) {
        this.screen = screen;
    }
    resolveCoords(x, y, normalized = false) {
        if (!normalized) {
            return { x: Math.round(x), y: Math.round(y) };
        }
        const dims = this.screen.getLastDimensions();
        const clampedX = Math.max(0, Math.min(1, x));
        const clampedY = Math.max(0, Math.min(1, y));
        return {
            x: Math.round(clampedX * Math.max(1, dims.width - 1)),
            y: Math.round(clampedY * Math.max(1, dims.height - 1)),
        };
    }
    async moveMouse(x, y, normalized = false) {
        const pos = this.resolveCoords(x, y, normalized);
        await execFileAsync('xdotool', ['mousemove', '--sync', String(pos.x), String(pos.y)], { timeout: 5000 });
        return pos;
    }
    async clickMouse(options) {
        const button = options.button ?? 'left';
        const clicks = Math.max(1, Math.min(3, options.clicks ?? 1));
        let pos;
        if (typeof options.x === 'number' && typeof options.y === 'number') {
            pos = await this.moveMouse(options.x, options.y, options.normalized);
        }
        await execFileAsync('xdotool', ['click', '--repeat', String(clicks), '--delay', '50', BUTTON_CODE[button]], {
            timeout: 5000,
        });
        return { ...pos, button, clicks };
    }
    async dragMouse(options) {
        const button = BUTTON_CODE[options.button ?? 'left'];
        const from = this.resolveCoords(options.fromX, options.fromY, options.normalized);
        const to = this.resolveCoords(options.toX, options.toY, options.normalized);
        await execFileAsync('xdotool', [
            'mousemove',
            '--sync',
            String(from.x),
            String(from.y),
            'mousedown',
            button,
            'mousemove',
            '--sync',
            String(to.x),
            String(to.y),
            'mouseup',
            button,
        ], { timeout: 8000 });
    }
    async scroll(deltaY, deltaX = 0) {
        const stepsY = Math.min(15, Math.max(1, Math.abs(Math.round(deltaY))));
        if (deltaY !== 0) {
            const btn = deltaY > 0 ? '5' : '4'; // 4 = up, 5 = down
            await execFileAsync('xdotool', ['click', '--repeat', String(stepsY), '--delay', '20', btn], {
                timeout: 5000,
            });
        }
        if (deltaX !== 0) {
            const stepsX = Math.min(15, Math.max(1, Math.abs(Math.round(deltaX))));
            const btn = deltaX > 0 ? '7' : '6'; // 6 = left, 7 = right
            await execFileAsync('xdotool', ['click', '--repeat', String(stepsX), '--delay', '20', btn], {
                timeout: 5000,
            });
        }
    }
    async typeText(text) {
        if (!text)
            return;
        await execFileAsync('xdotool', ['type', '--clearmodifiers', '--delay', '10', '--', text], {
            timeout: Math.max(5000, text.length * 40),
        });
    }
    async pressKeys(keys) {
        const cleaned = keys.map(mapKeyForXdotool).filter(Boolean);
        if (cleaned.length === 0)
            return;
        const combo = cleaned.join('+');
        await execFileAsync('xdotool', ['key', '--clearmodifiers', combo], { timeout: 5000 });
    }
}
exports.InputController = InputController;
