"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = require("node:test");
const error_classifier_1 = require("../src/main/llm/error-classifier");
const types_1 = require("../src/main/llm/types");
(0, node_test_1.describe)('classifyLlmError', () => {
    (0, node_test_1.it)('fails over on HTTP 429 rate limit', () => {
        const result = (0, error_classifier_1.classifyLlmError)(new types_1.LlmHttpError('Too Many Requests', 429));
        strict_1.default.equal(result.shouldFailover, true);
        strict_1.default.equal(result.statusCode, 429);
        strict_1.default.ok(result.cooldownMs > 0);
    });
    (0, node_test_1.it)('fails over on HTTP 402 quota/credits exhausted', () => {
        const result = (0, error_classifier_1.classifyLlmError)(new types_1.LlmHttpError('Payment required', 402));
        strict_1.default.equal(result.shouldFailover, true);
        strict_1.default.equal(result.statusCode, 402);
    });
    (0, node_test_1.it)('fails over on RESOURCE_EXHAUSTED body', () => {
        const result = (0, error_classifier_1.classifyLlmError)(new types_1.LlmHttpError('API error', 400, '{"error":{"status":"RESOURCE_EXHAUSTED"}}'));
        strict_1.default.equal(result.shouldFailover, true);
    });
    (0, node_test_1.it)('fails over on context length overflow', () => {
        const result = (0, error_classifier_1.classifyLlmError)(new Error('maximum context length exceeded'));
        strict_1.default.equal(result.shouldFailover, true);
    });
    (0, node_test_1.it)('fails over on 503 server error', () => {
        const result = (0, error_classifier_1.classifyLlmError)(new types_1.LlmHttpError('Unavailable', 503));
        strict_1.default.equal(result.shouldFailover, true);
        strict_1.default.equal(result.statusCode, 503);
    });
    (0, node_test_1.it)('does not fail over when aborted by user', () => {
        const result = (0, error_classifier_1.classifyLlmError)(new DOMException('Aborted', 'AbortError'));
        strict_1.default.equal(result.shouldFailover, false);
    });
});
