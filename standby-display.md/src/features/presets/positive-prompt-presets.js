"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.POSITIVE_PROMPT_PRESET_IMAGE_LIMIT = void 0;
exports.stripStylePresetCommentLines = stripStylePresetCommentLines;
exports.positivePromptPresetStorageId = positivePromptPresetStorageId;
exports.normalizePositivePromptPresetCharCaptions = normalizePositivePromptPresetCharCaptions;
exports.samePositivePromptPresetCharCaptions = samePositivePromptPresetCharCaptions;
exports.defaultPositivePromptPresetName = defaultPositivePromptPresetName;
exports.uniquePositivePromptPresetName = uniquePositivePromptPresetName;
exports.samePositivePromptPreset = samePositivePromptPreset;
exports.POSITIVE_PROMPT_PRESET_IMAGE_LIMIT = 3;
const STORAGE_PREFIX = "positive-prompt-";
/** Omit whole comment lines when applying a style, keeping the saved preset intact. */
function stripStylePresetCommentLines(prompt) {
    return prompt.replace(/^\/\/[^\r\n\u2028\u2029]*(?:\r\n|[\r\n\u2028\u2029]|$)/gm, "");
}
function positivePromptPresetStorageId(id) {
    return `${STORAGE_PREFIX}${String(id ?? "").trim()}`;
}
/** Store portable character data without renderer IDs or changing prompt text. */
function normalizePositivePromptPresetCharCaptions(value) {
    if (!Array.isArray(value))
        return [];
    const coordinate = (v) => typeof v === "number" && Number.isFinite(v)
        ? Math.max(0, Math.min(1, v)) : 0.5;
    return value.filter((item) => item !== null && typeof item === "object" && !Array.isArray(item))
        .slice(0, 32).map(item => ({
        prompt: typeof item.prompt === "string" ? item.prompt : "",
        negativePrompt: typeof item.negativePrompt === "string" ? item.negativePrompt : "",
        useCoords: item.useCoords === true,
        x: coordinate(item.x),
        y: coordinate(item.y),
    }));
}
function samePositivePromptPresetCharCaptions(left, right) {
    // Keep legacy absence distinct from an explicit empty snapshot in storage.
    if ((left === undefined) !== (right === undefined))
        return false;
    return JSON.stringify(normalizePositivePromptPresetCharCaptions(left))
        === JSON.stringify(normalizePositivePromptPresetCharCaptions(right));
}
/** Use the first readable part of the prompt as the default display name.
 * This never changes the saved prompt itself. */
function defaultPositivePromptPresetName(prompt, fallbackIndex = 1) {
    const compact = String(prompt ?? "")
        .replace(/\s+/g, " ")
        .replace(/^,+|,+$/g, "")
        .trim();
    if (!compact)
        return `正面提示词 ${Math.max(1, Math.trunc(fallbackIndex) || 1)}`;
    const parts = compact.split(/[,，、;；]+/).map((part) => part.trim()).filter(Boolean);
    let candidate = parts[0] ?? compact;
    for (const part of parts.slice(1)) {
        if (`${candidate}, ${part}`.length > 28)
            break;
        candidate = `${candidate}, ${part}`;
    }
    if (candidate.length > 28) {
        candidate = candidate.slice(0, 28).replace(/\s+\S*$/, "").trim() || candidate.slice(0, 28);
    }
    candidate = candidate.trim().replace(/[,，、;；:\s]+$/g, "");
    return candidate || `正面提示词 ${Math.max(1, Math.trunc(fallbackIndex) || 1)}`;
}
function uniquePositivePromptPresetName(presets, requested, excludeId = "") {
    const base = String(requested ?? "").trim().slice(0, 120) || "正面提示词";
    const existing = new Set(presets
        .filter((preset) => preset.id !== excludeId)
        .map((preset) => preset.name.trim().toLocaleLowerCase()));
    let value = base;
    let index = 1;
    while (existing.has(value.toLocaleLowerCase()))
        value = `${base} (${index++})`;
    return { value, renamed: value !== base };
}
function samePositivePromptPreset(left, right) {
    return left.name.trim() === right.name.trim() && left.prompt === right.prompt
        && (left.negativePrompt ?? "") === (right.negativePrompt ?? "")
        && (left.stylePrompt ?? "") === (right.stylePrompt ?? "")
        && samePositivePromptPresetCharCaptions(left.charCaptions, right.charCaptions);
}
//# sourceMappingURL=positive-prompt-presets.js.map