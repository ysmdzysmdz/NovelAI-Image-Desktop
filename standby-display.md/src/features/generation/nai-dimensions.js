"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.NAI_MAX_DIMENSION = exports.NAI_MAX_PIXEL_AREA = exports.NAI_MIN_DIMENSION = exports.NAI_DIMENSION_STEP = void 0;
exports.snapNAIDimension = snapNAIDimension;
exports.maxNAIDimensionFor = maxNAIDimensionFor;
exports.snapNAIDimensionWithinArea = snapNAIDimensionWithinArea;
exports.fitNAIImageSize = fitNAIImageSize;
exports.adaptiveNAIImageSize = adaptiveNAIImageSize;
exports.resolveNAIEnhanceOutputSize = resolveNAIEnhanceOutputSize;
exports.isNAIDimension = isNAIDimension;
exports.isNAIImageSize = isNAIImageSize;
/** NovelAI generation dimensions are expressed in 64-pixel blocks. */
exports.NAI_DIMENSION_STEP = 64;
exports.NAI_MIN_DIMENSION = 64;
/** Current official custom-size ceiling: the pair may not exceed 3 Mi pixels. */
exports.NAI_MAX_PIXEL_AREA = 3_145_728;
/** A single side can consume the whole area only when the other side is 64. */
exports.NAI_MAX_DIMENSION = exports.NAI_MAX_PIXEL_AREA / exports.NAI_MIN_DIMENSION;
function snapNAIDimension(value, fallback = 1024) {
    const parsed = typeof value === "number" ? value : Number(value);
    if (!Number.isFinite(parsed))
        return snapNAIDimension(fallback, 1024);
    return Math.min(exports.NAI_MAX_DIMENSION, Math.max(exports.NAI_MIN_DIMENSION, Math.round(parsed / exports.NAI_DIMENSION_STEP) * exports.NAI_DIMENSION_STEP));
}
function maxNAIDimensionFor(pairedDimension) {
    const paired = snapNAIDimension(pairedDimension, exports.NAI_MIN_DIMENSION);
    return Math.max(exports.NAI_MIN_DIMENSION, Math.floor(exports.NAI_MAX_PIXEL_AREA / paired / exports.NAI_DIMENSION_STEP) *
        exports.NAI_DIMENSION_STEP);
}
/**
 * Commit one completed field while respecting the official total-pixel cap.
 * Callers intentionally invoke this on blur/Enter, never for each keystroke.
 */
function snapNAIDimensionWithinArea(value, pairedDimension, fallback = 1024) {
    return Math.min(snapNAIDimension(value, fallback), maxNAIDimensionFor(pairedDimension));
}
function fitNAIImageSize(width, height, fallback = { width: 832, height: 1216 }) {
    const snapped = {
        width: snapNAIDimension(width, fallback.width),
        height: snapNAIDimension(height, fallback.height),
    };
    if (snapped.width * snapped.height <= exports.NAI_MAX_PIXEL_AREA)
        return snapped;
    const scale = Math.sqrt(exports.NAI_MAX_PIXEL_AREA / (snapped.width * snapped.height));
    return {
        width: Math.max(exports.NAI_MIN_DIMENSION, Math.floor((snapped.width * scale) / exports.NAI_DIMENSION_STEP) *
            exports.NAI_DIMENSION_STEP),
        height: Math.max(exports.NAI_MIN_DIMENSION, Math.floor((snapped.height * scale) / exports.NAI_DIMENSION_STEP) *
            exports.NAI_DIMENSION_STEP),
    };
}
function adaptiveNAIImageSize(width, height, fallback = { width: 832, height: 1216 }) {
    return fitNAIImageSize(width, height, fallback);
}
/**
 * Resolve the requested Enhance output without silently shrinking it. This is
 * used by the 2x Enhance path so an oversized request can be stopped locally.
 */
function resolveNAIEnhanceOutputSize(width, height, scale, fallback = { width: 832, height: 1216 }) {
    const parsedScale = Number(scale);
    const safeScale = Number.isFinite(parsedScale)
        ? Math.max(1, parsedScale)
        : 1;
    const output = {
        width: snapNAIDimension(Number(width) * safeScale, fallback.width),
        height: snapNAIDimension(Number(height) * safeScale, fallback.height),
    };
    return {
        ...output,
        exceedsLimit: output.width * output.height > exports.NAI_MAX_PIXEL_AREA,
    };
}
function isNAIDimension(value) {
    const parsed = Number(value);
    return (Number.isInteger(parsed) &&
        parsed >= exports.NAI_MIN_DIMENSION &&
        parsed <= exports.NAI_MAX_DIMENSION &&
        parsed % exports.NAI_DIMENSION_STEP === 0);
}
function isNAIImageSize(size) {
    return (isNAIDimension(size.width) &&
        isNAIDimension(size.height) &&
        size.width * size.height <= exports.NAI_MAX_PIXEL_AREA);
}
//# sourceMappingURL=nai-dimensions.js.map