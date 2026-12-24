"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.detectLinuxCapabilities = detectLinuxCapabilities;
const node_child_process_1 = require("node:child_process");
function hasBinary(name) {
    try {
        (0, node_child_process_1.execFileSync)('which', [name], { stdio: 'ignore' });
        return true;
    }
    catch {
        return false;
    }
}
function detectLinuxCapabilities(hasElectronDesktopCapturer) {
    const display = process.env.DISPLAY ?? null;
    const waylandDisplay = process.env.WAYLAND_DISPLAY ?? null;
    const xdgSession = (process.env.XDG_SESSION_TYPE ?? '').toLowerCase();
    let sessionType = 'unknown';
    if (xdgSession === 'wayland' || (!display && waylandDisplay)) {
        sessionType = 'wayland';
    }
    else if (xdgSession === 'x11' || display) {
        sessionType = 'x11';
    }
    else if (!display && !waylandDisplay) {
        sessionType = 'headless';
    }
    const toolNames = ['xdotool', 'ydotool', 'wmctrl', 'scrot', 'grim', 'import', 'xclip', 'wl-copy', 'ethtool', 'python3'];
    const tools = {};
    for (const name of toolNames) {
        tools[name] = hasBinary(name);
    }
    let screenCapture = 'none';
    if (hasElectronDesktopCapturer && sessionType !== 'headless') {
        screenCapture = 'electron';
    }
    else if (sessionType === 'wayland' && tools.grim) {
        screenCapture = 'grim';
    }
    else if (tools.scrot) {
        screenCapture = 'scrot';
    }
    else if (tools.import) {
        screenCapture = 'import';
    }
    else if (tools.grim) {
        screenCapture = 'grim';
    }
    let inputControl = 'none';
    if (sessionType === 'wayland' && tools.ydotool) {
        inputControl = 'ydotool';
    }
    else if (tools.xdotool) {
        inputControl = 'xdotool';
    }
    else if (tools.ydotool) {
        inputControl = 'ydotool';
    }
    let windowControl = 'none';
    if (tools.wmctrl) {
        windowControl = 'wmctrl';
    }
    else if (tools.xdotool) {
        windowControl = 'xdotool';
    }
    let clipboard = 'none';
    if (sessionType === 'wayland' && tools['wl-copy']) {
        clipboard = 'wl-copy';
    }
    else if (tools.xclip) {
        clipboard = 'xclip';
    }
    else if (tools['wl-copy']) {
        clipboard = 'wl-copy';
    }
    const warnings = [];
    if (sessionType === 'headless') {
        warnings.push('Nenhuma sessão gráfica (DISPLAY / WAYLAND_DISPLAY) detectada. Terminal e arquivos funcionam normalmente.');
    }
    if (sessionType !== 'headless' && inputControl === 'none') {
        warnings.push('Instale xdotool (X11) ou ydotool (Wayland) para controle de mouse e teclado. Execute scripts/install-debian.sh.');
    }
    if (sessionType !== 'headless' && windowControl === 'none') {
        warnings.push('Instale wmctrl ou xdotool para listar, focar e fechar janelas abertas.');
    }
    if (sessionType === 'wayland' && !tools.ydotool) {
        warnings.push('No Debian Wayland, xdotool só controla apps XWayland. Para controle global, instale ydotool e ative ydotoold.');
    }
    if (sessionType !== 'headless' && screenCapture === 'none') {
        warnings.push('Instale scrot (X11) ou grim (Wayland) como alternativa de captura de tela.');
    }
    return {
        platform: process.platform,
        sessionType,
        display,
        waylandDisplay,
        screenCapture,
        inputControl,
        windowControl,
        clipboard,
        tools,
        warnings,
    };
}
