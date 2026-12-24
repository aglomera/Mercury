"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.classifyLlmError = classifyLlmError;
const types_1 = require("./types");
const RATE_LIMIT_PATTERNS = [
    /rate[\s_-]?limit/i,
    /too many requests/i,
    /quota/i,
    /resource[\s_-]?exhausted/i,
    /insufficient[\s_-]?quota/i,
    /exceeded.*limit/i,
    /credit/i,
    /billing/i,
    /tokens? per minute/i,
    /requests? per minute/i,
    /overloaded/i,
    /capacity/i,
];
const CONTEXT_LIMIT_PATTERNS = [
    /context[\s_-]?length/i,
    /maximum context/i,
    /too many tokens/i,
    /token limit/i,
];
function classifyLlmError(err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
        return {
            shouldFailover: false,
            reason: 'Requisição cancelada pelo usuário.',
            cooldownMs: 0,
        };
    }
    const statusCode = err instanceof types_1.LlmHttpError ? err.statusCode : undefined;
    const rawMessage = err instanceof Error ? err.message : String(err);
    const body = err instanceof types_1.LlmHttpError && err.body ? err.body : '';
    const haystack = `${rawMessage}\n${body}`;
    if (statusCode === 429) {
        return {
            shouldFailover: true,
            reason: 'Limite de requisições/cota atingido (HTTP 429).',
            cooldownMs: 90_000,
            statusCode,
        };
    }
    if (statusCode === 402) {
        return {
            shouldFailover: true,
            reason: 'Créditos ou cota insuficientes (HTTP 402).',
            cooldownMs: 10 * 60_000,
            statusCode,
        };
    }
    if (statusCode !== undefined && statusCode >= 500 && statusCode <= 599) {
        return {
            shouldFailover: true,
            reason: `Erro temporário no servidor do provedor (HTTP ${statusCode}).`,
            cooldownMs: 45_000,
            statusCode,
        };
    }
    if (statusCode === 401 || statusCode === 403) {
        // Still failover so a backup API key / provider can continue the task
        return {
            shouldFailover: true,
            reason: `Falha de autenticação/permissão no provedor (HTTP ${statusCode}).`,
            cooldownMs: 5 * 60_000,
            statusCode,
        };
    }
    if (RATE_LIMIT_PATTERNS.some((re) => re.test(haystack))) {
        return {
            shouldFailover: true,
            reason: 'Cota ou limite da API atingido.',
            cooldownMs: 90_000,
            statusCode,
        };
    }
    if (CONTEXT_LIMIT_PATTERNS.some((re) => re.test(haystack))) {
        return {
            shouldFailover: true,
            reason: 'Limite de contexto atingido neste modelo.',
            cooldownMs: 15_000,
            statusCode,
        };
    }
    if (/timeout|timed out|ECONNRESET|ENOTFOUND|fetch failed|ETIMEDOUT/i.test(haystack)) {
        return {
            shouldFailover: true,
            reason: 'Timeout ou falha de conexão com o provedor.',
            cooldownMs: 30_000,
            statusCode,
        };
    }
    if (statusCode === 404) {
        return {
            shouldFailover: true,
            reason: 'Modelo ou endpoint não encontrado (HTTP 404).',
            cooldownMs: 5 * 60_000,
            statusCode,
        };
    }
    return {
        shouldFailover: true,
        reason: rawMessage.slice(0, 180) || 'Erro inesperado no provedor.',
        cooldownMs: 20_000,
        statusCode,
    };
}
