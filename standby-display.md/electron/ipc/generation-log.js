"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.generationAnlasSpent = generationAnlasSpent;
exports.parseGenerationLogLine = parseGenerationLogLine;
function generationAnlasSpent(before, after) {
    if (typeof before !== "number" || typeof after !== "number" ||
        !Number.isFinite(before) || !Number.isFinite(after) || before < 0 || after < 0 || after > before)
        return null;
    return before - after;
}
/** Old unstructured lines and incomplete writes cannot become success records. */
function parseGenerationLogLine(line) {
    const prefix = /^\[[^\]\r\n]+\] \[GENERATION\] /;
    const match = prefix.exec(line);
    if (!match)
        return null;
    try {
        const value = JSON.parse(line.slice(match[0].length));
        if (!value || typeof value.id !== "string" || typeof value.timestamp !== "string" ||
            !["success", "failure"].includes(value.status) || !Number.isFinite(value.seed) ||
            typeof value.stylePrompt !== "string" || typeof value.model !== "string" ||
            ![value.width, value.height, value.steps, value.durationMs].every(Number.isFinite) ||
            !Array.isArray(value.imagePaths) || !value.imagePaths.every((item) => typeof item === "string") ||
            typeof value.message !== "string" ||
            (value.anlasSpent != null && (!Number.isFinite(value.anlasSpent) || value.anlasSpent < 0)))
            return null;
        return value;
    }
    catch {
        return null;
    }
}
//# sourceMappingURL=generation-log.js.map