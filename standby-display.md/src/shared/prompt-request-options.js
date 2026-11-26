"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PROMPT_REQUEST_OPTION_KEYS = void 0;
exports.normalizePromptRequestOptions = normalizePromptRequestOptions;
exports.resolvePromptRequestOptions = resolvePromptRequestOptions;
exports.PROMPT_REQUEST_OPTION_KEYS = [
    "appendStyleNewline",
    "expandWildcards",
    "stripComments",
    "retryCharacterPrompts",
];
function normalizePromptRequestOptions(value) {
    if (!value || typeof value !== "object" || Array.isArray(value))
        return undefined;
    const input = value;
    const options = {};
    for (const key of exports.PROMPT_REQUEST_OPTION_KEYS) {
        if (typeof input[key] === "boolean")
            options[key] = input[key];
    }
    // The old deduplication switch was the editor's opt-out. Fall back to the
    // old spacing switch for saved options that never specified deduplication.
    const normalizeTags = [input.normalizeTags, input.deduplicateTags, input.normalizeTagSpacing]
        .find(value => typeof value === "boolean");
    if (typeof normalizeTags === "boolean")
        options.normalizeTags = normalizeTags;
    if (options.stripComments !== undefined)
        options.stripComments = true;
    return Object.keys(options).length > 0 ? options : undefined;
}
function resolvePromptRequestOptions(params, defaultStyleNewline = true) {
    const normalize = params.preservePromptText !== true;
    return {
        normalizeTags: normalize,
        appendStyleNewline: defaultStyleNewline,
        expandWildcards: normalize,
        retryCharacterPrompts: true,
        ...normalizePromptRequestOptions(params.promptRequestOptions),
        stripComments: true,
    };
}
//# sourceMappingURL=prompt-request-options.js.map