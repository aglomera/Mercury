"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LlmHttpError = void 0;
class LlmHttpError extends Error {
    statusCode;
    body;
    constructor(message, statusCode, body) {
        super(message);
        this.name = 'LlmHttpError';
        this.statusCode = statusCode;
        this.body = body;
    }
}
exports.LlmHttpError = LlmHttpError;
