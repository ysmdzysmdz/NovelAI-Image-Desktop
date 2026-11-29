import { externalPromptSources, type ExternalPromptSource } from "../../src/shared/external-prompt-sources";
import { sourceProxyConfig } from "./proxy";
import { qualityTags, ucPresetText } from "../../src/shared/nai-prompt-presets";
import { hasConflictingNAIReferences, isNAIMediumModel } from "../../src/shared/types";
import { desktopUiFormat, desktopUiText } from "../../src/shared/i18n";
import { trackGenerationDelivery } from "./generation-delivery";
import { generationAnlasSpent } from "./generation-log";
import { stripPromptComments } from "../../src/features/prompt-editor/prompt-comments";
import { findBlockedGenerationTags, findMissingCharacterPairs } from "../../src/features/prompt-editor/generation-tag-block";
import { mapCharacterPrompts } from "../../src/features/prompt-editor/prompt-normalize";
import { expandWildcards } from "../../src/features/prompt-editor/wildcards";
import { resolvePromptRequestOptions } from "../../src/shared/prompt-request-options";
import type { CharCaptionItem } from "../../src/shared/types";
import {normalizeNovelAiEndpoint} from '../../src/features/generation/nai-endpoint';
import sharp from "sharp";
import { MAX_IMAGE_PIXELS, processableImage } from "./image-codec";
import { app, nativeImage } from "electron";
import { standbyDialog as dialog } from "./standby-dialog";
import axios from "axios";
import FormData from "form-data";
import JSZip from "jszip";
import { PNG } from "pngjs";
import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { crc32 } from "node:zlib";
import { toLocalMediaUrl } from "./local-media-protocol";
import { DEFAULT_PARAMS, isNAIV4PlusModel, isNAIV5Model, maxNAICharacterPrompts, MAX_NAI_SEED, normalizeGenerateParams, NAI_INPAINT_MODELS, supportsNAIPreciseReference, supportsNAIVibeTransfer, supportsNAIVariety, MAX_NAI_DIRECTOR_INPUT_PIXELS, MAX_NAI_UPSCALE_INPUT_PIXELS, MAX_NAI_UPSCALE_OUTPUT_DIMENSION, type AccountSummary, type AnlasQuoteRequest, type AnlasQuoteResult, type AugmentOptions, type TagComicExportZipRequest, type TagComicGenerateRequest, type TagComicReferenceImportRequest, type TagComicReferenceImportResult, type DirectorTool, type GenerateExtras, type GenerateParams, type GenerateResult, type GenerationPreviewEvent, type HistoryItem, type I2IParams, type LoadImageResult, type NAIInpaintModel, type PreciseReferenceItem, type SingleImageResult, type TagSuggestion, type TokenStatus, type UpscaleScale, type WorkingImage } from "../../src/shared/types";
import { basePreciseReferenceType, MAX_NAI_PRECISE_REFERENCE_STRENGTH, supportsNAIOutfitReference } from "../../src/shared/types";
import { DESKTOP_PNG_PROMPTS_KEY, inspectImageMetadata, parseImageMeta, type DesktopPngPrompts } from "../../src/features/metadata/png-meta";
import { calculateFeatureAnlasQuote } from "../../src/features/generation/anlas";
import { compactRemoteErrorText } from "../../src/shared/utils/error-message";
import {
  addHistory,
  ensureHistoryGroup,
  getAccountSummary,
  getHistoryGroups,
  getSettings,
  getToken,
  setAccountSummary,
  setToken,
  updateHistoryItem,
} from "./store";
import { mcpSearch } from "./mcp-client";
import { logError, logInfo, appendLog, logGeneration } from "./logger";
import { proxyConfig } from "./proxy";
import { beginJob, cancelAllJobs } from "./job-registry";
import { NaiSseFrameDecoder, NaiStreamFrameDecoder, type NaiStreamFrame } from "./nai-stream";

let workbenchImagePath: string | null = null;

function normalizeBaseUrl(url: string, fallback: string) {
  return normalizeNovelAiEndpoint(url || "", fallback);
}

// Only official NovelAI hosts (and localhost, for local proxies/mirrors a user
// runs themselves) may receive the Bearer token unless the user explicitly opts
// into a custom endpoint. Prevents a mistyped/hostile endpoint from exfiltrating
// the token.
export function isOfficialNaiHost(baseUrl: string): boolean {
  try {
    const { hostname, protocol } = new URL(baseUrl);
    const host = hostname.toLowerCase();
    const isNovelAi = host === "novelai.net" || host.endsWith(".novelai.net");
    // The real API only ever runs on HTTPS — matching the hostname alone would
    // let a plain http:// URL (e.g. a misconfigured or malicious proxy) still
    // count as "official" and carry the Bearer token in the clear.
    if (isNovelAi) return protocol === "https:";
    // Loopback stays allowed over plain HTTP: it's for local dev/reverse-proxy
    // setups where the traffic never leaves the machine.
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

// Returns a token-safe base URL: the configured endpoint when it is trusted (or
// the user opted into custom endpoints), otherwise the official fallback.
function tokenSafeBaseUrl(rawUrl: string, fallback: string): string {
  const resolved = normalizeBaseUrl(rawUrl, fallback);
  if (isOfficialNaiHost(resolved)) {
    try {
      const resolvedHost = new URL(resolved).hostname.toLowerCase();
      const fallbackHost = new URL(fallback).hostname.toLowerCase();
      const loopback = resolvedHost === "localhost" || resolvedHost === "127.0.0.1" || resolvedHost === "::1";
      if (loopback || resolvedHost === fallbackHost) return resolved;
      // A custom-endpoint opt-in must not turn an accidentally swapped official
      // NovelAI subdomain into a valid target. api.novelai.net and
      // image.novelai.net are not interchangeable and stale settings here can
      // surface as opaque generation HTTP 500 responses.
      const isNovelAi = resolvedHost === "novelai.net" || resolvedHost.endsWith(".novelai.net");
      if (isNovelAi) return fallback;
    } catch {
      /* fall through to the configured custom-endpoint policy */
    }
  }
  if (getSettings().allowCustomEndpoint) return resolved;
  appendLog(
    "WARN",
    `[security] refusing to send token to non-official endpoint ${resolved}; using ${fallback}.`,
  );
  return fallback;
}

/** Resolve the dedicated upscaler endpoint.
 *
 * NovelAI currently serves POST /ai/upscale from image.novelai.net.  Keeping
 * this separate from the account API endpoint prevents the deterministic
 * `Cannot POST /ai/upscale` response returned by api.novelai.net.
 */
export function resolveUpscaleBaseUrl(rawImageBaseUrl: string): string {
  return tokenSafeBaseUrl(rawImageBaseUrl, "https://image.novelai.net");
}

const UPSCALE_MODEL = "nai-diffusion-5-curated";
const UPSCALE_DECLARED_BLUR_SIGMA = 0;

/** Normalize the current generation model for the dedicated upscale API.
 *
 * The official web client uses the dedicated V5 Curated upscaler regardless of
 * the model that produced the source image. Generation model IDs such as V4.5
 * Full/Curated are rejected by this endpoint and must not reach the request.
 */
export function resolveUpscaleModel(_rawModel: string): string {
  return UPSCALE_MODEL;
}

export function buildUpscalePayload(image: Buffer, rawModel: string) {
  return {
    image: image.toString("base64"),
    model: resolveUpscaleModel(rawModel),
    declared_blur_sigma: UPSCALE_DECLARED_BLUR_SIGMA,
  };
}

export function resolveUpscaleOutputSize(
  width: number,
  height: number,
  scale: UpscaleScale,
) {
  const outputWidth = width * scale;
  const outputHeight = height * scale;
  return {
    width: outputWidth,
    height: outputHeight,
    exceedsLimit:
      outputWidth > MAX_NAI_UPSCALE_OUTPUT_DIMENSION ||
      outputHeight > MAX_NAI_UPSCALE_OUTPUT_DIMENSION,
  };
}

function tierName(tier?: number) {
  return tier === 3
    ? "Opus"
    : tier === 2
      ? "Scroll"
      : tier === 1
        ? "Tablet"
        : tier === 0
          ? "Paper"
          : "未知";
}

function readNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value))
    return Math.round(value);
  if (typeof value === "string") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return Math.round(parsed);
  }
  return undefined;
}

function readFinite(value: unknown): number | undefined {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function parseAccount(data: any): Omit<AccountSummary, "hasToken"> {
  // The website payload has changed wrappers before. Read the same
  // subscription object whether /user/data returns it at the top level or
  // inside `information`/`data`, without inventing allowance values.
  const sub =
    data?.subscription ??
    data?.information?.subscription ??
    data?.data?.subscription ??
    data?.data?.information?.subscription ??
    {};
  const tierLevel = readNumber(sub?.tier);
  const active = typeof sub?.active === "boolean" ? sub.active : true;
  let anlasBalance: number | undefined;

  if (typeof sub?.trainingStepsLeft === "object" && sub.trainingStepsLeft) {
    anlasBalance =
      (readNumber(sub.trainingStepsLeft.fixedTrainingStepsLeft) ?? 0) +
      (readNumber(sub.trainingStepsLeft.purchasedTrainingSteps) ?? 0);
  } else {
    anlasBalance = readNumber(sub?.trainingStepsLeft);
  }

  let expiresAt: string | undefined;
  const rawExpires = readNumber(sub?.expiresAt);
  if (rawExpires) {
    const seconds =
      rawExpires > 10_000_000_000 ? Math.floor(rawExpires / 1000) : rawExpires;
    expiresAt = new Date(seconds * 1000).toISOString().slice(0, 10);
  }

  const rawUsage = sub?.usage;
  const usagePercent = readFinite(rawUsage?.percent);
  const usageSeconds = readFinite(rawUsage?.timeUntilNextPercent);
  const opusUsage = rawUsage && usagePercent !== undefined && usageSeconds !== undefined
    ? {
        percent: usagePercent,
        isNegative: rawUsage.isNegative === true,
        timeUntilNextPercent: Math.max(0, usageSeconds),
      }
    : undefined;

  return {
    tierName: tierName(tierLevel),
    tierLevel,
    anlasBalance,
    expiresAt,
    hasActiveSubscription: Boolean(active && tierLevel && tierLevel > 0),
    opusUsage,
    opusUsageUpdatedAt: opusUsage ? Date.now() : undefined,
  };
}

async function fetchAccount(
  token: string,
): Promise<Omit<AccountSummary, "hasToken">> {
  const settings = getSettings();
  // NovelAI now rejects /user/data on api.novelai.net for at least some accounts
  // with a 400 telling third-party tools to "update to the image URL" — confirmed
  // live that image.novelai.net serves the identical payload successfully.
  const imageBaseUrl = tokenSafeBaseUrl(
    settings.imageBaseUrl,
    "https://image.novelai.net",
  );
  const res = await axios.get(`${imageBaseUrl}/user/data`, {
    headers: { Authorization: `Bearer ${token}` },
    timeout: 15_000,
    ...proxyConfig("nai"),
  });
  return parseAccount(res.data);
}

export async function verifyToken(token: string): Promise<TokenStatus> {
  const normalized = token.trim();
  if (!normalized) {
    return { valid: false, message: "请输入 NovelAI Persistent API Token。" };
  }

  try {
    // This is the account route used by the official image web client. It may
    // wrap the subscription payload differently across deployments, which is
    // why parseAccount accepts all observed wrappers above.
    const account = await fetchAccount(normalized);

    setToken(normalized);
    setAccountSummary(account);
    return { valid: true, message: "API Token 验证成功。", ...account };
  } catch (error: any) {
    const status = error?.response?.status;
    const text = responseErrorText(error);
    return {
      valid: false,
      message:
        status === 401
          ? "Token 无效或已过期。"
          : `Token 验证失败：${text || "网络错误"}`,
    };
  }
}

export async function refreshStoredAccount(): Promise<AccountSummary> {
  const token = getToken();
  if (!token) return { hasToken: false };

  try {
    const account = await fetchAccount(token);
    setAccountSummary(account);
    return { hasToken: true, ...account };
  } catch {
    // Live refresh failed — return the last known summary but flag it as stale so
    // the UI can show "缓存余额" instead of presenting an outdated number as current.
    return { ...getAccountSummary(), stale: true };
  }
}

function isV4Plus(model: string) {
  return isNAIV4PlusModel(model);
}

function usesModernStructuredPrompt(model: string) {
  return isNAIV4PlusModel(model);
}

function normalizeModel(model: string) {
  return model.endsWith("-inpainting")
    ? model.slice(0, -"-inpainting".length)
    : model;
}

function inpaintSizeHint(image: Pick<WorkingImage, "width" | "height">) {
  const width = image.width || 0;
  const height = image.height || 0;
  if (!width || !height) return "无法读取原图尺寸，请重新加载原图后再试。";
  if (width % 64 === 0 && height % 64 === 0) return "";
  return `当前原图尺寸为 ${width}×${height}，不是 64 的整数倍；NovelAI 重绘接口对非 64 倍数尺寸经常返回 HTTP 500。请先换用 64 倍数尺寸的原图，例如宽高都能被 64 整除。`;
}

function inpaintModelCandidates(model: NAIInpaintModel) {
  const candidates = [model];
  if (model === "nai-diffusion-5-curated-inpainting") {
    candidates.push("nai-diffusion-5-full-inpainting");
  } else if (model === "nai-diffusion-4-5-curated-inpainting") {
    candidates.push("nai-diffusion-4-5-full-inpainting");
  } else if (model === "nai-diffusion-4-curated-inpainting") {
    candidates.push("nai-diffusion-4-full-inpainting");
  }
  return [...new Set(candidates)];
}

function isInpaintModelCompatibilityError(error: any): boolean {
  const status = error?.response?.status;
  if (status !== 400 && status !== 422) return false;
  const detail = responseErrorText(error) || error?.message || "";
  if (/character|char_captions/i.test(detail)) return false;
  return /invalid\s+model|action\s+infill/i.test(detail) ||
    /model|checkpoint|infill|inpainting/i.test(detail) &&
    /(?:doesn'?t|does not|not)\s+support|unsupported/i.test(detail);
}

function mergePrompt(...segments: string[]): string {
  return segments.filter(Boolean).join(", ");
}

/** Resolve wildcards once per image so every transport attempt uses the same prompts. */
function prepareRequestPrompts(params: GenerateParams, extras?: GenerateExtras) {
  const options = resolvePromptRequestOptions(params, getSettings().autoNormalizeStylePrompt);
  const desktopPrompts: DesktopPngPrompts = {
    stylePrompt: params.stylePrompt,
    positivePrompt: params.positivePrompt,
    negativePrompt: params.negativePrompt,
    promptRequestOptions: options,
    qualityPreset: params.qualityPreset,
    ucPreset: params.ucPreset,
    characterCaptions: (extras?.charCaptions ?? []).map(({ prompt, negativePrompt, useCoords, x, y }) => ({
      prompt, negativePrompt, useCoords, x, y,
    })),
  };
  const requestParams = { ...params, promptRequestOptions: options };
  if (!options.expandWildcards) return { params: requestParams, extras, desktopPrompts };
  return {
    desktopPrompts,
    params: {
      ...requestParams,
      stylePrompt: expandWildcards(params.stylePrompt),
      positivePrompt: expandWildcards(params.positivePrompt),
      negativePrompt: expandWildcards(params.negativePrompt),
    },
    extras: extras && { ...extras, charCaptions: mapCharacterPrompts(extras.charCaptions ?? [], expandWildcards) },
  };
}

type CharCaptionMode = "structured" | "pipe";

function finiteClamped(value: number, fallback: number) {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback;
}

function normalizedCharCaptions(extras: GenerateExtras | undefined, model: string) {
  return (extras?.charCaptions ?? [])
    .map((c, index) => ({
      index: index + 1,
      prompt: stripPromptComments(c.prompt),
      negativePrompt: stripPromptComments(c.negativePrompt ?? ""),
      useCoords: Boolean(c.useCoords),
      x: finiteClamped(Number(c.x), 0.5),
      y: finiteClamped(Number(c.y), 0.5),
    }))
    .filter((c) => c.prompt.trim().length > 0)
    .slice(0, maxNAICharacterPrompts(model));
}

async function postWithCharacterPromptFallback(
  params: PayloadParams,
  extras: GenerateExtras | undefined,
  send: (mode: CharCaptionMode) => Promise<Buffer[]>,
  isModelError?: (error: unknown) => boolean,
) {
  try {
    return await send("structured");
  } catch (error: any) {
    const status = error?.response?.status;
    if (error?.streamPreviewStarted || (status !== 400 && status !== 422) ||
        !isV4Plus(params.model) || !normalizedCharCaptions(extras, params.model).length || isModelError?.(error)) {
      throw error;
    }
    if (!resolvePromptRequestOptions(params).retryCharacterPrompts) {
      error.characterPromptRetryDisabled = true;
      throw error;
    }
    return send("pipe");
  }
}

function withPipeCharCaptions(
  basePrompt: string,
  captions: ReturnType<typeof normalizedCharCaptions>,
) {
  if (captions.length === 0) return basePrompt;
  return [basePrompt, ...captions.map((c) => c.prompt)]
    .filter(Boolean)
    .join(" | ");
}

type PayloadParams = Omit<GenerateParams, "model"> & { model: string };

export function buildPayload(
  params: PayloadParams,
  actualSeed: number,
  extras?: GenerateExtras,
  charCaptionMode: CharCaptionMode = "structured",
) {
  // Persisted/imported JSON is untrusted at the process boundary. Keep the one
  // intentional inpaint model override while normalizing every other field.
  const inpaintModel = NAI_INPAINT_MODELS.some((item) => item.value === params.model)
    ? params.model
    : null;
  params = {
    ...normalizeGenerateParams({ ...params, model: inpaintModel ? normalizeModel(inpaintModel) : params.model } as GenerateParams),
    ...(inpaintModel ? { model: inpaintModel } : {}),
  } as PayloadParams;
  actualSeed = Math.min(MAX_NAI_SEED, Math.max(0, Math.round(Number.isFinite(Number(actualSeed)) && Number(actualSeed) >= 0 ? Number(actualSeed) : 1)));
  const options = resolvePromptRequestOptions(params);
  const replay = params.metadataReplay?.model === params.model ? params.metadataReplay : undefined;
  const style = stripPromptComments(params.stylePrompt);
  const separator = options.appendStyleNewline && style.trim() && !/[\r\n\u2028\u2029]$/.test(style) ? "\n" : "";
  const basePrompt = style + separator + stripPromptComments(params.positivePrompt);
  // In the official client, Furry is a mode for every V4+ checkpoint rather
  // than a separate V4/V5 model. It is represented by placing `fur dataset,`
  // at the very start of the prompt. Keep the dedicated Furry V3 unchanged.
  const modePrompt =
    extras?.modelMode === "furry" && isV4Plus(params.model) &&
    !/(?:^|,\s*)fur dataset(?:\s*,|$)/i.test(basePrompt)
      ? mergePrompt("fur dataset", basePrompt)
      : basePrompt;
  const qualityPreset = params.qualityPreset ?? (params.qualityToggle ? "standard" : "none");
  const transparentBackground = isNAIV5Model(params.model) && params.transparentBackground;
  const qualityPrompt = mergePrompt(
    modePrompt,
    qualityTags(params.model, qualityPreset, modePrompt),
  );
  const effectivePrompt = transparentBackground
    ? mergePrompt(qualityPrompt, "transparent background")
    : qualityPrompt;
  const customNegative = isNAIMediumModel(params.model) ? "" : stripPromptComments(params.negativePrompt);
  const presetNegative = ucPresetText(params.model, params.ucPreset);
  const effectiveNegative = replay?.ucPresetPosition === "prefix"
    ? mergePrompt(presetNegative, customNegative)
    : mergePrompt(customNegative, presetNegative);
  const v4Plus = isV4Plus(params.model);
  const cleanedCharCaptions = normalizedCharCaptions(extras, params.model);
  const inputPrompt =
    charCaptionMode === "pipe"
      ? withPipeCharCaptions(effectivePrompt, cleanedCharCaptions)
      : effectivePrompt;

  // Defensive clamp: NovelAI rejects CFG above its supported range. Dimensions
  // are snapped in the UI (img2img/inpaint override them with image-matched
  // sizes, so we must not re-snap here).
  const safeScale = Math.min(10, Math.max(0, Number(params.cfgScale) || 0));

  const v5 = isNAIV5Model(params.model);
  // The official V5 frontend does not expose a noise-schedule control and
  // normalizes every V5 request to Karras.  Do not derive it from the sampler:
  // doing so made DPM++ requests silently use Exponential and diverge from the
  // website even when every visible parameter matched.
  const effectiveNoiseSchedule = v5
    ? "karras"
    : params.noiseSchedule || "native";
  const parameters: Record<string, unknown> = {
    params_version: 4,
    width: params.width,
    height: params.height,
    scale: safeScale,
    sampler: params.sampler,
    steps: params.steps,
    n_samples: 1,
    seed: actualSeed,
    noise_schedule: effectiveNoiseSchedule,
    uc: effectiveNegative,
    negative_prompt: effectiveNegative,
    ucPreset: params.ucPreset,
    uc_preset: params.ucPreset,
    cfg_rescale: params.cfgRescale,
    legacy: false,
    legacy_v3_extend: false,
    dynamic_thresholding: v5 ? false : params.cfgRescale > 0,
    skip_cfg_above_sigma: null,
    qualityPresetId: qualityPreset,
    qualityToggle: qualityPreset !== "none",
    quality_toggle: qualityPreset !== "none",
    tag_hint_qt: qualityPreset === "standard" ? 1 : qualityPreset === "light" ? 3 : 0,
  };

  if (v5) {
    parameters.tag_hint_transparent_background = transparentBackground;
    parameters.straight_alpha = transparentBackground;
  }

  // "Variety+" is implemented by skipping CFG above a sigma threshold — NovelAI
  // has no boolean `variety` field, so the previous `variety: true` was a no-op.
  if (params.variety && supportsNAIVariety(params.model)) {
    parameters.skip_cfg_above_sigma = 58;
  }

  if (
    params.sampler === "k_euler_ancestral" &&
    effectiveNoiseSchedule !== "native"
  ) {
    parameters.deliberate_euler_ancestral_bug = false;
    parameters.prefer_brownian = true;
  }

  if (v4Plus) {
    const charCaptionsPayload = cleanedCharCaptions.map((c) => ({
      char_caption: c.prompt,
      // NovelAI still requires one center for AI-choice placement. An empty
      // centers array causes the V4/V4.5 endpoint to return HTTP 500 even when
      // use_coords is false. (0.5, 0.5) is the protocol's AI-choice sentinel.
      centers: [{ x: c.useCoords ? c.x : 0.5, y: c.useCoords ? c.y : 0.5 }],
    }));
    const negativeCharCaptionsPayload = !isNAIMediumModel(params.model) && (replay?.keepEmptyNegativeCharacters || cleanedCharCaptions.some((c) => c.negativePrompt))
      ? cleanedCharCaptions.map((c) => ({
          char_caption: c.negativePrompt,
          centers: [{ x: c.useCoords ? c.x : 0.5, y: c.useCoords ? c.y : 0.5 }],
        }))
      : [];
    const useStructuredChars = charCaptionMode === "structured";
    const useCoords =
      useStructuredChars && cleanedCharCaptions.some((c) => c.useCoords);

    parameters.use_coords = useCoords;
    parameters.v4_prompt = {
      caption: {
        base_caption:
          charCaptionMode === "pipe" ? inputPrompt : effectivePrompt,
        char_captions: useStructuredChars ? charCaptionsPayload : [],
      },
      use_coords: useCoords,
      use_order: true,
      ...replay?.positive,
    };
    parameters.v4_negative_prompt = {
      caption: {
        base_caption: effectiveNegative,
        char_captions: useStructuredChars ? negativeCharCaptionsPayload : [],
      },
      use_coords: useCoords && negativeCharCaptionsPayload.length > 0,
      use_order: false,
      legacy_uc: !usesModernStructuredPrompt(params.model),
      ...replay?.negative,
    };
  } else {
    parameters.sm = params.smea;
    parameters.sm_dyn = params.smea && params.smeaDyn;
  }

  if (replay) Object.assign(parameters, replay.parameters);

  // Vibe Transfer (reference_image_multiple) — legacy reference conditioning.
  if (supportsNAIVibeTransfer(params.model) && extras?.vibeImages && extras.vibeImages.length > 0) {
    parameters.reference_image_multiple = extras.vibeImages.map(
      (v) => v.base64,
    );
    parameters.reference_information_extracted_multiple = extras.vibeImages.map(
      (v) => v.infoExtracted,
    );
    parameters.reference_strength_multiple = extras.vibeImages.map(
      (v) => v.strength,
    );
  }

  // Precise Reference uses director_reference_* fields for the type and strength.
  const outfitSupported = supportsNAIOutfitReference(params.model);
  const preciseRefs = extras?.preciseReferences?.filter((ref) => outfitSupported || ref.type !== "costume") ?? [];
  if (v4Plus && supportsNAIPreciseReference(params.model) && preciseRefs.length > 0) {
    // Confirmed against the official client's real request (F12 HAR): V4.5 precise
    // references are uploaded as multipart BINARY parts named director_ref_N (done
    // in postGenerateImage); the JSON references them via
    // director_reference_images_cached = [{cache_secret_key: sha256(bytes), data}],
    // and base_caption carries the TYPE. Our old director_reference_images:[base64]
    // in a JSON POST is silently ignored by the API — which is exactly why precise
    // reference had no effect regardless of base_caption. We keep the (preprocessed)
    // base64 here only as the byte source for the multipart parts.
    parameters.director_reference_images = preciseRefs.map((r) =>
      stripBase64Prefix(r.base64),
    );
    parameters.director_reference_images_cached = preciseRefs.map(
      (r, index) => ({
        cache_secret_key: crypto
          .createHash("sha256")
          .update(Buffer.from(stripBase64Prefix(r.base64), "base64"))
          .digest("hex"),
        data: `director_ref_${index}`,
      }),
    );
    parameters.normalize_reference_strength_multiple = true;
    parameters.director_reference_descriptions = preciseRefs.map((r) => {
      const type = r.type || "character&style";
      return {
        caption: { base_caption: outfitSupported ? type : basePreciseReferenceType(type), char_captions: [] },
        legacy_uc: false,
      };
    });
    const maxStrength = outfitSupported ? MAX_NAI_PRECISE_REFERENCE_STRENGTH : 1;
    parameters.director_reference_strength_values = preciseRefs.map((r) =>
      round2(Number.isFinite(r.strength) ? Math.min(maxStrength, Math.max(0, r.strength)) : 1),
    );
    // V5 fixes fidelity at 1, which is encoded as secondary strength 0.
    parameters.director_reference_secondary_strength_values = preciseRefs.map(
      (r) => v5 ? 0 : round2(clamp01(1 - r.fidelity, 0)),
    );
    // NovelAI's Precise Reference UI exposes only Strength and Fidelity.
    // Keep this compatibility transport field fixed instead of presenting a
    // third user-facing control or replaying stale values from older presets.
    parameters.director_reference_information_extracted = preciseRefs.map(() => 1);
    // Log the EXACT precise-reference fields we send (sans base64) so it can be
    // diffed against the official client's F12 "Copy request payload". This is an
    // unverified reverse-engineered shape — the log is how we confirm/correct it.
    logInfo(
      "precise-ref payload → " +
        JSON.stringify({
          model: params.model,
          director_reference_descriptions:
            parameters.director_reference_descriptions,
          director_reference_strength_values:
            parameters.director_reference_strength_values,
          director_reference_secondary_strength_values:
            parameters.director_reference_secondary_strength_values,
          director_reference_information_extracted:
            parameters.director_reference_information_extracted,
          director_reference_images: preciseRefs.map(
            (r) => `<base64 ${r.base64.length} chars>`,
          ),
        }),
    );
  }

  return {
    input: inputPrompt,
    model: params.model,
    action: "generate",
    parameters,
  };
}

function blockedGenerationResult(params: PayloadParams, seed: number, extras?: GenerateExtras): GenerateResult | undefined {
  const { generationTagBlock, language } = getSettings();
  if (generationTagBlock?.checkCharacterPairs !== false && isV4Plus(params.model)) {
    const missing = findMissingCharacterPairs(normalizedCharCaptions(extras, params.model));
    if (missing.length) {
      const message = missing.map(({ index, missing: tag }) =>
        desktopUiFormat(language, "normalize.missingCharacterPair", { index, tag })).join("\n");
      return { ok: false, items: [], failureKind: "blocked_tags", message };
    }
  }
  if (!generationTagBlock?.enabled || !generationTagBlock.tags) return;
  // Use the actual payload's prompt rules without preparing or sending references.
  const { input, parameters } = buildPayload(params, seed, extras && { ...extras, vibeImages: [], preciseReferences: [] });
  const locations = new Map<string, Set<string>>();
  const record = (tag: string, location: string) => {
    const sources = locations.get(tag) ?? new Set<string>();
    sources.add(location);
    locations.set(tag, sources);
  };
  const match = (prompt: string) => findBlockedGenerationTags(generationTagBlock.tags, [prompt]);
  const style = new Set(match(stripPromptComments(params.stylePrompt)));
  const positive = new Set(match(stripPromptComments(params.positivePrompt)));
  for (const tag of match(input)) {
    if (style.has(tag)) record(tag, desktopUiText(language, "reference.type.style"));
    if (positive.has(tag) || !style.has(tag)) record(tag, desktopUiText(language, "normalize.tagPositive"));
  }
  for (const tag of match(parameters.negative_prompt as string)) record(tag, desktopUiText(language, "normalize.tagNegative"));
  const indices = (extras?.charCaptions ?? []).flatMap((character, index) =>
    stripPromptComments(character.prompt).trim() ? [index + 1] : []);
  for (const key of ["v4_prompt", "v4_negative_prompt"]) {
    const prompt = parameters[key] as { caption: { char_captions: { char_caption: string }[] } } | undefined;
    prompt?.caption.char_captions.forEach((character, index) => {
      const location = desktopUiFormat(language, key === "v4_prompt" ? "normalize.tagCharacterPositive" : "normalize.tagCharacterNegative", { index: indices[index] });
      for (const tag of match(character.char_caption)) record(tag, location);
    });
  }
  const tags = Array.from(locations, ([tag, sources]) => `${tag}(${[...sources].join("/")})`);
  if (!tags.length) return;
  return {
    ok: false, items: [], failureKind: "blocked_tags",
    message: desktopUiFormat(language, "normalize.blockedTagsNotice", {
      tags: tags.join(", "), reason: generationTagBlock.reason || desktopUiText(language, "normalize.blockedTagsNoReason"),
    }),
  };
}

/**
 * Cache of encode-vibe results. encode-vibe is a paid, deterministic endpoint:
 * the same raw image + model + information_extracted always yields the same vibe
 * encoding, so we cache by their hash to avoid re-encoding (and re-charging) the
 * same reference for every panel in a comic batch.
 */
const vibeEncodeCache = new Map<string, string>();

function clamp01(value: number, fallback = 0): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(1, Math.max(0, value));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

// Precise/Director reference: accept ANY size and replicate the OFFICIAL client
// preprocessing (per https://docs.novelai.net/en/image/precisereference): the
// feature "always uses one of those three image sizes" — 1024×1536 / 1472×1472 /
// 1536×1024 — and a smaller/bigger image is "upscaled/downscaled AND padded" to
// reach one of them. We pick the size whose ASPECT RATIO is closest to the
// source (so padding is minimal — the earlier grid artifacts came from forcing
// every image into 1024×1536, which over-padded landscapes), scale to fit, then
// black-pad the remainder. No cropping.
const DIRECTOR_REFERENCE_SIZES: Array<{ width: number; height: number }> = [
  { width: 1024, height: 1536 },
  { width: 1472, height: 1472 },
  { width: 1536, height: 1024 },
];

// V5 uses aspect-ratio buckets near one megapixel, including transposed portrait sizes.
const V5_DIRECTOR_REFERENCE_PORTRAIT_SIZES = [
  [256, 4096], [256, 4032], [256, 3968], [256, 3904], [256, 3840], [256, 3776], [256, 3712],
  [256, 3648], [256, 3584], [256, 3520], [256, 3456], [256, 3392], [256, 3328],
  [320, 3264], [320, 3200], [320, 3136], [320, 3072], [320, 3008], [320, 2944], [320, 2880], [320, 2816], [320, 2752],
  [384, 2688], [384, 2624], [384, 2560], [384, 2496], [384, 2432], [384, 2368],
  [448, 2304], [448, 2240], [448, 2176], [448, 2112],
  [512, 2048], [512, 1984], [512, 1920], [512, 1856],
  [576, 1792], [576, 1728], [576, 1664], [640, 1600], [640, 1536],
  [704, 1472], [704, 1408], [768, 1344], [768, 1280],
  [832, 1216], [896, 1152], [960, 1088],
] as const;

const V5_DIRECTOR_REFERENCE_SIZES = [
  ...V5_DIRECTOR_REFERENCE_PORTRAIT_SIZES,
  [1024, 1024] as const,
  ...[...V5_DIRECTOR_REFERENCE_PORTRAIT_SIZES].reverse().map(([width, height]) => [height, width] as const),
];

async function prepareV5DirectorReferenceImage(bytes: Buffer): Promise<Buffer> {
  const image = sharp(bytes, { limitInputPixels: MAX_IMAGE_PIXELS });
  const { autoOrient: { width, height } } = await image.metadata();
  const aspect = Math.log(width / height);
  const distance = ([w, h]: readonly [number, number]) => Math.abs(aspect - Math.log(w / h));
  const [targetWidth, targetHeight] = V5_DIRECTOR_REFERENCE_SIZES.reduce((best, candidate) =>
    distance(candidate) < distance(best) ? candidate : best,
  );
  return image.autoOrient().resize(targetWidth, targetHeight, { fit: "cover", position: "centre" }).png().toBuffer();
}

function prepareDirectorReferenceImage(
  rawBase64: string,
  index: number,
): string {
  const image = nativeImage.createFromBuffer(Buffer.from(rawBase64, "base64"));
  if (image.isEmpty()) {
    throw new Error(
      `精准参考图 #${index + 1} 无法解码，请换用有效的 PNG、JPG 或 WebP 图片。`,
    );
  }
  const { width, height } = image.getSize();
  if (!width || !height) {
    throw new Error(
      `精准参考图 #${index + 1} 尺寸无效，请换用有效的 PNG、JPG 或 WebP 图片。`,
    );
  }

  // Pick the official target whose aspect ratio best matches the source.
  const sourceAspect = width / height;
  const target = DIRECTOR_REFERENCE_SIZES.reduce((best, candidate) => {
    const bestDiff = Math.abs(best.width / best.height - sourceAspect);
    const candidateDiff = Math.abs(
      candidate.width / candidate.height - sourceAspect,
    );
    return candidateDiff < bestDiff ? candidate : best;
  }, DIRECTOR_REFERENCE_SIZES[0]);

  // Scale to FIT inside the target (preserve aspect), then center on a black canvas.
  const scale = Math.min(target.width / width, target.height / height);
  const fitW = Math.max(1, Math.round(width * scale));
  const fitH = Math.max(1, Math.round(height * scale));
  const fg = PNG.sync.read(
    image.resize({ width: fitW, height: fitH, quality: "best" }).toPNG(),
  );
  // Flatten any alpha onto WHITE and pad with WHITE. The reference encoder is fed
  // RGB only; transparent pixels in an RGBA PNG otherwise carry undefined/black
  // RGB that bleeds in as dark blotches, and a BLACK letterbox reads as image
  // content (the source of the earlier grid/line artifacts). White is the neutral
  // choice. (Hypothesis for the halftone/cross-hatch overlay — verify against the
  // official F12 payload before treating as settled.)
  let alphaPresent = false;
  const canvas = new PNG({ width: target.width, height: target.height });
  canvas.data.fill(255); // white, fully opaque
  const offsetX = Math.floor((target.width - fg.width) / 2);
  const offsetY = Math.floor((target.height - fg.height) / 2);
  for (let y = 0; y < fg.height; y += 1) {
    for (let x = 0; x < fg.width; x += 1) {
      const src = (y * fg.width + x) * 4;
      const dst = ((y + offsetY) * target.width + (x + offsetX)) * 4;
      const a = fg.data[src + 3] / 255;
      if (a < 1) alphaPresent = true;
      canvas.data[dst] = Math.round(fg.data[src] * a + 255 * (1 - a));
      canvas.data[dst + 1] = Math.round(fg.data[src + 1] * a + 255 * (1 - a));
      canvas.data[dst + 2] = Math.round(fg.data[src + 2] * a + 255 * (1 - a));
      canvas.data[dst + 3] = 255;
    }
  }
  logInfo(
    `precise-ref image #${index + 1}: src ${width}x${height}` +
      `${alphaPresent ? " RGBA→RGB(white-flattened)" : " RGB"} → ${target.width}x${target.height}` +
      ` (fit ${fitW}x${fitH}, white pad)`,
  );
  return PNG.sync.write(canvas).toString("base64");
}

function vibeCacheKey(
  rawBase64: string,
  model: string,
  infoExtracted: number,
): string {
  const hash = crypto.createHash("sha256").update(rawBase64).digest("hex");
  return `${model}|${infoExtracted}|${hash}`;
}

// How many of the request's vibe references are already encoded+cached this
// session (so they incur NO further encode charge). Used to make the pre-run
// quote accurate — re-generating with the same references won't re-encode.
function countCachedVibes(
  extras: GenerateExtras | undefined,
  params: GenerateParams | undefined,
): number {
  if (!extras?.vibeImages?.length || !params) return 0;
  let cached = 0;
  for (const vibe of extras.vibeImages) {
    const key = vibeCacheKey(
      stripBase64Prefix(vibe.base64),
      params.model,
      vibe.infoExtracted,
    );
    if (vibeEncodeCache.has(key)) cached += 1;
  }
  return cached;
}

/**
 * V4/V4.5 Vibe Transfer requires reference images to be pre-encoded through the
 * /ai/encode-vibe endpoint (legacy V3 accepted raw image bytes directly). For
 * V4+ models we encode each vibe and cache the result. If the endpoint fails we
 * now abort with a clear error instead of silently sending the raw image bytes —
 * the raw fallback produced a second downstream failure (or a silently wrong /
 * reference-less result) rather than a usable image.
 *
 * NOTE: needs verification against a live V4.5 token — the encode-vibe payload
 * shape is based on the NovelAI web client and may need adjustment.
 */
export async function prepareExtras(
  params: GenerateParams,
  extras?: GenerateExtras,
  signal?: AbortSignal,
): Promise<GenerateExtras | undefined> {
  if (!extras) return extras;
  if (hasConflictingNAIReferences(params.model, extras)) {
    throw new Error(desktopUiText(getSettings().language, "reference.conflict"));
  }
  if (extras.vibeImages?.length) extras = {...extras, vibeImages: await Promise.all(extras.vibeImages.map(async ref => ({...ref, base64:(await processableImage(Buffer.from(stripBase64Prefix(ref.base64), "base64"))).toString("base64")})))};

  // The reference encoder expects different input sizes on V4.5 and V5.
  const outfitSupported = supportsNAIOutfitReference(params.model);
  let preciseReferences = extras.preciseReferences?.filter((ref) => outfitSupported || ref.type !== "costume");
  if (preciseReferences && preciseReferences.length > 0) {
    if (!supportsNAIPreciseReference(params.model)) {
      throw new Error(
        "当前模型不支持精准参考。请切换到支持的模型，或移除精准参考图。",
      );
    }
    preciseReferences = await Promise.all(preciseReferences.map(async (ref, index) => {
      const bytes = Buffer.from(stripBase64Prefix(ref.base64), "base64");
      if (outfitSupported) {
        return { ...ref, base64: (await prepareV5DirectorReferenceImage(bytes)).toString("base64") };
      }
      const base64 = prepareDirectorReferenceImage((await processableImage(bytes)).toString("base64"), index);
      return { ...ref, base64 };
    }));
  }

  if (!extras.vibeImages || extras.vibeImages.length === 0) {
    return { ...extras, preciseReferences };
  }
  if (!supportsNAIVibeTransfer(params.model)) {
    throw new Error(
      "NovelAI V5 当前不支持氛围迁移（Vibe Transfer）；请切换到 V4.5，或移除氛围图。",
    );
  }
  if (!isV4Plus(params.model)) return { ...extras, preciseReferences }; // V3 path unchanged

  const token = getToken();
  const settings = getSettings();
  const imageBaseUrl = tokenSafeBaseUrl(
    settings.imageBaseUrl,
    "https://image.novelai.net",
  );

  const encoded = await Promise.all(
    extras.vibeImages.map(async (vibe) => {
      const rawBase64 = stripBase64Prefix(vibe.base64);
      const cacheKey = vibeCacheKey(
        rawBase64,
        params.model,
        vibe.infoExtracted,
      );
      const cached = vibeEncodeCache.get(cacheKey);
      if (cached) return { ...vibe, base64: cached };
      try {
        const res = await requestWithRetry(
          () =>
            axios.post(
              `${imageBaseUrl}/ai/encode-vibe`,
              {
                image: rawBase64,
                information_extracted: vibe.infoExtracted,
                model: params.model,
              },
              {
                headers: {
                  Authorization: `Bearer ${token}`,
                  "Content-Type": "application/json",
                },
                responseType: "arraybuffer",
                timeout: 60_000,
                signal,
                ...proxyConfig("nai"),
              },
            ),
          // encode-vibe is a paid endpoint; only retry pre-charge 429s.
          { retries: 2, signal, retryStatuses: [429] },
        );
        const encodedBase64 = Buffer.from(res.data).toString("base64");
        vibeEncodeCache.set(cacheKey, encodedBase64);
        return { ...vibe, base64: encodedBase64 };
      } catch (error: any) {
        if (signal?.aborted) throw error;
        const detail = responseErrorText(error) || "未知错误";
        logError("[vibe] encode-vibe failed", detail);
        // Abort rather than send raw bytes — a failed encode cannot produce a
        // correct vibe-transfer result, so surface it instead of charging for
        // a wrong (or reference-less) image.
        throw new Error(`参考图编码失败（encode-vibe）：${detail}`);
      }
    }),
  );

  return { ...extras, vibeImages: encoded, preciseReferences };
}

async function extractImages(
  zipBytes: ArrayBuffer | Buffer,
): Promise<Buffer[]> {
  const zip = await JSZip.loadAsync(zipBytes);
  const images: Buffer[] = [];
  const files = Object.values(zip.files).filter((file) => !file.dir);
  for (const file of files) {
    const bytes = await file.async("nodebuffer");
    if (bytes.length > 0) images.push(bytes);
  }
  return images;
}

function dateStamp(date = new Date()) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function detectExt(buffer: Buffer) {
  if (
    buffer
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  )
    return "png";
  if (buffer.subarray(0, 4).toString("ascii") === "RIFF") return "webp";
  if (buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])))
    return "jpg";
  return "png";
}

function responseErrorText(error: any) {
  const data = error?.response?.data;
  const status = Number(error?.response?.status);
  const source = Buffer.isBuffer(data)
    ? data.toString("utf8")
    : data instanceof ArrayBuffer
      ? Buffer.from(data).toString("utf8")
      : data ?? error?.message ?? "";
  return compactRemoteErrorText(source, {
    status: Number.isInteger(status) ? status : undefined,
    fallback: "网络错误",
    serviceLabel: "NovelAI API 源",
  });
}

function stripBase64Prefix(value: string) {
  const idx = value.indexOf(",");
  return idx >= 0 ? value.slice(idx + 1) : value;
}

const INPAINT_SIZE_MULTIPLE = 64;
const INPAINT_MASK_GRID_SIZE = 8;
const INPAINT_BLEND_DILATE_CELLS = 4;
const INPAINT_BLEND_BLUR_RADIUS = 20;
const INPAINT_BLEND_BLUR_PASSES = 2;

export interface PreparedInpaintAssets {
  imageBase64: string;
  maskBase64: string;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  resized: boolean;
  /** Normalized source resized to the request dimensions, as in NovelAI's editor. */
  sourcePng: Buffer;
  /** Official-client-style feathered mask, one alpha byte per request pixel. */
  blendAlpha: Uint8Array;
}

interface PreparedLimitedImage {
  base64: string;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  resized: boolean;
}

function ceilToMultiple(value: number, multiple: number) {
  return Math.max(multiple, Math.ceil(value / multiple) * multiple);
}

function fitWithinPixels(width: number, height: number, maxPixels: number) {
  const pixels = width * height;
  if (!width || !height || pixels <= maxPixels)
    return { width, height, resized: false };
  const ratio = Math.sqrt(maxPixels / pixels);
  return {
    width: Math.max(1, Math.floor(width * ratio)),
    height: Math.max(1, Math.floor(height * ratio)),
    resized: true,
  };
}

function bufferToPng(buffer: Buffer) {
  if (
    buffer.length >= 8 &&
    buffer
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return buffer;
  }
  const image = nativeImage.createFromBuffer(buffer);
  if (image.isEmpty())
    throw new Error("无法解码原图，请换用 PNG/JPG/WebP 图片。");
  return image.toPNG();
}

function flattenPngAlpha(
  buffer: Buffer,
  background = { r: 255, g: 255, b: 255 },
) {
  const png = PNG.sync.read(buffer);
  for (let idx = 0; idx < png.data.length; idx += 4) {
    const alpha = png.data[idx + 3] / 255;
    if (alpha >= 1) continue;
    png.data[idx] = Math.round(
      png.data[idx] * alpha + background.r * (1 - alpha),
    );
    png.data[idx + 1] = Math.round(
      png.data[idx + 1] * alpha + background.g * (1 - alpha),
    );
    png.data[idx + 2] = Math.round(
      png.data[idx + 2] * alpha + background.b * (1 - alpha),
    );
    png.data[idx + 3] = 255;
  }
  return PNG.sync.write(png);
}

function prepareLimitedImage(
  buffer: Buffer,
  maxPixels: number,
  options: { flattenAlpha?: boolean; forcePng?: boolean } = {},
): PreparedLimitedImage {
  const source = nativeImage.createFromBuffer(buffer);
  if (source.isEmpty())
    throw new Error("无法解码图片，请换用 PNG/JPG/WebP 图片。");
  const size = source.getSize();
  const fitted = fitWithinPixels(size.width, size.height, maxPixels);
  let output = buffer;
  if (fitted.resized) {
    output = source
      .resize({ width: fitted.width, height: fitted.height, quality: "best" })
      .toPNG();
  } else if (options.forcePng || options.flattenAlpha) {
    output = source.toPNG();
  }
  if (options.flattenAlpha) output = flattenPngAlpha(output);
  return {
    base64: output.toString("base64"),
    width: fitted.width,
    height: fitted.height,
    originalWidth: size.width,
    originalHeight: size.height,
    resized: fitted.resized,
  };
}

function resizeImageBufferToPng(buffer: Buffer, width: number, height: number) {
  if (nativeImage?.createFromBuffer) {
    const image = nativeImage.createFromBuffer(buffer);
    if (!image.isEmpty()) {
      return image.resize({ width, height, quality: "best" }).toPNG();
    }
  }
  // Vitest and a few headless Electron contexts do not expose nativeImage.
  // Keep the official resize behavior available instead of falling back to
  // edge padding; the 64-alignment resize is normally only a few percent.
  const source = PNG.sync.read(bufferToPng(buffer));
  if (source.width === width && source.height === height) return PNG.sync.write(source);
  const target = new PNG({ width, height });
  for (let y = 0; y < height; y += 1) {
    const sourceY = Math.max(
      0,
      Math.min(source.height - 1, ((y + 0.5) * source.height) / height - 0.5),
    );
    const y0 = Math.floor(sourceY);
    const y1 = Math.min(source.height - 1, y0 + 1);
    const fy = sourceY - y0;
    for (let x = 0; x < width; x += 1) {
      const sourceX = Math.max(
        0,
        Math.min(source.width - 1, ((x + 0.5) * source.width) / width - 0.5),
      );
      const x0 = Math.floor(sourceX);
      const x1 = Math.min(source.width - 1, x0 + 1);
      const fx = sourceX - x0;
      const dst = (y * width + x) * 4;
      for (let channel = 0; channel < 4; channel += 1) {
        const top =
          source.data[(y0 * source.width + x0) * 4 + channel] * (1 - fx) +
          source.data[(y0 * source.width + x1) * 4 + channel] * fx;
        const bottom =
          source.data[(y1 * source.width + x0) * 4 + channel] * (1 - fx) +
          source.data[(y1 * source.width + x1) * 4 + channel] * fx;
        target.data[dst + channel] = Math.round(top * (1 - fy) + bottom * fy);
      }
    }
  }
  return PNG.sync.write(target);
}

function prepareLatentInpaintMask(
  mask: PNG,
  targetWidth: number,
  targetHeight: number,
) {
  const width = targetWidth / INPAINT_MASK_GRID_SIZE;
  const height = targetHeight / INPAINT_MASK_GRID_SIZE;
  const selected = new Uint8Array(width * height);
  let any = false;
  // New editor masks encode selection in alpha. Keep a brightness fallback for
  // masks exported by older Langbai builds, where every pixel was opaque.
  let usesAlpha = false;
  for (let index = 3; index < mask.data.length; index += 4) {
    if (mask.data[index] !== 255) {
      usesAlpha = true;
      break;
    }
  }

  for (let cellY = 0; cellY < height; cellY += 1) {
    for (let cellX = 0; cellX < width; cellX += 1) {
      // The official client first resizes to the 1/8 latent grid with nearest
      // sampling, then thresholds alpha at 155. Sampling one source pixel per
      // destination cell avoids the over-wide "any painted pixel in 8x8" mask.
      const sourceX = Math.min(
        mask.width - 1,
        Math.floor(((cellX + 0.5) * mask.width) / width),
      );
      const sourceY = Math.min(
        mask.height - 1,
        Math.floor(((cellY + 0.5) * mask.height) / height),
      );
      const sourceIndex = (sourceY * mask.width + sourceX) * 4;
      const alpha = mask.data[sourceIndex + 3];
      const brightest = Math.max(
        mask.data[sourceIndex],
        mask.data[sourceIndex + 1],
        mask.data[sourceIndex + 2],
      );
      const active = usesAlpha ? alpha > 155 : alpha > 0 && brightest > 155;

      const latentIndex = cellY * width + cellX;
      selected[latentIndex] = active ? 1 : 0;
      any ||= active;
    }
  }

  if (!any) throw new Error("蒙版为空，请先涂抹需要重绘的区域。");
  // The official editor quantizes on a 1/8-resolution canvas, but its request
  // pipeline expands that binary grid back to the requested image dimensions
  // with nearest-neighbour sampling before upload. Sending the tiny latent PNG
  // itself makes the API reinterpret/resize the mask and can severely degrade
  // the inpainted region (large flat blobs, text, or unrelated content).
  const requestMask = new PNG({ width: targetWidth, height: targetHeight });
  for (let y = 0; y < targetHeight; y += 1) {
    const cellY = Math.min(height - 1, Math.floor(y / INPAINT_MASK_GRID_SIZE));
    for (let x = 0; x < targetWidth; x += 1) {
      const cellX = Math.min(width - 1, Math.floor(x / INPAINT_MASK_GRID_SIZE));
      const value = selected[cellY * width + cellX] ? 255 : 0;
      const rgbaIndex = (y * targetWidth + x) * 4;
      requestMask.data[rgbaIndex] = value;
      requestMask.data[rgbaIndex + 1] = value;
      requestMask.data[rgbaIndex + 2] = value;
      requestMask.data[rgbaIndex + 3] = 255;
    }
  }
  return { png: PNG.sync.write(requestMask), selected, width, height };
}

function dilateLatentMask(
  source: Uint8Array,
  width: number,
  height: number,
  radius: number,
) {
  const output = new Uint8Array(source.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let active = false;
      for (let dy = -radius; dy <= radius && !active; dy += 1) {
        const sy = y + dy;
        if (sy < 0 || sy >= height) continue;
        for (let dx = -radius; dx <= radius; dx += 1) {
          const sx = x + dx;
          if (sx >= 0 && sx < width && source[sy * width + sx] !== 0) {
            active = true;
            break;
          }
        }
      }
      output[y * width + x] = active ? 1 : 0;
    }
  }
  return output;
}

function officialBoxBlurAlpha(
  source: Uint8Array,
  width: number,
  height: number,
  radius: number,
) {
  const horizontal = new Int32Array(source.length);
  const output = new Uint8Array(source.length);

  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    let sum = source[row] * radius;
    for (let x = 0; x <= radius && x < width; x += 1) sum += source[row + x];
    for (let x = 0; x < width; x += 1) {
      horizontal[row + x] = sum;
      const removeX = Math.max(0, x - radius);
      const addX = Math.min(width - 1, x + radius + 1);
      sum -= source[row + removeX];
      sum += source[row + addX];
    }
  }

  for (let x = 0; x < width; x += 1) {
    let sum = horizontal[x] * radius;
    for (let y = 0; y <= radius && y < height; y += 1) {
      sum += horizontal[y * width + x];
    }
    for (let y = 0; y < height; y += 1) {
      // NovelAI's worker uses the integer approximation 39 / 65536 for the
      // 41x41 (radius 20) box average. Preserve that result byte-for-byte.
      output[y * width + x] = Math.max(
        0,
        Math.min(255, (sum * 39) >> 16),
      );
      const removeY = Math.max(0, y - radius);
      const addY = Math.min(height - 1, y + radius + 1);
      sum -= horizontal[removeY * width + x];
      sum += horizontal[addY * width + x];
    }
  }
  return output;
}

function buildInpaintBlendAlpha(
  latentMask: Uint8Array,
  latentWidth: number,
  latentHeight: number,
  width: number,
  height: number,
) {
  const dilated = dilateLatentMask(
    latentMask,
    latentWidth,
    latentHeight,
    INPAINT_BLEND_DILATE_CELLS,
  );
  let alpha = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const cellY = Math.min(latentHeight - 1, Math.floor(y / INPAINT_MASK_GRID_SIZE));
    for (let x = 0; x < width; x += 1) {
      const cellX = Math.min(latentWidth - 1, Math.floor(x / INPAINT_MASK_GRID_SIZE));
      alpha[y * width + x] = dilated[cellY * latentWidth + cellX] ? 255 : 0;
    }
  }
  for (let pass = 0; pass < INPAINT_BLEND_BLUR_PASSES; pass += 1) {
    alpha = officialBoxBlurAlpha(
      alpha,
      width,
      height,
      INPAINT_BLEND_BLUR_RADIUS,
    );
  }
  return alpha;
}

function extractOfficialAnlasPrice(data: unknown): number | undefined {
  if (typeof data === "number" && Number.isFinite(data))
    return Math.max(0, Math.ceil(data));
  if (typeof data === "string" && Number.isFinite(Number(data)))
    return Math.max(0, Math.ceil(Number(data)));
  if (!data || typeof data !== "object") return undefined;
  const record = data as Record<string, unknown>;
  const directKeys = [
    "price",
    "cost",
    "amount",
    "anlas",
    "requestPrice",
    "trainingSteps",
    "trainingStepsCost",
  ];
  for (const key of directKeys) {
    const value = record[key];
    const parsed =
      typeof value === "number"
        ? value
        : typeof value === "string"
          ? Number(value)
          : NaN;
    if (Number.isFinite(parsed)) return Math.max(0, Math.ceil(parsed));
  }
  for (const key of ["data", "result", "subscription"]) {
    const nested = extractOfficialAnlasPrice(record[key]);
    if (nested != null) return nested;
  }
  return undefined;
}

async function requestOfficialGenerationPrice(
  params: GenerateParams,
  extras?: GenerateExtras,
) {
  const token = getToken();
  if (!token) return undefined;
  const settings = getSettings();
  const imageBaseUrl = tokenSafeBaseUrl(
    settings.imageBaseUrl,
    "https://image.novelai.net",
  );
  const quoteParams: GenerateParams = {
    ...params,
    promptRequestOptions: resolvePromptRequestOptions(params, settings.autoNormalizeStylePrompt),
    stylePrompt: params.stylePrompt || "",
    positivePrompt: params.positivePrompt.trim() || "quote",
    negativePrompt: params.negativePrompt || "",
  };
  const payload = buildPayload(quoteParams, 1, {
    vibeImages: [],
    charCaptions: [],
    modelMode: extras?.modelMode,
  });
  try {
    const response = await axios.post(
      `${imageBaseUrl}/ai/generate-image/request-price`,
      payload,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        timeout: 12_000,
        ...proxyConfig("nai"),
      },
    );
    return extractOfficialAnlasPrice(response.data);
  } catch {
    return undefined;
  }
}

export async function quoteAnlasCost(
  request: AnlasQuoteRequest,
): Promise<AnlasQuoteResult> {
  if ((request.feature === "generate" || request.feature === "i2i") &&
    request.params && hasConflictingNAIReferences(request.params.model, request.extras)) {
    return {
      ok: false,
      source: "unavailable",
      reason: "reference-conflict",
      message: desktopUiText(getSettings().language, "reference.conflict"),
    };
  }
  const token = getToken();
  if (!token) {
    return {
      ok: false,
      source: "unavailable",
      reason: "missing-token",
      message: "请先配置 NovelAI Token，才能读取生成前扣费。",
    };
  }

  const hasVibes = (request.extras?.vibeImages?.length ?? 0) > 0;
  // Pricing does not depend on the balance. Fetch both before calculating the
  // fallback quote so it uses the refreshed subscription and balance as well.
  const [account, officialPerRequest] = await Promise.all([
    !request.refreshAccount && request.account?.hasToken
      ? Promise.resolve(request.account)
      : refreshStoredAccount(),
    request.feature === "generate" && request.params && !hasVibes
      ? requestOfficialGenerationPrice(request.params, request.extras)
      : Promise.resolve(undefined),
  ]);
  let image: Pick<WorkingImage, "width" | "height"> | null =
    request.image ?? null;
  if (request.feature === "upscale" || request.feature === "inpaint") {
    if (!image) {
      try {
        image = (await readWorkbenchImage()).image;
      } catch {
        image = null;
      }
    }
  }

  const calculated = calculateFeatureAnlasQuote({
    feature: request.feature,
    params: request.params,
    extras: request.extras,
    batchCount: request.batchCount,
    i2iParams: request.i2iParams,
    inpaintModel: request.inpaintModel,
    inpaintStrength: request.inpaintStrength,
    account,
    image,
    upscaleScale: request.upscaleScale,
    directorTool: request.directorTool,
    // Encoded = already in the session cache, OR already covered by an earlier
    // queued job / the active run (the renderer's hint). Take the larger of the
    // two (they refer to the same references) and cap at the vibe count.
    alreadyEncodedVibes: Math.min(
      request.extras?.vibeImages?.length ?? 0,
      Math.max(
        countCachedVibes(request.extras, request.params),
        request.alreadyQueuedVibes ?? 0,
      ),
    ),
  });
  if (!calculated.ok || officialPerRequest == null)
    return { ...calculated, account };

  const amount =
    officialPerRequest * Math.max(1, Math.floor(request.batchCount ?? 1));
  const balance = account.anlasBalance;
  return {
    ok: true,
    amount,
    source: "official-api",
    account,
    balance,
    insufficient: typeof balance === "number" && amount > balance,
    message: `生成前官方报价：${amount} Anlas。`,
    details: [
      `NovelAI request-price returned ${officialPerRequest} Anlas per request.`,
      request.batchCount && request.batchCount > 1
        ? `The desktop app sends ${Math.floor(request.batchCount)} single-image requests: ${officialPerRequest} x ${Math.floor(request.batchCount)}.`
        : "The desktop app sends one single-image request.",
    ],
  };
}

export function prepareInpaintAssets(
  imageBuffer: Buffer,
  maskBase64: string,
): PreparedInpaintAssets {
  const sourcePng = PNG.sync.read(bufferToPng(imageBuffer));
  const originalWidth = sourcePng.width;
  const originalHeight = sourcePng.height;
  const width = ceilToMultiple(originalWidth, INPAINT_SIZE_MULTIPLE);
  const height = ceilToMultiple(originalHeight, INPAINT_SIZE_MULTIPLE);
  if (width > 1600 || height > 1600) {
    throw new Error(
      `重绘原图尺寸 ${originalWidth}×${originalHeight} 超出 NovelAI 允许范围；请先缩小到补齐后不超过 1600×1600。`,
    );
  }
  const maskPng = PNG.sync.read(
    Buffer.from(stripBase64Prefix(maskBase64), "base64"),
  );
  const resized = width !== originalWidth || height !== originalHeight;
  const normalizedSource = resized
    ? resizeImageBufferToPng(PNG.sync.write(sourcePng), width, height)
    : PNG.sync.write(sourcePng);
  // Match the official two-stage mask path: quantize to the model's 1/8 grid,
  // then upload a full-size nearest-neighbour expansion of that binary grid.
  // A separately grown and feathered copy is used for local compositing.
  const latentMask = prepareLatentInpaintMask(maskPng, width, height);
  return {
    imageBase64: normalizedSource.toString("base64"),
    maskBase64: latentMask.png.toString("base64"),
    width,
    height,
    originalWidth,
    originalHeight,
    resized,
    sourcePng: normalizedSource,
    blendAlpha: buildInpaintBlendAlpha(
      latentMask.selected,
      latentMask.width,
      latentMask.height,
      width,
      height,
    ),
  };
}

export function compositeInpaintBuffers(
  buffers: Buffer[],
  assets: PreparedInpaintAssets,
) {
  const source = PNG.sync.read(assets.sourcePng);
  return buffers.map((buffer) => {
    let generatedBuffer = buffer;
    let generated = PNG.sync.read(bufferToPng(generatedBuffer));
    if (generated.width !== assets.width || generated.height !== assets.height) {
      generatedBuffer = resizeImageBufferToPng(
        generatedBuffer,
        assets.width,
        assets.height,
      );
      generated = PNG.sync.read(generatedBuffer);
    }

    const composited = new PNG({ width: assets.width, height: assets.height });
    for (let pixel = 0; pixel < assets.width * assets.height; pixel += 1) {
      const alpha = assets.blendAlpha[pixel] / 255;
      const rgba = pixel * 4;
      for (let channel = 0; channel < 4; channel += 1) {
        composited.data[rgba + channel] = Math.round(
          generated.data[rgba + channel] * alpha +
            source.data[rgba + channel] * (1 - alpha),
        );
      }
    }

    // The official editor keeps the 64-aligned request dimensions instead of
    // cropping back to the imported file. Restore NovelAI's prompt/seed chunks
    // after local compositing re-encodes the pixels.
    return copyPngMetadataChunks(buffer, PNG.sync.write(composited));
  });
}

/** Apply the current official frontend's infill transport fields. */
export function applyOfficialInpaintParameters(
  parameters: Record<string, unknown>,
  assets: PreparedInpaintAssets,
  strength: number,
  noise: number,
  seed: number,
) {
  const normalizedStrength = Math.max(
    0,
    Math.min(1, Number.isFinite(strength) ? strength : 1),
  );
  // Keep the argument and transport field for compatibility after removing
  // the ineffective control, but never forward a stale persisted value.
  void noise;
  const normalizedNoise = 0;
  parameters.image = assets.imageBase64;
  parameters.mask = assets.maskBase64;
  parameters.add_original_image = false;
  parameters.inpaintImg2ImgStrength = normalizedStrength;
  // The official payload retains the generic img2img default even for infill;
  // inpaintImg2ImgStrength/nested img2img control the editor's strength UI.
  parameters.strength = 0.7;
  if (normalizedStrength !== 1) {
    parameters.img2img = {
      strength: normalizedStrength,
      color_correct: true,
    };
  } else {
    delete parameters.img2img;
  }
  parameters.noise = normalizedNoise;
  parameters.extra_noise_seed = Math.max(0, Math.round(seed) - 1);
  return parameters;
}

function annotateInpaintError(
  error: any,
  assets: PreparedInpaintAssets,
  model: string,
) {
  if (!assets.resized || error?.response?.status !== 500) return;
  const message =
    `重绘失败（HTTP 500）：程序已按官网规则将原图 ${assets.originalWidth}×${assets.originalHeight} ` +
    `自适应到 ${assets.width}×${assets.height} 后发送，但 NovelAI 重绘接口仍返回内部错误。` +
    `请尝试重新加载原图、重画蒙版、缩小重绘区域，或稍后再试。模型：${model}。`;
  if (error.response) error.response.data = message;
  error.langbaiMessage = message;
}

function readImageDimensions(buf: Buffer): { width: number; height: number } {
  if (
    buf
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }

  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let offset = 2;
    while (offset < buf.length - 9) {
      if (buf[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = buf[offset + 1];
      const len = buf.readUInt16BE(offset + 2);
      if (
        marker === 0xc0 ||
        marker === 0xc1 ||
        marker === 0xc2 ||
        marker === 0xc3
      ) {
        return {
          height: buf.readUInt16BE(offset + 5),
          width: buf.readUInt16BE(offset + 7),
        };
      }
      offset += 2 + len;
    }
  }

  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    const chunk = buf.subarray(12, 16).toString("ascii");
    if (chunk === "VP8 " && buf.length > 29) {
      return {
        width: buf.readUInt16LE(26) & 0x3fff,
        height: buf.readUInt16LE(28) & 0x3fff,
      };
    }
    if (chunk === "VP8L" && buf.length > 25) {
      const bits = buf.readUInt32LE(21);
      return {
        width: (bits & 0x3fff) + 1,
        height: ((bits >> 14) & 0x3fff) + 1,
      };
    }
    if (chunk === "VP8X" && buf.length > 29) {
      const width = 1 + buf.readUIntLE(24, 3);
      const height = 1 + buf.readUIntLE(27, 3);
      return { width, height };
    }
  }

  return { width: 0, height: 0 };
}

async function readWorkbenchImage(sourcePath = workbenchImagePath): Promise<{
  base64: string;
  buffer: Buffer;
  image: WorkingImage;
}> {
  if (!sourcePath) throw new Error("请先加载图片。");
  const buffer = await processableImage(await fs.readFile(sourcePath));
  const dims = readImageDimensions(buffer);
  return {
    base64: buffer.toString("base64"),
    buffer,
    image: {
      filePath: sourcePath,
      fileUrl: toLocalMediaUrl(sourcePath),
      width: dims.width,
      height: dims.height,
    },
  };
}

/** Render a save filename (without extension) from the user template. */
function buildImageFileName(
  template: string,
  ctx: {
    date: string;
    now: Date;
    seq: number;
    seed: number;
    model: string;
    prefix: string;
    name?: string;
  },
): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const time = `${pad(ctx.now.getHours())}${pad(ctx.now.getMinutes())}${pad(ctx.now.getSeconds())}`;
  const custom = (ctx.name ?? "").trim();
  const tokens: Record<string, string> = {
    date: ctx.date,
    time,
    seq: pad(ctx.seq),
    seed: String(ctx.seed),
    model: ctx.model,
    type: ctx.prefix,
    name: custom,
    ts: String(ctx.now.getTime()),
  };
  let name = (template && template.trim()) || "{date}_{seq}_{model}";
  name = name.replace(/\{(\w+)\}/g, (_m, key: string) => tokens[key] ?? "");
  // If the user typed a custom name but the template has no {name} slot, prepend it
  // so the custom name always takes effect without forcing a template edit.
  if (custom && !/\{name\}/.test(template || "")) {
    const safeCustom = custom
      .replace(/[\\/:*?"<>|]+/g, "-")
      .replace(/\s+/g, "_");
    name = `${safeCustom}_${name}`;
  }
  name = name
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, "_")
    .slice(0, 100);
  return name || `${ctx.now.getTime()}-${ctx.seq}`;
}

/** Return a non-colliding path, appending -1, -2... if needed. */
async function uniqueFilePath(
  dir: string,
  base: string,
  ext: string,
): Promise<string> {
  let candidate = path.join(dir, `${base}.${ext}`);
  let n = 1;
  for (;;) {
    try {
      await fs.access(candidate);
      candidate = path.join(dir, `${base}-${n++}.${ext}`);
    } catch {
      return candidate; // does not exist
    }
  }
}

// Sanitize a user group name into a safe folder segment (strip path-illegal
// characters, collapse whitespace, drop leading dots so we never produce a
// hidden/`..`-like folder, cap length).
function sanitizeGroupFolderName(name: string): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, "_")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, 80);
  return cleaned || "group";
}

// The generation destination is independent from the history panel's filter.
// A request may carry a snapshot so changing the selector while a queued image
// is running cannot redirect that image midway through the request.
function resolveGenerationSaveGroup(requestedId?: string):
  { groupId: string; folderName: string } | undefined {
  const activeId = requestedId === undefined
    ? getSettings().generationGroupId
    : requestedId;
  if (!activeId || activeId === "__ungrouped") return undefined;
  const group = getHistoryGroups().find((g) => g.id === activeId);
  if (!group) return undefined;
  return { groupId: group.id, folderName: sanitizeGroupFolderName(group.name) };
}

const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);
// PNG chunk types that carry human-readable / embedded generation metadata.
const PNG_METADATA_CHUNKS = new Set(["tEXt", "iTXt", "zTXt", "eXIf"]);
const DESKTOP_PNG_PROMPTS_KEYWORD = Buffer.from(`${DESKTOP_PNG_PROMPTS_KEY}\0`, "ascii");

/**
 * Copy already checksummed metadata chunks from one PNG into another without
 * touching either image's pixel stream. This is used after local inpaint
 * compositing, which necessarily re-encodes pixels through pngjs.
 */
export function copyPngMetadataChunks(source: Buffer, target: Buffer): Buffer {
  if (
    source.length < 8 ||
    target.length < 8 ||
    !source.subarray(0, 8).equals(PNG_SIGNATURE) ||
    !target.subarray(0, 8).equals(PNG_SIGNATURE)
  ) {
    return target;
  }

  const metadata: Buffer[] = [];
  let sourceOffset = 8;
  while (sourceOffset + 12 <= source.length) {
    const length = source.readUInt32BE(sourceOffset);
    const type = source.toString("ascii", sourceOffset + 4, sourceOffset + 8);
    const end = sourceOffset + 12 + length;
    if (end > source.length) break;
    if (PNG_METADATA_CHUNKS.has(type)) metadata.push(source.subarray(sourceOffset, end));
    sourceOffset = end;
    if (type === "IEND") break;
  }
  if (metadata.length === 0) return target;

  const cleanTarget = stripPngMetadata(target);
  let insertAt = 8;
  while (insertAt + 12 <= cleanTarget.length) {
    const length = cleanTarget.readUInt32BE(insertAt);
    const type = cleanTarget.toString("ascii", insertAt + 4, insertAt + 8);
    if (type === "IDAT" || type === "IEND") break;
    const end = insertAt + 12 + length;
    if (end > cleanTarget.length) return target;
    insertAt = end;
  }
  return Buffer.concat([
    cleanTarget.subarray(0, insertAt),
    ...metadata,
    cleanTarget.subarray(insertAt),
  ]);
}

/**
 * Remove embedded metadata (tEXt/iTXt/zTXt/eXIf — where NovelAI stores the
 * prompt / seed / parameters JSON) from a PNG WITHOUT re-encoding the pixels, so
 * it stays lossless. Non-PNG buffers are returned untouched.
 */
export function stripPngMetadata(buffer: Buffer): Buffer {
  if (buffer.length < 8 || !buffer.subarray(0, 8).equals(PNG_SIGNATURE))
    return buffer;
  const out: Buffer[] = [buffer.subarray(0, 8)];
  let offset = 8;
  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    const chunkEnd = offset + 12 + length; // length(4) + type(4) + data + crc(4)
    if (chunkEnd > buffer.length) break; // malformed — keep the rest as-is
    if (!PNG_METADATA_CHUNKS.has(type))
      out.push(buffer.subarray(offset, chunkEnd));
    offset = chunkEnd;
    if (type === "IEND") break;
  }
  return Buffer.concat(out);
}

function writeDesktopPngPrompts(buffer: Buffer, prompts: DesktopPngPrompts): Buffer {
  if (!buffer.subarray(0, 8).equals(PNG_SIGNATURE)) return buffer;

  const output = [buffer.subarray(0, 8)];
  let offset = 8;
  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    const dataStart = offset + 8;
    const end = dataStart + length + 4;
    if (end > buffer.length) break;
    if (type === "IEND" && length === 0) {
      const json = JSON.stringify({
        version: 1,
        stylePrompt: prompts.stylePrompt,
        positivePrompt: prompts.positivePrompt,
        negativePrompt: prompts.negativePrompt,
        characterCaptions: prompts.characterCaptions,
        ...(prompts.promptRequestOptions
          ? { promptRequestOptions: resolvePromptRequestOptions(prompts) }
          : { preservePromptText: prompts.preservePromptText === true }),
        qualityPreset: prompts.qualityPreset,
        ucPreset: prompts.ucPreset,
      });
      // Uncompressed iTXt with empty language and translated keyword fields.
      const data = Buffer.from(`${DESKTOP_PNG_PROMPTS_KEY}\0\0\0\0\0${json}`, "utf8");
      const chunk = Buffer.alloc(12 + data.length);
      chunk.writeUInt32BE(data.length);
      chunk.write("iTXt", 4, "ascii");
      data.copy(chunk, 8);
      chunk.writeUInt32BE(crc32(chunk.subarray(4, chunk.length - 4)), chunk.length - 4);
      return Buffer.concat([...output, chunk, buffer.subarray(offset)]);
    }
    const isDesktopPromptChunk = (type === "iTXt" || type === "tEXt" || type === "zTXt") &&
      length >= DESKTOP_PNG_PROMPTS_KEYWORD.length &&
      buffer.subarray(dataStart, dataStart + DESKTOP_PNG_PROMPTS_KEYWORD.length).equals(DESKTOP_PNG_PROMPTS_KEYWORD);
    if (!isDesktopPromptChunk) output.push(buffer.subarray(offset, end));
    offset = end;
  }
  return buffer;
}

/** Apply the user's metadata preference at every image save boundary. */
export function prepareImageBufferForSave(
  buffer: Buffer,
  keepImageMetadata: boolean,
  prompts?: DesktopPngPrompts,
): Buffer {
  if (!keepImageMetadata) return stripPngMetadata(buffer);
  return prompts ? writeDesktopPngPrompts(buffer, prompts) : buffer;
}

async function saveBuffers(
  buffers: Buffer[],
  params: GenerateParams,
  actualSeed: number,
  prefix: "t2i" | "i2i" | "inpaint" | `director-${DirectorTool}`,
  modelOverride?: string,
  saveOptions?: {
    ignoreActiveGroup?: boolean;
    groupOverride?: { groupId: string; folderName: string };
    outputSubdirectory?: "V5 random";
    desktopPrompts?: DesktopPngPrompts;
  },
): Promise<HistoryItem[]> {
  const settings = getSettings();
  const now = new Date();
  const date = dateStamp(now);
  // An explicit groupOverride (batch redraw / comic / snapshotted ordinary
  // generation) wins; otherwise use the persisted generation destination.
  const activeGroup = saveOptions?.groupOverride ??
    (saveOptions?.ignoreActiveGroup ? undefined : resolveGenerationSaveGroup());
  const dir = path.join(settings.outputDir, saveOptions?.outputSubdirectory ?? "");
  await fs.mkdir(dir, { recursive: true });

  const items: HistoryItem[] = [];
  for (let index = 0; index < buffers.length; index += 1) {
    const id = crypto.randomUUID();
    const ext = detectExt(buffers[index]);
    const safeModel = (modelOverride ?? params.model).replace(/[^\w.-]+/g, "-");
    const base = buildImageFileName(settings.imageNameTemplate, {
      date,
      now,
      seq: index + 1,
      seed: actualSeed,
      model: safeModel,
      prefix,
      name: params.fileNamePrefix,
    });
    const filePath = await uniqueFilePath(dir, base, ext);
    // Optionally strip embedded generation metadata before writing to disk.
    const outBuffer = prepareImageBufferForSave(
      buffers[index],
      settings.keepImageMetadata !== false,
      saveOptions?.desktopPrompts,
    );
    await fs.writeFile(filePath, outBuffer);
    items.push({
      id,
      filePath,
      fileUrl: toLocalMediaUrl(filePath),
      date,
      createdAt: now.toISOString(),
      params: { ...params, seed: actualSeed },
      actualSeed,
      model: modelOverride ?? params.model,
      width: params.width,
      height: params.height,
      groupId: activeGroup?.groupId,
    });
  }
  addHistory(items);
  return items;
}

function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new Error("已取消"));
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error("已取消"));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export function isPreflightNetworkFailure(error: any): boolean {
  if (error?.response) return false;
  const message = String(error?.message ?? "").toLowerCase();
  return (
    message.includes("before secure tls connection was established") ||
    message.includes("tls handshake") ||
    error?.code === "ERR_SSL_HANDSHAKE_FAILURE"
  );
}

/** Retry only the explicitly permitted statuses/errors with exponential backoff. */
async function requestWithRetry<T>(
  fn: () => Promise<T>,
  {
    retries = 3,
    baseDelay = 2_000,
    signal,
    retryStatuses = [429],
    retryPreflightNetworkFailures = false,
  }: {
    retries?: number;
    baseDelay?: number;
    signal?: AbortSignal;
    retryStatuses?: number[];
    retryPreflightNetworkFailures?: boolean;
  } = {},
): Promise<T> {
  let attempt = 0;
  for (;;) {
    try {
      return await fn();
    } catch (error: any) {
      if (
        signal?.aborted ||
        axios.isCancel?.(error) ||
        error?.code === "ERR_CANCELED"
      )
        throw error;
      const status = error?.response?.status;
      const retryable =
        (typeof status === "number" && retryStatuses.includes(status)) ||
        (retryPreflightNetworkFailures && isPreflightNetworkFailure(error));
      if (!retryable || attempt >= retries) throw error;

      const retryAfter = Number(error?.response?.headers?.["retry-after"]);
      const wait =
        Number.isFinite(retryAfter) && retryAfter > 0
          ? retryAfter * 1000
          : baseDelay * 2 ** attempt;
      attempt += 1;
      await sleep(Math.min(wait, 30_000), signal);
    }
  }
}

export function buildGenerateImageHttpBody(
  payload: ReturnType<typeof buildPayload>,
) {
  const params = payload.parameters as Record<string, unknown>;
  const cached = params?.director_reference_images_cached;
  const useMultipart = Array.isArray(cached) && cached.length > 0;
  let body: unknown = payload;
  let bodyHeaders: Record<string, string> = {
    "Content-Type": "application/json",
  };

  if (useMultipart) {
    const images = Array.isArray(params.director_reference_images)
      ? (params.director_reference_images as string[])
      : [];
    // In multipart mode NovelAI treats image-bearing JSON fields as the NAME of a
    // binary form part, not as base64. Director references ride as director_ref_N
    // (referenced via director_reference_images_cached). The img2img / inpaint
    // source image + mask must ALSO be uploaded as parts and referenced by name —
    // otherwise the API rejects with "image field references unknown form part".
    const requestJson = { ...payload, parameters: { ...params } };
    const rp = requestJson.parameters as Record<string, unknown>;
    delete rp.director_reference_images;
    const form = new FormData();
    const attachImagePart = (field: "image" | "mask") => {
      const b64 = rp[field];
      if (typeof b64 === "string" && b64) {
        form.append(field, Buffer.from(stripBase64Prefix(b64), "base64"), {
          filename: field,
          contentType: "image/png",
        });
        rp[field] = field; // reference the binary part by name
      }
    };
    attachImagePart("image");
    attachImagePart("mask");
    form.append("request", JSON.stringify(requestJson), {
      contentType: "application/json",
    });
    images.forEach((b64, index) => {
      form.append(
        `director_ref_${index}`,
        Buffer.from(stripBase64Prefix(b64), "base64"),
        {
          filename: "blob",
          contentType: "image/png",
        },
      );
    });
    body = form;
    bodyHeaders = form.getHeaders();
  }

  return { body, bodyHeaders, useMultipart };
}

async function postGenerateImage(
  payload: ReturnType<typeof buildPayload>,
  signal?: AbortSignal,
) {
  const token = getToken();
  if (!token) throw new Error("请先配置 API Token。");
  const settings = getSettings();
  const imageBaseUrl = tokenSafeBaseUrl(
    settings.imageBaseUrl,
    "https://image.novelai.net",
  );

  const postTo = (baseUrl: string) =>
    requestWithRetry(
      () => {
        // FormData is a one-shot stream. Rebuild it for every 429 attempt or
        // custom-endpoint fallback; reusing the consumed stream produces an
        // empty/partial multipart request and misleading server errors.
        const { body, bodyHeaders } = buildGenerateImageHttpBody(payload);
        return trackGenerationDelivery(() => axios.post(`${baseUrl}/ai/generate-image`, body, {
          headers: {
            Authorization: `Bearer ${token}`,
            ...bodyHeaders,
            Accept: "application/zip, application/octet-stream",
          },
          responseType: "arraybuffer",
          timeout: 180_000,
          maxBodyLength: Infinity,
          maxContentLength: Infinity,
          signal,
          ...proxyConfig("nai"),
        }));
      },
      // A paid generate POST may have already produced (and charged for) an image
      // even when the gateway reports a 5xx, so we never auto-retry server errors
      // here — only 429 rate-limits, which are rejected before any work is done.
      {
        signal,
        retryStatuses: [429],
        retryPreflightNetworkFailures: true,
      },
    );
  let res;
  try {
    res = await postTo(imageBaseUrl);
  } catch (error: any) {
    const defaultImageBaseUrl = "https://image.novelai.net";
    const status = error?.response?.status;
    if (
      (status === 401 || status === 403) &&
      imageBaseUrl !== defaultImageBaseUrl &&
      settings.allowCustomEndpointFallback
    ) {
      res = await postTo(defaultImageBaseUrl);
    } else {
      if (error?.response?.status === 500 && payload.action === "infill") {
        const width = Number(payload.parameters?.width);
        const height = Number(payload.parameters?.height);
        const sizeHint = inpaintSizeHint({ width, height });
        error.langbaiMessage =
          `重绘失败（HTTP 500）：NovelAI 重绘接口返回内部错误。` +
          (sizeHint ||
            "未自动重试，以避免重复生成或重复扣费；请尝试切换重绘模型、重新加载原图并重画蒙版，或稍后再试。") +
          ` 模型：${String(payload.model)}。`;
        if (error.response) error.response.data = error.langbaiMessage;
      }
      throw error;
    }
  }
  return extractImages(res.data);
}

type GenerationPreviewCallback = (
  event: Omit<GenerationPreviewEvent, "requestId">,
) => void;

function buildGenerateImageStreamHttpBody(
  payload: ReturnType<typeof buildPayload>,
) {
  // The streaming endpoint follows the official multipart shape even for a
  // plain text-to-image request: one JSON file part named `request`. Reference
  // images use a more involved cached-part protocol, so those requests stay on
  // the proven ZIP path below instead of risking a silently ignored reference.
  const form = new FormData();
  form.append("request", JSON.stringify(payload), {
    filename: "blob",
    contentType: "application/json",
  });
  return form;
}

function supportsSafeStreamTransport(
  payload: ReturnType<typeof buildPayload>,
) {
  const parameters = payload.parameters as Record<string, unknown>;
  return (
    payload.action === "generate" &&
    !parameters.image &&
    !parameters.mask &&
    !parameters.reference_image &&
    !(Array.isArray(parameters.reference_image_multiple) && parameters.reference_image_multiple.length > 0) &&
    !(Array.isArray(parameters.director_reference_images) && parameters.director_reference_images.length > 0) &&
    !(Array.isArray(parameters.director_reference_images_cached) && parameters.director_reference_images_cached.length > 0)
  );
}

function isStreamingNotAllowedMessage(value: unknown) {
  const text = String(value ?? "").toLowerCase();
  return (
    text.includes("streaming is not allowed") ||
    text.includes("streaming not allowed") ||
    text.includes("stream is not allowed") ||
    text.includes("stream not allowed")
  );
}

function imageDataUrl(buffer: Buffer) {
  const mime =
    buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      ? "image/png"
      : buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
        ? "image/jpeg"
        : buffer.length >= 12 && buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP"
          ? "image/webp"
          : "image/png";
  return `data:${mime};base64,${buffer.toString("base64")}`;
}

async function readStreamErrorText(error: any): Promise<string> {
  const data = error?.response?.data;
  if (typeof data === "string") return data.slice(0, 65_536);
  if (Buffer.isBuffer(data) || data instanceof Uint8Array) {
    return Buffer.from(data).subarray(0, 65_536).toString("utf8");
  }
  if (!data || typeof data[Symbol.asyncIterator] !== "function") {
    return String(error?.message ?? "");
  }
  const chunks: Buffer[] = [];
  let length = 0;
  try {
    for await (const chunk of data as AsyncIterable<Uint8Array>) {
      if (length >= 65_536) break;
      const bytes = Buffer.from(chunk);
      const kept = bytes.subarray(0, 65_536 - length);
      chunks.push(kept);
      length += kept.length;
    }
  } catch {
    return String(error?.message ?? "");
  }
  return Buffer.concat(chunks).toString("utf8");
}

function orderedFinalImages(finals: Map<number, Buffer>): Buffer[] {
  return Array.from(finals.entries())
    .sort(([left], [right]) => left - right)
    .map(([, image]) => image);
}

function isRecoverableCompletedStreamClose(error: any): boolean {
  if (
    error?.naiStreamFrameError ||
    axios.isCancel(error) ||
    error?.code === "ERR_CANCELED" ||
    error?.code === "ABORT_ERR" ||
    error?.name === "AbortError"
  ) {
    return false;
  }
  const code = String(error?.code ?? "").toUpperCase();
  if (code === "ECONNRESET" || code === "ERR_STREAM_PREMATURE_CLOSE") return true;
  const message = String(error?.message ?? error ?? "").trim().toLowerCase();
  return (
    message === "aborted" ||
    message.includes("premature close") ||
    message.includes("socket hang up") ||
    message.includes("connection reset") ||
    message.includes("stream closed") ||
    message === "terminated"
  );
}

export async function consumeGenerateImageStream(
  responseStream: AsyncIterable<Uint8Array>,
  totalSteps: number,
  onPreview: GenerationPreviewCallback,
  contentType = "",
): Promise<Buffer[]> {
  const msgpackDecoder = new NaiStreamFrameDecoder();
  const sseDecoder = new NaiSseFrameDecoder();
  const finals = new Map<number, Buffer>();
  let mode: "unknown" | "msgpack" | "sse" | "zip" = contentType.toLowerCase().includes("text/event-stream")
    ? "sse"
    : "unknown";
  let prefix = Buffer.alloc(0);
  const zipChunks: Buffer[] = [];
  let previewStarted = false;
  let lastPreviewAt = 0;

  const consumeFrames = (frames: NaiStreamFrame[]) => {
    for (const frame of frames) {
      if (frame.error) {
        const frameError: Error & { naiStreamFrameError?: boolean } = new Error(frame.error);
        frameError.naiStreamFrameError = true;
        throw frameError;
      }
      if (!frame.image?.length) continue;
      previewStarted = true;
      const currentStep = (frame.stepIndex ?? 0) + 1;
      if (frame.eventType === "final") {
        finals.set(frame.sampleIndex, frame.image);
        onPreview({
          progress: 1,
          currentStep: totalSteps,
          totalSteps,
          sampleIndex: frame.sampleIndex,
          imageDataUrl: imageDataUrl(frame.image),
        });
      } else {
        const now = Date.now();
        if (now - lastPreviewAt >= 110 || currentStep >= totalSteps) {
          lastPreviewAt = now;
          onPreview({
            progress: Math.min(0.99, Math.max(0, currentStep / Math.max(1, totalSteps))),
            currentStep,
            totalSteps,
            sampleIndex: frame.sampleIndex,
            imageDataUrl: imageDataUrl(frame.image),
          });
        }
      }
    }
  };

  try {
    for await (const rawChunk of responseStream) {
      const chunk = Buffer.from(rawChunk);
      if (mode === "unknown") {
        prefix = prefix.length ? Buffer.concat([prefix, chunk]) : chunk;
        if (prefix.length < 4) continue;
        const textualPrefix = prefix.subarray(0, Math.min(prefix.length, 32)).toString("utf8").replace(/^\uFEFF/, "").trimStart();
        const framedLength = prefix.readUInt32BE(0);
        mode = prefix[0] === 0x50 && prefix[1] === 0x4b
          ? "zip"
          : /^(?:event|data|id|retry)\s*:|^:/.test(textualPrefix)
            ? "sse"
            : framedLength > 0 && framedLength <= 128 * 1024 * 1024
              ? "msgpack"
              : "sse";
        if (mode === "zip") zipChunks.push(prefix);
        else if (mode === "sse") consumeFrames(sseDecoder.push(prefix));
        else consumeFrames(msgpackDecoder.push(prefix));
        prefix = Buffer.alloc(0);
        continue;
      }

      if (mode === "zip") {
        zipChunks.push(chunk);
        continue;
      }
      if (mode === "sse") consumeFrames(sseDecoder.push(chunk));
      else consumeFrames(msgpackDecoder.push(chunk));
    }

    if (mode === "zip") return await extractImages(Buffer.concat(zipChunks));
    if (mode === "sse") consumeFrames(sseDecoder.finish());
    if (finals.size === 0) {
      throw Object.assign(new Error("流式生成结束，但没有收到最终图片。为避免重复扣费，未自动重发请求。"), { generationResponseInterrupted: true });
    }
    return orderedFinalImages(finals);
  } catch (error: any) {
    if (isRecoverableCompletedStreamClose(error)) {
      // Some Node/Axios transports emit `aborted`/ECONNRESET after the server's
      // complete final frame has already been decoded. The generation is paid
      // and valid at this point: preserve it instead of turning 100% into a
      // failure and discarding the image.
      if (mode === "sse") {
        try {
          consumeFrames(sseDecoder.finish());
        } catch (frameError: any) {
          if (previewStarted) frameError.streamPreviewStarted = true;
          throw frameError;
        }
      }
      if (mode === "zip" && zipChunks.length > 0) {
        try {
          const images = await extractImages(Buffer.concat(zipChunks));
          if (images.length > 0) {
            logInfo(`stream transport closed after complete ZIP; recovered ${images.length} image(s)`);
            return images;
          }
        } catch {
          // An incomplete archive is not recoverable; keep the original error.
        }
      }
      if (finals.size > 0) {
        logInfo(`stream transport closed after final frame; recovered ${finals.size} image(s)`);
        return orderedFinalImages(finals);
      }
    }
    if (previewStarted) error.streamPreviewStarted = true;
    if (!error?.naiStreamFrameError && error?.code !== "ERR_CANCELED") {
      error.generationResponseInterrupted = true;
      error.generationDeliveryFailure = "unknown";
    }
    throw error;
  }
}

/** Returns null only when the server explicitly rejects/doesn't implement
 * streaming before generation starts, allowing a safe one-time ZIP fallback. */
async function postGenerateImageStream(
  payload: ReturnType<typeof buildPayload>,
  signal: AbortSignal | undefined,
  onPreview: GenerationPreviewCallback,
): Promise<Buffer[] | null> {
  const token = getToken();
  if (!token) throw new Error("请先配置 API Token。");
  const settings = getSettings();
  const configuredBaseUrl = tokenSafeBaseUrl(
    settings.imageBaseUrl,
    "https://image.novelai.net",
  );
  const postTo = async (baseUrl: string): Promise<Buffer[] | null> => {
    let response;
    try {
      response = await requestWithRetry(
        () => {
          const form = buildGenerateImageStreamHttpBody(payload);
          return trackGenerationDelivery(() => axios.post(`${baseUrl}/ai/generate-image-stream`, form, {
            headers: {
              Authorization: `Bearer ${token}`,
              ...form.getHeaders(),
              Accept: "application/x-msgpack, text/event-stream, application/zip",
              "x-correlation-id": crypto.randomBytes(8).toString("base64url").slice(0, 6),
              "x-initiated-at": new Date().toISOString(),
            },
            responseType: "stream",
            timeout: 180_000,
            maxBodyLength: Infinity,
            maxContentLength: Infinity,
            signal,
            ...proxyConfig("nai"),
          }));
        },
        {
          signal,
          retryStatuses: [429],
          retryPreflightNetworkFailures: true,
        },
      );
    } catch (error: any) {
      const status = Number(error?.response?.status);
      const body = await readStreamErrorText(error);
      if (
        [404, 405, 415, 501].includes(status) ||
        isStreamingNotAllowedMessage(body) ||
        isStreamingNotAllowedMessage(error?.message)
      ) {
        logInfo(`stream preview unavailable; using ZIP response (HTTP ${status || "n/a"})`);
        return null;
      }
      if (body) {
        error.langbaiMessage = compactRemoteErrorText(body, {
          serviceLabel: "NovelAI 流式生成",
          maxLength: 420,
        });
        if (error.response) error.response.data = error.langbaiMessage;
      }
      throw error;
    }
    return consumeGenerateImageStream(
      response.data as AsyncIterable<Uint8Array>,
      Math.max(1, Number(payload.parameters?.steps) || 1),
      onPreview,
      String(response.headers?.["content-type"] ?? ""),
    ).catch((error: any) => {
      if (!error?.streamPreviewStarted && isStreamingNotAllowedMessage(error?.message)) return null;
      throw error;
    });
  };

  try {
    return await postTo(configuredBaseUrl);
  } catch (error: any) {
    const officialBaseUrl = "https://image.novelai.net";
    const status = error?.response?.status;
    if (
      (status === 401 || status === 403) &&
      configuredBaseUrl !== officialBaseUrl &&
      settings.allowCustomEndpointFallback
    ) {
      return postTo(officialBaseUrl);
    }
    throw error;
  }
}

async function postGenerateImageWithOptionalPreview(
  payload: ReturnType<typeof buildPayload>,
  signal: AbortSignal | undefined,
  onPreview?: GenerationPreviewCallback,
) {
  const settings = getSettings();
  if (
    onPreview &&
    settings.streamPreviewEnabled !== false &&
    supportsSafeStreamTransport(payload)
  ) {
    const streamed = await postGenerateImageStream(payload, signal, onPreview);
    if (streamed) return streamed;
  }
  return postGenerateImage(payload, signal);
}

export function extractEmbeddedGenerationMetadata(buffer: Buffer): LoadImageResult["metadata"] | undefined {
  try {
    const bytes = Uint8Array.from(buffer);
    const report = inspectImageMetadata(parseImageMeta(bytes.buffer));
    if (!Object.keys(report.imported).length && !report.characterCaptions.length) return undefined;
    return {
      imported: report.imported,
      characterCaptions: report.characterCaptions,
      ...(report.modelMode ? { modelMode: report.modelMode } : {}),
    };
  } catch {
    // Metadata is optional. A malformed metadata block must not prevent the
    // image itself from loading into the workbench.
    return undefined;
  }
}

export async function loadImageFile(): Promise<LoadImageResult> {
  const result = await dialog.showOpenDialog({
    title: "选择图片",
    filters: [{ name: "图片文件", extensions: ["png", "jpg", "jpeg", "webp"] }],
    properties: ["openFile"],
  });
  if (result.canceled || result.filePaths.length === 0) return { ok: false };

  try {
    const filePath = result.filePaths[0];
    const buffer = await fs.readFile(filePath);
    const dims = readImageDimensions(buffer);
    workbenchImagePath = filePath;
    return {
      ok: true,
      image: {
        filePath,
        fileUrl: toLocalMediaUrl(filePath),
        width: dims.width,
        height: dims.height,
      },
      metadata: extractEmbeddedGenerationMetadata(buffer),
    };
  } catch (error: any) {
    return {
      ok: false,
      message: `加载图片失败：${error?.message ?? "未知错误"}`,
    };
  }
}

export function clearWorkbenchImage() {
  workbenchImagePath = null;
  return { ok: true };
}

function normalizeTagServerItem(item: unknown): TagSuggestion | null {
  if (typeof item === "string") {
    const tag = item.trim();
    return tag ? { tag, count: 0, category: 0 } : null;
  }
  if (!item || typeof item !== "object") return null;
  const row = item as Record<string, unknown>;
  const rawTag = row.tag ?? row.name ?? row.value ?? row.label ?? row.text;
  if (typeof rawTag !== "string" || !rawTag.trim()) return null;
  const rawCount = row.count ?? row.post_count ?? row.posts ?? row.total;
  const count =
    typeof rawCount === "number"
      ? rawCount
      : typeof rawCount === "string" && Number.isFinite(Number(rawCount))
        ? Number(rawCount)
        : 0;
  const rawCategory = row.category ?? row.type;
  const category =
    typeof rawCategory === "number"
      ? rawCategory
      : rawCategory === "artist"
        ? 1
        : rawCategory === "copyright"
          ? 3
          : rawCategory === "character"
            ? 4
            : rawCategory === "meta"
              ? 5
              : 0;
  const description =
    typeof row.notes === "string" ? row.notes :
    typeof row.description === "string"
      ? row.description
      : typeof row.translation === "string"
        ? row.translation
        : typeof row.zh === "string"
          ? row.zh
          : typeof row.cn_name === "string"
            ? row.cn_name
            : undefined;
  return {
    tag: rawTag.trim(),
    count: Math.round(count),
    category,
    description,
  };
}

function parseTagServerPayload(payload: unknown): TagSuggestion[] {
  if (!payload) return [];
  if (Array.isArray(payload))
    return payload
      .map(normalizeTagServerItem)
      .filter((x): x is TagSuggestion => Boolean(x));
  if (typeof payload === "string") {
    try {
      return parseTagServerPayload(JSON.parse(payload));
    } catch {
      return payload
        .split(/[\n,]/)
        .map((tag) => normalizeTagServerItem(tag))
        .filter((x): x is TagSuggestion => Boolean(x));
    }
  }
  if (typeof payload !== "object") return [];
  const obj = payload as Record<string, unknown>;
  const content = obj.content;
  if (Array.isArray(content)) {
    const parts = content
      .map((entry) => {
        if (typeof entry === "string") return entry;
        if (entry && typeof entry === "object") {
          const text = (entry as Record<string, unknown>).text;
          return typeof text === "string" ? text : "";
        }
        return "";
      })
      .filter(Boolean)
      .join("\n");
    const parsed = parseTagServerPayload(parts);
    if (parsed.length > 0) return parsed;
  }
  for (const key of ["tags", "results", "data", "items", "result"]) {
    const parsed = parseTagServerPayload(obj[key]);
    if (parsed.length > 0) return parsed;
  }
  return [];
}

async function queryTagServer(
  query: string,
  source: ExternalPromptSource,
  limit = 12,
): Promise<TagSuggestion[]> {
  if (!query.trim()) return [];
  const type = source.type ?? "rest";
  // MCP transports (Streamable HTTP / stdio) go through the MCP client.
  if (type === "http" || type === "stdio") {
    if (type !== "stdio" && !source.url.trim()) return [];
    try {
      const text = await mcpSearch(
        {
          type,
          proxyEnabled: source.proxyEnabled,
          url: source.url,
          apiKey: source.apiKey,
          tool: source.tool,
          command: source.command,
          args: source.args,
        },
        query,
        limit,
      );
      return parseTagServerPayload(text).slice(0, limit).map((item) => ({ ...item, source: "mcp" as const }));
    } catch {
      return [];
    }
  }
  if (!source.url.trim()) return [];
  const base = source.url.trim().replace(/\/+$/, "");
  const headers: Record<string, string> = {};
  if (source.apiKey.trim())
    headers.Authorization = `Bearer ${source.apiKey.trim()}`;

  const px = await sourceProxyConfig(source.proxyEnabled, source.url);
  const attempts = [
    () =>
      axios.get(`${base}/search`, {
        params: { q: query, query, limit },
        headers,
        timeout: 8_000,
        ...px,
      }),
    () =>
      axios.get(`${base}/tags`, {
        params: { q: query, query, limit },
        headers,
        timeout: 8_000,
        ...px,
      }),
    () =>
      axios.post(
        `${base}/search`,
        { query, limit },
        { headers, timeout: 8_000, ...px },
      ),
    () =>
      axios.post(
        base,
        {
          jsonrpc: "2.0",
          id: `tag-${Date.now()}`,
          method: "tools/call",
          params: { name: "search_tags", arguments: { query, limit } },
        },
        {
          headers: { ...headers, "Content-Type": "application/json" },
          timeout: 8_000,
          ...px,
        },
      ),
  ];

  for (const attempt of attempts) {
    try {
      const response = await attempt();
      const tags = parseTagServerPayload(response.data).slice(0, limit);
      if (tags.length > 0) return tags.map((item) => ({ ...item, source: "tag-service" as const }));
    } catch {
      // Try the next common tag-server shape.
    }
  }
  return [];
}

export async function testTagServer(
  query: string, sourceId: string,
): Promise<{ ok: boolean; message: string; tags: TagSuggestion[] }> {
  const source = externalPromptSources(getSettings()).find(item => item.id === sourceId);
  if (!source) throw new Error("数据源不存在");
  const type = source.type ?? "rest";
  const q = query.trim() || "蓝眼 白发 少女";
  // For MCP transports, call directly so we can surface the real error message.
  if (type === "http" || type === "stdio") {
    try {
      const text = await mcpSearch(
        {
          type,
          proxyEnabled: source.proxyEnabled,
          url: source.url,
          apiKey: source.apiKey,
          tool: source.tool,
          command: source.command,
          args: source.args,
        },
        q,
        12,
      );
      const tags = parseTagServerPayload(text).slice(0, 12);
      const label =
        type === "stdio"
          ? "stdio MCP"
          : "Streamable HTTP MCP";
      return tags.length > 0
        ? {
            ok: true,
            message: `${label} 可用，工具「${source.tool || "search_tags"}」返回 ${tags.length} 个标签。`,
            tags,
          }
        : {
            ok: false,
            message: `${label} 已连接，但工具未返回可解析的标签（原始返回：${text.slice(0, 120) || "空"}）。`,
            tags: [],
          };
    } catch (error: any) {
      return {
        ok: false,
        message: `MCP 连接失败：${error?.message ?? "未知错误"}`,
        tags: [],
      };
    }
  }
  const tags = await queryTagServer(q, source, 12);
  return tags.length > 0
    ? { ok: true, message: `Tag 服务可用，返回 ${tags.length} 个结果。`, tags }
    : {
        ok: false,
        message: "Tag 服务没有返回结果，请检查地址、鉴权或接口路径。",
        tags: [],
      };
}

export async function generateTagComicCandidate(
  request: TagComicGenerateRequest,
): Promise<GenerateResult> {
  const params: GenerateParams = {
    ...request.params,
    fileNamePrefix:
      request.params.fileNamePrefix || `comic-${request.panelIndex}`,
    positivePrompt: mergePrompt(stripPromptComments(request.globalStylePrompt), stripPromptComments(request.panelPrompt)),
    stylePrompt: "",
    negativePrompt: request.globalNegativePrompt,
  };
  const historyGroup = ensureHistoryGroup(
    request.projectTitle,
    request.historyGroupId,
  );
  const groupOverride = {
    groupId: historyGroup.id,
    folderName: sanitizeGroupFolderName(historyGroup.name),
  };
  const preciseReferences: PreciseReferenceItem[] = [];
  for (const reference of request.preciseReferences ?? []) {
    try {
      const filePath = path.resolve(reference.filePath);
      const root = tagComicReferenceRoot(request.projectId);
      if (!isInsideDir(filePath, root)) continue;
      const buffer = await fs.readFile(filePath);
      if (!isImageBuffer(buffer)) continue;
      preciseReferences.push({
        base64: buffer.toString("base64"),
        type: reference.type,
        strength: reference.strength,
        fidelity: reference.fidelity,
        informationExtracted: reference.informationExtracted,
      });
    } catch {
      // A moved/deleted project resource is ignored; the renderer keeps the
      // selection visible so the user can replace it deliberately.
    }
  }
  const result = await generateImage(
    params,
    { vibeImages: [], charCaptions: [], preciseReferences },
    { groupOverride, editorPrompts: { stylePrompt: request.globalStylePrompt, positivePrompt: request.panelPrompt } },
  );
  if (result.ok && result.items.length > 0) {
    result.items = result.items.map((item) => {
      const updated = updateHistoryItem(item.id, {
        feature: "comic",
        groupId: historyGroup.id,
        comicProjectId: request.projectId,
        comicPanelNo: request.panelIndex,
      });
      return (
        updated ?? {
          ...item,
          feature: "comic",
          groupId: historyGroup.id,
          comicProjectId: request.projectId,
          comicPanelNo: request.panelIndex,
        }
      );
    });
  }
  return result;
}

function safeComicProjectId(projectId: unknown): string {
  const value = String(projectId ?? "").trim();
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(value)) {
    throw new Error("Invalid comic project id");
  }
  return value;
}

function tagComicReferenceRoot(projectId: unknown): string {
  return path.join(
    app.getPath("userData"),
    "comic-projects",
    safeComicProjectId(projectId),
    "references",
  );
}

export async function importTagComicReference(
  request: TagComicReferenceImportRequest,
): Promise<TagComicReferenceImportResult> {
  try {
    const sourcePath = path.resolve(String(request?.sourcePath ?? ""));
    const buffer = await fs.readFile(sourcePath);
    if (!isImageBuffer(buffer)) {
      return { ok: false, message: "Unsupported image file." };
    }
    const root = tagComicReferenceRoot(request.projectId);
    await fs.mkdir(root, { recursive: true });
    const id = crypto.randomUUID();
    const ext = detectExt(buffer);
    const filePath = path.join(root, `${id}.${ext}`);
    await fs.writeFile(filePath, buffer);
    return {
      ok: true,
      message: "Reference imported.",
      asset: {
        id,
        name: path.basename(sourcePath),
        filePath,
        fileUrl: toLocalMediaUrl(filePath),
        type: "character",
        strength: 1,
        fidelity: 1,
        informationExtracted: 1,
        scope: "all",
        scopePanelIds: [],
      },
    };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function deleteTagComicReference(
  projectId: string,
  referenceId: string,
): Promise<{ ok: boolean }> {
  try {
    if (!/^[a-f0-9-]{20,}$/i.test(referenceId)) return { ok: false };
    const root = tagComicReferenceRoot(projectId);
    const names = await fs.readdir(root).catch(() => []);
    await Promise.all(
      names
        .filter((name) => name.startsWith(`${referenceId}.`))
        .map((name) => fs.unlink(path.join(root, name)).catch(() => undefined)),
    );
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

export async function exportTagComicSelectedZip(
  request: TagComicExportZipRequest,
): Promise<{ ok: boolean; message: string; path?: string }> {
  const project = request?.project;
  if (
    !project ||
    project.schemaVersion !== 2 ||
    !Array.isArray(project.panels)
  ) {
    return { ok: false, message: "漫画项目格式无效。" };
  }
  const selected = [...project.panels]
    .sort((a, b) => a.index - b.index)
    .map((panel) => ({
      panel,
      candidate: panel.candidates.find(
        (item) => item.id === panel.selectedCandidateId,
      ),
    }))
    .filter((item) => Boolean(item.candidate?.outputPath));
  if (!selected.length)
    return { ok: false, message: "请先为至少一个分镜选择主图。" };

  const outputRoot = path.resolve(getSettings().outputDir);
  const result = await dialog.showSaveDialog({
    title: "导出漫画主图 ZIP",
    defaultPath: `${safeZipName(project.title)}.zip`,
    filters: [{ name: "ZIP 压缩包", extensions: ["zip"] }],
  });
  if (result.canceled || !result.filePath)
    return { ok: false, message: "已取消导出。" };

  const zip = new JSZip();
  const images = zip.folder("images");
  const manifest: Array<Record<string, unknown>> = [];
  let imageCount = 0;
  for (const { panel, candidate } of selected) {
    if (!candidate || !isInsideDir(candidate.outputPath, outputRoot)) continue;
    try {
      const buffer = await fs.readFile(candidate.outputPath);
      if (!isImageBuffer(buffer)) continue;
      const fileName = `${String(panel.index).padStart(3, "0")}.${detectExt(buffer)}`;
      images?.file(fileName, buffer);
      manifest.push({
        index: panel.index,
        title: panel.title,
        prompt: panel.prompt,
        selectedCandidateId: candidate.id,
        file: `images/${fileName}`,
      });
      imageCount += 1;
    } catch {
      // Missing or moved outputs are skipped; only valid selected main images ship.
    }
  }
  if (!imageCount)
    return { ok: false, message: "选中的主图已被移动或删除，无法导出。" };

  zip.file(
    "project.json",
    JSON.stringify(
      {
        schemaVersion: 2,
        title: project.title,
        globalStylePrompt: project.globalStylePrompt,
        globalNegativePrompt: project.globalNegativePrompt,
        panels: manifest,
      },
      null,
      2,
    ),
  );
  zip.file(
    "prompts.md",
    [
      `# ${project.title || "Comic Project"}`,
      "",
      ...manifest.flatMap((item) => [
        `## ${String(item.index).padStart(3, "0")} · ${item.title || "Panel"}`,
        "",
        String(item.prompt || ""),
        "",
      ]),
    ].join("\n"),
  );
  await fs.writeFile(
    result.filePath,
    await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }),
  );
  return {
    ok: true,
    message: `已导出 ${imageCount} 张当前主图。`,
    path: result.filePath,
  };
}

function safeZipName(name: string) {
  return (
    (name || "comic-project")
      .replace(/[\\/:*?"<>|]+/g, "-")
      .replace(/\s+/g, "_")
      .slice(0, 80) || "comic-project"
  );
}

// Strict image-magic check (detectExt() defaults to "png" and is NOT a validator).
function isImageBuffer(buffer: Buffer): boolean {
  if (buffer.length < 6) return false;
  if (
    buffer
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  )
    return true; // png
  if (buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])))
    return true; // jpeg
  if (buffer.subarray(0, 4).toString("ascii") === "RIFF") return true; // webp
  const gif = buffer.subarray(0, 6).toString("ascii");
  if (gif === "GIF87a" || gif === "GIF89a") return true;
  return false;
}

// True only when `child` resolves to a path inside `parent` (blocks `..`
// traversal and absolute paths pointing elsewhere).
function isInsideDir(child: string, parent: string): boolean {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel.length > 0 && !rel.startsWith("..") && !path.isAbsolute(rel);
}

export async function loadImageFromPath(
  filePath: string,
): Promise<LoadImageResult> {
  try {
    const buffer = await fs.readFile(filePath);
    const dims = readImageDimensions(buffer);
    workbenchImagePath = filePath;
    return {
      ok: true,
      image: {
        filePath,
        fileUrl: toLocalMediaUrl(filePath),
        width: dims.width,
        height: dims.height,
      },
      metadata: extractEmbeddedGenerationMetadata(buffer),
    };
  } catch (error: any) {
    return {
      ok: false,
      message: `加载图片失败：${error?.message ?? "未知错误"}`,
    };
  }
}

export async function generateImage(
  params: GenerateParams,
  extras?: GenerateExtras,
  saveOptions?: {
    ignoreActiveGroup?: boolean;
    groupOverride?: { groupId: string; folderName: string };
    outputSubdirectory?: "V5 random";
    editorPrompts?: Pick<DesktopPngPrompts, "stylePrompt" | "positivePrompt">;
    onPreview?: GenerationPreviewCallback;
    /** Skip the extra account refresh when per-attempt Anlas logging is disabled. */
    deferAccountRefresh?: boolean;
  },
): Promise<GenerateResult> {
  params = normalizeGenerateParams(params);
  const startedAt = Date.now();
  const logId = crypto.randomUUID();
  const useFixedSeed = params.seedMode !== "random" && params.seed >= 0;
  const actualSeed = useFixedSeed ? params.seed : crypto.randomInt(1, 2_147_483_647);
  const measureAnlas = getSettings().loggingEnabled !== false;
  let anlasBefore: number | undefined;
  let attemptStarted = false;
  const readBalance = async (): Promise<number | undefined> => {
    const account = await refreshStoredAccount();
    return account.hasToken && !account.stale ? account.anlasBalance : undefined;
  };
  const finish = async (result: GenerateResult): Promise<GenerateResult> => {
    // Settle before returning so the next queued request cannot enter this
    // balance window. Failed/timeout requests may also have incurred a charge.
    const anlasAfter = measureAnlas && attemptStarted && getToken() === token ? await readBalance() : undefined;
    // A disconnected paid request may still finish and charge after this read.
    const spent = !attemptStarted ? 0 : result.deliveryFailure === "unknown"
      ? null : generationAnlasSpent(anlasBefore, anlasAfter);
    logGeneration({
      id: logId,
      timestamp: new Date().toISOString(),
      status: result.ok ? "success" : "failure",
      seed: actualSeed,
      stylePrompt: params.stylePrompt,
      model: params.model,
      width: params.width,
      height: params.height,
      steps: params.steps,
      durationMs: Date.now() - startedAt,
      anlasSpent: spent,
      imagePaths: result.items.map((item) => item.filePath),
      message: result.message,
      deliveryFailure: result.deliveryFailure,
    });
    return result;
  };
  const token = getToken();
  if (!token)
    return finish({
      ok: false,
      message: "请先在 设置 > 网络/API 中配置 NovelAI API Token。",
      items: [],
    });
  if (!params.positivePrompt.trim())
    return finish({ ok: false, message: "请输入正面提示词。", items: [] });

  logInfo(
    `generate: model=${params.model} size=${params.width}x${params.height} steps=${params.steps} ` +
      `seed=${actualSeed} style=${JSON.stringify(params.stylePrompt)} cfg=${params.cfgScale} vibe=${extras?.vibeImages?.length ?? 0} precise=${extras?.preciseReferences?.length ?? 0}`,
  );
  const job = beginJob();

  try {
    const request = prepareRequestPrompts(params, extras);
    const blocked = blockedGenerationResult(request.params, actualSeed, request.extras);
    if (blocked) return finish(blocked);
    if (measureAnlas) anlasBefore = await readBalance();
    attemptStarted = true;
    const prepared = await prepareExtras(
      request.params,
      request.extras,
      job.controller.signal,
    );
    params = request.params;
    const buffers = await postWithCharacterPromptFallback(params, prepared, mode =>
      postGenerateImageWithOptionalPreview(
        buildPayload(params, actualSeed, prepared, mode),
        job.controller.signal,
        saveOptions?.onPreview,
      ),
    );
    if (buffers.length === 0)
      return finish({
        ok: false,
        message: "API 返回成功，但压缩包中没有图片。",
        items: [],
      });
    const requestedGroup = resolveGenerationSaveGroup(extras?.historyGroupId);
    const ordinarySaveOptions = saveOptions?.groupOverride
      ? saveOptions
      : {
          ...saveOptions,
          ignoreActiveGroup: !requestedGroup,
          groupOverride: requestedGroup,
        };
    const items = await saveBuffers(
      buffers,
      params,
      actualSeed,
      "t2i",
      undefined,
      { ...ordinarySaveOptions, desktopPrompts: { ...request.desktopPrompts, ...saveOptions?.editorPrompts } },
    );
    if (!measureAnlas && !saveOptions?.deferAccountRefresh) void refreshStoredAccount();
    return finish({
      ok: true,
      message: `生成完成，已保存 ${items.length} 张图片。`,
      items,
      actualSeed,
    });
  } catch (error: any) {
    return finish(handleGenerateError(error, "图片生成失败"));
  } finally {
    job.end();
  }
}

export async function generateI2I(
  params: GenerateParams,
  i2i: I2IParams,
  extras?: GenerateExtras,
  sourcePath = workbenchImagePath,
): Promise<GenerateResult> {
  params = normalizeGenerateParams(params);
  const token = getToken();
  if (!token) return { ok: false, message: "请先配置 API Token。", items: [] };
  if (!params.positivePrompt.trim())
    return { ok: false, message: "请输入正面提示词。", items: [] };
  if (!sourcePath)
    return { ok: false, message: "请先加载参考图片。", items: [] };
  logInfo(
    `img2img: model=${params.model} size=${params.width}x${params.height} strength=${i2i?.strength}`,
  );

  const job = beginJob();

  const actualSeed =
    params.seedMode !== "random" && params.seed >= 0
      ? params.seed
      : crypto.randomInt(1, 2_147_483_647);
  try {
    const request = prepareRequestPrompts(params, extras);
    const blocked = blockedGenerationResult(request.params, actualSeed, request.extras);
    if (blocked) return blocked;
    const prepared = await prepareExtras(
      request.params,
      request.extras,
      job.controller.signal,
    );
    // Resize the source to the requested output dimensions — NovelAI's img2img
    // expects the input image to match width×height; sending an arbitrary size
    // risks a 400/500 or a misaligned composition.
    const { buffer: workbenchBuffer } = await readWorkbenchImage(sourcePath);
    const base64Image = resizeImageBufferToPng(
      workbenchBuffer,
      params.width,
      params.height,
    ).toString("base64");
    const strength = clamp01(i2i.strength, 0.7);
    const extraNoiseSeed = i2i.extraNoiseSeed > 0 ? i2i.extraNoiseSeed : crypto.randomInt(1, 2_147_483_647);
    const applyI2I = (payload: ReturnType<typeof buildPayload>) => {
      payload.action = "img2img";
      payload.parameters.image = base64Image;
      payload.parameters.strength = strength;
      // The UI no longer exposes this ineffective control. Keep the field for
      // API compatibility, but always send the official/default value.
      payload.parameters.noise = 0;
      // NOTE: the unofficial SDK's nested `img2img` descriptor was dropped — it
      // is unverified and the same change regressed inpaint. We keep the standard
      // flat strength/noise img2img payload plus the source-resize fix above.
      payload.parameters.extra_noise_seed = extraNoiseSeed;
      return payload;
    };

    params = request.params;
    const buffers = await postWithCharacterPromptFallback(params, prepared, mode =>
      postGenerateImage(
        applyI2I(buildPayload(params, actualSeed, prepared, mode)),
        job.controller.signal,
      ),
    );
    if (buffers.length === 0)
      return { ok: false, message: "图生图成功但无图片返回。", items: [] };
    const items = await saveBuffers(buffers, params, actualSeed, "i2i", undefined, { desktopPrompts: request.desktopPrompts });
    void refreshStoredAccount();
    return {
      ok: true,
      message: `图生图完成，已保存 ${items.length} 张图片。`,
      items,
      actualSeed,
    };
  } catch (error: any) {
    return handleGenerateError(error, "图生图失败");
  } finally {
    job.end();
  }
}

export async function inpaintImage(
  params: GenerateParams,
  inpaintModel: NAIInpaintModel,
  maskBase64: string,
  strength = 1,
  noise = 0,
  charCaptions: CharCaptionItem[] = [],
  sourcePath = workbenchImagePath,
): Promise<GenerateResult> {
  params = normalizeGenerateParams(params);
  const token = getToken();
  if (!token) return { ok: false, message: "请先配置 API Token。", items: [] };
  if (!params.positivePrompt.trim())
    return { ok: false, message: "请输入正面提示词。", items: [] };
  if (!sourcePath)
    return { ok: false, message: "请先加载原图。", items: [] };
  if (!maskBase64)
    return { ok: false, message: "请先绘制需要重绘的蒙版区域。", items: [] };

  const job = beginJob();

  try {
    const { buffer } = await readWorkbenchImage(sourcePath);
    const preparedAssets = prepareInpaintAssets(buffer, maskBase64);
    const actualSeed =
      params.seedMode !== "random" && params.seed >= 0
        ? params.seed
        : crypto.randomInt(1, 2_147_483_647);
    const normalizedStrength = Math.max(
      0,
      Math.min(1, Number.isFinite(strength) ? strength : 1),
    );
    // Retain the argument and transport field for backward compatibility while
    // intentionally pinning the removed UI control to zero.
    void noise;
    const normalizedNoise = 0;
    const request = prepareRequestPrompts(params, { vibeImages: [], charCaptions });
    const historyParams = { ...request.params, width: preparedAssets.width, height: preparedAssets.height };
    const buildInpaintPayload = (inpaintParams: PayloadParams, mode: CharCaptionMode) => {
      const payload = buildPayload(inpaintParams, actualSeed, request.extras, mode);
      payload.action = "infill";
      applyOfficialInpaintParameters(
        payload.parameters,
        preparedAssets,
        normalizedStrength,
        normalizedNoise,
        actualSeed,
      );
      return payload;
    };

    let chosenModel = inpaintModel;
    let buffers: Buffer[] | null = null;
    let lastError: any = null;
    const candidates = inpaintModelCandidates(inpaintModel);
    for (let index = 0; index < candidates.length; index += 1) {
      chosenModel = candidates[index];
      const inpaintParams = { ...historyParams, model: chosenModel };
      const blocked = blockedGenerationResult(inpaintParams, actualSeed, request.extras);
      if (blocked) return blocked;
      try {
        buffers = await postWithCharacterPromptFallback(inpaintParams, request.extras, mode =>
          postGenerateImage(buildInpaintPayload(inpaintParams, mode), job.controller.signal),
          isInpaintModelCompatibilityError,
        );
        break;
      } catch (error: any) {
        lastError = error;
        // Only retry when the server explicitly rejects the selected inpaint
        // model. A paid request that reaches a 5xx may already have run, so a
        // broad server-error retry can duplicate both generation and charge.
        const retryable = isInpaintModelCompatibilityError(error);
        if (!retryable || index >= candidates.length - 1) {
          annotateInpaintError(error, preparedAssets, candidates[index]);
          throw error;
        }
      }
    }
    if (!buffers)
      throw lastError ?? new Error("重绘请求未返回结果。");
    if (buffers.length === 0)
      return { ok: false, message: "重绘成功但无图片返回。", items: [] };
    const outputBuffers = compositeInpaintBuffers(buffers, preparedAssets);
    const items = await saveBuffers(
      outputBuffers,
      historyParams,
      actualSeed,
      "inpaint",
      chosenModel,
      { desktopPrompts: request.desktopPrompts },
    );
    void refreshStoredAccount();
    const resizedNote = preparedAssets.resized
      ? `已按官网规则自适应尺寸 ${preparedAssets.originalWidth}×${preparedAssets.originalHeight} → ${preparedAssets.width}×${preparedAssets.height}。`
      : "";
    return {
      ok: true,
      message: `重绘完成，已保存 ${items.length} 张图片。${resizedNote}`,
      items,
      actualSeed,
    };
  } catch (error: any) {
    return handleGenerateError(error, "重绘失败");
  } finally {
    job.end();
  }
}

export async function upscaleImg(
  scale: UpscaleScale,
  model: string,
  sourcePath = workbenchImagePath,
): Promise<SingleImageResult> {
  const token = getToken();
  if (!token) return { ok: false, message: "请先配置 API Token。" };
  if (!sourcePath) return { ok: false, message: "请先加载图片。" };
  logInfo(`upscale: scale=${scale}x`);

  const job = beginJob();
  const abort = job.controller;

  try {
    const { buffer, image } = await readWorkbenchImage(sourcePath);
    if (!image.width || !image.height) {
      return { ok: false, message: "无法读取图片尺寸，请重新加载图片。" };
    }
    const preparedImage = prepareLimitedImage(
      buffer,
      MAX_NAI_UPSCALE_INPUT_PIXELS,
    );
    const outputSize = resolveUpscaleOutputSize(
      preparedImage.width,
      preparedImage.height,
      scale,
    );
    if (outputSize.exceedsLimit) {
      return {
        ok: false,
        message: `超分后尺寸将达到 ${outputSize.width}×${outputSize.height}，超过允许的最大尺寸 ${MAX_NAI_UPSCALE_OUTPUT_DIMENSION}×${MAX_NAI_UPSCALE_OUTPUT_DIMENSION}，已取消请求。请改用 2× 或换用更小的原图。`,
      };
    }
    const settings = getSettings();
    // The dedicated upscaler is served by image.novelai.net and returns a ZIP
    // archive (same as generate-image), not a raw PNG.
    const imageBaseUrl = resolveUpscaleBaseUrl(settings.imageBaseUrl);
    const upscaleModel = resolveUpscaleModel(model);
    const passes = scale === 4 ? 2 : 1;
    let passInput = Buffer.from(preparedImage.base64, "base64");
    let outBuffer = passInput;
    for (let pass = 0; pass < passes; pass += 1) {
      const res = await requestWithRetry(
        () =>
          axios.post(
            `${imageBaseUrl}/ai/upscale`,
            buildUpscalePayload(passInput, upscaleModel),
            {
              headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json",
                Accept: "application/zip, application/octet-stream, image/png",
              },
              responseType: "arraybuffer",
              timeout: 180_000,
              signal: abort.signal,
              ...proxyConfig("nai"),
            },
          ),
        // Paid upscale POST — only retry pre-charge 429s, never 5xx.
        { signal: abort.signal, retryStatuses: [429] },
      );

      // Response is usually a ZIP containing the upscaled PNG; fall back to raw bytes.
      try {
        const images = await extractImages(res.data);
        outBuffer = images.length > 0 ? images[0] : Buffer.from(res.data);
      } catch {
        outBuffer = Buffer.from(res.data); // not a zip — treat as raw image bytes
      }
      if (outBuffer.length === 0) break;
      passInput = outBuffer;
    }
    if (outBuffer.length === 0) {
      return { ok: false, message: "超分返回了空数据。" };
    }

    const now = new Date();
    const date = dateStamp(now);
    const activeGroup = resolveGenerationSaveGroup();
    const dir = settings.outputDir;
    await fs.mkdir(dir, { recursive: true });
    const baseName = path
      .basename(sourcePath, path.extname(sourcePath))
      .replace(/[^\w.-]+/g, "-");
    const filePath = path.join(
      dir,
      `${now.getTime()}-upscale${scale}x-${baseName}.png`,
    );
    // Upscale has its own save path, so apply the same metadata preference used
    // by generation, img2img, inpaint, batch redraw, and Director tools.
    await fs.writeFile(
      filePath,
      prepareImageBufferForSave(
        outBuffer,
        settings.keepImageMetadata !== false,
      ),
    );
    const outDims = readImageDimensions(outBuffer);
    const outWidth = outDims.width || preparedImage.width * scale;
    const outHeight = outDims.height || preparedImage.height * scale;
    const item: HistoryItem = {
      id: crypto.randomUUID(),
      filePath,
      fileUrl: toLocalMediaUrl(filePath),
      date,
      createdAt: now.toISOString(),
      params: {
        ...DEFAULT_PARAMS,
        width: outWidth,
        height: outHeight,
        positivePrompt: "upscale",
      },
      actualSeed: 0,
      model: "upscale",
      width: outWidth,
      height: outHeight,
      groupId: activeGroup?.groupId,
    };
    addHistory([item]);
    void refreshStoredAccount();
    const resizeNote = preparedImage.resized
      ? `原图 ${preparedImage.originalWidth}×${preparedImage.originalHeight} 超过 NovelAI 超分输入上限，已先缩至 ${preparedImage.width}×${preparedImage.height} 后执行。`
      : "";
    return { ok: true, message: `超分 ${scale}x 完成。${resizeNote}`, item };
  } catch (error: any) {
    if (axios.isCancel(error) || error?.code === "ERR_CANCELED")
      return { ok: false, message: "超分已取消。" };
    const status = error?.response?.status;
    const detail = responseErrorText(error) || "未知错误";
    const hint = /resolution too high/i.test(detail)
      ? "NovelAI 超分只接受约 1024×1024 等效面积以内的输入；程序会自动缩小后重试，如仍失败请换更小的图片。"
      : "";
    return {
      ok: false,
      message: `超分失败${status ? `（HTTP ${status}）` : ""}：${detail}${hint ? ` ${hint}` : ""}`,
    };
  } finally {
    job.end();
  }
}

export async function augmentImg(
  tool: DirectorTool,
  options: AugmentOptions,
  sourcePath = workbenchImagePath,
): Promise<GenerateResult> {
  const token = getToken();
  if (!token) return { ok: false, message: "请先配置 API Token。", items: [] };
  if (!sourcePath)
    return { ok: false, message: "请先加载图片。", items: [] };
  logInfo(`director: tool=${tool}`);

  const job = beginJob();

  try {
    const { buffer, image } = await readWorkbenchImage(sourcePath);
    if (!image.width || !image.height) {
      return {
        ok: false,
        message: "无法读取图片尺寸，请重新加载图片。",
        items: [],
      };
    }
    const preparedImage = prepareLimitedImage(
      buffer,
      MAX_NAI_DIRECTOR_INPUT_PIXELS,
      {
        flattenAlpha: true,
        forcePng: true,
      },
    );
    const settings = getSettings();
    const imageBaseUrl = tokenSafeBaseUrl(
      settings.imageBaseUrl,
      "https://image.novelai.net",
    );
    const payload: Record<string, unknown> = {
      image: preparedImage.base64,
      width: preparedImage.width,
      height: preparedImage.height,
      req_type: tool,
      defry: Math.min(5, Math.max(0, options.defry)),
    };

    if (tool === "colorize") {
      payload.prompt = options.colorizePrompt;
    }
    if (tool === "emotion") {
      payload.prompt = `${options.emotion};;${Math.min(5, Math.max(0, options.emotionLevel))}`;
    }

    const res = await axios.post(`${imageBaseUrl}/ai/augment-image`, payload, {
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/zip, application/octet-stream",
      },
      responseType: "arraybuffer",
      timeout: 180_000,
      signal: job.controller.signal,
      ...proxyConfig("nai"),
    });

    const buffers = await extractImages(res.data);
    if (buffers.length === 0)
      return { ok: false, message: "后期处理成功但无图片返回。", items: [] };
    const outputBuffers = preparedImage.resized
      ? buffers.map((buffer) =>
          resizeImageBufferToPng(
            buffer,
            preparedImage.originalWidth,
            preparedImage.originalHeight,
          ),
        )
      : buffers;
    const historyParams: GenerateParams = {
      ...DEFAULT_PARAMS,
      positivePrompt: `director:${tool}`,
      width: preparedImage.originalWidth,
      height: preparedImage.originalHeight,
    };
    const items = await saveBuffers(
      outputBuffers,
      historyParams,
      0,
      `director-${tool}`,
      `director-${tool}`,
    );
    void refreshStoredAccount();
    const resizeNote = preparedImage.resized
      ? `原图 ${preparedImage.originalWidth}×${preparedImage.originalHeight} 超过后期接口稳态尺寸，已先缩至 ${preparedImage.width}×${preparedImage.height} 处理，并恢复到原尺寸。`
      : "";
    return {
      ok: true,
      message: `后期处理完成，已保存 ${items.length} 张图片。${resizeNote}`,
      items,
    };
  } catch (error: any) {
    return handleGenerateError(error, "后期处理失败");
  } finally {
    job.end();
  }
}

// Only treat a 400/422 as a reference problem when the server error actually
// names a reference field. A generic 400 (bad size, model, prompt, etc.) must
// NOT be classified as "reference", otherwise callers (e.g. the comic queue)
// fire a second *paid* reference-less retry that both wastes Anlas and hides the
// real cause.
function looksLikeReferenceError(detail: string): boolean {
  return /reference|vibe|director_reference|encode|information_extracted|controlnet/i.test(
    detail,
  );
}

function handleGenerateError(error: any, prefix: string): GenerateResult {
  if (axios.isCancel(error) || error?.code === "ERR_CANCELED") {
    return {
      ok: false,
      message: "操作已取消。",
      items: [],
      failureKind: "cancelled",
    };
  }
  const status = error?.response?.status;
  const detail = responseErrorText(error) || error?.message || "未知错误";
  const retryNote = error?.characterPromptRetryDisabled ? "，角色提示词拼接重试已关闭" : "";
  logError(`${prefix}${status ? `（HTTP ${status}）` : ""}`, detail);
  const failureKind =
    status === 401 || status === 403
      ? "auth"
      : status === 400 || status === 422
        ? looksLikeReferenceError(detail)
          ? "reference"
          : "validation"
        : status
          ? "api"
          : "validation";
  const authHint =
    failureKind === "auth"
      ? `NovelAI 鉴权失败${status ? `（HTTP ${status}）` : ""}：请在设置页重新粘贴并验证 Persistent API Token，并确认 Image Endpoint 为 https://image.novelai.net。`
      : "";
  return {
    ok: false,
    message:
      authHint || `${prefix}${status ? `（HTTP ${status}${retryNote}）` : ""}：${detail}`,
    items: [],
    failureKind,
    statusCode: status,
    deliveryFailure: error?.generationDeliveryFailure,
  };
}

export function cancelGeneration() {
  cancelAllJobs();
  return { ok: true };
}

export async function searchExternalPromptSource(query: string, sourceId: string, purpose: "autocomplete" | "capsules"): Promise<TagSuggestion[]> {
  const source = externalPromptSources(getSettings()).find(item => item.id === sourceId);
  if (!source || !query.trim() || (purpose === "autocomplete" ? !source.autocomplete : !source.capsules)) return [];
  return queryTagServer(query, source, purpose === "capsules" ? 60 : 12);
}

export async function suggestTags(prompt: string): Promise<TagSuggestion[]> {
  if (!prompt.trim()) return [];
  const results = await Promise.all(externalPromptSources(getSettings()).filter(source => source.autocomplete)
    .map(source => queryTagServer(prompt, source)));
  return results.flat();
}
