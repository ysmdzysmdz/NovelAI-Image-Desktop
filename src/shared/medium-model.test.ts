import { describe, expect, it } from "vitest";
import { DEFAULT_PARAMS, normalizeGenerateParams, isNAIMediumModel, supportsNAIModelMode } from "./types";

describe("Medium parameter restoration", () => {
  it("repairs imported settings without discarding authored negatives", () => {
    const restored = normalizeGenerateParams({ ...DEFAULT_PARAMS, model: "nai-diffusion-5-full-medium",
      steps: 50, sampler: "k_dpmpp_2m", cfgRescale: 0.7, cfgScale: 20, ucPreset: 3, negativePrompt: "keep my text" });
    expect(restored).toMatchObject({ model: "nai-diffusion-5-full-medium", steps: 14,
      sampler: "k_euler_ancestral", cfgRescale: 0, cfgScale: 10, ucPreset: 0, negativePrompt: "keep my text" });
    expect(normalizeGenerateParams({ ...restored, model: "nai-diffusion-5-full", steps: 28, cfgRescale: 0.7 }).steps).toBe(28);
  });
  it("recognizes both checkpoints and supports Anime and Furry", () => {
    expect(isNAIMediumModel("nai-diffusion-5-full-medium-inpainting")).toBe(true);
    expect(isNAIMediumModel("nai-diffusion-5-full")).toBe(false);
    expect(supportsNAIModelMode("nai-diffusion-5-full-medium", "anime")).toBe(true);
    expect(supportsNAIModelMode("nai-diffusion-5-full-medium", "furry")).toBe(true);
  });
});
