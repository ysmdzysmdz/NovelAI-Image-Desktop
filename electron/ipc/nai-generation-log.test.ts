import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { PNG } from "pngjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_I2I_PARAMS, DEFAULT_PARAMS, type AppSettings } from "../../src/shared/types";

const mocks = vi.hoisted(() => ({ getSettings: vi.fn(), getToken: vi.fn(), get: vi.fn(), post: vi.fn(), logGeneration: vi.fn() }));
vi.mock("./store", () => ({
  getSettings: mocks.getSettings, getToken: mocks.getToken,
  addHistory: vi.fn(), ensureHistoryGroup: vi.fn(), getAccountSummary: vi.fn(),
  getHistoryGroups: () => [], setAccountSummary: vi.fn(), setToken: vi.fn(), updateHistoryItem: vi.fn(),
}));
vi.mock("./logger", () => ({ logInfo: vi.fn(), logError: vi.fn(), appendLog: vi.fn(), logGeneration: mocks.logGeneration }));
vi.mock("./proxy", () => ({ proxyConfig: () => ({}) }));
vi.mock("axios", () => ({ default: { get: mocks.get, post: mocks.post, isCancel: (error: any) => error?.code === "ERR_CANCELED" } }));
import { clearWorkbenchImage, extractEmbeddedGenerationMetadata, generateImage, generateI2I, inpaintImage, loadImageFromPath } from "./nai";
import { scanOutputImages } from "./output-images";
import { sortHistoryImages } from "../../src/shared/images/image-order";

describe("text-to-image completion logging", () => {
  let directory: string;
  beforeEach(async () => {
    vi.clearAllMocks();
    directory = await fs.mkdtemp(path.join(os.tmpdir(), "nai-generation-result-"));
    mocks.getSettings.mockReturnValue({ outputDir: directory, imageBaseUrl: "https://image.novelai.net", imageNameTemplate: "{seed}", keepImageMetadata: true } as AppSettings);
    mocks.getToken.mockReturnValue("test-token");
    mocks.get.mockReset().mockResolvedValue({ data: { subscription: { trainingStepsLeft: 100 } } });
  });
  afterEach(async () => {
    clearWorkbenchImage();
    vi.restoreAllMocks();
    await fs.rm(directory, { recursive: true, force: true });
  });
  const params = { ...DEFAULT_PARAMS, positivePrompt: "1girl", stylePrompt: "artist:test\n金羽", seedMode: "fixed" as const, seed: 12345 };

  it("keeps a repaired middle image in place in the live strip and after a disk scan", async () => {
    const zip = new JSZip();
    zip.file("image.png", PNG.sync.write(new PNG({ width: 1, height: 1 })));
    mocks.post.mockResolvedValue({ data: await zip.generateAsync({ type: "nodebuffer" }) });
    const save = async (seed: number, position?: number) => {
      const historyBatch = position ? { jobId: "batch", position } : undefined;
      const response = await generateImage({ ...params, seed }, { historyBatch }, { deferAccountRefresh: true });
      expect(response.ok).toBe(true);
      expect(response.items[0].historyBatch).toEqual(historyBatch);
      return response.items[0];
    };
    const first = await save(10, 1);
    mocks.post.mockRejectedValueOnce({ response: { status: 400, data: { message: "failed" } } });
    expect((await generateImage({ ...params, seed: 99 }, { historyBatch: { jobId: "batch", position: 2 } })).items).toEqual([]);
    const third = await save(20, 3);
    const other = await save(50);
    const initial = sortHistoryImages([first, third, other]);
    expect([...initial].reverse()).toEqual([other, first, third]);
    const repair = await save(99, 2);
    const live = sortHistoryImages([...initial, repair]);
    const expected = [other.id, first.id, repair.id, third.id];
    expect([...live].reverse().map(item => item.id)).toEqual(expected);
    const reloaded = await scanOutputImages(directory, JSON.parse(JSON.stringify(live)));
    expect(reloaded.reverse().map(item => item.id)).toEqual(expected);
  });

  it.each(["fixed", "random"] as const)("logs the actual %s seed, style and the saved file path exactly once", async (seedMode) => {
    const zip = new JSZip();
    mocks.get.mockResolvedValueOnce({ data: { subscription: { trainingStepsLeft: 100 } } })
      .mockResolvedValueOnce({ data: { subscription: { trainingStepsLeft: 94 } } });
    zip.file("image.png", PNG.sync.write(new PNG({ width: 1, height: 1 })));
    mocks.post.mockResolvedValue({ data: await zip.generateAsync({ type: "nodebuffer" }) });
    const result = await generateImage({ ...params, seedMode }, undefined, { deferAccountRefresh: true });
    expect(result.ok).toBe(true);
    expect(mocks.logGeneration).toHaveBeenCalledTimes(1);
    expect(mocks.logGeneration).toHaveBeenCalledWith(expect.objectContaining({
      status: "success", seed: result.actualSeed, stylePrompt: params.stylePrompt,
      imagePaths: [result.items[0].filePath], anlasSpent: 6,
    }));
    expect(mocks.post.mock.calls[0][1].parameters.seed).toBe(result.actualSeed);
    await expect(fs.stat(result.items[0].filePath)).resolves.toBeDefined();
  });

  it.each([
    { response: { status: 400, data: { message: "invalid prompt" } } },
    { code: "ETIMEDOUT", message: "timeout" },
    { code: "ERR_CANCELED", message: "cancelled" },
  ])("logs a failed attempt once without inventing a saved image", async (error) => {
    mocks.post.mockRejectedValue(error);
    const result = await generateImage(params, undefined, { deferAccountRefresh: true });
    expect(result.ok).toBe(false);
    expect(mocks.logGeneration).toHaveBeenCalledTimes(1);
    expect(mocks.logGeneration).toHaveBeenCalledWith(expect.objectContaining({
      status: "failure", seed: 12345, stylePrompt: params.stylePrompt, imagePaths: [], message: result.message,
    }));
  });

  it.each([true, false])("only retries with joined character prompts when enabled (%s)", async retryCharacterPrompts => {
    mocks.post.mockRejectedValue({ response: { status: 422, data: { message: "invalid characters" } } });
    const result = await generateImage({ ...params, preservePromptText: true, promptRequestOptions: { retryCharacterPrompts } }, {
      vibeImages: [], charCaptions: [{ prompt: "blue eyes", useCoords: false, x: 0.5, y: 0.5 }],
    });
    expect(mocks.post).toHaveBeenCalledTimes(retryCharacterPrompts ? 2 : 1);
    expect(mocks.post.mock.calls[0][1].input).not.toContain(" | ");
    if (retryCharacterPrompts) expect(mocks.post.mock.calls[1][1].input).toContain(" | blue eyes");
    else expect(result).toMatchObject({ statusCode: 422, message: expect.stringContaining("角色提示词拼接重试已关闭") });
  });

  it.each(["generate", "img2img", "infill"] as const)("blocks final weighted tags and expanded wildcards before sending %s", async action => {
    mocks.getSettings.mockReturnValue({ ...mocks.getSettings(), language: "zh-CN", generationTagBlock: {
      enabled: true, tags: "Blue_Eyes，school_uniform, lowres, side_profile, red_gloves, draft, ignored, gloves", reason: "测试规则",
    } });
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const input = { ...params, model: "nai-diffusion-5-full" as const, width: 64, height: 64, qualityPreset: "none" as const, ucPreset: 3 as const,
      stylePrompt: "// ignored\n{draft|blue eyes}", positivePrompt: "[blue eyes, school uniform]", negativePrompt: "1.2::fog, lowres::",
    };
    const charCaptions = [{ prompt: "side profile", negativePrompt: "red gloves", useCoords: false, x: 0.5, y: 0.5 }];
    const extras = { vibeImages: [], charCaptions };
    const png = new PNG({ width: 64, height: 64 });
    png.data.fill(255);
    const bytes = PNG.sync.write(png);
    const source = path.join(directory, "source.png");
    await fs.writeFile(source, bytes);
    const result = action === "generate"
      ? await generateImage(input, extras)
      : action === "img2img"
        ? await generateI2I(input, DEFAULT_I2I_PARAMS, extras, source)
        : await inpaintImage(input, "nai-diffusion-5-full-inpainting", bytes.toString("base64"), 1, 0, charCaptions, source);

    expect(result).toEqual({ ok: false, items: [], failureKind: "blocked_tags",
      message: "禁止的标签：Blue_Eyes(风格/正面), school_uniform(正面), lowres(负面), side_profile(角色1正面), red_gloves(角色1负面)，理由：测试规则" });
    expect(mocks.post).not.toHaveBeenCalled();
    expect(mocks.get).not.toHaveBeenCalled();
  });

  it.each([
    { checkCharacterPairs: undefined, second: "source#hug, target#wave, source#look", blocked: true },
    { checkCharacterPairs: true, second: "source#hug", blocked: false },
    { checkCharacterPairs: false, second: "source#look", blocked: false },
  ])("checks character pairs across positive prompts: $second, enabled=$checkCharacterPairs", async ({ checkCharacterPairs, second, blocked }) => {
    mocks.getSettings.mockReturnValue({ ...mocks.getSettings(), language: "zh-CN", generationTagBlock: { checkCharacterPairs } });
    mocks.post.mockRejectedValue({ response: { status: 400, data: { message: "invalid prompt" } } });
    const charCaptions = ["", "1.2::target#hug::", second + (blocked ? ", target#hug" : "")].map(prompt => ({
      prompt, negativePrompt: "source#wave", useCoords: false, x: 0.5, y: 0.5,
    }));
    const result = await generateImage({ ...params, model: "nai-diffusion-5-full", positivePrompt: "target#look" }, { vibeImages: [], charCaptions });
    if (blocked) {
      expect(result.message.split("\n")).toEqual(["缺失对应角色3的source#wave", "缺失对应角色3的target#look"]);
      expect(result.failureKind).toBe("blocked_tags");
      expect(mocks.post).not.toHaveBeenCalled();
    } else {
      expect(mocks.post).toHaveBeenCalled();
    }
  });

  it("only checks tags actually sent, with an opt-out for the local rule", async () => {
    const settings = mocks.getSettings();
    const generationTagBlock = { enabled: true, tags: "draft, eyes, excluded, red hair", reason: "test" };
    mocks.getSettings.mockReturnValue({ ...settings, generationTagBlock });
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    mocks.post.mockRejectedValue({ response: { status: 422, data: { message: "validation error" } } });
    const input = { ...params, model: "nai-diffusion-5-full-medium" as const, stylePrompt: "", qualityPreset: "none" as const,
      positivePrompt: "{draft|blue eyes} // excluded", negativePrompt: "red hair",
    };
    expect((await generateImage(input)).statusCode).toBe(422);
    expect(mocks.post.mock.calls[0][1].input.trim()).toBe("blue eyes");
    expect((await generateImage({ ...input, positivePrompt: "red hair" })).failureKind).toBe("blocked_tags");
    mocks.getSettings.mockReturnValue({ ...settings, generationTagBlock: { ...generationTagBlock, enabled: false } });
    expect((await generateImage({ ...input, positivePrompt: "red hair" })).statusCode).toBe(422);
    expect(mocks.post).toHaveBeenCalledTimes(2);
  });

  it.each(["generate", "img2img", "infill"] as const)("reuses the expanded prompts on %s retry and saves the editor prompts", async action => {
    const random = vi.spyOn(Math, "random").mockReturnValue(0.99);
    const image = new PNG({ width: 64, height: 64 });
    image.data.fill(255);
    const png = PNG.sync.write(image);
    const zip = new JSZip();
    zip.file("image.png", png);
    mocks.post.mockReset()
      .mockRejectedValueOnce({ response: { status: 400, data: { message: "character prompts unsupported" } } })
      .mockResolvedValueOnce({ data: await zip.generateAsync({ type: "nodebuffer" }) });
    const source = path.join(directory, "source.png");
    await fs.writeFile(source, png);
    expect((await loadImageFromPath(source)).ok).toBe(true);
    const input = { ...params, width: 64, height: 64, qualityPreset: "none" as const, ucPreset: 3 as const,
      stylePrompt: "// style note\n{ink|oil}", positivePrompt: "// subject\n{forest|city}", negativePrompt: "// unwanted\n{blurry|lowres}",
    };
    const charCaptions = [
      { prompt: "// role\n{red|blue} hair", negativePrompt: "{cap|hat} // comment", useCoords: true, x: 0.3, y: 0.4 },
      { prompt: "// draft", negativePrompt: "unfinished", useCoords: false, x: 0, y: 1 },
    ];
    const extras = { vibeImages: [], charCaptions };
    const result = action === "generate"
      ? await generateImage(input, extras, { deferAccountRefresh: true })
      : action === "img2img"
        ? await generateI2I(input, DEFAULT_I2I_PARAMS, extras)
        : await inpaintImage(input, "nai-diffusion-5-full-inpainting", png.toString("base64"), 1, 0, charCaptions);

    expect(random).toHaveBeenCalledTimes(5);
    expect(mocks.post).toHaveBeenCalledTimes(2);
    const [first, retry] = mocks.post.mock.calls.map(call => call[1]);
    expect(first).toMatchObject({ action, input: "oil\ncity", parameters: {
      uc: "lowres",
      v4_prompt: { caption: { char_captions: [{ char_caption: "blue hair" }] } },
      v4_negative_prompt: { caption: { char_captions: [{ char_caption: "hat " }] } },
    } });
    expect(retry).toMatchObject({ action, input: "oil\ncity | blue hair", parameters: { seed: first.parameters.seed } });
    expect(result.ok, result.message).toBe(true);
    const embedded = extractEmbeddedGenerationMetadata(await fs.readFile(result.items[0].filePath));
    expect(embedded?.imported).toMatchObject({
      stylePrompt: input.stylePrompt, positivePrompt: input.positivePrompt, negativePrompt: input.negativePrompt, ucPreset: 3,
    });
    expect(embedded?.characterCaptions).toEqual(charCaptions);
  });

  it("keeps wildcard expressions in the request when expansion is disabled", async () => {
    mocks.post.mockRejectedValue({ response: { status: 422, data: { message: "validation error" } } });
    await generateImage({ ...params, stylePrompt: "{ink|oil}", positivePrompt: "{forest|city}", qualityPreset: "none",
      promptRequestOptions: { expandWildcards: false },
    }, undefined, { deferAccountRefresh: true });
    expect(mocks.post.mock.calls[0][1].input).toBe("{ink|oil}\n{forest|city}");
  });

  it("draws the same enabled expression anew for each request, including at a fixed image seed", async () => {
    const random = vi.spyOn(Math, "random").mockReturnValueOnce(0.1).mockReturnValueOnce(0.9);
    mocks.post.mockRejectedValue({ response: { status: 422, data: { message: "validation error" } } });
    const input = { ...params, stylePrompt: "", positivePrompt: "{huge breast|small breasts}",
      qualityPreset: "none" as const, promptRequestOptions: { expandWildcards: true },
    };
    await generateImage(input, undefined, { deferAccountRefresh: true });
    await generateImage(input, undefined, { deferAccountRefresh: true });

    expect(random).toHaveBeenCalledTimes(2);
    expect(mocks.post.mock.calls.map(([, payload]) => [payload.input, payload.parameters.seed])).toEqual([
      ["huge breast", input.seed],
      ["small breasts", input.seed],
    ]);
    expect(input.positivePrompt).toBe("{huge breast|small breasts}");
  });

  it("also records token validation failures", async () => {
    mocks.getToken.mockReturnValue("");
    await generateImage(params);
    expect(mocks.logGeneration).toHaveBeenCalledWith(expect.objectContaining({ status: "failure", seed: 12345, anlasSpent: 0 }));
    expect(mocks.post).not.toHaveBeenCalled();
    expect(mocks.get).not.toHaveBeenCalled();
  });

  it("records a confirmed free failure as zero", async () => {
    mocks.post.mockRejectedValue({ response: { status: 400, data: { message: "invalid" } } });
    await generateImage(params);
    expect(mocks.logGeneration).toHaveBeenCalledWith(expect.objectContaining({ anlasSpent: 0 }));
  });

  it("does not present a stale balance or unresolved timeout as zero spending", async () => {
    mocks.get.mockRejectedValue(new Error("offline"));
    mocks.post.mockRejectedValue({ response: { status: 400, data: { message: "invalid" } } });
    await generateImage(params);
    expect(mocks.logGeneration).toHaveBeenLastCalledWith(expect.objectContaining({ anlasSpent: null }));
    mocks.get.mockResolvedValue({ data: { subscription: { trainingStepsLeft: 100 } } });
    mocks.post.mockRejectedValue({ code: "ETIMEDOUT", message: "timeout" });
    await generateImage(params);
    expect(mocks.logGeneration).toHaveBeenLastCalledWith(expect.objectContaining({ anlasSpent: null }));
  });
});
