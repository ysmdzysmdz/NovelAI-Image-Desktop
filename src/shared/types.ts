import { normalizeMetadataReplay, type MetadataReplay } from "../features/metadata/metadata-replay";
import { version as packageVersion } from "../../package.json";
import { fitNAIImageSize } from "../features/generation/nai-dimensions";
import { normalizePromptRequestOptions, type PromptRequestOptions } from "./prompt-request-options";
import type { OutfitAliasSettingKey, OutfitButtonVisibilityKey } from "./local-outfit";

// package.json is the single desktop release-version source. Keeping this
// derived prevents the title bar/about page from showing an old hard-coded
// value after the installer and updater have already moved to a new version.
export const APP_VERSION = packageVersion;
export const APP_NAME = "NovelAI Image Desktop";
export const PROJECT_REPOSITORY =
  "https://github.com/2786886095/novelai-image-desktop";

export type TagServerType = "rest" | "http" | "stdio";

export type ModelMode = "anime" | "furry";

export const NAI_MODELS = [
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
] as const;

export type NAIModel = (typeof NAI_MODELS)[number]["value"];

/** Model capability helpers mirrored from NovelAI's current Image frontend. */
export function isNAIMediumModel(model: string): boolean {
  return normalizeNAIBaseModel(model) === "nai-diffusion-5-full-medium";
}

export function isNAIV5Model(model: string): boolean {
  return normalizeNAIBaseModel(model).startsWith("nai-diffusion-5-");
}

export function isNAIV4PlusModel(model: string): boolean {
  const normalized = normalizeNAIBaseModel(model);
  return normalized.startsWith("nai-diffusion-4-") || normalized.startsWith("nai-diffusion-5-");
}

/**
 * NovelAI does not publish a separate V4/V4.5/V5 Furry checkpoint.  The
 * official UI exposes those checkpoints in Furry mode and prefixes the prompt
 * with `fur dataset,`; only Furry V3 remains a dedicated model.
 */
export function supportsNAIModelMode(model: string, mode: ModelMode): boolean {
  const normalized = normalizeNAIBaseModel(model);
  if (mode === "anime") return normalized !== "nai-diffusion-furry-3";
  return normalized === "nai-diffusion-furry-3" || isNAIV4PlusModel(normalized);
}

export function supportsNAIPreciseReference(model: string): boolean {
  const baseModel = normalizeNAIBaseModel(model);
  return baseModel === "nai-diffusion-4-5-full" || baseModel === "nai-diffusion-4-5-curated" ||
    supportsNAIOutfitReference(model);
}

export function supportsNAIOutfitReference(model: string): boolean {
  return model === "nai-diffusion-5-full" || model === "nai-diffusion-5-curated";
}

export function supportsNAICharacterPrompts(model: string): boolean {
  return isNAIV4PlusModel(model);
}

export function supportsNAIVibeTransfer(model: string): boolean {
  return !isNAIV5Model(model);
}

export function supportsNAINoiseScheduleControl(model: string): boolean {
  return !isNAIV5Model(model);
}

export function supportsNAIVariety(model: string): boolean {
  return !isNAIV5Model(model);
}

export const MAX_NAI_CHARACTER_PROMPTS = 22;

export function maxNAICharacterPrompts(model: string): number {
  return isNAIV5Model(model) ? MAX_NAI_CHARACTER_PROMPTS : isNAIV4PlusModel(model) ? 6 : 0;
}

function normalizeNAIBaseModel(model: string): string {
  return model.endsWith("-inpainting")
    ? model.slice(0, -"-inpainting".length)
    : model;
}

/** Default model selected when switching into each mode. */
export const DEFAULT_MODEL_FOR_MODE: Record<ModelMode, NAIModel> = {
  anime: "nai-diffusion-5-full",
  furry: "nai-diffusion-5-full",
};

export const NAI_SAMPLERS = [
  { label: "Euler Ancestral（欧拉祖先，推荐）", value: "k_euler_ancestral" },
  { label: "Euler（欧拉）", value: "k_euler" },
  { label: "DPM++ 2M（稳定采样）", value: "k_dpmpp_2m" },
  { label: "DPM++ 2M SDE（随机微分）", value: "k_dpmpp_2m_sde" },
  { label: "DPM++ SDE（高质量随机微分）", value: "k_dpmpp_sde" },
  { label: "DPM++ 2S Ancestral（祖先采样）", value: "k_dpmpp_2s_ancestral" },
  { label: "DDIM（快速采样）", value: "ddim_v3" },
] as const;

export type NAISampler = (typeof NAI_SAMPLERS)[number]["value"];

export const NAI_UC_PRESETS = [
  { label: "Heavy（强负面）", value: 0 },
  { label: "Light（轻负面）", value: 1 },
  { label: "Human Focus（人物优先）", value: 2 },
  { label: "None（不使用预设）", value: 3 },
] as const;

export type UcPreset = 0 | 1 | 2 | 3;

export type QualityPreset = "standard" | "light" | "none";
export type ImageToImageSizeMode = "adaptive" | "custom";

export interface GenerateParams {
  /** Legacy defaults for metadata and generation state saved before independent options. */
  preservePromptText?: boolean;
  promptRequestOptions?: Partial<PromptRequestOptions>;
  metadataReplay?: MetadataReplay;
  model: NAIModel;
  stylePrompt: string;
  positivePrompt: string;
  negativePrompt: string;
  width: number;
  height: number;
  steps: number;
  cfgScale: number;
  cfgRescale: number;
  sampler: NAISampler;
  noiseSchedule: string;
  seed: number;
  /** "fixed" uses the seed number every time; "random" rolls a new seed each run. */
  seedMode: "fixed" | "random";
  ucPreset: UcPreset;
  /** Official quality-tag preset. Light is currently available on V5 only. */
  qualityPreset: QualityPreset;
  /** Legacy compatibility alias written by releases before qualityPreset. */
  qualityToggle: boolean;
  /** V5-only transparent-background/alpha request. */
  transparentBackground: boolean;
  smea: boolean;
  smeaDyn: boolean;
  variety: boolean;
  /** Optional custom file-name prefix; empty = use the global naming template only. */
  fileNamePrefix: string;
}

export const DEFAULT_PARAMS: GenerateParams = {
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
export const MAX_NAI_SEED = 0xffff_ffff;

/** Preserve the first fixed seed; subsequent images wrap in the full uint32 range. */
export function seedForBatch(seed: number, index: number): number {
  const initial = Math.min(MAX_NAI_SEED, Math.max(0, Number.isFinite(seed) ? Math.round(seed) : 0));
  const offset = Number.isSafeInteger(index) && index > 0 ? index : 0;
  return (initial + offset % (MAX_NAI_SEED + 1)) % (MAX_NAI_SEED + 1);
}

const SUPPORTED_MODEL_VALUES = new Set<string>(NAI_MODELS.map((item) => item.value));
const SUPPORTED_SAMPLER_VALUES = new Set<string>(NAI_SAMPLERS.map((item) => item.value));
const SUPPORTED_NOISE_SCHEDULES = new Set(["native", "karras", "exponential"]);

function finiteNumber(value: unknown, fallback: number): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/** Repair generation state restored from older releases or imported metadata. */
export function normalizeGenerateParams(value?: Partial<GenerateParams> | null): GenerateParams {
  const source = value ?? {};
  const model = String(source.model ?? DEFAULT_PARAMS.model);
  const normalizedModel = (SUPPORTED_MODEL_VALUES.has(model)
    ? model
    : DEFAULT_PARAMS.model) as NAIModel;
  const sampler = String(source.sampler ?? DEFAULT_PARAMS.sampler);
  const noiseSchedule = String(source.noiseSchedule ?? DEFAULT_PARAMS.noiseSchedule);
  const steps = Math.round(finiteNumber(source.steps, DEFAULT_PARAMS.steps));
  const cfgScale = finiteNumber(source.cfgScale, DEFAULT_PARAMS.cfgScale);
  const cfgRescale = finiteNumber(source.cfgRescale, DEFAULT_PARAMS.cfgRescale);
  const seed = Math.round(finiteNumber(source.seed, DEFAULT_PARAMS.seed));
  const ucPreset = Math.round(finiteNumber(source.ucPreset, DEFAULT_PARAMS.ucPreset));
  const smea = typeof source.smea === "boolean" ? source.smea : DEFAULT_PARAMS.smea;
  const requestedQualityPreset =
    source.qualityPreset === "standard" ||
    source.qualityPreset === "light" ||
    source.qualityPreset === "none"
      ? source.qualityPreset
      : source.qualityToggle === false
        ? "none"
        : DEFAULT_PARAMS.qualityPreset;
  const qualityPreset: QualityPreset =
    !isNAIV5Model(normalizedModel) && requestedQualityPreset === "light"
      ? "standard"
      : requestedQualityPreset;
  const dimensions = fitNAIImageSize(source.width, source.height, DEFAULT_PARAMS);
  const promptRequestOptions = normalizePromptRequestOptions(source.promptRequestOptions);
  return {
    model: normalizedModel,
    ...(promptRequestOptions ? { promptRequestOptions } : {}),
    ...(source.preservePromptText === true ? { preservePromptText: true } : {}),
    ...(normalizeMetadataReplay(source.metadataReplay) ? { metadataReplay: normalizeMetadataReplay(source.metadataReplay) } : {}),
    stylePrompt: typeof source.stylePrompt === "string" ? source.stylePrompt : "",
    positivePrompt: typeof source.positivePrompt === "string" ? source.positivePrompt : "",
    negativePrompt: typeof source.negativePrompt === "string" ? source.negativePrompt : "",
    width: dimensions.width,
    height: dimensions.height,
    steps: isNAIMediumModel(normalizedModel) ? 14 : Math.min(50, Math.max(1, steps)),
    cfgScale: Math.min(10, Math.max(0, cfgScale)),
    cfgRescale: isNAIMediumModel(normalizedModel) ? 0 : Math.min(1, Math.max(0, cfgRescale)),
    sampler: isNAIMediumModel(normalizedModel) ? "k_euler_ancestral" : (SUPPORTED_SAMPLER_VALUES.has(sampler) ? sampler : DEFAULT_PARAMS.sampler) as NAISampler,
    noiseSchedule: SUPPORTED_NOISE_SCHEDULES.has(noiseSchedule) ? noiseSchedule : DEFAULT_PARAMS.noiseSchedule,
    seed: Math.min(MAX_NAI_SEED, Math.max(0, seed)),
    seedMode: source.seedMode === "fixed" ? "fixed" : "random",
    ucPreset: isNAIMediumModel(normalizedModel) ? 0 : Math.min(3, Math.max(0, ucPreset)) as UcPreset,
    qualityPreset,
    qualityToggle: qualityPreset !== "none",
    transparentBackground:
      isNAIV5Model(normalizedModel) && source.transparentBackground === true,
    smea,
    smeaDyn: smea && (typeof source.smeaDyn === "boolean" ? source.smeaDyn : DEFAULT_PARAMS.smeaDyn),
    variety: typeof source.variety === "boolean" ? source.variety : DEFAULT_PARAMS.variety,
    fileNamePrefix: typeof source.fileNamePrefix === "string" ? source.fileNamePrefix : "",
  };
}

export interface LastGenerationState {
  params: GenerateParams;
  charCaptions?: CharCaption[];
  batchCount: number;
  batchIntervalSeconds?: number;
  i2iParams: I2IParams;
  inpaintModel: NAIInpaintModel;
  inpaintStrength: number;
  inpaintNoise: number;
  inpaintPositivePrompt: string;
  brushSize: number;
  brushOpacity: number;
  brushColor?: string;
  brushShape?: InpaintBrushShape;
  brushSizeUnit?: "grid8";
  upscaleScale: UpscaleScale;
  directorTool: DirectorTool;
  augmentOptions: AugmentOptions;
}

export type InpaintBrushShape = "round" | "square";

export interface WorkingImage {
  filePath: string;
  fileUrl: string;
  width: number;
  height: number;
}

export interface I2IParams {
  strength: number;
  noise: number;
  extraNoiseSeed: number;
}

export const DEFAULT_I2I_PARAMS: I2IParams = {
  strength: 0.7,
  noise: 0,
  extraNoiseSeed: 0,
};

/** Vibe Transfer / Precise Reference — slim type sent over IPC */
export interface VibeTransferItem {
  base64: string; // pure base64 without data-URL prefix
  infoExtracted: number; // 0.0 – 1.0, new Vibe Transfer default 1.0
  strength: number; // 0.0 – 1.0, new Vibe Transfer default 1.0
}

/** Renderer store representation (adds id + preview for display) */
export interface VibeTransferImage extends VibeTransferItem {
  note?: string;
  id: string;
  previewUrl: string; // data URL, never sent to main process
  enabled?: boolean; // enabled by default
}

/** NovelAI V4.5/V5 Precise (Director) Reference — distinct from Vibe Transfer.
 * Sent over IPC; the main process emits director_reference_* fields. */
export const NAI_PRECISE_REFERENCE_TYPES = ["character", "style", "character&style", "costume"] as const;
export const NAI_PRECISE_REFERENCE_CAPTIONS = [...NAI_PRECISE_REFERENCE_TYPES, "character_mainoutfit", "character&style_anyoutfit"] as const;
export type PreciseReferenceType = (typeof NAI_PRECISE_REFERENCE_CAPTIONS)[number];
export const MAX_NAI_PRECISE_REFERENCE_STRENGTH = 5;

export function normalizePreciseReferenceType(value: unknown): PreciseReferenceType {
  return NAI_PRECISE_REFERENCE_CAPTIONS.find((type) => type === value) ?? "character";
}

export function basePreciseReferenceType(type: PreciseReferenceType): (typeof NAI_PRECISE_REFERENCE_TYPES)[number] {
  if (type === "character_mainoutfit") return "character";
  if (type === "character&style_anyoutfit") return "character&style";
  return type;
}

export interface PreciseReferenceItem {
  base64: string; // pure base64 (resized to an official reference resolution in main)
  type: PreciseReferenceType; // -> director_reference_descriptions[].caption.base_caption
  strength: number; // 0–1 on V4.5, 0–5 on V5 -> director_reference_strength_values
  fidelity: number; // secondary strength is 1 - fidelity on V4.5, 0 on V5
  /** Legacy persisted compatibility field. The main process always sends 1.0. */
  informationExtracted?: number;
}

/** Renderer store representation of a precise reference (adds id + preview) */
export interface PreciseReferenceImage extends PreciseReferenceItem {
  note?: string;
  id: string;
  previewUrl: string; // data URL, never sent to main process
  enabled?: boolean; // enabled by default
  srcWidth?: number; // original pixel size (renderer-only, for the size hint)
  srcHeight?: number;
}

/** Character prompt item — slim type sent over IPC */
export interface CharCaptionItem {
  prompt: string;
  /** Per-character undesired content used by NovelAI V4/V4.5/V5. */
  negativePrompt?: string;
  useCoords: boolean;
  x: number; // 0.0 – 1.0
  y: number; // 0.0 – 1.0
}

/** Renderer store representation (adds id) */
export interface CharCaption extends CharCaptionItem {
  id: string;
}

/** Extras passed alongside GenerateParams to the main process */
export interface HistoryBatchPosition {
  jobId: string;
  position: number;
}

export interface GenerateExtras {
  historyBatch?: HistoryBatchPosition;
  vibeImages: VibeTransferItem[];
  charCaptions: CharCaptionItem[];
  preciseReferences?: PreciseReferenceItem[];
  /** Snapshot of the ordinary generation destination; never sent to NovelAI. */
  historyGroupId?: string;
  /** Official Anime/Furry mode. V4+ Furry mode injects `fur dataset,`. */
  modelMode?: ModelMode;
}

export function hasConflictingNAIReferences(model: string, extras?: Pick<GenerateExtras, "vibeImages" | "preciseReferences">): boolean {
  return supportsNAIVibeTransfer(model) && supportsNAIPreciseReference(model) &&
    Boolean(extras?.vibeImages?.length &&
      extras.preciseReferences?.some((ref) => ref.type !== "costume" || supportsNAIOutfitReference(model)));
}

export interface BatchExportFile {
  filePath: string;
  /** Optional zip entry base name; the main process sanitizes it and keeps the source extension. */
  name?: string;
}

export type GenerateFailureKind =
  "auth" | "reference" | "validation" | "api" | "cancelled" | "blocked_tags";

export interface ComicPanelParamsOverride {
  enabled: boolean;
  params: Partial<GenerateParams>;
}

export interface ComicExportZipResult {
  ok: boolean;
  message: string;
  path?: string;
}

/** Tag-only comic workflow (schema v2). It intentionally does not accept the
 * former story splitting, reference reverse, prompt conversion, or per-panel
 * negative-prompt fields. */
export type TagComicPanelStatus = "ready" | "generating" | "done" | "failed";
export type TagComicSizeMode = "uniform" | "perPanel";
export type TagComicReferenceScope = "all" | "include" | "exclude";

export interface TagComicImageSize {
  width: number;
  height: number;
}

export interface TagComicReferenceAsset {
  id: string;
  name: string;
  filePath: string;
  fileUrl: string;
  type: PreciseReferenceType;
  strength: number;
  fidelity: number;
  informationExtracted: number;
  scope: TagComicReferenceScope;
  scopePanelIds: string[];
}

export interface TagComicPanelReference {
  referenceId: string;
  enabled: boolean;
  type: PreciseReferenceType;
  strength: number;
  fidelity: number;
  informationExtracted: number;
}

export interface TagComicReferenceImportRequest {
  projectId: string;
  sourcePath: string;
}

export interface TagComicReferenceImportResult {
  ok: boolean;
  message: string;
  asset?: TagComicReferenceAsset;
}

export interface TagComicCandidate {
  id: string;
  historyItemId: string;
  outputPath: string;
  outputUrl: string;
  createdAt: string;
  actualAnlas?: number;
}

export interface TagComicPanel {
  id: string;
  index: number;
  title: string;
  prompt: string;
  imageSize?: TagComicImageSize;
  preciseReferences: TagComicPanelReference[];
  paramsOverride: ComicPanelParamsOverride;
  status: TagComicPanelStatus;
  candidates: TagComicCandidate[];
  selectedCandidateId?: string;
  error?: string;
}

export interface TagComicProject {
  schemaVersion: 2;
  id: string;
  title: string;
  historyGroupId?: string;
  globalStylePrompt: string;
  globalNegativePrompt: string;
  sizeMode: TagComicSizeMode;
  initialGenerationCount: number;
  globalParams: GenerateParams;
  preciseReferences: TagComicReferenceAsset[];
  panels: TagComicPanel[];
}

export interface TagComicGenerateRequest {
  projectId: string;
  projectTitle: string;
  historyGroupId?: string;
  panelId: string;
  panelIndex: number;
  params: GenerateParams;
  globalStylePrompt: string;
  panelPrompt: string;
  globalNegativePrompt: string;
  preciseReferences: Array<
    TagComicPanelReference & { filePath: string }
  >;
}

export interface TagComicExportZipRequest {
  project: TagComicProject;
}

export const NAI_INPAINT_MODELS = [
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
] as const;

export type NAIInpaintModel = (typeof NAI_INPAINT_MODELS)[number]["value"];
export type UpscaleScale = 2 | 4;
export const MAX_NAI_UPSCALE_INPUT_PIXELS = 1024 * 1024;
export const MAX_NAI_UPSCALE_OUTPUT_DIMENSION = 4096;
export const MAX_NAI_DIRECTOR_INPUT_PIXELS = 1024 * 1024;

export const DIRECTOR_TOOLS = [
  { label: "移除背景", value: "bg-removal", hasPrompt: false },
  { label: "线稿提取", value: "lineart", hasPrompt: false },
  { label: "草图化", value: "sketch", hasPrompt: false },
  { label: "上色", value: "colorize", hasPrompt: true },
  { label: "表情迁移", value: "emotion", hasPrompt: true },
  { label: "去除杂乱", value: "declutter", hasPrompt: false },
] as const;

export type DirectorTool = (typeof DIRECTOR_TOOLS)[number]["value"];

export const EMOTION_OPTIONS = [
  { label: "中性（Neutral）", value: "neutral" },
  { label: "开心（Happy）", value: "happy" },
  { label: "悲伤（Sad）", value: "sad" },
  { label: "愤怒（Angry）", value: "angry" },
  { label: "惊讶（Surprised）", value: "surprised" },
  { label: "害怕（Scared）", value: "scared" },
  { label: "厌恶（Disgusted）", value: "disgusted" },
  { label: "惊叹（Amazed）", value: "amazed" },
] as const;

export type EmotionValue = (typeof EMOTION_OPTIONS)[number]["value"];

export interface AugmentOptions {
  defry: number;
  colorizePrompt: string;
  emotion: EmotionValue;
  emotionLevel: number;
}

export const DEFAULT_AUGMENT_OPTIONS: AugmentOptions = {
  defry: 0,
  colorizePrompt: "",
  emotion: "happy",
  emotionLevel: 0,
};

export interface TokenStatus {
  valid: boolean;
  message: string;
  tierName?: string;
  tierLevel?: number;
  anlasBalance?: number;
  expiresAt?: string;
  hasActiveSubscription?: boolean;
  opusUsage?: OpusGenerationUsage;
  opusUsageUpdatedAt?: number;
}

export interface OpusGenerationUsage {
  /** Remaining V5 allowance percentage returned by NovelAI `/user/data`. */
  percent: number;
  /** Official flag indicating the free allowance has been exhausted. */
  isNegative: boolean;
  /** Seconds required to refill one percentage point. */
  timeUntilNextPercent: number;
}

export interface AccountSummary {
  hasToken: boolean;
  tierName?: string;
  tierLevel?: number;
  anlasBalance?: number;
  expiresAt?: string;
  hasActiveSubscription?: boolean;
  opusUsage?: OpusGenerationUsage;
  opusUsageUpdatedAt?: number;
  // True when this summary is a cached copy returned because a live refresh
  // failed — the balance may be out of date and must be labelled as such.
  stale?: boolean;
}

export type AnlasQuoteFeature =
  "generate" | "i2i" | "inpaint" | "upscale" | "director";
// "official-api" = price returned by NovelAI's /request-price endpoint (authoritative).
// "estimate-formula"/"estimate-fixed" = our local web-frontend formula / fixed rules,
// which are close but NOT guaranteed to match the final charge — must be shown as estimates.
export type AnlasQuoteSource =
  "official-api" | "estimate-formula" | "estimate-fixed" | "unavailable";
export type AnlasQuoteUnavailableReason =
  | "missing-token"
  | "missing-image"
  | "missing-params"
  | "reference-conflict"
  | "image-too-large";

export interface AnlasQuoteRequest {
  feature: AnlasQuoteFeature;
  params?: GenerateParams;
  extras?: GenerateExtras;
  batchCount?: number;
  i2iParams?: I2IParams;
  inpaintModel?: NAIInpaintModel;
  inpaintStrength?: number;
  inpaintNoise?: number;
  maskBase64?: string | null;
  upscaleScale?: UpscaleScale;
  directorTool?: DirectorTool;
  image?: Pick<WorkingImage, "width" | "height"> | null;
  account?: AccountSummary;
  /** Vibe refs already covered by the active run / earlier queued jobs (encoded once). */
  alreadyQueuedVibes?: number;
  /** Refresh the account alongside official pricing before a generation run. */
  refreshAccount?: boolean;
}

export interface AnlasQuoteResult {
  ok: boolean;
  account?: AccountSummary;
  amount?: number;
  source?: AnlasQuoteSource;
  reason?: AnlasQuoteUnavailableReason;
  balance?: number;
  insufficient?: boolean;
  message: string;
  details?: string[];
}

export interface HistoryItem {
  historyBatch?: HistoryBatchPosition;
  id: string;
  filePath: string;
  fileUrl: string;
  date: string;
  createdAt: string;
  groupId?: string;
  params: GenerateParams;
  actualSeed: number;
  model: string;
  width: number;
  height: number;
  feature?: string;
  comicProjectId?: string;
  comicPanelNo?: number;
}

export interface HistoryGroup {
  id: string;
  name: string;
  createdAt: string;
}

/** One completed text-to-image attempt, persisted as a structured app.log line. */
export interface GenerationLogRecord {
  id: string;
  timestamp: string;
  status: "success" | "failure";
  seed: number;
  stylePrompt: string;
  model: string;
  width: number;
  height: number;
  steps: number;
  durationMs: number;
  /** Actual balance difference for this attempt; null/absent when unavailable. */
  anlasSpent?: number | null;
  imagePaths: string[];
  message: string;
  deliveryFailure?: "not_sent" | "unknown";
}

export interface GenerateResult {
  ok: boolean;
  message: string;
  items: HistoryItem[];
  actualSeed?: number;
  /** Network evidence from the generation transport; absent for API/local errors. */
  deliveryFailure?: "not_sent" | "unknown";
  failureKind?: GenerateFailureKind;
  statusCode?: number;
}

export interface GenerationPreviewEvent {
  requestId: string;
  progress: number;
  currentStep?: number;
  totalSteps?: number;
  sampleIndex: number;
  imageDataUrl: string;
}

export interface SingleImageResult {
  ok: boolean;
  message: string;
  item?: HistoryItem;
}

export interface LoadImageResult {
  ok: boolean;
  image?: WorkingImage;
  metadata?: {
    imported: ImportedParams;
    characterCaptions: CharCaptionItem[];
    modelMode?: ModelMode;
  };
  message?: string;
}

export interface MetadataSnapshotPayload {
  name: string;
  type: string;
  lastModified: number;
  base64: string;
}

export interface MetadataSnapshotResult {
  ok: boolean;
  snapshot?: MetadataSnapshotPayload;
  message?: string;
}

export type DataBackupCategory =
  | "configuration"
  | "apiCredentials"
  | "referencePresets"
  | "promptPresets"
  | "workspaceData";

export interface DataBackupExportRequest {
  categories: DataBackupCategory[];
  configurationPreferences?: import("./backup-configuration").BackupConfigurationPreferences;
  /** Comic project snapshot. The main process cannot read Chromium's storage
   * directly, so the renderer supplies it for image packaging. */
  workspaceData?: Record<string, string>;
  destination?: "dialog" | "internal";
}

export interface DataBackupCategorySummary {
  category: DataBackupCategory;
  items: number;
  bytes: number;
}

export interface DataBackupInspectResult {
  ok: boolean;
  cancelled?: boolean;
  message?: string;
  path?: string;
  formatVersion?: number;
  createdAt?: string;
  sourcePlatform?: string;
  appVersion?: string;
  categories: DataBackupCategorySummary[];
  requiresConfigurationConfirmation?: boolean;
}

export type DataBackupImportMode = "merge" | "overwrite";

export interface DataBackupImportRequest {
  path: string;
  categories: DataBackupCategory[];
  /** Defaults to merge for older callers. Overwrite replaces selected categories. */
  mode?: DataBackupImportMode;
  /** Must be true whenever configuration or API credentials are selected.
   * The settings screen only sets it after the dedicated second confirmation. */
  confirmConfigurationOverwrite: boolean;
  currentWorkspaceData?: Record<string, string>;
  currentConfigurationPreferences?: import("./backup-configuration").BackupConfigurationPreferences;
}

export interface DataBackupImportResult {
  ok: boolean;
  configurationPreferences?: import("./backup-configuration").BackupConfigurationPreferences;
  message: string;
  imported: number;
  skipped: number;
  renamed: number;
  /** Restored comic snapshot with local image paths. The renderer replaces the
   * current comic after the mandatory pre-import safety backup. */
  workspaceData?: Record<string, string>;
  rescueBackupPath?: string;
}

export interface DataBackupOperationResult {
  ok: boolean;
  cancelled?: boolean;
  message: string;
  path?: string;
  categories?: DataBackupCategorySummary[];
}

export interface DataBackupStatus {
  directory: string;
  /** Only import safety archives are counted; manual and legacy automatic
   * archives remain available in the backup directory. */
  latestPath?: string;
  latestCreatedAt?: string;
  backupCount: number;
  totalBytes: number;
}

export interface StylePromptPreset {
  id: string;
  name: string;
  prompt: string;
  /** Style fidelity: 0 unrated, 1 poor, 2 good, 3 excellent. */
  rating?: number;
  /** Personal aesthetic preference, using the same 0–3 scale. */
  aestheticRating?: number;
  /** Independent sun rating, using the same 0–3 scale. */
  sunRating?: number;
  /** Missing on legacy five-star ratings; version 2 uses the 0–3 scale. */
  ratingVersion?: 2;
  /** Stable user-created folder name. Legacy presets are migrated to Default. */
  group: string;
  createdAt: string;
  previewImages?: StylePromptPreviewImage[];
}

/** Artist links and example rows live in a separate, portable gallery folder. */
export interface PresetGallery {
  link?: string;
  linkIsDefault?: boolean;
  rows: Array<{ id: string; name: string; images: StylePromptPreviewImage[] }>;
}

/** A reusable style/positive/negative and character prompt preset. Reference images are visual notes only:
 * applying the preset replaces the prompt texts and never injects an
 * image into generation, i2i, vibe transfer, or precise reference inputs. */
export interface PositivePromptPreset {
  group?: string;
  id: string;
  name: string;
  prompt: string;
  negativePrompt?: string;
  /** Legacy presets without this field use an empty style prompt. */
  stylePrompt?: string;
  /** Ordered character prompts and positions. Missing on legacy presets;
   * missing or empty lists clear current characters when applying the full preset. */
  charCaptions?: CharCaptionItem[];
  createdAt: string;
  previewImages?: StylePromptPreviewImage[];
}

export type ReferencePresetKind = "vibe" | "precise";

/** Durable, named reference image stored under the app's userData directory.
 * The JSON shape uses the .nairp manifest for portable reference archives. */
export interface ReferencePreset {
  note?: string;
  id: string;
  name: string;
  group: string;
  kind: ReferencePresetKind;
  filePath: string;
  fileUrl: string;
  createdAt: string;
  infoExtracted: number;
  strength: number;
  preciseType: PreciseReferenceType;
  fidelity: number;
  informationExtracted: number;
  width: number;
  height: number;
  /** Stable remote catalog id, when downloaded from the online character library. */
  sourceId?: string;
  /** Localized catalog metadata keeps downloaded preset labels language-aware offline. */
  sourceNames?: Partial<Record<AppLanguage, string>>;
  sourceGameNames?: Partial<Record<AppLanguage, string>>;
  sourceGameId?: string;
  sourceCategory?: string;
}

export interface ReferencePresetLibrary {
  groups: string[];
  presets: ReferencePreset[];
}

export interface ReferencePresetSaveRequest {
  name: string;
  group?: string;
  kind: ReferencePresetKind;
  base64: string;
  extension?: string;
  infoExtracted?: number;
  strength?: number;
  preciseType?: PreciseReferenceType;
  fidelity?: number;
  informationExtracted?: number;
  width?: number;
  height?: number;
  sourceId?: string;
  sourceNames?: Partial<Record<AppLanguage, string>>;
  sourceGameNames?: Partial<Record<AppLanguage, string>>;
  sourceGameId?: string;
  sourceCategory?: string;
}

export interface ReferencePresetExportRequest {
  presetId?: string;
  group?: string;
}

export interface ReferencePresetOperationResult {
  ok: boolean;
  message?: string;
  library?: ReferencePresetLibrary;
  preset?: ReferencePreset;
  base64?: string;
  path?: string;
  count?: number;
}

export interface StylePromptPreviewImage {
  id: string;
  name: string;
  filePath: string;
  fileUrl: string;
  createdAt: string;
}

/** A single tag suggestion from a configured tag service */
export interface TagSuggestion {
  tag: string;
  /** Set by the configured external service; local and NAI results omit it. */
  source?: "mcp" | "tag-service";
  count: number;
  /** 0=general, 1=artist, 3=copyright, 4=character, 5=meta */
  category: number;
  /** Optional Chinese note shown in the renderer autocomplete menu. */
  description?: string;
}

export interface ArtistStylePreviewResult {
  tag: string;
  imageUrl: string;
  sourceUrl: string;
  postUrl: string;
  width: number;
  height: number;
}

export interface ArtistStylePreviewPage {
  tag: string;
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
  items: ArtistStylePreviewResult[];
}

export type AppLanguage = "zh-CN" | "zh-TW" | "en-US" | "ja-JP" | "ko-KR";

export interface OutputMigrationNotice {
  id: string; status: "recovered" | "failed"; sourcePaths: string[]; targetPath: string; copiedFiles: number; error?: string;
}

export interface ArtistKeyword {
  text: string;
  position: "start" | "end";
  weightMin: number;
  weightMax: number;
}

export interface AppSettings extends Partial<Record<OutfitAliasSettingKey, string> & Record<OutfitButtonVisibilityKey, boolean>> {
  standbyBackgroundImage?: string;
  standbyEnabled?: boolean;
  /** Default for the style newline switch in settings saved before it moved to generation parameters. */
  autoNormalizeStylePrompt?: boolean;
  generationTagBlock?: import("../features/prompt-editor/generation-tag-block").GenerationTagBlockRule;
  /** Runtime-only fields whose original ciphertext is retained for recovery. */
  credentialIssues?: string[];
  outputMigrationNotice?: OutputMigrationNotice | null;
  /** Retain recovery sources until the user has moved them out of the replaceable app directory. */
  protectedOutputPaths?: string[];
  language: AppLanguage;
  outputDir: string;
  localDataDir: string;
  inspirationRepository: string;
  wallpaperDir: string;
  /** Prompt/style preset data and previews. Defaults to <userData>/style-prompt-previews. */
  presetImageDir: string;
  referencePresetDir: string;
  presetGalleryDir: string;
  imageToTextPromptDir: string;
  imageToTextPromptRepository: string;
  localGalleryDir: string;
  localGalleryRepository: string;
  /** Online-gallery download root. Empty means the first download asks once. */
  onlineGalleryDownloadDir: string;
  /** Folder for the app.log error log. Empty = default <userData>/logs. */
  logDir: string;
  apiBaseUrl: string;
  imageBaseUrl: string;
  // Opt-in to sending the NovelAI Bearer token to a non-official endpoint host.
  // Default false: a custom (non *.novelai.net) endpoint is refused to avoid
  // leaking the token to an untrusted server.
  allowCustomEndpoint: boolean;
  // Opt-in to retrying a failed (401/403) custom image endpoint against the
  // official one. Default false: without this, a custom-endpoint failure just
  // fails — it doesn't silently and invisibly also become a real, billed
  // request against the user's official account.
  allowCustomEndpointFallback: boolean;
  proxyMode: "auto" | "http" | "direct" | "socks" | "custom";
  // Manual proxy override. Empty in auto/direct modes. Accepts
  // http://host:port or socks5://host:port.
  proxyUrl: string;
  // Per-category proxy opt-out (all default true = everything goes through proxy).
  proxyForNai: boolean;
  proxyForMcp: boolean;
  proxyForTranslate: boolean;
  proxyForGitHubDownloads: boolean;
  /** Preferred app update/download mirror. The other source remains fallback. */
  theme: "mist";
  /** Explicit accessibility preference. It is intentionally independent from
   * Windows' generic animation-effects flag so performance tuning does not
   * silently disable every product transition. */
  reduceMotion: boolean;
  fontFamily: string;
  textareaFontSize: number;
  promptLineColors: string[];
  promptSelectionColor: string;
  autoComplete: boolean;
  promptDataSources: import("./inspiration").InspirationSource[];
  weightHighlight: boolean;
  promptRandomizer: boolean;
  superDrop: boolean;
  /** Show intermediate NovelAI generation frames. Defaults on; unsupported
   * endpoints safely keep using the normal ZIP response. */
  expandPromptInputs?: boolean;
  streamPreviewEnabled: boolean;
  showFloatingToolbar: boolean;
  historyJumpAfterGenerate: boolean;
  historyRetentionDays: number;
  /** Write app.log (errors + call info). Default on. */
  loggingEnabled: boolean;
  /** Keep the generation metadata (prompt / seed / params, embedded in the saved
   * PNG) on disk. Default on. Turn off to save clean images with the embedded
   * info stripped — useful before sharing. */
  keepImageMetadata: boolean;
  /** Empty = <userData>/backups. */
  backupDir: string;
  // Optional Danbooru / MCP-compatible tag search service.
  externalPromptSources: import("./external-prompt-sources").ExternalPromptSource[];
  tagServerUrl: string;
  tagServerApiKey: string;
  // Transport for the tag service. "rest" = plain HTTP endpoints; "http" =
  // Streamable HTTP MCP (DanbooruSearchOnline);
  // "stdio" = spawn a local MCP server process.
  tagServerType: TagServerType;
  // For stdio MCP: the command + args to launch the server.
  tagServerCommand: string;
  tagServerArgs: string;
  // MCP tool name to call for tag search (DanbooruSearchOnline: search_tags).
  tagServerTool: string;
  activeHistoryGroupId: string;
  // Persisted save destination for ordinary generation, independent from the
  // history panel's current filter (`activeHistoryGroupId`).
  generationGroupId: string;
  // Anime vs Furry model family (official site offers both; anime is default).
  modelMode: ModelMode;
  // Filename template for saved images. Tokens: {date} {time} {seq} {seed} {model} {ext}
  imageNameTemplate: string;
  // Named style-prompt presets available from the generation panel.
  stylePromptPresets: StylePromptPreset[];
  // Stored separately so empty user-created groups survive restarts.
  stylePromptPresetGroups: string[];
  positivePromptPresetGroups: string[];
  /** Local-only default selections for the random artist string tool. */
  randomArtistDefaultGroups?: string[];
  randomArtistGroupDefaults?: Record<string, Omit<import("../features/artists/random-artist-string").GroupRule, "enabled">>;
  randomArtistKeywordDefault?: ArtistKeyword[] | ArtistKeyword; // Older settings stored a single row.
  // Positive-only reusable prompt presets shared by Generate and compatible
  // artist-string tools. Optional images are view-only notes (maximum three).
  positivePromptPresets: PositivePromptPreset[];
  lastGenerationState: LastGenerationState | null;
  // Per-tool opt-out for restoring lastGenerationState across restarts.
  // All default true (today's behavior); turning one off means that tool
  // falls back to hardcoded defaults on next launch instead of restoring
  // what was last used there.
  persistGenerateParams: boolean;
  persistI2IParams: boolean;
  persistInpaintParams: boolean;
  persistUpscaleParams: boolean;
  persistDirectorParams: boolean;
}

export type SettingKey = keyof AppSettings;

/** Compatible generation parameters extracted from embedded image metadata. */
export interface ImportedParams {
  preservePromptText?: boolean;
  promptRequestOptions?: Partial<PromptRequestOptions>;
  metadataReplay?: MetadataReplay;
  positivePrompt?: string;
  negativePrompt?: string;
  stylePrompt?: string;
  model?: NAIModel;
  steps?: number;
  cfgScale?: number;
  cfgRescale?: number;
  sampler?: NAISampler;
  noiseSchedule?: string;
  seed?: number;
  seedMode?: "fixed" | "random";
  width?: number;
  height?: number;
  smea?: boolean;
  smeaDyn?: boolean;
  ucPreset?: UcPreset;
  qualityToggle?: boolean;
  qualityPreset?: QualityPreset;
  transparentBackground?: boolean;
  variety?: boolean;
}

export interface NaiDesktopApi {
  updateLocalSeries: (request: import("./local-data").LocalSeriesUpdate) => Promise<void>;
  updateLocalCategory: (request: import("./local-data").LocalCategoryUpdate) => Promise<void>;
  listLocalData: (request: import("./local-data").LocalDataQuery) => Promise<import("./local-data").LocalDataPage>;
  listLocalPortraits: () => Promise<import("./local-portrait").LocalPortrait[]>;
  listLocalPoses: () => Promise<import("./local-pose").LocalPose[]>;
  listLocalOutfits: (collection: import("./local-outfit").OutfitCollection) => Promise<import("./local-outfit").LocalOutfit[]>;
  readLocalGalleryAiReply: (imageUrl: string) => Promise<string>;
  saveLocalGalleryAiReply: (imageUrl: string, reply: string) => Promise<void>;
  updateLocalData: (request: import("./local-data").LocalDataUpdate) => Promise<void>;
  searchInspiration: (request: import("./inspiration").InspirationSearchRequest) => Promise<import("./inspiration").InspirationSearchResult>;
  selectLocalDataDir: () => Promise<string | null>;
  resetLocalDataDir: () => Promise<string>;
  openLocalDataDir: () => Promise<void>;
  listLocalInspirationSources: () => Promise<import("./inspiration").InspirationSource[]>;
  downloadInspirationDatabase: (folder: string, repository: string) => Promise<void>;
  onInspirationDatabaseChanged: (callback: () => void) => () => void;
  onMcpRequest: (callback: (request: import("./mcp").McpRequest) => void) => () => void;
  replyMcpRequest: (response: import("./mcp").McpResponse) => void;
  mcpReady: () => void;
  platform: NodeJS.Platform;
  exportDataBackup: (request: DataBackupExportRequest) => Promise<DataBackupOperationResult>;
  inspectDataBackup: () => Promise<DataBackupInspectResult>;
  importDataBackup: (request: DataBackupImportRequest) => Promise<DataBackupImportResult>;
  getDataBackupStatus: () => Promise<DataBackupStatus>;
  selectBackupDirectory: () => Promise<string | null>;
  openBackupDirectory: () => Promise<{ ok: boolean; message?: string }>;
  onImageSaveFeedback: (callback: (notices: import("./images/image-save-feedback").ImageSaveNotice[]) => void) => () => void;
  dismissImageSaveFeedback: (id: number) => void;
  importStylePromptPresetImages: (
    presetId: string,
    availableSlots: number,
    dialogTitle?: string,
  ) => Promise<StylePromptPreviewImage[]>;
  readPresetGallery: (presetId: string) => Promise<PresetGallery>;
  savePresetGalleryLink: (presetId: string, link: string, automatic?: boolean) => Promise<PresetGallery>;
  addPresetGalleryRow: (presetId: string) => Promise<PresetGallery>;
  savePresetGalleryRowName: (presetId: string, rowId: string, name: string) => Promise<PresetGallery>;
  movePresetGalleryRow: (presetId: string, rowId: string, direction: -1 | 1) => Promise<PresetGallery>;
  reorderPresetGalleryImages: (presetId: string, rowId: string, imageIds: string[]) => Promise<PresetGallery>;
  importPresetGalleryImages: (presetId: string, rowId: string, paths?: string[]) => Promise<PresetGallery>;
  deletePresetGalleryImage: (presetId: string, rowId: string, imageId: string) => Promise<PresetGallery>;
  deletePresetGalleryRow: (presetId: string, rowId: string) => Promise<PresetGallery>;
  deletePresetGallery: (presetId: string) => Promise<void>;
  openPresetGalleryDirectory: (presetId?: string) => Promise<void>;
  setPresetGalleryDir: (directory: string, copyExisting: boolean) => Promise<string>;
  selectPresetGalleryDir: (copyExisting: boolean) => Promise<string | null>;
  resetPresetGalleryDir: (copyExisting: boolean) => Promise<string>;
  importStylePromptPresetImagePaths: (
    sourcePaths: string[],
    presetId: string,
    availableSlots: number,
  ) => Promise<StylePromptPreviewImage[]>;
  reconcileStylePromptPresetImages: (
    presetId: string,
    knownImages: StylePromptPreviewImage[],
  ) => Promise<StylePromptPreviewImage[]>;
  deleteStylePromptPresetImage: (
    presetId: string,
    imageId: string,
  ) => Promise<{ ok: boolean }>;
  deleteStylePromptPresetImages: (
    presetId: string,
  ) => Promise<{ ok: boolean }>;
  listReferencePresets: () => Promise<ReferencePresetLibrary>;
  saveReferencePreset: (
    request: ReferencePresetSaveRequest,
  ) => Promise<ReferencePresetOperationResult>;
  readReferencePreset: (
    presetId: string,
  ) => Promise<ReferencePresetOperationResult>;
  deleteReferencePreset: (
    presetId: string,
  ) => Promise<ReferencePresetOperationResult>;
  createReferencePresetGroup: (
    name: string,
  ) => Promise<ReferencePresetOperationResult>;
  deleteReferencePresetGroup: (
    name: string,
  ) => Promise<ReferencePresetOperationResult>;
  updateReferencePresetNote: (presetId: string, note: string) => Promise<ReferencePresetOperationResult>;
  moveReferencePresetToGroup: (
    presetId: string,
    group: string,
  ) => Promise<ReferencePresetOperationResult>;
  importReferencePresets: () => Promise<ReferencePresetOperationResult>;
  exportReferencePresets: (
    request?: ReferencePresetExportRequest,
  ) => Promise<ReferencePresetOperationResult>;
  downloadReferenceCatalogAsset: (request: {
    id: string;
    urls: string[];
  }) => Promise<{ ok: boolean; base64?: string; bytes?: number; message?: string }>;
  onReferenceCatalogDownloadProgress: (callback: (event: {
    id: string;
    loaded: number;
    total: number;
  }) => void) => () => void;
  artistLabSearchArtists: (
    query?: string,
    limit?: number,
  ) => Promise<import("../features/artists/artist-lab").ArtistTagRecord[]>;
  artistLabPopularArtists: (
    limit?: number,
    force?: boolean,
  ) => Promise<import("../features/artists/artist-lab").ArtistTagRecord[]>;
  artistLabPopularArtistPool: (
    limit?: number,
    force?: boolean,
  ) => Promise<import("../features/artists/artist-lab").ArtistPoolSnapshot>;
  artistLabAllArtists: (requestId: string) => Promise<import("../features/artists/artist-lab").ArtistPoolSnapshot>;
  artistLabCatalogSelect: (count:number,mode:import("../features/artists/artist-lab").ArtistCatalogMode,seed:number) => Promise<import("../features/artists/artist-lab").ArtistCatalogSelection>;
  artistLabCatalogUpdate: (id:string) => Promise<import("../features/artists/artist-lab").ArtistCatalogInfo>;
  artistLabCatalogCancel: (id:string) => Promise<boolean>;
  artistLabSelectedArtists: (requestId: string, count: number) => Promise<import("../features/artists/artist-lab").ArtistPoolSnapshot>;
  artistLabArtistTotal: (force?: boolean) => Promise<import("../features/artists/artist-lab").ArtistPoolTotal>;
  artistLabCancelArtistSync: (requestId: string) => Promise<boolean>;
  onArtistPoolSyncProgress: (callback: (progress: import("../features/artists/artist-lab").ArtistPoolSyncProgress) => void) => () => void;
  artistLabArtistRanking: (
    page?: number,
    pageSize?: number,
    query?: string,
    force?: boolean,
  ) => Promise<import("../features/artists/artist-lab").ArtistRankingSnapshot>;
  artistLabStylePreview: (tag: string) => Promise<ArtistStylePreviewResult | null>;
  artistLabStylePreviewPage: (
    tag: string,
    page?: number,
    pageSize?: number,
  ) => Promise<ArtistStylePreviewPage>;
  /** Native read-only access to AITag's public gallery data (renderer-safe IPC proxy). */
  aitagConfig: () => Promise<unknown>;
  aitagSearch: (
    request: import("../features/tags/aitag").AitagSearchRequest,
  ) => Promise<unknown>;
  aitagSearchFresh: (
    request: import("../features/tags/aitag").AitagSearchRequest,
  ) => Promise<unknown>;
  aitagSnapshot: () => Promise<{ config: unknown; search: unknown } | null>;
  aitagWork: (id: number) => Promise<unknown>;
  aitagPrewarm: (
    retentionDays?: number,
  ) => Promise<{ works: number; images: number }>;
  aitagClearDataCache: () => Promise<void>;
  aitagCacheImage: (url: string, retentionDays?: number, force?: boolean) => Promise<string>;
  aitagCacheStats: () => Promise<{ bytes: number; files: number }>;
  aitagClearCache: () => Promise<{ bytes: number; files: number }>;
  onlineGallerySearch: (
    request: import("../features/online-gallery/online-gallery").OnlineGallerySearchRequest,
  ) => Promise<import("../features/online-gallery/online-gallery").OnlineGalleryPage>;
  onlineGalleryDetail: (
    request: import("../features/online-gallery/online-gallery").OnlineGalleryDetailRequest,
  ) => Promise<import("../features/online-gallery/online-gallery").OnlineGalleryDetail>;
  downloadOnlineGalleryImages: (
    request: import("../features/online-gallery/online-gallery").OnlineGalleryDownloadRequest,
  ) => Promise<import("../features/online-gallery/online-gallery").OnlineGalleryDownloadResult>;
  selectOnlineGalleryDownloadDir: () => Promise<string | null>;
  onlineGalleryClearDataCache: () => Promise<void>;
  onlineGalleryCacheImage: (
    source: import("../features/online-gallery/online-gallery").OnlineGallerySourceId,
    url: string,
    retentionDays?: number,
    force?: boolean,
  ) => Promise<string>;
  hasToken: () => Promise<AccountSummary>;
  accountCached: () => Promise<AccountSummary>;
  storedToken: () => Promise<string>;
  verifyToken: (token: string) => Promise<TokenStatus>;
  clearToken: () => Promise<{ ok: boolean }>;
  quoteAnlas: (request: AnlasQuoteRequest) => Promise<AnlasQuoteResult>;
  generate: (
    params: GenerateParams,
    extras: GenerateExtras,
    previewRequestId?: string,
  ) => Promise<GenerateResult>;
  onGenerationPreview: (
    callback: (event: GenerationPreviewEvent) => void,
  ) => () => void;
  generateI2I: (
    params: GenerateParams,
    i2i: I2IParams,
    extras: GenerateExtras,
    sourcePath?: string,
  ) => Promise<GenerateResult>;
  inpaint: (
    params: GenerateParams,
    inpaintModel: NAIInpaintModel,
    maskBase64: string,
    strength: number,
    noise: number,
    charCaptions?: CharCaptionItem[],
    sourcePath?: string,
  ) => Promise<GenerateResult>;
  upscaleImage: (scale: UpscaleScale, model: string, sourcePath?: string) => Promise<SingleImageResult>;
  augmentImage: (
    tool: DirectorTool,
    options: AugmentOptions,
    sourcePath?: string,
  ) => Promise<GenerateResult>;
  cancel: () => Promise<{ ok: boolean }>;
  readClipboardImageFiles: () => Promise<Array<{name:string;bytes:Uint8Array}>>;
  savePastedImageFiles: (images: Array<{name:string;bytes:Uint8Array}>) => Promise<string[]>;
  readMcpReference: (filePath: string) => Promise<string>;
  loadImage: () => Promise<LoadImageResult>;
  loadImageFromPath: (filePath: string) => Promise<LoadImageResult>;
  saveMetadataSnapshot: (payload: MetadataSnapshotPayload) => Promise<MetadataSnapshotResult>;
  saveMetadataSnapshotFromPath: (filePath: string) => Promise<MetadataSnapshotResult>;
  readMetadataSnapshotFromPath: (filePath: string) => Promise<MetadataSnapshotResult>;
  loadMetadataSnapshot: () => Promise<MetadataSnapshotResult>;
  getPathForFile: (file: File) => string;
  clearWorkbenchImage: () => Promise<{ ok: boolean }>;
  getHistory: (date?: string, groupId?: string) => Promise<HistoryItem[]>;
  getHistoryDates: () => Promise<string[]>;
  getHistoryGroups: () => Promise<HistoryGroup[]>;
  createHistoryGroup: (name: string) => Promise<HistoryGroup[]>;
  renameHistoryGroup: (id: string, name: string) => Promise<HistoryGroup[]>;
  deleteHistoryGroup: (id: string) => Promise<HistoryGroup[]>;
  exportHistoryGroup: (
    groupId: string,
  ) => Promise<{ ok: boolean; message: string; path?: string }>;
  exportFiles: (
    files: BatchExportFile[],
    defaultName?: string,
  ) => Promise<{ ok: boolean; message: string; path?: string }>;
  setHistoryGroup: (id: string, groupId?: string) => Promise<{ ok: boolean }>;
  deleteHistory: (id: string) => Promise<{ ok: boolean }>;
  pruneMissingHistoryItem: (id: string) => Promise<boolean>;
  renameHistoryItem: (
    id: string,
    name: string,
  ) => Promise<{ ok: boolean; message?: string; item?: HistoryItem }>;
  openInExplorer: (targetPath: string) => Promise<{ ok: boolean }>;
  /** Native OS drag-out of a saved image file (drag to desktop / Explorer / other apps). */
  openImage: (filePathOrUrl: string) => Promise<{ ok: boolean; message?: string }>;
  startImageDrag: (filePath: string) => void;
  selectOutputDir: () => Promise<string | null>;
  favoriteWallpaper: (id: string) => Promise<import("./wallpaper").WallpaperSaveResult>;
  favoriteWallpaperFile: (filePath: string) => Promise<import("./wallpaper").WallpaperSaveResult>;
  copyImageToClipboard: (filePath: string) => Promise<void>;
  copyLocalMediaToClipboard: (url: string, target: "image" | "path") => Promise<void>;
  selectWallpaperDir: () => Promise<string | null>;
  openWallpaperDir: () => Promise<void>;
  selectPresetImageDir: (copyExisting?: boolean) => Promise<string | null>;
  resetPresetImageDir: (copyExisting?: boolean) => Promise<string>;
  setPresetImageDir: (directory: string, copyExisting: boolean) => Promise<string>;
  openPresetImageDir: () => Promise<void>;
  selectReferencePresetDir: (copyExisting: boolean) => Promise<string | null>;
  resetReferencePresetDir: (copyExisting: boolean) => Promise<string>;
  setReferencePresetDir: (directory: string, copyExisting: boolean) => Promise<string>;
  openReferencePresetDir: () => Promise<void>;
  selectImageToTextPromptDir: () => Promise<string | null>;
  resetImageToTextPromptDir: () => Promise<string>;
  openImageToTextPromptDir: () => Promise<void>;
  listImageToTextPrompts: (directory: string) => Promise<string[]>;
  downloadImageToTextPrompts: (directory: string, repository: string) => Promise<number>;
  readImageToTextPrompt: (directory: string, file: string) => Promise<string>;
  assembleImageToTextPrompt: (directory: string, file: string, basePrompt: string, imageUrl: string, copyToClipboard?: boolean) => Promise<string>;
  saveImageToTextPrompt: (directory: string, file: string | null, name: string, content: string) => Promise<void>;
  deleteImageToTextPrompt: (directory: string, file: string) => Promise<void>;
  getLocalGalleryStatus: () => Promise<import("./local-gallery").LocalGalleryStatus>;
  selectLocalGalleryDir: () => Promise<string | null>;
  resetLocalGalleryDir: () => Promise<string>;
  openLocalGalleryDir: () => Promise<void>;
  downloadLocalGallery: (directory: string, repository: string) => Promise<void>;
  onLocalGalleryProgress: (callback: (progress: import("./local-gallery").LocalGalleryProgress | null) => void) => () => void;
  onLocalGalleryInstalled: (callback: () => void) => () => void;
  getSetting: <K extends SettingKey>(key: K) => Promise<AppSettings[K]>;
  setSetting: <K extends SettingKey>(
    key: K,
    value: AppSettings[K],
  ) => Promise<AppSettings[K]>;
  getSettings: () => Promise<AppSettings>;
  listSystemFonts: () => Promise<string[]>;
  tagComicGenerateCandidate: (
    request: TagComicGenerateRequest,
  ) => Promise<GenerateResult>;
  tagComicResolveProjectMedia: (project: TagComicProject) => Promise<Record<string, string>>;
  tagComicImportReference: (
    request: TagComicReferenceImportRequest,
  ) => Promise<TagComicReferenceImportResult>;
  tagComicDeleteReference: (
    projectId: string,
    referenceId: string,
  ) => Promise<{ ok: boolean }>;
  tagComicExportSelectedZip: (
    request: TagComicExportZipRequest,
  ) => Promise<ComicExportZipResult>;
  testTagServer: (
    query: string, sourceId: string,
  ) => Promise<{ ok: boolean; message: string; tags: TagSuggestion[] }>;
  suggestTags: (prompt: string) => Promise<TagSuggestion[]>;
  searchExternalPromptSource: (query: string, sourceId: string, purpose: "autocomplete" | "capsules") => Promise<TagSuggestion[]>;
  isPortable: () => Promise<boolean>;
  openPresetImagePreview: (request: import("./images/preset-image-preview").PresetImagePreviewRequest) => Promise<void>;
  setTitleBarOverlay: (options: { symbolColor: string; height: number }) => Promise<void>;
  onStandby: (callback: () => void) => () => void;
  enterStandby: () => Promise<void>;
  getStandbyPreviewStatus: () => Promise<{ mode: "background" | "hidden" | "unsupported" }>;
  getStandbyState: () => Promise<boolean>;
  dismissStandby: () => Promise<void>;
  getStandbyBackground: () => Promise<string>;
  selectStandbyBackground: () => Promise<string | null>;
  minimize: () => Promise<void>;
  maximize: () => Promise<void>;
  close: () => Promise<void>;
  openExternal: (url: string) => Promise<void>;
  getLogInfo: () => Promise<{
    path: string;
    dir: string;
    exists: boolean;
    sizeBytes: number;
  }>;
  selectLogDir: () => Promise<string | null>;
  openLogFile: () => Promise<{ ok: boolean; message?: string }>;
  openLogDir: () => Promise<{ ok: boolean; message?: string }>;
  readLog: () => Promise<string>;
  readGenerationLogs: () => Promise<GenerationLogRecord[]>;
}
