import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { PNG } from "pngjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_PARAMS, type AppSettings } from "../../src/shared/types";

const mocks = vi.hoisted(() => ({ getSettings: vi.fn(), getToken: vi.fn(), get: vi.fn(), post: vi.fn(), logGeneration: vi.fn() }));
vi.mock("./store", () => ({
  getSettings: mocks.getSettings, getToken: mocks.getToken,
  addHistory: vi.fn(), ensureHistoryGroup: vi.fn(), getAccountSummary: vi.fn(),
  getHistoryGroups: () => [], setAccountSummary: vi.fn(), setToken: vi.fn(), updateHistoryItem: vi.fn(),
}));
vi.mock("./logger", () => ({ logInfo: vi.fn(), logError: vi.fn(), appendLog: vi.fn(), logGeneration: mocks.logGeneration }));
vi.mock("./proxy", () => ({ proxyConfig: () => ({}) }));
vi.mock("axios", () => ({ default: { get: mocks.get, post: mocks.post, isCancel: (error: any) => error?.code === "ERR_CANCELED" } }));
import { generateImage } from "./nai";

describe("text-to-image completion logging", () => {
  let directory: string;
  beforeEach(async () => {
    vi.clearAllMocks();
    directory = await fs.mkdtemp(path.join(os.tmpdir(), "nai-generation-result-"));
    mocks.getSettings.mockReturnValue({ outputDir: directory, imageBaseUrl: "https://image.novelai.net", imageNameTemplate: "{seed}", keepImageMetadata: true } as AppSettings);
    mocks.getToken.mockReturnValue("test-token");
    mocks.get.mockReset().mockResolvedValue({ data: { subscription: { trainingStepsLeft: 100 } } });
  });
  afterEach(async () => { await fs.rm(directory, { recursive: true, force: true }); });
  const params = { ...DEFAULT_PARAMS, positivePrompt: "1girl", stylePrompt: "artist:test\n金羽", seedMode: "fixed" as const, seed: 12345 };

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
