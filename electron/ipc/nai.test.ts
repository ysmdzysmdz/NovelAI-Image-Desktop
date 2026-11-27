import FormData from "form-data";
import fs from "node:fs";
import { crc32 } from "node:zlib";
import { encode } from "@msgpack/msgpack";
import { PNG } from "pngjs";
import { describe, expect, it } from "vitest";
import {
  applyOfficialInpaintParameters,
  buildPayload,
  buildGenerateImageHttpBody,
  compositeInpaintBuffers,
  consumeGenerateImageStream,
  extractEmbeddedGenerationMetadata,
  isOfficialNaiHost,
  isPreflightNetworkFailure,
  parseAccount,
  prepareExtras,
  prepareInpaintAssets,
  prepareImageBufferForSave,
  buildUpscalePayload,
  resolveUpscaleBaseUrl,
  resolveUpscaleModel,
  resolveUpscaleOutputSize,
  stripPngMetadata,
} from "./nai";
import { frameNaiStreamMessage } from "./nai-stream";
import { DESKTOP_PNG_PROMPTS_KEY, inspectImageMetadata, parseImageMeta } from "../../src/features/metadata/png-meta";
import { metadataApplyKeys, selectedMetadata } from "../../src/features/metadata/metadata-selection";
import {
  DEFAULT_PARAMS,
  normalizeGenerateParams,
  supportsNAIModelMode,
  supportsNAIPreciseReference,
  supportsNAIVibeTransfer,
} from "../../src/shared/types";

function b64(text: string) {
  return Buffer.from(text, "utf8").toString("base64");
}

function solidPng(width: number, height: number, rgba: [number, number, number, number]) {
  const png = new PNG({ width, height });
  for (let index = 0; index < png.data.length; index += 4) {
    png.data[index] = rgba[0];
    png.data[index + 1] = rgba[1];
    png.data[index + 2] = rgba[2];
    png.data[index + 3] = rgba[3];
  }
  return png;
}

function pngPixel(png: PNG, x: number, y: number) {
  const index = (y * png.width + x) * 4;
  return {
    red: png.data[index],
    green: png.data[index + 1],
    blue: png.data[index + 2],
    alpha: png.data[index + 3],
  };
}

function setPngPixel(png: PNG, x: number, y: number, value: number) {
  const index = (y * png.width + x) * 4;
  png.data[index] = value;
  png.data[index + 1] = value;
  png.data[index + 2] = value;
  png.data[index + 3] = 255;
}

function pngChunk(type: string, data = Buffer.alloc(0)) {
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  chunk.write(type, 4, 4, "ascii");
  data.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, 8 + data.length)), 8 + data.length);
  return chunk;
}

function pngWithGenerationMetadata() {
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", Buffer.alloc(13)),
    pngChunk("tEXt", Buffer.from("Description\u00001girl, private prompt")),
    pngChunk("iTXt", Buffer.from("Comment\u0000\u0000\u0000\u0000\u0000{\"seed\":123}")),
    pngChunk("eXIf", Buffer.from("private exif")),
    pngChunk("IDAT", Buffer.from([1, 2, 3, 4])),
    pngChunk("IEND"),
  ]);
}

describe("streaming final image recovery", () => {
  it.each([false, true])("marks an interrupted stream as unknown (preview received: %s)", async (withPreview) => {
    const events: unknown[] = [];
    async function* interrupted() {
      if (withPreview) yield frameNaiStreamMessage(encode({
        event_type: "intermediate", samp_ix: 0, step_ix: 2,
        image: Uint8Array.from([1, 2, 3]),
      }));
      throw Object.assign(new Error("aborted"), { code: "ECONNRESET" });
    }
    await expect(consumeGenerateImageStream(interrupted(), 28, (event) => events.push(event), "application/x-msgpack"))
      .rejects.toMatchObject({ generationDeliveryFailure: "unknown" });
    expect(events.length > 0).toBe(withPreview);
  });

  it("marks a clean stream close without a final image as unknown", async () => {
    async function* empty() { yield Buffer.alloc(0); }
    await expect(consumeGenerateImageStream(empty(), 28, () => undefined, "text/event-stream"))
      .rejects.toMatchObject({ generationDeliveryFailure: "unknown" });
  });

  it("keeps a completed final frame when the transport reports aborted afterwards", async () => {
    const finalImage = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
    const finalFrame = frameNaiStreamMessage(encode({
      event_type: "final",
      samp_ix: 0,
      step_ix: 27,
      image: Uint8Array.from(finalImage),
    }));
    async function* interruptedAfterFinal() {
      yield finalFrame;
      const error = Object.assign(new Error("aborted"), { code: "ECONNRESET" });
      throw error;
    }
    const previews: number[] = [];

    const images = await consumeGenerateImageStream(
      interruptedAfterFinal(),
      28,
      (event) => previews.push(event.progress),
      "application/x-msgpack",
    );

    expect(images).toEqual([finalImage]);
    expect(previews).toContain(1);
  });

  it("does not hide an explicit server error that follows a final frame", async () => {
    const finalFrame = frameNaiStreamMessage(encode({
      event_type: "final",
      samp_ix: 0,
      image: Uint8Array.from([1, 2, 3]),
    }));
    const errorFrame = frameNaiStreamMessage(encode({
      event_type: "error",
      message: "aborted",
    }));
    async function* serverErrorStream() {
      yield Buffer.concat([finalFrame, errorFrame]);
    }

    await expect(consumeGenerateImageStream(
      serverErrorStream(),
      28,
      () => undefined,
      "application/x-msgpack",
    )).rejects.toThrow("aborted");
  });
});

describe("persisted generation parameter migration", () => {
  it("repairs legacy enums, invalid numbers, dimensions, and dependent flags", () => {
    const params = normalizeGenerateParams({
      ...DEFAULT_PARAMS,
      model: "retired-model" as any,
      width: 99999,
      height: 95,
      steps: 500,
      cfgScale: Number.NaN,
      cfgRescale: 4,
      sampler: "retired-sampler" as any,
      noiseSchedule: "retired-schedule",
      seed: -10,
      seedMode: "legacy" as any,
      ucPreset: 99 as any,
      smea: false,
      smeaDyn: true,
    });
    expect(params).toMatchObject({
      model: "nai-diffusion-5-full",
      width: 49152,
      height: 64,
      steps: 50,
      cfgScale: 6,
      cfgRescale: 1,
      sampler: "k_euler_ancestral",
      noiseSchedule: "karras",
      seed: 0,
      seedMode: "random",
      ucPreset: 3,
      smeaDyn: false,
    });
  });

  it("keeps Light quality and transparent background V5-only", () => {
    const legacy = normalizeGenerateParams({
      ...DEFAULT_PARAMS,
      model: "nai-diffusion-4-5-full",
      qualityPreset: "light",
      transparentBackground: true,
    });
    expect(legacy).toMatchObject({
      qualityPreset: "standard",
      transparentBackground: false,
    });
  });

  it("sanitizes a direct payload even when a caller bypasses the UI store", () => {
    const payload = buildPayload(
      {
        ...DEFAULT_PARAMS,
        positivePrompt: "1girl",
        width: 99999,
        height: 95,
        steps: -4,
        cfgRescale: 8,
        sampler: "removed" as any,
      },
      -100,
    );
    expect(payload.parameters).toMatchObject({
      width: 49152,
      height: 64,
      steps: 1,
      cfg_rescale: 1,
      sampler: "k_euler_ancestral",
      seed: 1,
    });
  });

  it("preserves imported unsigned 32-bit NovelAI seeds through normalization and payload building", () => {
    const seed = 4_000_000_000;
    const params = normalizeGenerateParams({ ...DEFAULT_PARAMS, seed, seedMode: "fixed" });
    expect(params.seed).toBe(seed);
    expect(buildPayload({ ...params, positivePrompt: "1girl" }, seed).parameters.seed).toBe(seed);
  });

  it("extracts generation parameters for generation-workbench drops", () => {
    const metadata = extractEmbeddedGenerationMetadata(pngWithGenerationMetadata());
    expect(metadata?.imported).toMatchObject({
      positivePrompt: "1girl, private prompt",
      seed: 123,
      seedMode: "fixed",
    });
  });
});

describe("official quality and transparency controls", () => {
  it("builds the V5 Light quality preset without Standard's masterpiece tag", () => {
    const payload = buildPayload(
      {
        ...DEFAULT_PARAMS,
        positivePrompt: "1girl",
        qualityPreset: "light",
        qualityToggle: true,
      },
      123,
    );

    expect(payload.input).toBe("1girl, very aesthetic, amazing quality, no text");
    expect(payload.input).not.toContain("masterpiece");
    expect(payload.parameters).toMatchObject({
      qualityPresetId: "light",
      tag_hint_qt: 3,
    });
  });

  it("drops the preset's contradictory no-text tag when Text: is requested", () => {
    const payload = buildPayload(
      {
        ...DEFAULT_PARAMS,
        positivePrompt: "1girl, text, chinese text, Text: 末班车",
        qualityPreset: "standard",
        qualityToggle: true,
      },
      123,
    );

    expect(payload.input).toContain("Text: 末班车");
    expect(payload.input).toContain("very aesthetic, masterpiece");
    expect(payload.input).not.toMatch(/(?:^|,\s*)no text(?:,|$)/i);
  });

  it("requests V5 straight-alpha output when Transparent BG is enabled", () => {
    const payload = buildPayload(
      {
        ...DEFAULT_PARAMS,
        positivePrompt: "sticker",
        qualityPreset: "none",
        qualityToggle: false,
        transparentBackground: true,
      },
      123,
    );

    expect(payload.input).toBe("sticker, transparent background");
    expect(payload.parameters).toMatchObject({
      tag_hint_transparent_background: true,
      straight_alpha: true,
    });
  });
});

describe("official-style inpaint preparation and compositing", () => {
  it("submits a full-size mask quantized to the 8px grid and official infill fields", () => {
    const source = solidPng(256, 256, [220, 10, 10, 255]);
    const mask = solidPng(256, 256, [0, 0, 0, 255]);
    for (let y = 128; y < 136; y += 1) {
      for (let x = 128; x < 136; x += 1) {
        setPngPixel(mask, x, y, 255);
      }
    }
    const assets = prepareInpaintAssets(
      PNG.sync.write(source),
      PNG.sync.write(mask).toString("base64"),
    );
    const requestMask = PNG.sync.read(Buffer.from(assets.maskBase64, "base64"));
    expect([requestMask.width, requestMask.height]).toEqual([256, 256]);
    expect(requestMask.data[(128 * requestMask.width + 128) * 4]).toBe(255);
    expect(requestMask.data[(135 * requestMask.width + 135) * 4]).toBe(255);
    expect(requestMask.data[(136 * requestMask.width + 136) * 4]).toBe(0);
    expect(requestMask.data[0]).toBe(0);

    const parameters: Record<string, unknown> = { strength: 0.4 };
    applyOfficialInpaintParameters(parameters, assets, 0.8, 0.72, 123);
    expect(parameters).toMatchObject({
      add_original_image: false,
      inpaintImg2ImgStrength: 0.8,
      img2img: { strength: 0.8, color_correct: true },
      noise: 0,
      extra_noise_seed: 122,
    });
    expect(parameters.strength).toBe(0.7);

    const officialDefault: Record<string, unknown> = {};
    applyOfficialInpaintParameters(officialDefault, assets, 1, 0, 123);
    expect(officialDefault).toMatchObject({
      strength: 0.7,
      inpaintImg2ImgStrength: 1,
    });
    expect(officialDefault.img2img).toBeUndefined();
  });

  it("feathers the generated image over the source and preserves untouched pixels", () => {
    const source = solidPng(256, 256, [220, 10, 10, 255]);
    const mask = solidPng(256, 256, [0, 0, 0, 255]);
    for (let y = 128; y < 136; y += 1) {
      for (let x = 128; x < 136; x += 1) {
        setPngPixel(mask, x, y, 255);
      }
    }
    const assets = prepareInpaintAssets(
      PNG.sync.write(source),
      PNG.sync.write(mask).toString("base64"),
    );
    const generated = PNG.sync.write(solidPng(256, 256, [10, 20, 230, 255]));
    const output = PNG.sync.read(compositeInpaintBuffers([generated], assets)[0]);
    const corner = pngPixel(output, 0, 0);
    const center = pngPixel(output, 132, 132);
    expect([corner.red, corner.green, corner.blue, corner.alpha]).toEqual([
      220, 10, 10, 255,
    ]);
    expect(center.blue).toBeGreaterThan(center.red);
    expect(assets.blendAlpha[132 * assets.width + 132]).toBeGreaterThan(200);
  });

  it("resizes to the official 64-aligned request size and keeps that output size", () => {
    const source = solidPng(65, 67, [20, 30, 40, 255]);
    const mask = solidPng(65, 67, [255, 255, 255, 255]);
    const assets = prepareInpaintAssets(
      PNG.sync.write(source),
      PNG.sync.write(mask).toString("base64"),
    );
    expect([assets.width, assets.height, assets.resized]).toEqual([128, 128, true]);
    expect([PNG.sync.read(assets.sourcePng).width, PNG.sync.read(assets.sourcePng).height]).toEqual([128, 128]);
    const generated = PNG.sync.write(solidPng(128, 128, [200, 210, 220, 255]));
    const output = PNG.sync.read(compositeInpaintBuffers([generated], assets)[0]);
    expect([output.width, output.height]).toEqual([128, 128]);
  });
});

describe("NovelAI V5 Opus usage parsing", () => {
  it("uses the official image API user-data route for live allowance refresh", () => {
    const source = fs.readFileSync(new URL("./nai.ts", import.meta.url), "utf8");
    expect(source).toContain('"https://image.novelai.net"');
    expect(source).toContain('axios.get(`${imageBaseUrl}/user/data`');
  });

  it("keeps the official percentage, exhaustion flag, and refill interval", () => {
    const account = parseAccount({
      subscription: {
        tier: 3,
        active: true,
        trainingStepsLeft: { fixedTrainingStepsLeft: 10000, purchasedTrainingSteps: 25 },
        usage: { percent: 73.4, isNegative: false, timeUntilNextPercent: 6041.958 },
      },
    });
    expect(account).toMatchObject({
      tierName: "Opus",
      tierLevel: 3,
      anlasBalance: 10025,
      opusUsage: { percent: 73.4, isNegative: false, timeUntilNextPercent: 6041.958 },
    });
    expect(account.opusUsageUpdatedAt).toBeTypeOf("number");
  });

  it("does not invent usage when the official response omits it", () => {
    expect(parseAccount({ subscription: { tier: 2 } }).opusUsage).toBeUndefined();
  });

  it("accepts the wrappers observed from the official web account route", () => {
    const usage = { percent: 41.2, isNegative: false, timeUntilNextPercent: 7000 };
    expect(parseAccount({ information: { subscription: { tier: 3, usage } } }).opusUsage).toEqual(usage);
    expect(parseAccount({ data: { information: { subscription: { tier: 3, usage } } } }).opusUsage).toEqual(usage);
  });
});

describe("paid request retry boundary", () => {
  it("retries only failures known to happen before the TLS request is sent", () => {
    expect(
      isPreflightNetworkFailure({
        code: "ECONNRESET",
        message:
          "Client network socket disconnected before secure TLS connection was established",
      }),
    ).toBe(true);
    expect(
      isPreflightNetworkFailure({
        code: "ECONNRESET",
        message: "socket hang up",
      }),
    ).toBe(false);
    expect(
      isPreflightNetworkFailure({
        message: "TLS handshake failed",
        response: { status: 500 },
      }),
    ).toBe(false);
  });
});

describe("image metadata save preference", () => {
  it("removes PNG generation metadata without re-encoding image chunks", () => {
    const source = pngWithGenerationMetadata();
    const stripped = stripPngMetadata(source);

    expect(stripped.toString("latin1")).not.toContain("Description");
    expect(stripped.toString("latin1")).not.toContain("Comment");
    expect(stripped.toString("latin1")).not.toContain("private exif");
    expect(stripped.toString("latin1")).toContain("IDAT");
    expect(stripped.subarray(0, 8)).toEqual(source.subarray(0, 8));
  });

  it("uses the same preference for every save path and leaves non-PNG bytes untouched", () => {
    const source = pngWithGenerationMetadata();
    expect(prepareImageBufferForSave(source, true)).toBe(source);
    expect(prepareImageBufferForSave(source, false).toString("latin1")).not.toContain("Description");

    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
    expect(prepareImageBufferForSave(jpeg, false)).toBe(jpeg);
  });

  it("round-trips the two workspace prompts without changing the original PNG", () => {
    const params = {
      ...DEFAULT_PARAMS,
      stylePrompt: String.raw`1.36::artist:ilya_kuvshinov::, 0.81::artist:noa\_(skae3323)::, year 2025,year 2026` + "\n",
      positivePrompt: "1girl, solo, fern, 雨夜, masterpiece, masterpiece",
      qualityPreset: "standard" as const,
      transparentBackground: true,
    };
    const extras = { modelMode: "furry" as const, vibeImages: [], charCaptions: [] };
    const payload = buildPayload(params, 123, extras);
    const comment = JSON.stringify({ ...payload.parameters, prompt: payload.input });
    const pixels = PNG.sync.write(solidPng(2, 2, [1, 2, 3, 255]));
    const source = Buffer.concat([
      pixels.subarray(0, -12),
      pngChunk("tEXt", Buffer.from("Source\0NovelAI Diffusion V5")),
      pngChunk("iTXt", Buffer.from(`Comment\0\0\0\0\0${comment}`)),
      pixels.subarray(-12),
    ]);
    const saved = prepareImageBufferForSave(source, true, params);
    const metadata = parseImageMeta(Uint8Array.from(saved).buffer);
    expect(metadata.Comment).toBe(comment);
    expect(PNG.sync.read(saved).data).toEqual(PNG.sync.read(pixels).data);
    expect(prepareImageBufferForSave(saved, false, params)).toEqual(pixels);

    const report = inspectImageMetadata(metadata);
    const applied = selectedMetadata(report, new Set(metadataApplyKeys(report)));
    expect(applied.patch).toMatchObject({
      stylePrompt: params.stylePrompt,
      positivePrompt: params.positivePrompt,
      preservePromptText: false,
      qualityPreset: "standard",
      seed: 123,
    });
    expect(applied.options.modelMode).toBe("furry");
    expect(extractEmbeddedGenerationMetadata(saved)?.modelMode).toBe("furry");
    const replay = buildPayload(normalizeGenerateParams(applied.patch), 123, { ...extras, modelMode: applied.options.modelMode });
    expect(replay.input).toBe(payload.input);
    expect(replay.parameters.v4_prompt).toEqual(payload.parameters.v4_prompt);

    const replaced = prepareImageBufferForSave(saved, true, { stylePrompt: "", positivePrompt: "", preservePromptText: true });
    expect(replaced.toString("utf8").split(DESKTOP_PNG_PROMPTS_KEY)).toHaveLength(2);
    expect(extractEmbeddedGenerationMetadata(replaced)?.imported).toMatchObject({
      stylePrompt: "", positivePrompt: "", preservePromptText: true,
    });
    expect(extractEmbeddedGenerationMetadata(prepareImageBufferForSave(pixels, false, params))).toBeUndefined();
  });

  it("restores independent request processing options from the PNG", () => {
    const png = prepareImageBufferForSave(pngWithGenerationMetadata(), true, {
      stylePrompt: "artist:test\n",
      positivePrompt: "forest, forest",
      preservePromptText: true,
      promptRequestOptions: { normalizeTags: true, appendStyleNewline: false, retryCharacterPrompts: false },
    });
    const imported = extractEmbeddedGenerationMetadata(png)?.imported;
    expect(imported?.preservePromptText).toBeUndefined();
    expect(imported?.promptRequestOptions).toEqual({
      normalizeTags: true, appendStyleNewline: false, expandWildcards: false,
      stripComments: true, retryCharacterPrompts: false,
    });
  });
});

describe("buildGenerateImageHttpBody", () => {
  it("uploads img2img image and mask as form parts when precise references force multipart", () => {
    const payload = {
      input: "1girl",
      model: "nai-diffusion-4-5-full",
      action: "generate",
      parameters: {
        image: b64("source image bytes"),
        mask: b64("mask bytes"),
        director_reference_images: [b64("director reference bytes")],
        director_reference_images_cached: [{ cache_secret_key: "hash", data: "director_ref_0" }],
      },
    } as any;

    const result = buildGenerateImageHttpBody(payload);

    expect(result.useMultipart).toBe(true);
    expect(result.bodyHeaders["content-type"]).toContain("multipart/form-data");
    expect(result.body).toBeInstanceOf(FormData);

    const formText = (result.body as FormData).getBuffer().toString("latin1");
    expect(formText).toContain('name="request"');
    expect(formText).toContain('name="image"; filename="image"');
    expect(formText).toContain('name="mask"; filename="mask"');
    expect(formText).toContain('name="director_ref_0"; filename="blob"');
    expect(formText).toContain('"image":"image"');
    expect(formText).toContain('"mask":"mask"');
    expect(formText).toContain('"data":"director_ref_0"');
    expect(formText).not.toContain("director_reference_images\":[");
  });

  it("keeps ordinary text-to-image requests as JSON", () => {
    const payload = {
      input: "1girl",
      model: "nai-diffusion-4-5-full",
      action: "generate",
      parameters: { width: 832, height: 1216 },
    } as any;

    const result = buildGenerateImageHttpBody(payload);

    expect(result.useMultipart).toBe(false);
    expect(result.body).toBe(payload);
    expect(result.bodyHeaders["Content-Type"]).toBe("application/json");
  });
});

describe("automatic generation prompt processing", () => {
  it("preserves editor tag formatting and line breaks in the request", () => {
    const text = "  solo , SOLO,,blue  \nSky";
    const payload = buildPayload({
      ...DEFAULT_PARAMS, positivePrompt: text, negativePrompt: text, qualityPreset: "none", ucPreset: 3,
      promptRequestOptions: { normalizeTags: true },
    }, 7);
    expect(payload.input).toBe(text);
    expect(payload.parameters.uc).toBe(text);
  });

  it("filters comments even when legacy stored options disable filtering", () => {
    const payload = buildPayload({
      ...DEFAULT_PARAMS, stylePrompt: "artist:test// style note\n", positivePrompt: "forest// note",
      negativePrompt: "blur// note", qualityPreset: "none", ucPreset: 3,
      preservePromptText: true, promptRequestOptions: { stripComments: false },
    }, 7, { vibeImages: [], charCaptions: [{ prompt: "character// note", x: 0.5, y: 0.5, useCoords: false }] });
    expect(payload.input).toBe("artist:test\nforest");
    expect(payload.parameters.uc).toBe("blur");
    expect(payload.parameters.v4_prompt.caption.char_captions[0].char_caption).toBe("character");
  });
});

describe("V4 character prompt payload", () => {
  it("uses V5 Full while preserving the app's established V4.5 parameter defaults", () => {
    expect(DEFAULT_PARAMS).toMatchObject({
      model: "nai-diffusion-5-full",
      steps: 28,
      cfgScale: 6,
      sampler: "k_euler_ancestral",
      noiseSchedule: "karras",
    });
  });

  it("builds a V5 payload with Precise Reference and omits Vibe Transfer", () => {
    const charCaptions = Array.from({ length: 40 }, (_, index) => ({
      prompt: `character ${index + 1}`,
      negativePrompt: "",
      useCoords: false,
      x: 0.5,
      y: 0.5,
    }));
    const payload = buildPayload(
      {
        ...DEFAULT_PARAMS,
        positivePrompt: "group",
        cfgRescale: 0.5,
        noiseSchedule: "exponential",
        variety: true,
      },
      123,
      {
        vibeImages: [{ base64: b64("vibe"), infoExtracted: 1, strength: 1 }],
        charCaptions,
        preciseReferences: [{
          base64: b64("precise"),
          type: "character",
          strength: 1,
          fidelity: 0.25,
        }],
      },
    );
    const prompt = payload.parameters.v4_prompt as {
      caption: { char_captions: unknown[] };
    };

    expect(payload.model).toBe("nai-diffusion-5-full");
    expect(payload.parameters.params_version).toBe(4);
    expect(payload.parameters.noise_schedule).toBe("karras");
    expect(payload.parameters.dynamic_thresholding).toBe(false);
    expect(payload.parameters.skip_cfg_above_sigma).toBeNull();
    expect(payload.parameters.reference_image_multiple).toBeUndefined();
    expect(payload.parameters.director_reference_images).toEqual([b64("precise")]);
    expect(payload.parameters.director_reference_secondary_strength_values).toEqual([0]);
    expect(payload.parameters.v4_negative_prompt.legacy_uc).toBe(false);
    expect(prompt.caption.char_captions).toHaveLength(22);
  });

  it.each(["nai-diffusion-5-full", "nai-diffusion-5-curated"] as const)("sends outfit modes and strengths up to 5 for %s", (model) => {
    const types = ["costume", "character_mainoutfit", "character", "character&style", "character&style_anyoutfit", "style"] as const;
    const strengths = [4.35, 3, 0, 2.5, 6, -1];
    const preciseReferences = types.map((type, index) => ({ type, base64: b64(type), strength: strengths[index], fidelity: 0.4 }));

    const { parameters } = buildPayload({ ...DEFAULT_PARAMS, model }, 123, { vibeImages: [], charCaptions: [], preciseReferences });
    expect(parameters.director_reference_descriptions).toEqual(types.map((type) => ({
      caption: { base_caption: type, char_captions: [] }, legacy_uc: false,
    })));
    expect(parameters.director_reference_strength_values).toEqual([4.35, 3, 0, 2.5, 5, 0]);
    expect(parameters.director_reference_secondary_strength_values).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it("uses the V4.5 types and ranges when sending references configured in V5", async () => {
    const params = { ...DEFAULT_PARAMS, model: "nai-diffusion-4-5-full" } as const;
    const types = ["costume", "character_mainoutfit", "character&style_anyoutfit"] as const;
    const preciseReferences = types.map((type) => ({ type, base64: b64(type), strength: 3, fidelity: 0.4 }));
    const { parameters } = buildPayload(params, 123, { vibeImages: [], charCaptions: [], preciseReferences });

    expect(parameters.director_reference_images).toEqual([b64("character_mainoutfit"), b64("character&style_anyoutfit")]);
    expect(parameters.director_reference_descriptions).toEqual(["character", "character&style"].map((type) => ({
      caption: { base_caption: type, char_captions: [] }, legacy_uc: false,
    })));
    expect(parameters.director_reference_strength_values).toEqual([1, 1]);
    expect(parameters.director_reference_secondary_strength_values).toEqual([0.6, 0.6]);

    // V4.5 skips outfit-only inputs before attempting to decode their bytes.
    const extras = await prepareExtras(params, { vibeImages: [], charCaptions: [], preciseReferences: [preciseReferences[0]] });
    expect(extras?.preciseReferences).toEqual([]);
  });

  it.each([
    ["nai-diffusion-5-full", true, false],
    ["nai-diffusion-5-curated", true, false],
    ["nai-diffusion-5-full-medium", false, false],
    ["nai-diffusion-4-5-full", true, true],
    ["nai-diffusion-4-5-curated", true, true],
    ["nai-diffusion-4-full", false, true],
    ["nai-diffusion-4-curated", false, true],
    ["nai-diffusion-3", false, true],
    ["nai-diffusion-furry-3", false, true],
    ["nai-diffusion-4-5-curated-inpainting", true, true],
    ["nai-diffusion-5-full-inpainting", false, false],
    ["nai-diffusion-5-curated-inpainting", false, false],
  ])("uses the reference capabilities for %s", (model, precise, vibe) => {
    expect(supportsNAIPreciseReference(model)).toBe(precise);
    expect(supportsNAIVibeTransfer(model)).toBe(vibe);
  });

  it("rejects Precise Reference for V5 Medium before posting a generation request", async () => {
    await expect(
      prepareExtras({ ...DEFAULT_PARAMS, model: "nai-diffusion-5-full-medium" }, {
        vibeImages: [],
        charCaptions: [],
        preciseReferences: [
          { base64: b64("precise"), type: "character", strength: 1, fidelity: 1 },
        ],
      }),
    ).rejects.toThrow(/当前模型不支持精准参考/);
  });

  it("prepares a V5 img2img reference using the matching aspect-ratio bucket and keeps its alpha", async () => {
    const params = { ...DEFAULT_PARAMS, model: "nai-diffusion-5-curated", positivePrompt: "1girl" } as const;
    const source = PNG.sync.write(solidPng(64, 96, [20, 40, 80, 128])).toString("base64");
    const extras = await prepareExtras(params, {
      vibeImages: [],
      charCaptions: [],
      preciseReferences: [{ base64: source, type: "character", strength: 1, fidelity: 1 }],
    });
    const payload = buildPayload(params, 123, extras);
    const [reference] = payload.parameters.director_reference_images as string[];
    const resized = PNG.sync.read(Buffer.from(reference, "base64"));
    expect([resized.width, resized.height, resized.data[3]]).toEqual([832, 1216, 128]);

    const { body } = buildGenerateImageHttpBody({
      ...payload,
      action: "img2img",
      parameters: { ...payload.parameters, image: source },
    });
    const form = (body as FormData).getBuffer().toString("latin1");
    expect(form).toContain('name="image"; filename="image"');
    expect(form).toContain('name="director_ref_0"; filename="blob"');
  });

  it("uses the current V5 checkpoint in Furry mode and prefixes the official dataset tag once", () => {
    expect(supportsNAIModelMode("nai-diffusion-5-full", "furry")).toBe(true);
    expect(supportsNAIModelMode("nai-diffusion-5-curated", "furry")).toBe(true);
    expect(supportsNAIModelMode("nai-diffusion-3", "furry")).toBe(false);
    const furry = buildPayload(
      { ...DEFAULT_PARAMS, positivePrompt: "anthro wolf", qualityPreset: "none", qualityToggle: false },
      123,
      { vibeImages: [], preciseReferences: [], charCaptions: [], modelMode: "furry" },
    );
    expect(furry.model).toBe("nai-diffusion-5-full");
    expect(furry.input).toBe("fur dataset, anthro wolf");
    expect((furry.parameters.v4_prompt as any).caption.base_caption).toBe(
      "fur dataset, anthro wolf",
    );

    const alreadyTagged = buildPayload(
      { ...DEFAULT_PARAMS, positivePrompt: "fur dataset, anthro fox", qualityPreset: "none", qualityToggle: false },
      123,
      { vibeImages: [], preciseReferences: [], charCaptions: [], modelMode: "furry" },
    );
    expect(alreadyTagged.input.match(/fur dataset/gi)).toHaveLength(1);
  });

  it("keeps the dedicated Furry V3 prompt unchanged", () => {
    const payload = buildPayload(
      {
        ...DEFAULT_PARAMS,
        model: "nai-diffusion-furry-3",
        positivePrompt: "anthro wolf",
        qualityPreset: "none",
        qualityToggle: false,
      },
      123,
      { vibeImages: [], preciseReferences: [], charCaptions: [], modelMode: "furry" },
    );
    expect(payload.input).toBe("anthro wolf");
  });

  it("preserves per-character negative prompts restored from NovelAI metadata", () => {
    const payload = buildPayload(
      { ...DEFAULT_PARAMS, positivePrompt: "forest", qualityPreset: "none", qualityToggle: false, ucPreset: 3 },
      123,
      { vibeImages: [], preciseReferences: [], charCaptions: [{
        prompt: "girl, blue hair",
        negativePrompt: "short hair, smiling",
        useCoords: false,
        x: 0.5,
        y: 0.5,
      }] },
    );
    const negative = payload.parameters.v4_negative_prompt as {
      caption: { char_captions: Array<{ char_caption: string }> };
    };
    expect(negative.caption.char_captions).toEqual([{
      char_caption: "short hair, smiling",
      centers: [{ x: 0.5, y: 0.5 }],
    }]);
  });

  it("uses Human Focus with Variety+ disabled for new-user defaults", () => {
    const payload = buildPayload(
      { ...DEFAULT_PARAMS, positivePrompt: "1girl", negativePrompt: "custom negative" },
      123,
      { vibeImages: [], preciseReferences: [], charCaptions: [] },
    );

    expect(DEFAULT_PARAMS.ucPreset).toBe(2);
    expect(DEFAULT_PARAMS.variety).toBe(false);
    expect(payload.parameters.uc).toContain("custom negative");
    expect(payload.parameters.uc).toContain("bad anatomy");
    expect(payload.parameters.uc).toContain("mismatched pupils");
    expect(payload.parameters.skip_cfg_above_sigma).toBeNull();
  });

  it("uses the AI-choice center when character position is unspecified", () => {
    const payload = buildPayload(
      { ...DEFAULT_PARAMS, positivePrompt: "2girls" },
      123,
      {
        vibeImages: [],
        preciseReferences: [],
        charCaptions: [
          { prompt: "girl, blue hair", useCoords: false, x: 0.1, y: 0.9 },
        ],
      },
    );
    const v4Prompt = payload.parameters.v4_prompt as {
      caption: { char_captions: Array<{ centers: Array<{ x: number; y: number }> }> };
      use_coords: boolean;
    };

    expect(payload.parameters.use_coords).toBe(false);
    expect(v4Prompt.use_coords).toBe(false);
    expect(v4Prompt.caption.char_captions[0].centers).toEqual([{ x: 0.5, y: 0.5 }]);
  });

  it("keeps the selected center when character position is specified", () => {
    const payload = buildPayload(
      { ...DEFAULT_PARAMS, positivePrompt: "2girls" },
      123,
      {
        vibeImages: [],
        preciseReferences: [],
        charCaptions: [
          { prompt: "girl, red hair", useCoords: true, x: 0.2, y: 0.8 },
        ],
      },
    );
    const v4Prompt = payload.parameters.v4_prompt as {
      caption: { char_captions: Array<{ centers: Array<{ x: number; y: number }> }> };
      use_coords: boolean;
    };

    expect(payload.parameters.use_coords).toBe(true);
    expect(v4Prompt.use_coords).toBe(true);
    expect(v4Prompt.caption.char_captions[0].centers).toEqual([{ x: 0.2, y: 0.8 }]);
  });
});

describe("isOfficialNaiHost (P1-14)", () => {
  it("accepts the real API/image hosts over HTTPS", () => {
    expect(isOfficialNaiHost("https://api.novelai.net")).toBe(true);
    expect(isOfficialNaiHost("https://image.novelai.net")).toBe(true);
    expect(isOfficialNaiHost("https://text.novelai.net")).toBe(true);
  });

  it("rejects a novelai.net host over plain HTTP (token would go in the clear)", () => {
    expect(isOfficialNaiHost("http://api.novelai.net")).toBe(false);
    expect(isOfficialNaiHost("http://image.novelai.net")).toBe(false);
  });

  it("rejects a lookalike host regardless of scheme", () => {
    expect(isOfficialNaiHost("https://novelai.net.attacker.com")).toBe(false);
    expect(isOfficialNaiHost("https://notnovelai.net")).toBe(false);
  });

  it("still allows loopback over plain HTTP (local dev/reverse-proxy)", () => {
    expect(isOfficialNaiHost("http://localhost:8080")).toBe(true);
    expect(isOfficialNaiHost("http://127.0.0.1:8080")).toBe(true);
  });

  it("returns false for an unparseable URL", () => {
    expect(isOfficialNaiHost("not a url")).toBe(false);
  });
});

describe("resolveUpscaleBaseUrl", () => {
  it("routes the dedicated upscaler through the NovelAI image host", () => {
    expect(resolveUpscaleBaseUrl("https://image.novelai.net")).toBe(
      "https://image.novelai.net",
    );
    expect(resolveUpscaleBaseUrl("https://api.novelai.net")).toBe(
      "https://image.novelai.net",
    );
  });

  it("keeps an explicitly configured loopback endpoint", () => {
    expect(resolveUpscaleBaseUrl("http://127.0.0.1:9000/")).toBe(
      "http://127.0.0.1:9000",
    );
  });
});

describe("resolveUpscaleModel", () => {
  it("always uses the dedicated model used by the official upscaler", () => {
    expect(resolveUpscaleModel("nai-diffusion-5-full")).toBe("nai-diffusion-5-curated");
    expect(resolveUpscaleModel("nai-diffusion-4-5-full")).toBe("nai-diffusion-5-curated");
    expect(resolveUpscaleModel("nai-diffusion-4-5-curated")).toBe("nai-diffusion-5-curated");
    expect(resolveUpscaleModel("nai-diffusion-3")).toBe("nai-diffusion-5-curated");
    expect(resolveUpscaleModel("retired-model")).toBe("nai-diffusion-5-curated");
  });

  it("builds the official standalone upscale payload contract", () => {
    expect(buildUpscalePayload(Buffer.from([1, 2, 3]), "nai-diffusion-4-5-full"))
      .toEqual({
        image: "AQID",
        model: "nai-diffusion-5-curated",
        declared_blur_sigma: 0,
      });
  });
});

describe("resolveUpscaleOutputSize", () => {
  it("allows output up to 4096px on either edge", () => {
    expect(resolveUpscaleOutputSize(1024, 1024, 4)).toEqual({
      width: 4096,
      height: 4096,
      exceedsLimit: false,
    });
  });

  it("blocks an oversized result before the upscale request", () => {
    expect(resolveUpscaleOutputSize(832, 1216, 4)).toEqual({
      width: 3328,
      height: 4864,
      exceedsLimit: true,
    });
  });
});


describe("prompt comments in generation payloads", () => {
  it.each([false, true])("filters every prompt before joining (preserve text: %s)", (preservePromptText) => {
    const params = { ...DEFAULT_PARAMS, model: "nai-diffusion-4-5-full" as const,
      stylePrompt: "soft light// style note\n", positivePrompt: "1girl, // subject\n// note\nblue eyes",
      negativePrompt: "blurry// negative note", qualityPreset: "none" as const, ucPreset: 3,
      preservePromptText };
    const extras = { vibeImages: [], charCaptions: [
      { prompt: "red hair// character note", negativePrompt: "hat// character negative", useCoords: false, x: 0.5, y: 0.5 },
      { prompt: "// disabled character", useCoords: false, x: 0.5, y: 0.5 },
    ] };
    const payload = buildPayload(params, 123, extras);
    expect(payload.input).toBe("soft light\n1girl, \nblue eyes");
    expect(payload.parameters.negative_prompt).toBe("blurry");
    expect(payload.parameters.v4_prompt).toMatchObject({ caption: {
      base_caption: payload.input, char_captions: [{ char_caption: "red hair" }],
    } });
    expect(payload.parameters.v4_negative_prompt).toMatchObject({ caption: {
      base_caption: "blurry", char_captions: [{ char_caption: "hat" }],
    } });
    expect(buildPayload(params, 123, extras, "pipe").input).toBe(`${payload.input} | red hair`);
    expect(params.stylePrompt).toBe("soft light// style note\n");
  });
});


describe("V5 Medium request constraints", () => {
  it.each(["nai-diffusion-5-full-medium", "nai-diffusion-5-full-medium-inpainting"])("normalizes %s and excludes custom negatives", (model) => {
    const payload = buildPayload({ ...DEFAULT_PARAMS, model, steps: 50, cfgScale: 99,
      cfgRescale: 0.8, sampler: "k_dpmpp_2m", ucPreset: 3,
      positivePrompt: "1girl", negativePrompt: "custom_negative" }, 123, {
      charCaptions: [{ id: "test", prompt: "girl", negativePrompt: "character_negative", x: 0.5, y: 0.5, useCoords: false }],
    });
    expect(payload.model).toBe(model);
    expect(payload.parameters).toMatchObject({steps: 14, sampler: "k_euler_ancestral", scale: 10, cfg_rescale: 0, ucPreset: 0});
    expect(payload.input).toContain("very aesthetic");
    expect(payload.parameters.negative_prompt).toContain("lowres");
    expect(JSON.stringify(payload)).not.toContain("custom_negative");
    expect(JSON.stringify(payload)).not.toContain("character_negative");
    expect(payload.parameters.v4_negative_prompt.caption.char_captions).toEqual([]);
    expect(payload.parameters.v4_prompt.caption.char_captions).toHaveLength(1);
  });
});


describe("style and positive prompt boundary", () => {
  it.each([false, true])("adds a missing newline only when enabled (%s)", appendStyleNewline => {
    const params = { ...DEFAULT_PARAMS, stylePrompt: "artist\n", positivePrompt: "1girl", qualityPreset: "none" as const, promptRequestOptions: { appendStyleNewline } };
    expect(buildPayload(params, 123).input).toBe("artist\n1girl");
    expect(buildPayload({ ...params, stylePrompt: "" }, 123).input).toBe("1girl");
    expect(buildPayload({ ...params, stylePrompt: "artist" }, 123).input).toBe(appendStyleNewline ? "artist\n1girl" : "artist1girl");
    const withQuality = buildPayload({ ...params, qualityPreset: "standard" }, 123).input;
    expect(withQuality).toMatch(/^artist\n1girl, /);
  });
});
