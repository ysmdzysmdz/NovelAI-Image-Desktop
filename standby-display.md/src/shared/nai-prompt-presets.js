"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.qualityTags = qualityTags;
exports.ucPresetText = ucPresetText;
const types_1 = require("./types");
function normalizeModel(model) {
    return model.replace(/-inpainting$/, "");
}
function qualityTags(model, preset = "standard", positivePrompt = "") {
    if (preset === "none")
        return "";
    let tags = "";
    if (preset === "light" && (0, types_1.isNAIV5Model)(model)) {
        tags = "very aesthetic, amazing quality, no text";
    }
    else {
        tags = switchQualityTags(model);
    }
    // NovelAI's official quality presets contain `no text`. Keeping it beside
    // V5's explicit `Text:` directive makes the request contradict itself and
    // measurably suppresses requested lettering.
    if (/(?:^|[\s,;|])Text\s*:\s*\S/i.test(positivePrompt)) {
        tags = tags
            .split(",")
            .map((tag) => tag.trim())
            .filter((tag) => !/^no text$/i.test(tag))
            .join(", ");
    }
    return tags;
}
function switchQualityTags(model) {
    switch (normalizeModel(model)) {
        case "nai-diffusion-5-full-medium":
        case "nai-diffusion-5-full":
        case "nai-diffusion-5-curated":
            return "very aesthetic, masterpiece, no text";
        case "nai-diffusion-4-5-full":
            return "very aesthetic, masterpiece, no text";
        case "nai-diffusion-4-5-curated":
            return "very aesthetic, masterpiece, no text, -0.8::feet::, rating:general";
        case "nai-diffusion-4-full":
            return "no text, best quality, very aesthetic, absurdres";
        case "nai-diffusion-4-curated":
            return "rating:general, best quality, very aesthetic, absurdres";
        case "nai-diffusion-3":
            return "best quality, amazing quality, very aesthetic, absurdres";
        default:
            return "";
    }
}
function ucPresetText(model, preset) {
    if (preset === 3)
        return "";
    const normalized = normalizeModel(model);
    // NovelAI's V5 frontend intentionally reuses the corresponding V4.5 Full /
    // Curated undesired-content presets.
    const key = (normalized === "nai-diffusion-5-full" || (0, types_1.isNAIMediumModel)(model))
        ? "nai-diffusion-4-5-full"
        : normalized === "nai-diffusion-5-curated"
            ? "nai-diffusion-4-5-curated"
            : normalized;
    if (preset === 2) {
        if (key === "nai-diffusion-4-5-full") {
            return "lowres, artistic error, film grain, scan artifacts, worst quality, bad quality, jpeg artifacts, very displeasing, chromatic aberration, dithering, halftone, screentone, multiple views, logo, too many watermarks, negative space, blank page, @_@, mismatched pupils, glowing eyes, bad anatomy";
        }
        if (key === "nai-diffusion-4-5-curated") {
            return "blurry, lowres, upscaled, artistic error, film grain, scan artifacts, bad anatomy, bad hands, worst quality, bad quality, jpeg artifacts, very displeasing, chromatic aberration, halftone, multiple views, logo, too many watermarks, @_@, mismatched pupils, glowing eyes, negative space, blank page";
        }
        if (key === "nai-diffusion-3") {
            return "lowres, {bad}, error, fewer, extra, missing, worst quality, jpeg artifacts, bad quality, watermark, unfinished, displeasing, chromatic aberration, signature, extra digits, artistic error, username, scan, [abstract], bad anatomy, bad hands, @_@, mismatched pupils, heart-shaped pupils, glowing eyes";
        }
        return "";
    }
    if (key === "nai-diffusion-4-5-full") {
        return preset === 0
            ? "lowres, artistic error, film grain, scan artifacts, worst quality, bad quality, jpeg artifacts, very displeasing, chromatic aberration, dithering, halftone, screentone, multiple views, logo, too many watermarks, negative space, blank page"
            : "lowres, artistic error, scan artifacts, worst quality, bad quality, jpeg artifacts, multiple views, very displeasing, too many watermarks, negative space, blank page";
    }
    if (key === "nai-diffusion-4-5-curated") {
        return preset === 0
            ? "blurry, lowres, upscaled, artistic error, film grain, scan artifacts, worst quality, bad quality, jpeg artifacts, very displeasing, chromatic aberration, halftone, multiple views, logo, too many watermarks, negative space, blank page"
            : "blurry, lowres, upscaled, artistic error, scan artifacts, jpeg artifacts, logo, too many watermarks, negative space, blank page";
    }
    if (key === "nai-diffusion-4-full") {
        return preset === 0
            ? "blurry, lowres, error, film grain, scan artifacts, worst quality, bad quality, jpeg artifacts, very displeasing, chromatic aberration, multiple views, logo, too many watermarks"
            : "blurry, lowres, error, worst quality, bad quality, jpeg artifacts, very displeasing";
    }
    if (key === "nai-diffusion-4-curated") {
        return preset === 0
            ? "blurry, lowres, error, film grain, scan artifacts, worst quality, bad quality, jpeg artifacts, very displeasing, chromatic aberration, logo, dated, signature, multiple views, gigantic breasts"
            : "blurry, lowres, error, worst quality, bad quality, jpeg artifacts, very displeasing, logo, dated, signature";
    }
    if (key === "nai-diffusion-3") {
        return preset === 0
            ? "lowres, {bad}, error, fewer, extra, missing, worst quality, jpeg artifacts, bad quality, watermark, unfinished, displeasing, chromatic aberration, signature, extra digits, artistic error, username, scan, [abstract]"
            : "lowres, jpeg artifacts, worst quality, watermark, blurry, very displeasing";
    }
    return "";
}
//# sourceMappingURL=nai-prompt-presets.js.map