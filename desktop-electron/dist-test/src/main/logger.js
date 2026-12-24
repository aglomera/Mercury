"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MercuryLogger = void 0;
const node_crypto_1 = __importDefault(require("node:crypto"));
const node_events_1 = require("node:events");
class MercuryLogger extends node_events_1.EventEmitter {
    entries = [];
    maxEntries;
    constructor(maxEntries = 300) {
        super();
        this.maxEntries = maxEntries;
    }
    info(scope, message) {
        this.push('info', scope, message);
    }
    warn(scope, message) {
        this.push('warn', scope, message);
    }
    error(scope, message) {
        this.push('error', scope, message);
    }
    list() {
        return [...this.entries];
    }
    push(level, scope, message) {
        const entry = {
            id: node_crypto_1.default.randomUUID(),
            level,
            scope,
            message,
            timestamp: new Date().toISOString(),
        };
        this.entries.push(entry);
        if (this.entries.length > this.maxEntries) {
            this.entries.shift();
        }
        this.emit('entry', entry);
        const prefix = `[${entry.timestamp}] [${level.toUpperCase()}] [${scope}]`;
        if (level === 'error') {
            console.error(prefix, message);
        }
        else if (level === 'warn') {
            console.warn(prefix, message);
        }
        else {
            console.log(prefix, message);
        }
    }
}
exports.MercuryLogger = MercuryLogger;
