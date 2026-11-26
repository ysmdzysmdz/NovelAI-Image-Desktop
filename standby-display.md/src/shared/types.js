"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_AUGMENT_OPTIONS = exports.EMOTION_OPTIONS = exports.DIRECTOR_TOOLS = exports.MAX_NAI_DIRECTOR_INPUT_PIXELS = exports.MAX_NAI_UPSCALE_OUTPUT_DIMENSION = exports.MAX_NAI_UPSCALE_INPUT_PIXELS = exports.NAI_INPAINT_MODELS = exports.DEFAULT_I2I_PARAMS = exports.MAX_NAI_SEED = exports.DEFAULT_PARAMS = exports.NAI_UC_PRESETS = exports.NAI_SAMPLERS = exports.DEFAULT_MODEL_FOR_MODE = exports.MAX_NAI_CHARACTER_PROMPTS = exports.NAI_MODELS = exports.PROJECT_REPOSITORY = exports.APP_NAME = exports.APP_VERSION = void 0;
exports.isNAIMediumModel = isNAIMediumModel;
exports.isNAIV5Model = isNAIV5Model;
exports.isNAIV4PlusModel = isNAIV4PlusModel;
exports.supportsNAIModelMode = supportsNAIModelMode;
exports.supportsNAIPreciseReference = supportsNAIPreciseReference;
exports.supportsNAICharacterPrompts = supportsNAICharacterPrompts;
exports.supportsNAIVibeTransfer = supportsNAIVibeTransfer;
exports.supportsNAINoiseScheduleControl = supportsNAINoiseScheduleControl;
exports.supportsNAIVariety = supportsNAIVariety;
exports.maxNAICharacterPrompts = maxNAICharacterPrompts;
exports.seedForBatch = seedForBatch;
exports.normalizeGenerateParams = normalizeGenerateParams;
const metadata_replay_1 = require("../features/metadata/metadata-replay");
const package_json_1 = require("../../package.json");
const nai_dimensions_1 = require("../features/generation/nai-dimensions");
const prompt_request_options_1 = require("./prompt-request-options");
// package.json is the single desktop release-version source. Keeping this
// derived prevents the title bar/about page from showing an old hard-coded
// value after the installer and updater have already moved to a new version.
exports.APP_VERSION = package_json_1.version;
exports.APP_NAME = "NovelAI Image Desktop";
exports.PROJECT_REPOSITORY = "https://github.com/2786886095/novelai-image-desktop";
exports.NAI_MODELS = [
    {
        label: "NAI Diffusion V5 Full（最新完整模型）",
        value: "nai-diffusion-5-full",
        mode: "anime",
    },
    { label: "NAI Diffusion V5 Full Medium（蒸馏加速模型）", value: "nai-diffusion-5-full-medium", mode: "anime" },
    {
        label: "NAI Diffusion V5 Curated（最新精选模型）",
        value: "nai-diffusion-5-curated",
        mode: "anime",
    },
    {
        label: "NAI Diffusion 4.5 Full（完整模型）",
        value: "nai-diffusion-4-5-full",
        mode: "anime",
    },
    {
        label: "NAI Diffusion 4.5 Curated（精选模型）",
        value: "nai-diffusion-4-5-curated",
        mode: "anime",
    },
    {
        label: "NAI Diffusion 4 Full（完整模型）",
        value: "nai-diffusion-4-full",
        mode: "anime",
    },
    {
        label: "NAI Diffusion 4 Curated（精选模型）",
        value: "nai-diffusion-4-curated",
        mode: "anime",
    },
    {
        label: "NAI Diffusion 3（旧版通用）",
        value: "nai-diffusion-3",
        mode: "anime",
    },
    {
        label: "NAI Diffusion Furry 3（兽人模型）",
        value: "nai-diffusion-furry-3",
        mode: "furry",
    },
];
/** Model capability helpers mirrored from NovelAI's current Image frontend. */
function isNAIMediumModel(model) {
    return normalizeNAIBaseModel(model) === "nai-diffusion-5-full-medium";
}
function isNAIV5Model(model) {
    return normalizeNAIBaseModel(model).startsWith("nai-diffusion-5-");
}
function isNAIV4PlusModel(model) {
    const normalized = normalizeNAIBaseModel(model);
    return normalized.startsWith("nai-diffusion-4-") || normalized.startsWith("nai-diffusion-5-");
}
/**
 * NovelAI does not publish a separate V4/V4.5/V5 Furry checkpoint.  The
 * official UI exposes those checkpoints in Furry mode and prefixes the prompt
 * with `fur dataset,`; only Furry V3 remains a dedicated model.
 */
function supportsNAIModelMode(model, mode) {
    const normalized = normalizeNAIBaseModel(model);
    if (mode === "anime")
        return normalized !== "nai-diffusion-furry-3";
    return normalized === "nai-diffusion-furry-3" || isNAIV4PlusModel(normalized);
}
function supportsNAIPreciseReference(model) {
    const normalized = normalizeNAIBaseModel(model);
    // NovelAI's V5 launch does not include Precise Reference. Keep this
    // capability separate from the V4+/structured-prompt capability so adding a
    // new base model cannot accidentally send Director Reference fields to an
    // unsupported backend again.
    return normalized.startsWith("nai-diffusion-4-5-");
}
function supportsNAICharacterPrompts(model) {
    return isNAIV4PlusModel(model);
}
function supportsNAIVibeTransfer(model) {
    return !isNAIV5Model(model);
}
function supportsNAINoiseScheduleControl(model) {
    return !isNAIV5Model(model);
}
function supportsNAIVariety(model) {
    return !isNAIV5Model(model);
}
exports.MAX_NAI_CHARACTER_PROMPTS = 22;
function maxNAICharacterPrompts(model) {
    return isNAIV5Model(model) ? exports.MAX_NAI_CHARACTER_PROMPTS : isNAIV4PlusModel(model) ? 6 : 0;
}
function normalizeNAIBaseModel(model) {
    return model.endsWith("-inpainting")
        ? model.slice(0, -"-inpainting".length)
        : model;
}
/** Default model selected when switching into each mode. */
exports.DEFAULT_MODEL_FOR_MODE = {
    anime: "nai-diffusion-5-full",
    furry: "nai-diffusion-5-full",
};
exports.NAI_SAMPLERS = [
    { label: "Euler Ancestral（欧拉祖先，推荐）", value: "k_euler_ancestral" },
    { label: "Euler（欧拉）", value: "k_euler" },
    { label: "DPM++ 2M（稳定采样）", value: "k_dpmpp_2m" },
    { label: "DPM++ 2M SDE（随机微分）", value: "k_dpmpp_2m_sde" },
    { label: "DPM++ SDE（高质量随机微分）", value: "k_dpmpp_sde" },
    { label: "DPM++ 2S Ancestral（祖先采样）", value: "k_dpmpp_2s_ancestral" },
    { label: "DDIM（快速采样）", value: "ddim_v3" },
];
exports.NAI_UC_PRESETS = [
    { label: "Heavy（强负面）", value: 0 },
    { label: "Light（轻负面）", value: 1 },
    { label: "Human Focus（人物优先）", value: 2 },
    { label: "None（不使用预设）", value: 3 },
];
exports.DEFAULT_PARAMS = {
    model: "nai-diffusion-5-full",
    stylePrompt: "",
    positivePrompt: "",
    negativePrompt: "",
    width: 832,
    height: 1216,
    steps: 28,
    cfgScale: 6,
    cfgRescale: 0,
    sampler: "k_euler_ancestral",
    noiseSchedule: "karras",
    seed: 0,
    seedMode: "random",
    ucPreset: 2,
    qualityPreset: "standard",
    qualityToggle: true,
    transparentBackground: false,
    smea: false,
    smeaDyn: false,
    variety: false,
    fileNamePrefix: "",
};
/** NovelAI seeds are unsigned 32-bit values in exported image metadata. */
exports.MAX_NAI_SEED = 0xffff_ffff;
/** Preserve the first fixed seed; subsequent images wrap in the full uint32 range. */
function seedForBatch(seed, index) {
    const initial = Math.min(exports.MAX_NAI_SEED, Math.max(0, Number.isFinite(seed) ? Math.round(seed) : 0));
    const offset = Number.isSafeInteger(index) && index > 0 ? index : 0;
    return (initial + offset % (exports.MAX_NAI_SEED + 1)) % (exports.MAX_NAI_SEED + 1);
}
const SUPPORTED_MODEL_VALUES = new Set(exports.NAI_MODELS.map((item) => item.value));
const SUPPORTED_SAMPLER_VALUES = new Set(exports.NAI_SAMPLERS.map((item) => item.value));
const SUPPORTED_NOISE_SCHEDULES = new Set(["native", "karras", "exponential"]);
function finiteNumber(value, fallback) {
    const parsed = typeof value === "number" ? value : Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
}
/** Repair generation state restored from older releases or imported metadata. */
function normalizeGenerateParams(value) {
    const source = value ?? {};
    const model = String(source.model ?? exports.DEFAULT_PARAMS.model);
    const normalizedModel = (SUPPORTED_MODEL_VALUES.has(model)
        ? model
        : exports.DEFAULT_PARAMS.model);
    const sampler = String(source.sampler ?? exports.DEFAULT_PARAMS.sampler);
    const noiseSchedule = String(source.noiseSchedule ?? exports.DEFAULT_PARAMS.noiseSchedule);
    const steps = Math.round(finiteNumber(source.steps, exports.DEFAULT_PARAMS.steps));
    const cfgScale = finiteNumber(source.cfgScale, exports.DEFAULT_PARAMS.cfgScale);
    const cfgRescale = finiteNumber(source.cfgRescale, exports.DEFAULT_PARAMS.cfgRescale);
    const seed = Math.round(finiteNumber(source.seed, exports.DEFAULT_PARAMS.seed));
    const ucPreset = Math.round(finiteNumber(source.ucPreset, exports.DEFAULT_PARAMS.ucPreset));
    const smea = typeof source.smea === "boolean" ? source.smea : exports.DEFAULT_PARAMS.smea;
    const requestedQualityPreset = source.qualityPreset === "standard" ||
        source.qualityPreset === "light" ||
        source.qualityPreset === "none"
        ? source.qualityPreset
        : source.qualityToggle === false
            ? "none"
            : exports.DEFAULT_PARAMS.qualityPreset;
    const qualityPreset = !isNAIV5Model(normalizedModel) && requestedQualityPreset === "light"
        ? "standard"
        : requestedQualityPreset;
    const dimensions = (0, nai_dimensions_1.fitNAIImageSize)(source.width, source.height, exports.DEFAULT_PARAMS);
    const promptRequestOptions = (0, prompt_request_options_1.normalizePromptRequestOptions)(source.promptRequestOptions);
    return {
        model: normalizedModel,
        ...(promptRequestOptions ? { promptRequestOptions } : {}),
        ...(source.preservePromptText === true ? { preservePromptText: true } : {}),
        ...((0, metadata_replay_1.normalizeMetadataReplay)(source.metadataReplay) ? { metadataReplay: (0, metadata_replay_1.normalizeMetadataReplay)(source.metadataReplay) } : {}),
        stylePrompt: typeof source.stylePrompt === "string" ? source.stylePrompt : "",
        positivePrompt: typeof source.positivePrompt === "string" ? source.positivePrompt : "",
        negativePrompt: typeof source.negativePrompt === "string" ? source.negativePrompt : "",
        width: dimensions.width,
        height: dimensions.height,
        steps: isNAIMediumModel(normalizedModel) ? 14 : Math.min(50, Math.max(1, steps)),
        cfgScale: Math.min(10, Math.max(0, cfgScale)),
        cfgRescale: isNAIMediumModel(normalizedModel) ? 0 : Math.min(1, Math.max(0, cfgRescale)),
        sampler: isNAIMediumModel(normalizedModel) ? "k_euler_ancestral" : (SUPPORTED_SAMPLER_VALUES.has(sampler) ? sampler : exports.DEFAULT_PARAMS.sampler),
        noiseSchedule: SUPPORTED_NOISE_SCHEDULES.has(noiseSchedule) ? noiseSchedule : exports.DEFAULT_PARAMS.noiseSchedule,
        seed: Math.min(exports.MAX_NAI_SEED, Math.max(0, seed)),
        seedMode: source.seedMode === "fixed" ? "fixed" : "random",
        ucPreset: isNAIMediumModel(normalizedModel) ? 0 : Math.min(3, Math.max(0, ucPreset)),
        qualityPreset,
        qualityToggle: qualityPreset !== "none",
        transparentBackground: isNAIV5Model(normalizedModel) && source.transparentBackground === true,
        smea,
        smeaDyn: smea && (typeof source.smeaDyn === "boolean" ? source.smeaDyn : exports.DEFAULT_PARAMS.smeaDyn),
        variety: typeof source.variety === "boolean" ? source.variety : exports.DEFAULT_PARAMS.variety,
        fileNamePrefix: typeof source.fileNamePrefix === "string" ? source.fileNamePrefix : "",
    };
}
exports.DEFAULT_I2I_PARAMS = {
    strength: 0.7,
    noise: 0,
    extraNoiseSeed: 0,
};
exports.NAI_INPAINT_MODELS = [
    {
        label: "NAI Diffusion V5 Full Inpaint（推荐）",
        value: "nai-diffusion-5-full-inpainting",
    },
    { label: "NAI Diffusion V5 Full Medium Inpaint", value: "nai-diffusion-5-full-medium-inpainting" },
    {
        label: "NAI Diffusion V5 Curated Inpaint",
        value: "nai-diffusion-5-curated-inpainting",
    },
    {
        label: "NAI Diffusion 4.5 Full Inpaint（推荐）",
        value: "nai-diffusion-4-5-full-inpainting",
    },
    {
        label: "NAI Diffusion 4.5 Curated Inpaint",
        value: "nai-diffusion-4-5-curated-inpainting",
    },
    { label: "NAI Diffusion 4 Full Inpaint", value: "nai-diffusion-4-full-inpainting" },
    {
        label: "NAI Diffusion 4 Curated Inpaint",
        value: "nai-diffusion-4-curated-inpainting",
    },
    { label: "NAI Diffusion 3 Inpaint", value: "nai-diffusion-3-inpainting" },
];
exports.MAX_NAI_UPSCALE_INPUT_PIXELS = 1024 * 1024;
exports.MAX_NAI_UPSCALE_OUTPUT_DIMENSION = 4096;
exports.MAX_NAI_DIRECTOR_INPUT_PIXELS = 1024 * 1024;
exports.DIRECTOR_TOOLS = [
    { label: "移除背景", value: "bg-removal", hasPrompt: false },
    { label: "线稿提取", value: "lineart", hasPrompt: false },
    { label: "草图化", value: "sketch", hasPrompt: false },
    { label: "上色", value: "colorize", hasPrompt: true },
    { label: "表情迁移", value: "emotion", hasPrompt: true },
    { label: "去除杂乱", value: "declutter", hasPrompt: false },
];
exports.EMOTION_OPTIONS = [
    { label: "中性（Neutral）", value: "neutral" },
    { label: "开心（Happy）", value: "happy" },
    { label: "悲伤（Sad）", value: "sad" },
    { label: "愤怒（Angry）", value: "angry" },
    { label: "惊讶（Surprised）", value: "surprised" },
    { label: "害怕（Scared）", value: "scared" },
    { label: "厌恶（Disgusted）", value: "disgusted" },
    { label: "惊叹（Amazed）", value: "amazed" },
];
exports.DEFAULT_AUGMENT_OPTIONS = {
    defry: 0,
    colorizePrompt: "",
    emotion: "happy",
    emotionLevel: 0,
};
//# sourceMappingURL=types.js.map