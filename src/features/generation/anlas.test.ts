import { describe, expect, it } from "vitest";
import {
  calculateDirectorAnlas,
  calculateImageGenerationAnlas,
  calculateUpscaleAnlas,
} from "./anlas";
import { DEFAULT_PARAMS, type AccountSummary } from "../../shared/types";

const paidAccount: AccountSummary = {
  hasToken: true,
  tierLevel: 1,
  tierName: "Tablet",
  hasActiveSubscription: true,
  anlasBalance: 1000,
};

const opusAccount: AccountSummary = {
  hasToken: true,
  tierLevel: 3,
  tierName: "Opus",
  hasActiveSubscription: true,
  anlasBalance: 1000,
};

describe("official Anlas pricing", () => {
  it("prices the V5 default with the established 832x1216, 28-step parameters at 20 Anlas", () => {
    const quote = calculateImageGenerationAnlas({
      params: { ...DEFAULT_PARAMS, model: "nai-diffusion-4-5-full" },
      account: paidAccount,
    });
    expect(quote.amount).toBe(20);
  });

  it("makes eligible single-image text generation free for active Opus", () => {
    const quote = calculateImageGenerationAnlas({
      params: { ...DEFAULT_PARAMS, model: "nai-diffusion-4-5-full" },
      account: opusAccount,
    });
    expect(quote.amount).toBe(0);
  });

  it("applies image-to-image strength to the official base price", () => {
    const quote = calculateImageGenerationAnlas({
      params: DEFAULT_PARAMS,
      account: paidAccount,
      action: "img2img",
      strength: 0.7,
    });
    expect(quote.amount).toBe(14);
  });

  it("charges V4 vibe encoding as a one-time fee, not per batch image", () => {
    const quote = calculateImageGenerationAnlas({
      params: { ...DEFAULT_PARAMS, model: "nai-diffusion-4-5-full" },
      account: opusAccount,
      batchCount: 3,
      extras: {
        vibeImages: [
          { base64: "", infoExtracted: 0.7, strength: 0.5 },
          { base64: "", infoExtracted: 0.7, strength: 0.5 },
        ],
        charCaptions: [],
      },
    });
    // 2 vibes x 2 Anlas one-time = 4 (NOT multiplied by the 3-image batch).
    expect(quote.amount).toBe(4);
  });

  it("does not re-charge vibe encoding for already-cached references", () => {
    const vibes = {
      vibeImages: [
        { base64: "", infoExtracted: 0.7, strength: 0.5 },
        { base64: "", infoExtracted: 0.7, strength: 0.5 },
      ],
      charCaptions: [],
    };
    // Both already encoded+cached → no encode charge.
    expect(
      calculateImageGenerationAnlas({ params: { ...DEFAULT_PARAMS, model: "nai-diffusion-4-5-full" }, account: opusAccount, extras: vibes, alreadyEncodedVibes: 2 })
        .amount,
    ).toBe(0);
    // One cached, one new → only the new one is charged (2 Anlas).
    expect(
      calculateImageGenerationAnlas({ params: { ...DEFAULT_PARAMS, model: "nai-diffusion-4-5-full" }, account: opusAccount, extras: vibes, alreadyEncodedVibes: 1 })
        .amount,
    ).toBe(2);
  });

  it.each(["nai-diffusion-4-5-full", "nai-diffusion-5-full"] as const)("charges 5 Anlas per reference per generated image for %s", (model) => {
    const oneRef = calculateImageGenerationAnlas({
      params: { ...DEFAULT_PARAMS, model },
      account: opusAccount, // base image is free for Opus, so only the reference fee remains
      batchCount: 2,
      extras: {
        vibeImages: [],
        charCaptions: [],
        preciseReferences: [{ base64: "", type: "character", strength: 1, fidelity: 1 }],
      },
    });
    expect(oneRef.amount).toBe(10);

    const twoRefs = calculateImageGenerationAnlas({
      params: { ...DEFAULT_PARAMS, model },
      account: opusAccount,
      batchCount: 2,
      extras: {
        vibeImages: [],
        charCaptions: [],
        preciseReferences: [
          { base64: "", type: "character", strength: 1, fidelity: 1 },
          { base64: "", type: "style", strength: 1, fidelity: 1 },
        ],
      },
    });
    expect(twoRefs.amount).toBe(20);
  });

  it("does not estimate a Precise Reference surcharge on V5 Medium", () => {
    const quote = calculateImageGenerationAnlas({
      params: { ...DEFAULT_PARAMS, model: "nai-diffusion-5-full-medium" },
      account: opusAccount,
      batchCount: 2,
      extras: {
        vibeImages: [],
        charCaptions: [],
        preciseReferences: [{ base64: "", type: "character", strength: 1, fidelity: 1 }],
      },
    });
    expect((quote.details ?? []).join("\n")).not.toContain("Precise reference");
  });

  it("omits the V5 outfit reference from a V4.5 quote", () => {
    const quote = calculateImageGenerationAnlas({
      params: { ...DEFAULT_PARAMS, model: "nai-diffusion-4-5-full" },
      account: opusAccount,
      extras: {
        vibeImages: [],
        charCaptions: [],
        preciseReferences: [
          { base64: "", type: "costume", strength: 3, fidelity: 1 },
          { base64: "", type: "character_mainoutfit", strength: 2, fidelity: 1 },
        ],
      },
    });
    expect(quote.amount).toBe(5);
  });

  it("uses the official upscale pixel tier", () => {
    const quote = calculateUpscaleAnlas({
      image: { width: 1024, height: 1024 },
      account: opusAccount,
      scale: 4,
    });
    expect(quote.amount).toBe(14);
    expect(quote.details?.join("\n")).toContain("two fixed 2x");
  });

  it("returns a stable reason code when an upscale image is missing", () => {
    const quote = calculateUpscaleAnlas({
      image: null,
      account: opusAccount,
      scale: 4,
    });
    expect(quote.ok).toBe(false);
    expect(quote.reason).toBe("missing-image");
  });

  it("uses the fixed background-removal price", () => {
    const quote = calculateDirectorAnlas({
      tool: "bg-removal",
      account: paidAccount,
    });
    expect(quote.amount).toBe(65);
  });
});


it("quotes Medium at 14 steps even when imported parameters request 50", () => {
  const quote = (model: typeof DEFAULT_PARAMS.model, steps: number) => calculateImageGenerationAnlas({
    params: { ...DEFAULT_PARAMS, model, steps }, account: paidAccount,
  });
  expect(quote("nai-diffusion-5-full-medium", 50).amount).toBe(quote("nai-diffusion-5-full", 14).amount);
  expect(quote("nai-diffusion-5-full-medium", 50).amount).toBeLessThan(quote("nai-diffusion-5-full", 50).amount!);
});
