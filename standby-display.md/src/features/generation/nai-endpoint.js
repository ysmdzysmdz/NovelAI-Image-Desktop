"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.normalizeNovelAiEndpoint = normalizeNovelAiEndpoint;
/** Accept copied API operation URLs as well as base URLs; retain custom proxy prefixes. */
function normalizeNovelAiEndpoint(value, fallback) {
    const candidate = value.trim() || fallback;
    try {
        const url = new URL(candidate);
        url.pathname = url.pathname.replace(/\/+$/, '').replace(/\/(?:ai\/(?:generate-image(?:-stream)?|upscale|augment-image)|user\/(?:data|subscription))$/, '');
        return url.toString().replace(/\/$/, '');
    }
    catch {
        return candidate.replace(/\/+$/, '');
    }
}
//# sourceMappingURL=nai-endpoint.js.map