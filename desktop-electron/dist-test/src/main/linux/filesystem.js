"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.listDirectory = listDirectory;
exports.readTextFile = readTextFile;
exports.writeTextFile = writeTextFile;
const promises_1 = __importDefault(require("node:fs/promises"));
const node_os_1 = __importDefault(require("node:os"));
const node_path_1 = __importDefault(require("node:path"));
const MAX_READ_BYTES = 128 * 1024;
function resolvePath(target) {
    const trimmed = target.trim();
    if (!trimmed || trimmed === '~')
        return node_os_1.default.homedir();
    if (trimmed.startsWith('~/'))
        return node_path_1.default.join(node_os_1.default.homedir(), trimmed.slice(2));
    return node_path_1.default.resolve(trimmed);
}
async function listDirectory(dirPath) {
    const resolved = resolvePath(dirPath);
    const entries = await promises_1.default.readdir(resolved, { withFileTypes: true });
    const results = [];
    for (const entry of entries.slice(0, 200)) {
        let size = 0;
        if (entry.isFile()) {
            try {
                const stat = await promises_1.default.stat(node_path_1.default.join(resolved, entry.name));
                size = stat.size;
            }
            catch {
                size = 0;
            }
        }
        results.push({
            name: entry.name,
            type: entry.isDirectory() ? 'dir' : 'file',
            size,
        });
    }
    return results;
}
async function readTextFile(filePath) {
    const resolved = resolvePath(filePath);
    const handle = await promises_1.default.open(resolved, 'r');
    try {
        const stat = await handle.stat();
        const readSize = Math.min(stat.size, MAX_READ_BYTES);
        const buffer = Buffer.alloc(readSize);
        await handle.read(buffer, 0, readSize, 0);
        return {
            path: resolved,
            content: buffer.toString('utf8'),
            truncated: stat.size > MAX_READ_BYTES,
        };
    }
    finally {
        await handle.close();
    }
}
async function writeTextFile(filePath, content) {
    const resolved = resolvePath(filePath);
    await promises_1.default.mkdir(node_path_1.default.dirname(resolved), { recursive: true });
    const buf = Buffer.from(content, 'utf8');
    await promises_1.default.writeFile(resolved, buf);
    return { path: resolved, bytesWritten: buf.byteLength };
}
