"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_PROMPT_SELECTION_COLOR = exports.DEFAULT_PROMPT_COLORS = void 0;
exports.normalizeRgb = normalizeRgb;
exports.normalizePromptColors = normalizePromptColors;
exports.applyPromptColors = applyPromptColors;
exports.DEFAULT_PROMPT_COLORS = ["#77A669", "#5B9BCD", "#C49D4A", "#A97BB9"];
exports.DEFAULT_PROMPT_SELECTION_COLOR = "#B8CFF5";
function normalizeRgb(value) {
    const hex = value.trim().replace(/^#/, "");
    return /^[\da-f]{6}$/i.test(hex) ? `#${hex.toUpperCase()}` : null;
}
function normalizePromptColors(value) {
    return exports.DEFAULT_PROMPT_COLORS.map((fallback, index) => {
        const entry = Array.isArray(value) ? value[index] : undefined;
        return typeof entry === "string" ? normalizeRgb(entry) ?? fallback : fallback;
    });
}
function applyPromptColors(root, colors, selectionColor) {
    normalizePromptColors(colors).forEach((color, index) => root.style.setProperty(`--prompt-line-color-${index}`, color));
    root.style.setProperty("--prompt-selection-color", normalizeRgb(selectionColor ?? "") ?? exports.DEFAULT_PROMPT_SELECTION_COLOR);
}
//# sourceMappingURL=prompt-colors.js.map