import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { normalizeBatchIntervalSeconds, selectWorkbenchSource, useAppStore, waitForBatchInterval } from "./store";
import * as artistSession from "../features/artists/random-artist-session";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function generationResult(id: string, seed: number) {
  return {
    ok: true,
    message: "ok",
    actualSeed: seed,
    items: [
      {
        id,
        date: "2026-06-21",
        filePath: `${id}.png`,
        actualSeed: seed,
      },
    ],
  };
}

describe("main generation queue", () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState(), true);
    artistSession.useRandomArtistSession.setState(artistSession.useRandomArtistSession.getInitialState(), true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each([true, false])("writes editor prompts back before sending when tag normalization is %s", async normalizeTags => {
    const generate = vi.fn().mockImplementation(async (params, extras) => {
      expect(params.stylePrompt).toBe(normalizeTags ? "1GIRL., 2::artist2 ::." : "1GIRL.,2::artist2::.,");
      expect(params.positivePrompt).toBe(normalizeTags ? "1girl., blue eyes" : " 1girl.,,blue eyes, 1GIRL.,\n");
      expect(params.negativePrompt).toBe(normalizeTags ? "Bad" : "Bad, bad,\n");
      expect(useAppStore.getState().params.stylePrompt).toBe(params.stylePrompt);
      expect(useAppStore.getState().params.positivePrompt).toBe(params.positivePrompt);
      expect(useAppStore.getState().params.negativePrompt).toBe(params.negativePrompt);
      expect(extras.charCaptions[0]).toMatchObject({
        prompt: normalizeTags ? "2::girl2 ::" : "2::girl2::, 2::GIRL2::,\n",
        negativePrompt: normalizeTags ? "bad" : "bad, BAD\n",
      });
      expect(useAppStore.getState().charCaptions[0]).toMatchObject(extras.charCaptions[0]);
      return generationResult("formatted", 1);
    });
    vi.stubGlobal("window", { naiDesktop: {
      hasToken: vi.fn().mockResolvedValue({ hasToken: true, anlasBalance: 100 }),
      quoteAnlas: vi.fn().mockResolvedValue({ ok: true, amount: 0, balance: 100 }), generate,
      getHistoryDates: vi.fn().mockResolvedValue([]), getHistoryGroups: vi.fn().mockResolvedValue([]), getHistory: vi.fn().mockResolvedValue([]),
    } });
    useAppStore.setState(state => ({ account: { hasToken: true, anlasBalance: 100 },
      params: { ...state.params, stylePrompt: "1GIRL.,2::artist2::.,", positivePrompt: " 1girl.,,blue eyes, 1GIRL.,\n",
        negativePrompt: "Bad, bad,\n", promptRequestOptions: { normalizeTags },
      },
      charCaptions: [{ id: "char", prompt: "2::girl2::, 2::GIRL2::,\n", negativePrompt: "bad, BAD\n", useCoords: false, x: 0.5, y: 0.5 }],
    }));
    await useAppStore.getState().generate();
    expect(generate).toHaveBeenCalledOnce();
    expect(useAppStore.getState().lastError).toBe("");
  });

  it("leaves transient request processing to the sender and keeps the editor text", async () => {
    const generate = vi.fn().mockResolvedValue(generationResult("wildcards", 1));
    vi.stubGlobal("window", { naiDesktop: {
      hasToken: vi.fn().mockResolvedValue({ hasToken: true, anlasBalance: 100 }),
      quoteAnlas: vi.fn().mockResolvedValue({ ok: true, amount: 0, balance: 100 }), generate,
      getHistoryDates: vi.fn().mockResolvedValue([]), getHistoryGroups: vi.fn().mockResolvedValue([]), getHistory: vi.fn().mockResolvedValue([]),
    } });
    useAppStore.setState(state => ({ account: { hasToken: true, anlasBalance: 100 },
      params: { ...state.params, stylePrompt: "artist", positivePrompt: "{red|red} // hint", negativePrompt: "{blur|blur} // hint",
        promptRequestOptions: { appendStyleNewline: true, expandWildcards: true },
      },
    }));
    await useAppStore.getState().generate();
    const prompts = { stylePrompt: "artist", positivePrompt: "{red|red} // hint", negativePrompt: "{blur|blur} // hint" };
    expect(generate.mock.calls[0][0]).toMatchObject(prompts);
    expect(useAppStore.getState().params).toMatchObject(prompts);
  });

  it("stops the initial batch at a blocked image and exposes the notice for the Generate button", async () => {
    const message = "禁止的标签：blue eyes，理由：测试规则";
    const generate = vi.fn().mockResolvedValue({ ok: false, message, failureKind: "blocked_tags", items: [] });
    vi.stubGlobal("window", { naiDesktop: {
      hasToken: vi.fn().mockResolvedValue({ hasToken: true, anlasBalance: 100 }),
      quoteAnlas: vi.fn().mockResolvedValue({ ok: true, amount: 0, balance: 100 }), generate,
    } });
    useAppStore.setState(state => ({
      account: { hasToken: true, anlasBalance: 100 }, batchCount: 3,
      params: { ...state.params, positivePrompt: "blue eyes" },
    }));

    await useAppStore.getState().generate();

    expect(generate).toHaveBeenCalledOnce();
    expect(useAppStore.getState()).toMatchObject({
      generationTagBlockNotice: { feature: "generate", message }, isGenerating: false, lastError: message, toast: "",
    });
  });

  it.each(["generateI2I", "inpaint"] as const)("applies the same editor rules when starting %s", async action => {
    useAppStore.setState(state => ({
      params: { ...state.params, stylePrompt: "artist,ARTIST", positivePrompt: "City., CITY.", negativePrompt: "blur, BLUR" },
      inpaintPositivePrompt: "  Sky , ,blue , SKy\n\n",
      charCaptions: [{ id: "char", prompt: "red,RED", negativePrompt: "hat,HAT", useCoords: false, x: 0.5, y: 0.5 }],
    }));
    await useAppStore.getState()[action]();
    const state = useAppStore.getState();
    expect(state.params).toMatchObject({ stylePrompt: "artist", positivePrompt: "City.", negativePrompt: "blur" });
    expect(state.inpaintPositivePrompt).toBe("Sky, blue");
    expect(state.charCaptions[0]).toMatchObject({ prompt: "red", negativePrompt: "hat" });
  });

  it("quotes and sends only supported img2img references after a model switch", async () => {
    const generateI2I = vi.fn().mockResolvedValue({ ok: false, message: "fixture", items: [] });
    const quoteAnlas = vi.fn().mockResolvedValue({ ok: true, amount: 0, balance: 100 });
    vi.stubGlobal("window", { naiDesktop: {
      hasToken: vi.fn().mockResolvedValue({ hasToken: true, anlasBalance: 100 }),
      quoteAnlas,
      generateI2I,
    } });
    useAppStore.setState(state => ({
      activeTab: "i2i",
      account: { hasToken: true, anlasBalance: 100 },
      params: { ...state.params, model: "nai-diffusion-4-5-full", positivePrompt: "city" },
      workbenchImage: { width: 832, height: 1216, filePath: "source.png", fileUrl: "local-media://source.png" },
      vibeImages: [{ id: "vibe", previewUrl: "", base64: "vibe", infoExtracted: 1, strength: 1 }],
      preciseReferences: [{ id: "precise", previewUrl: "", base64: "precise", type: "character", strength: 1, fidelity: 1 }],
    }));

    useAppStore.getState().setParam("model", "nai-diffusion-5-curated");
    await useAppStore.getState().generateI2I();
    const v5Extras = expect.objectContaining({ vibeImages: [], preciseReferences: [expect.objectContaining({ base64: "precise" })] });
    expect(quoteAnlas).toHaveBeenLastCalledWith(expect.objectContaining({ extras: v5Extras }));
    expect(generateI2I).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), v5Extras, "source.png");

    useAppStore.getState().setParam("model", "nai-diffusion-4-full");
    await useAppStore.getState().generateI2I();
    const v4Extras = expect.objectContaining({ preciseReferences: [], vibeImages: [expect.objectContaining({ base64: "vibe" })] });
    expect(quoteAnlas).toHaveBeenLastCalledWith(expect.objectContaining({ extras: v4Extras }));
    expect(generateI2I).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), v4Extras, "source.png");
    expect(useAppStore.getState().preciseReferences).toHaveLength(1);
    expect(useAppStore.getState().vibeImages).toHaveLength(1);
  });

  it.each([
    ["nai-diffusion-5-full", ["costume", "character"], 0],
    ["nai-diffusion-4-full", [], 1],
  ] as const)("uses supported references in text-to-image for %s", async (model, types, vibeCount) => {
    const generate = vi.fn().mockResolvedValue({ ok: false, message: "fixture", items: [] });
    const quoteAnlas = vi.fn().mockResolvedValue({ ok: true, amount: 0, balance: 100 });
    vi.stubGlobal("window", { naiDesktop: {
      hasToken: vi.fn().mockResolvedValue({ hasToken: true, anlasBalance: 100 }),
      quoteAnlas,
      generate,
    } });
    useAppStore.setState(state => ({
      activeTab: "generate",
      account: { hasToken: true, anlasBalance: 100 },
      params: { ...state.params, model, positivePrompt: "city" },
      preciseReferences: [
        { id: "outfit", previewUrl: "", base64: "outfit", type: "costume", strength: 3, fidelity: 1 },
        { id: "character", previewUrl: "", base64: "character", type: "character", strength: 1, fidelity: 1 },
      ],
      vibeImages: [{ id: "vibe", previewUrl: "", base64: "vibe", infoExtracted: 1, strength: 1 }],
    }));

    await useAppStore.getState().generate();

    const extras = expect.objectContaining({
      preciseReferences: types.map((type) => expect.objectContaining({ type })),
      vibeImages: vibeCount ? [expect.objectContaining({ base64: "vibe" })] : [],
    });
    expect(quoteAnlas).toHaveBeenCalledWith(expect.objectContaining({ feature: "generate", extras }));
    expect(generate).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ model }), extras, expect.any(String));
    expect(useAppStore.getState().workbenchImage).toBeNull();
  });

  it.each([
    ["generate", "generate", "vibe"],
    ["i2i", "generateI2I", "precise"],
    ["enhance", "generateI2I", "vibe"],
    ["generate", "enqueueGeneration", "precise"],
  ] as const)("rejects conflicting references before %s runs %s and skips disabled images on retry", async (activeTab, action, disableKind) => {
    const generating = action === "enqueueGeneration";
    const generate = vi.fn().mockResolvedValue({ ok: false, message: "fixture", items: [] });
    const generateI2I = vi.fn().mockResolvedValue({ ok: false, message: "fixture", items: [] });
    const quoteAnlas = vi.fn().mockResolvedValue({ ok: true, amount: 0, balance: 100 });
    vi.stubGlobal("window", { naiDesktop: {
      hasToken: vi.fn().mockResolvedValue({ hasToken: true, anlasBalance: 100 }),
      quoteAnlas, generate, generateI2I,
    } });
    useAppStore.setState((state) => ({
      activeTab,
      account: { hasToken: true, anlasBalance: 100 },
      params: { ...state.params, model: "nai-diffusion-4-5-full", positivePrompt: "city" },
      [activeTab === "enhance" ? "enhanceImage" : "workbenchImage"]: { width: 832, height: 1216, filePath: "source.png", fileUrl: "local-media://source.png" },
      preciseReferences: [{ id: "precise", previewUrl: "", base64: "precise", type: "character", strength: 1, fidelity: 1 }],
      vibeImages: [
        { id: "vibe", previewUrl: "", base64: "vibe", infoExtracted: 1, strength: 1 },
        { id: "vibe-off", previewUrl: "", base64: "vibe-off", infoExtracted: 1, strength: 1, enabled: false },
      ],
      isGenerating: generating,
      isGenerateQueueRunning: generating,
    }));

    await useAppStore.getState()[action]();

    expect(useAppStore.getState()).toMatchObject({
      toast: expect.stringContaining("精准参考和氛围迁移不能同时"),
      isGenerating: generating,
      generationQueue: [],
      preciseReferences: [expect.objectContaining({ id: "precise" })],
      vibeImages: [expect.objectContaining({ id: "vibe" }), expect.objectContaining({ id: "vibe-off", enabled: false })],
    });
    expect(quoteAnlas).not.toHaveBeenCalled();
    expect(generate).not.toHaveBeenCalled();
    expect(generateI2I).not.toHaveBeenCalled();

    if (disableKind === "vibe") {
      useAppStore.getState().updateVibeImage("vibe", { enabled: false });
    } else {
      useAppStore.getState().updatePreciseReference("precise", { enabled: false });
    }
    await useAppStore.getState()[action]();

    const enabledExtras = expect.objectContaining({
      vibeImages: disableKind === "vibe" ? [] : [{ base64: "vibe", infoExtracted: 1, strength: 1 }],
      preciseReferences: disableKind === "precise" ? [] : [expect.objectContaining({ base64: "precise" })],
    });
    expect(quoteAnlas).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ extras: enabledExtras }));
    expect(useAppStore.getState().vibeImages).toHaveLength(2);
    expect(useAppStore.getState().preciseReferences).toHaveLength(1);
    if (generating) {
      expect(useAppStore.getState().generationQueue).toEqual([expect.objectContaining({ extras: enabledExtras })]);
    } else if (action === "generate") {
      expect(generate).toHaveBeenCalledExactlyOnceWith(expect.anything(), enabledExtras, expect.any(String));
    } else {
      expect(generateI2I).toHaveBeenCalledExactlyOnceWith(expect.anything(), expect.anything(), enabledExtras, "source.png");
    }
  });

  it("requires an img2img base even with Precise Reference and Vibe Transfer loaded", async () => {
    const quoteAnlas = vi.fn();
    const generateI2I = vi.fn();
    const generate = vi.fn();
    vi.stubGlobal("window", { naiDesktop: { quoteAnlas, generateI2I, generate } });
    useAppStore.setState((state) => ({
      activeTab: "i2i",
      account: { hasToken: true, anlasBalance: 100 },
      params: { ...state.params, model: "nai-diffusion-4-5-full", positivePrompt: "city" },
      preciseReferences: [{ id: "precise", previewUrl: "", base64: "AQ==", type: "character", strength: 1, fidelity: 1 }],
      vibeImages: [{ id: "vibe", previewUrl: "", base64: "Ag==", infoExtracted: 1, strength: 1 }],
    }));

    await useAppStore.getState().generateI2I();

    expect(useAppStore.getState().toast).toBe("请先加载参考图片。");
    expect(quoteAnlas).not.toHaveBeenCalled();
    expect(generateI2I).not.toHaveBeenCalled();
    expect(generate).not.toHaveBeenCalled();
  });

  it("shows a toast before requesting enhancement without a source image", async () => {
    const quoteAnlas = vi.fn();
    const generateI2I = vi.fn();
    vi.stubGlobal("window", { naiDesktop: { quoteAnlas, generateI2I } });
    useAppStore.setState({ activeTab: "enhance", enhanceImage: null });
    await useAppStore.getState().generateI2I();
    expect(useAppStore.getState().toast).toBe("请先加载原图。");
    expect(quoteAnlas).not.toHaveBeenCalled();
    expect(generateI2I).not.toHaveBeenCalled();
  });

  it("uses Enhance dimensions and strength for quote and generation without changing the shared settings", async () => {
    const generateI2I = vi.fn().mockResolvedValue({ ok: false, message: "fixture", items: [] });
    const quoteAnlas = vi.fn().mockResolvedValue({ ok: true, amount: 0, balance: 100 });
    vi.stubGlobal("window", { naiDesktop: {
      hasToken: vi.fn().mockResolvedValue({ hasToken: true, anlasBalance: 100 }),
      quoteAnlas,
      generateI2I,
    } });
    useAppStore.setState(state => ({
      activeTab: "enhance",
      account: { hasToken: true, anlasBalance: 100 },
      params: { ...state.params, width: 832, height: 1216, positivePrompt: "city", seed: 42, seedMode: "fixed" },
      workbenchImage: { width: 512, height: 512, filePath: "source.png", fileUrl: "local-media://source.png" },
      enhanceImage: { width: 512, height: 512, filePath: "enhance.png", fileUrl: "local-media://enhance.png" },
      i2iParams: { ...state.i2iParams, strength: 0.7 },
      charCaptions: [{ id: "char", prompt: "red coat", negativePrompt: "hat", useCoords: true, x: 0.25, y: 0.5 }],
    }));

    await useAppStore.getState().generateI2I({ size: { width: 1024, height: 1024 }, strength: 0.2 });

    const requestParams = expect.objectContaining({
      width: 1024, height: 1024, positivePrompt: "city", seed: 42, seedMode: "fixed",
    });
    const requestI2I = expect.objectContaining({ strength: 0.2 });
    expect(quoteAnlas).toHaveBeenCalledWith(expect.objectContaining({
      feature: "i2i", params: requestParams, i2iParams: requestI2I,
    }));
    expect(generateI2I).toHaveBeenCalledWith(requestParams, requestI2I, expect.objectContaining({
      charCaptions: [{ prompt: "red coat", negativePrompt: "hat", useCoords: true, x: 0.25, y: 0.5 }],
    }), "enhance.png");
    expect(useAppStore.getState().params).toMatchObject({ width: 832, height: 1216 });
    expect(useAppStore.getState().i2iParams.strength).toBe(0.7);
  });

  it.each([true, false])("rolls independently for each batch image only when enabled (%s)", async enabled => {
    const roll = vi.spyOn(artistSession, "rollCurrentArtistString")
      .mockReturnValueOnce({ prompt: "0.5::artist:first::", count: 1, shortages: [] })
      .mockReturnValueOnce({ prompt: "0.8::artist:second::", count: 1, shortages: [] });
    const generate = vi.fn().mockResolvedValueOnce(generationResult("first", 1)).mockResolvedValueOnce(generationResult("second", 2));
    vi.stubGlobal("window", { naiDesktop: {
      hasToken: vi.fn().mockResolvedValue({ hasToken: true, anlasBalance: 100 }),
      quoteAnlas: vi.fn().mockResolvedValue({ ok: true, amount: 0, balance: 100 }), generate,
      getHistoryDates: vi.fn().mockResolvedValue([]), getHistoryGroups: vi.fn().mockResolvedValue([]), getHistory: vi.fn().mockResolvedValue([]),
    } });
    artistSession.useRandomArtistSession.setState({ rollBeforeGeneration: enabled });
    useAppStore.setState(state => ({ account: { hasToken: true, anlasBalance: 100 },
      params: { ...state.params, positivePrompt: "1girl", stylePrompt: "original" }, batchCount: 2, batchIntervalSeconds: 0,
    }));
    await useAppStore.getState().generate();
    expect(generate).toHaveBeenCalledTimes(2);
    expect(roll).toHaveBeenCalledTimes(enabled ? 2 : 0);
    expect(generate.mock.calls.map(call => call[0].stylePrompt)).toEqual(enabled ? ["0.5::artist:first::", "0.8::artist:second::"] : ["original", "original"]);
    expect(useAppStore.getState().params.stylePrompt).toBe(enabled ? "0.8::artist:second::" : "original");
  });

  it.each(["not_sent", "unknown"] as const)("retains %s evidence after the request settles and clears it for the next run", async (deliveryFailure) => {
    const pending = deferred<any>();
    const generate = vi.fn()
      .mockResolvedValueOnce({ ok: false, items: [], message: "network failure", deliveryFailure })
      .mockReturnValueOnce(pending.promise);
    vi.stubGlobal("window", { naiDesktop: {
      hasToken: vi.fn().mockResolvedValue({ hasToken: true, anlasBalance: 100 }),
      quoteAnlas: vi.fn().mockResolvedValue({ ok: true, amount: 0, balance: 100 }),
      generate,
      getHistoryDates: vi.fn().mockResolvedValue([]),
      getHistoryGroups: vi.fn().mockResolvedValue([]),
      getHistory: vi.fn().mockResolvedValue([]),
    } });
    useAppStore.setState((state) => ({
      account: { hasToken: true, anlasBalance: 100 },
      params: { ...state.params, positivePrompt: "1girl" },
      batchCount: 1,
    }));
    await useAppStore.getState().generate();
    expect(useAppStore.getState().generationDeliveryFailure).toBe(deliveryFailure);
    expect(useAppStore.getState().generationPhase).toBe("idle");
    expect(generate).toHaveBeenCalledTimes(1);
    const next = useAppStore.getState().generate();
    expect(useAppStore.getState().generationDeliveryFailure).toBeNull();
    await vi.waitFor(() => expect(generate).toHaveBeenCalledTimes(2));
    pending.resolve(generationResult("recovered", 1));
    await next;
    expect(useAppStore.getState().generationDeliveryFailure).toBeNull();
  });

  it("normalizes and waits for the configured batch interval without delaying zero", async () => {
    expect(normalizeBatchIntervalSeconds(-2)).toBe(0);
    expect(normalizeBatchIntervalSeconds(2.6)).toBe(3);
    expect(normalizeBatchIntervalSeconds(99999)).toBe(3600);

    const waits: number[] = [];
    await expect(waitForBatchInterval(1, () => true, async (milliseconds) => {
      waits.push(milliseconds);
    })).resolves.toBe(true);
    expect(waits).toEqual([250, 250, 250, 250]);

    waits.length = 0;
    await expect(waitForBatchInterval(0, () => true, async (milliseconds) => {
      waits.push(milliseconds);
    })).resolves.toBe(true);
    expect(waits).toEqual([]);
  });

  it("makes the batch interval cancellable between timer slices", async () => {
    let active = true;
    const waits: number[] = [];
    const completed = await waitForBatchInterval(2, () => active, async (milliseconds) => {
      waits.push(milliseconds);
      active = false;
    });

    expect(completed).toBe(false);
    expect(waits).toEqual([250]);
  });

  it("waits only between images in a multi-image generation run", async () => {
    vi.useFakeTimers();
    const generate = vi
      .fn()
      .mockResolvedValueOnce(generationResult("interval-first", 11))
      .mockResolvedValueOnce(generationResult("interval-second", 12));
    const naiDesktop = {
      hasToken: vi.fn().mockResolvedValue({ hasToken: true, anlasBalance: 100, tierName: "Opus" }),
      quoteAnlas: vi.fn().mockResolvedValue({ ok: true, amount: 0, balance: 100 }),
      generate,
      getHistoryDates: vi.fn().mockResolvedValue(["2026-06-21"]),
      getHistoryGroups: vi.fn().mockResolvedValue([]),
      getHistory: vi.fn().mockResolvedValue([]),
      cancel: vi.fn().mockResolvedValue(undefined),
    };
    vi.stubGlobal("window", { naiDesktop });
    useAppStore.setState((state) => ({
      account: { hasToken: true, anlasBalance: 100, tierName: "Opus" },
      params: { ...state.params, positivePrompt: "1girl" },
      batchCount: 2,
      batchIntervalSeconds: 1,
    }));

    const running = useAppStore.getState().generate();
    await vi.advanceTimersByTimeAsync(0);
    expect(generate).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(999);
    expect(generate).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await running;
    expect(generate).toHaveBeenCalledTimes(2);
  });

  it("exposes preparation, request, and idle phases without treating preflight as sampling", async () => {
    const account = deferred<{ hasToken: boolean; anlasBalance: number; tierName: string }>();
    const image = deferred<ReturnType<typeof generationResult>>();
    const generate = vi.fn().mockReturnValue(image.promise);
    const naiDesktop = {
      hasToken: vi.fn().mockResolvedValue({ hasToken: true, anlasBalance: 100, tierName: "Opus" }),
      quoteAnlas: vi.fn(async () => ({
        ok: true, amount: 0, balance: 100, account: await account.promise,
      })),
      generate,
      getHistoryDates: vi.fn().mockResolvedValue(["2026-06-21"]),
      getHistoryGroups: vi.fn().mockResolvedValue([]),
      getHistory: vi.fn().mockResolvedValue([]),
      cancel: vi.fn().mockResolvedValue(undefined),
    };
    vi.stubGlobal("window", { naiDesktop });
    useAppStore.setState((state) => ({
      account: { hasToken: true, anlasBalance: 100, tierName: "Opus" },
      params: { ...state.params, positivePrompt: "1girl" },
      batchCount: 1,
    }));

    const running = useAppStore.getState().generate();
    expect(useAppStore.getState().generationPhase).toBe("preparing");
    expect(naiDesktop.quoteAnlas).toHaveBeenCalledWith(expect.objectContaining({ refreshAccount: true }));
    expect(naiDesktop.hasToken).not.toHaveBeenCalled();
    expect(generate).not.toHaveBeenCalled();

    account.resolve({ hasToken: true, anlasBalance: 100, tierName: "Opus" });
    await vi.waitFor(() => expect(generate).toHaveBeenCalledTimes(1));
    expect(useAppStore.getState().generationPhase).toBe("requesting");

    image.resolve(generationResult("phase-test", 33));
    await running;
    expect(useAppStore.getState().generationPhase).toBe("idle");
    expect(useAppStore.getState().isGenerating).toBe(false);
    expect(naiDesktop.quoteAnlas).toHaveBeenCalledTimes(1);
    expect(naiDesktop.hasToken).toHaveBeenCalledTimes(1);
  });

  it("does not generate or overwrite the account when cancelled during preflight", async () => {
    const quote = deferred<any>();
    const generate = vi.fn();
    const naiDesktop = {
      quoteAnlas: vi.fn(() => quote.promise),
      generate,
      hasToken: vi.fn(),
    };
    vi.stubGlobal("window", { naiDesktop });
    useAppStore.setState((state) => ({
      account: { hasToken: true, anlasBalance: 100 },
      params: { ...state.params, positivePrompt: "1girl" },
    }));
    const running = useAppStore.getState().generate();
    useAppStore.setState({ activeGenerationRunId: null, isGenerating: false });
    quote.resolve({ ok: true, amount: 1, account: { hasToken: true, anlasBalance: 50 } });
    await running;
    expect(generate).not.toHaveBeenCalled();
    expect(useAppStore.getState().account.anlasBalance).toBe(100);
    expect(naiDesktop.hasToken).not.toHaveBeenCalled();
  });

  it("keeps the decoded final stream frame visible until the saved image is decoded", async () => {
    const imageResult = deferred<any>();
    const decoded = deferred<void>();
    const item = {
      id: "stream-handoff",
      date: "2026-09-01",
      createdAt: "2026-09-01T17:48:55.000Z",
      filePath: "stream-handoff.png",
      fileUrl: "local-media://stream-handoff.png",
      params: { ...useAppStore.getState().params, positivePrompt: "1girl" },
      actualSeed: 77,
      model: "nai-diffusion-5-full",
      width: 832,
      height: 1216,
    };
    class MockImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      src = "";
      decode = vi.fn(() => decoded.promise);
      constructor() {
        preloaders.push(this);
      }
    }
    const preloaders: MockImage[] = [];
    const naiDesktop = {
      hasToken: vi.fn().mockResolvedValue({ hasToken: true, anlasBalance: 100, tierName: "Opus" }),
      quoteAnlas: vi.fn().mockResolvedValue({ ok: true, amount: 0, balance: 100 }),
      generate: vi.fn().mockReturnValue(imageResult.promise),
      getHistoryDates: vi.fn().mockResolvedValue([item.date]),
      getHistoryGroups: vi.fn().mockResolvedValue([]),
      getHistory: vi.fn().mockResolvedValue([item]),
      cancel: vi.fn().mockResolvedValue(undefined),
    };
    vi.stubGlobal("window", { naiDesktop });
    vi.stubGlobal("Image", MockImage);
    useAppStore.setState((state) => ({
      account: { hasToken: true, anlasBalance: 100, tierName: "Opus" },
      params: { ...state.params, positivePrompt: "1girl" },
      batchCount: 1,
    }));

    const running = useAppStore.getState().generate();
    await vi.waitFor(() => expect(naiDesktop.generate).toHaveBeenCalledTimes(1));
    useAppStore.setState({ selectedGenerationSlotId: useAppStore.getState().generationSlotId });
    const previewUrl = "data:image/png;base64,final-stream-frame";
    useAppStore.setState({
      generationPreview: {
        requestId: useAppStore.getState().activeGenerationRunId ?? "stream-handoff",
        progress: 1,
        currentStep: 28,
        totalSteps: 28,
        sampleIndex: 0,
        imageDataUrl: previewUrl,
      },
      generationPhase: "saving",
    });
    imageResult.resolve({ ok: true, message: "ok", actualSeed: 77, items: [item] });
    await running;

    expect(useAppStore.getState().currentImage?.fileUrl).toBe(previewUrl);
    await vi.waitFor(() => expect(useAppStore.getState().history[0]?.fileUrl).toBe(previewUrl));
    const preloader = preloaders[0];
    expect(preloader?.src).toBe(item.fileUrl);

    preloader?.onload?.();
    decoded.resolve();
    await vi.waitFor(() => expect(useAppStore.getState().currentImage?.fileUrl).toBe(item.fileUrl));
    expect(useAppStore.getState().history[0]?.fileUrl).toBe(item.fileUrl);
  });

  it.each([false, true])("waits for local image decoding before following the result (follow: %s)", async (followGeneratedThumbnail) => {
    const imageResult = deferred<any>();
    const decoded = deferred<void>();
    const item = {
      id: "nonstream-handoff",
      date: "2026-09-01",
      createdAt: "2026-09-01T18:12:21.000Z",
      filePath: "nonstream-handoff.png",
      fileUrl: "local-media://nonstream-handoff.png",
      params: { ...useAppStore.getState().params, positivePrompt: "1girl" },
      actualSeed: 88,
      model: "nai-diffusion-5-full",
      width: 832,
      height: 1216,
    };
    const previous = { ...item, id: "previous", filePath: "previous.png", fileUrl: "local-media://previous.png" };
    class MockImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      src = "";
      decode = vi.fn(() => decoded.promise);
      constructor() {
        preloaders.push(this);
      }
    }
    const preloaders: MockImage[] = [];
    const naiDesktop = {
      hasToken: vi.fn().mockResolvedValue({ hasToken: true, anlasBalance: 100, tierName: "Opus" }),
      quoteAnlas: vi.fn().mockResolvedValue({ ok: true, amount: 0, balance: 100 }),
      generate: vi.fn().mockReturnValue(imageResult.promise),
      getHistoryDates: vi.fn().mockResolvedValue([item.date]),
      getHistoryGroups: vi.fn().mockResolvedValue([]),
      getHistory: vi.fn().mockResolvedValue([item, previous]),
      cancel: vi.fn().mockResolvedValue(undefined),
    };
    vi.stubGlobal("window", { naiDesktop });
    vi.stubGlobal("Image", MockImage);
    useAppStore.setState((state) => ({
      account: { hasToken: true, anlasBalance: 100, tierName: "Opus" },
      params: { ...state.params, positivePrompt: "1girl" },
      currentImage: previous,
      history: [previous],
      batchCount: 1,
      followGeneratedThumbnail,
    }));

    const running = useAppStore.getState().generate();
    await vi.waitFor(() => expect(naiDesktop.generate).toHaveBeenCalledTimes(1));
    imageResult.resolve({ ok: true, message: "ok", actualSeed: 88, items: [item] });
    await vi.waitFor(() => expect(preloaders).toHaveLength(1));

    expect(useAppStore.getState().generationPhase).toBe("saving");
    expect(useAppStore.getState().isGenerating).toBe(true);
    expect(useAppStore.getState().currentImage?.id).toBe(previous.id);

    preloaders[0].onload?.();
    decoded.resolve();
    await running;

    expect(useAppStore.getState().generationPhase).toBe("idle");
    expect(useAppStore.getState().isGenerating).toBe(false);
    const expectedSelection = followGeneratedThumbnail ? item : previous;
    expect(useAppStore.getState().currentImage).toMatchObject({ id: expectedSelection.id, fileUrl: expectedSelection.fileUrl });
    expect(useAppStore.getState().history.map(candidate => candidate.id)).toEqual([item.id, previous.id]);
  });

  it("snapshots a queued prompt and runs it after the active image", async () => {
    const first = deferred<ReturnType<typeof generationResult>>();
    const generate = vi
      .fn()
      .mockImplementationOnce(() => first.promise)
      .mockResolvedValueOnce(generationResult("queued", 22));
    const naiDesktop = {
      hasToken: vi.fn().mockResolvedValue({ hasToken: true, anlasBalance: 100, tierName: "Opus" }),
      quoteAnlas: vi.fn().mockResolvedValue({ ok: true, amount: 1, balance: 100 }),
      generate,
      getHistoryDates: vi.fn().mockResolvedValue(["2026-06-21"]),
      getHistoryGroups: vi.fn().mockResolvedValue([]),
      getHistory: vi.fn().mockResolvedValue([]),
      cancel: vi.fn().mockResolvedValue(undefined),
    };
    vi.stubGlobal("window", { naiDesktop });
    useAppStore.setState((state) => ({
      account: { hasToken: true, anlasBalance: 100, tierName: "Opus" },
      params: { ...state.params, positivePrompt: "first prompt" },
      batchCount: 1,
    }));

    const running = useAppStore.getState().generate();
    await vi.waitFor(() => expect(generate).toHaveBeenCalledTimes(1));
    useAppStore.setState((state) => ({
      params: { ...state.params, positivePrompt: "queued prompt, Queued Prompt" },
    }));
    await useAppStore.getState().enqueueGeneration();
    expect(useAppStore.getState().generationQueue).toHaveLength(1);
    expect(useAppStore.getState().generationQueue[0].quotePending).toBe(false);
    expect(useAppStore.getState().params.positivePrompt).toBe("queued prompt");

    first.resolve(generationResult("first", 11));
    await running;

    expect(generate).toHaveBeenCalledTimes(2);
    expect(generate.mock.calls[0][0].positivePrompt).toBe("first prompt");
    expect(generate.mock.calls[1][0].positivePrompt).toBe("queued prompt");
    expect(useAppStore.getState().queueProgress).toEqual({ done: 2, failed: 0, total: 2 });
    expect(useAppStore.getState().generationQueue).toHaveLength(0);
    expect(useAppStore.getState().isGenerating).toBe(false);
  });

  it("cancels the active request and clears pending queue items", async () => {
    const first = deferred<ReturnType<typeof generationResult>>();
    const generate = vi.fn().mockImplementationOnce(() => first.promise);
    const cancel = vi.fn().mockResolvedValue(undefined);
    const naiDesktop = {
      hasToken: vi.fn().mockResolvedValue({ hasToken: true, anlasBalance: 100, tierName: "Opus" }),
      quoteAnlas: vi.fn().mockResolvedValue({ ok: true, amount: 1, balance: 100 }),
      generate,
      getHistoryDates: vi.fn().mockResolvedValue(["2026-06-21"]),
      getHistoryGroups: vi.fn().mockResolvedValue([]),
      getHistory: vi.fn().mockResolvedValue([]),
      cancel,
    };
    vi.stubGlobal("window", { naiDesktop });
    useAppStore.setState((state) => ({
      account: { hasToken: true, anlasBalance: 100, tierName: "Opus" },
      params: { ...state.params, positivePrompt: "first prompt" },
      batchCount: 1,
    }));

    const running = useAppStore.getState().generate();
    await vi.waitFor(() => expect(generate).toHaveBeenCalledTimes(1));
    await useAppStore.getState().enqueueGeneration();
    expect(useAppStore.getState().generationQueue).toHaveLength(1);

    await useAppStore.getState().cancel();
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(useAppStore.getState().generationQueue).toHaveLength(0);
    expect(useAppStore.getState().isGenerating).toBe(false);

    first.resolve(generationResult("first", 11));
    await running;
    expect(generate).toHaveBeenCalledTimes(1);
    expect(useAppStore.getState().generationQueue).toHaveLength(0);
  });

  it("does not let a cancelled request overwrite a newer generation", async () => {
    const oldRequest = deferred<ReturnType<typeof generationResult>>();
    const newRequest = deferred<ReturnType<typeof generationResult>>();
    const generate = vi
      .fn()
      .mockImplementationOnce(() => oldRequest.promise)
      .mockImplementationOnce(() => newRequest.promise);
    const naiDesktop = {
      hasToken: vi.fn().mockResolvedValue({ hasToken: true, anlasBalance: 100, tierName: "Opus" }),
      quoteAnlas: vi.fn().mockResolvedValue({ ok: true, amount: 1, balance: 100 }),
      generate,
      getHistoryDates: vi.fn().mockResolvedValue(["2026-06-21"]),
      getHistoryGroups: vi.fn().mockResolvedValue([]),
      getHistory: vi.fn().mockResolvedValue([]),
      cancel: vi.fn().mockResolvedValue(undefined),
    };
    vi.stubGlobal("window", { naiDesktop });
    useAppStore.setState((state) => ({
      account: { hasToken: true, anlasBalance: 100, tierName: "Opus" },
      params: { ...state.params, positivePrompt: "old prompt" },
      batchCount: 1,
    }));

    const oldRunning = useAppStore.getState().generate();
    await vi.waitFor(() => expect(generate).toHaveBeenCalledTimes(1));
    await useAppStore.getState().cancel();

    useAppStore.setState((state) => ({
      params: { ...state.params, positivePrompt: "new prompt" },
    }));
    const newRunning = useAppStore.getState().generate();
    await vi.waitFor(() => expect(generate).toHaveBeenCalledTimes(2));

    oldRequest.resolve(generationResult("old", 11));
    await oldRunning;
    expect(useAppStore.getState().isGenerating).toBe(true);
    expect(useAppStore.getState().queueProgress).toEqual({ done: 0, failed: 0, total: 1 });

    newRequest.resolve(generationResult("new", 22));
    await newRunning;
    expect(generate.mock.calls[1][0].positivePrompt).toBe("new prompt");
    expect(useAppStore.getState().isGenerating).toBe(false);
    expect(useAppStore.getState().queueProgress).toEqual({ done: 1, failed: 0, total: 1 });
  });

  it("shows an optimistic queued job immediately and removes it when 清空排队", async () => {
    const first = deferred<ReturnType<typeof generationResult>>();
    const quote = deferred<{ ok: boolean; amount: number; balance: number }>();
    const generate = vi
      .fn()
      .mockImplementationOnce(() => first.promise)
      .mockResolvedValue(generationResult("queued", 22));
    const naiDesktop = {
      hasToken: vi.fn().mockResolvedValue({ hasToken: true, anlasBalance: 100, tierName: "Opus" }),
      // First call (generate pre-run) resolves; second (enqueue) stays pending.
      quoteAnlas: vi
        .fn()
        .mockResolvedValueOnce({ ok: true, amount: 1, balance: 100 })
        .mockReturnValueOnce(quote.promise),
      generate,
      getHistoryDates: vi.fn().mockResolvedValue(["2026-06-21"]),
      getHistoryGroups: vi.fn().mockResolvedValue([]),
      getHistory: vi.fn().mockResolvedValue([]),
      cancel: vi.fn().mockResolvedValue(undefined),
    };
    vi.stubGlobal("window", { naiDesktop });
    useAppStore.setState((state) => ({
      account: { hasToken: true, anlasBalance: 100, tierName: "Opus" },
      params: { ...state.params, positivePrompt: "first prompt" },
      batchCount: 1,
    }));

    const running = useAppStore.getState().generate();
    await vi.waitFor(() => expect(generate).toHaveBeenCalledTimes(1));

    useAppStore.setState((state) => ({ params: { ...state.params, positivePrompt: "queued prompt" } }));
    const enqueuing = useAppStore.getState().enqueueGeneration();
    expect(useAppStore.getState().generationQueue).toHaveLength(1);
    expect(useAppStore.getState().generationQueue[0].quotePending).toBe(true);
    // Clear the queue while the enqueue quote is still in flight.
    useAppStore.getState().clearQueue();
    quote.resolve({ ok: true, amount: 1, balance: 100 });
    await enqueuing;

    // The job must NOT have been added despite its quote resolving successfully.
    expect(useAppStore.getState().generationQueue).toHaveLength(0);

    first.resolve(generationResult("first", 11));
    await running;
    expect(generate).toHaveBeenCalledTimes(1); // only the initial image ran
    expect(useAppStore.getState().generationQueue).toHaveLength(0);
  });

  it("recovers the Generate button when the IPC request rejects with a Cloudflare page", async () => {
    const generate = vi.fn().mockRejectedValue(
      new Error("Error invoking remote method 'nai:generate': <html><body><h1>Bad Gateway</h1><p>Error code 502</p></body></html>"),
    );
    const naiDesktop = {
      hasToken: vi.fn().mockResolvedValue({ hasToken: true, anlasBalance: 100, tierName: "Opus" }),
      quoteAnlas: vi.fn().mockResolvedValue({ ok: true, amount: 1, balance: 100 }),
      generate,
      getHistoryDates: vi.fn().mockResolvedValue([]),
      getHistoryGroups: vi.fn().mockResolvedValue([]),
      getHistory: vi.fn().mockResolvedValue([]),
      cancel: vi.fn().mockResolvedValue(undefined),
    };
    vi.stubGlobal("window", { naiDesktop });
    useAppStore.setState((state) => ({
      account: { hasToken: true, anlasBalance: 100, tierName: "Opus" },
      params: { ...state.params, positivePrompt: "1girl" },
      batchCount: 1,
    }));

    await useAppStore.getState().generate();

    const state = useAppStore.getState();
    expect(generate).toHaveBeenCalledTimes(1);
    expect(state.isGenerating).toBe(false);
    expect(state.isGenerateQueueRunning).toBe(false);
    expect(state.activeGenerationRunId).toBeNull();
    expect(state.toast).toContain("HTTP 502 Bad Gateway");
    expect(state.toast).not.toContain("<html");
    expect(state.statusText).not.toContain("<html");
  });

  it("ignores a pending load of a deleted history image during generation", async () => {
    const metadataLoad = deferred<any>();
    const generation = deferred<ReturnType<typeof generationResult>>();
    const generate = vi.fn().mockReturnValue(generation.promise);
    const naiDesktop = {
      hasToken: vi.fn().mockResolvedValue({ hasToken: true, anlasBalance: 100, tierName: "Opus" }),
      quoteAnlas: vi.fn().mockResolvedValue({ ok: true, amount: 1, balance: 100 }),
      generate,
      loadImageFromPath: vi.fn().mockReturnValue(metadataLoad.promise),
      deleteHistory: vi.fn().mockResolvedValue({ ok: true }),
      getHistoryDates: vi.fn().mockResolvedValue(["2026-06-21"]),
      getHistoryGroups: vi.fn().mockResolvedValue([]),
      getHistory: vi.fn().mockResolvedValue([]),
      cancel: vi.fn().mockResolvedValue(undefined),
    };
    vi.stubGlobal("window", { naiDesktop });
    const deletedItem = {
      id: "deleted",
      date: "2026-06-21",
      createdAt: "2026-06-21T00:00:00.000Z",
      filePath: "deleted.png",
      fileUrl: "local-media://deleted.png",
      params: { ...useAppStore.getState().params, positivePrompt: "deleted history prompt" },
      actualSeed: 7,
      model: "nai-diffusion-5-full",
      width: 832,
      height: 1216,
    };
    useAppStore.setState((state) => ({
      account: { hasToken: true, anlasBalance: 100, tierName: "Opus" },
      params: { ...state.params, positivePrompt: "active generation prompt" },
      history: [deletedItem],
      batchCount: 1,
    }));

    useAppStore.getState().selectImage(deletedItem);
    const loading = useAppStore.getState().loadSelectedWorkbenchImage();
    await vi.waitFor(() => expect(naiDesktop.loadImageFromPath).toHaveBeenCalledTimes(1));
    const running = useAppStore.getState().generate();
    await vi.waitFor(() => expect(generate).toHaveBeenCalledTimes(1));
    await useAppStore.getState().deleteHistory(deletedItem.id);

    metadataLoad.resolve({
      ok: true,
      image: { filePath: "deleted.png", fileUrl: "local-media://deleted.png", width: 832, height: 1216 },
      metadata: {
        imported: { positivePrompt: "deleted history prompt", seed: 7 },
        characterCaptions: [],
      },
    });
    await loading;
    expect(useAppStore.getState().workbenchImage).toBeNull();
    expect(useAppStore.getState().params.positivePrompt).toBe("active generation prompt");
    expect(useAppStore.getState().currentImage).toBeNull();

    generation.resolve(generationResult("fresh", 22));
    await running;

    expect(generate.mock.calls[0][0].positivePrompt).toBe("active generation prompt");
    expect(useAppStore.getState().params.positivePrompt).toBe("active generation prompt");
    expect(useAppStore.getState().currentImage).toBeNull();
    expect(useAppStore.getState().history.some((item) => item.id === deletedItem.id)).toBe(false);
  });

  it.each(["i2i", "inpaint"] as const)("loads the selected thumbnail only on request in %s", async (tab) => {
    const loadImageFromPath = vi.fn().mockResolvedValue({
      ok: true,
      image: {
        filePath: "history.png",
        fileUrl: "local-media://history.png",
        width: 832,
        height: 1216,
      },
      metadata: {
        imported: { positivePrompt: "embedded history prompt", seed: 123 },
        characterCaptions: [],
      },
    });
    vi.stubGlobal("window", { naiDesktop: { loadImageFromPath } });
    const item = {
      id: "history-preview",
      date: "2026-08-30",
      createdAt: "2026-08-30T00:00:00.000Z",
      filePath: "history.png",
      fileUrl: "local-media://history.png",
      params: { ...useAppStore.getState().params, positivePrompt: "embedded history prompt" },
      actualSeed: 123,
      model: "nai-diffusion-5-full",
      width: 832,
      height: 1216,
    };
    useAppStore.setState((state) => ({
      activeTab: "generate",
      params: { ...state.params, positivePrompt: "keep this editor prompt", seed: 456 },
      history: [item],
    }));

    useAppStore.getState().selectImage(item);
    useAppStore.getState().setActiveTab("enhance");
    expect(selectWorkbenchSource(useAppStore.getState())).toBeNull();
    useAppStore.getState().setActiveTab(tab);
    expect(selectWorkbenchSource(useAppStore.getState())).toBeNull();
    expect(loadImageFromPath).not.toHaveBeenCalled();

    if (tab === "inpaint") {
      await useAppStore.getState().loadSelectedWorkbenchImage();
      expect(loadImageFromPath).not.toHaveBeenCalled();
      expect(useAppStore.getState().toast).toBe("你没有选中工作台图片");
      useAppStore.getState().selectImage(item);
    }
    await useAppStore.getState().loadSelectedWorkbenchImage();
    expect(loadImageFromPath).toHaveBeenCalledExactlyOnceWith("history.png");
    expect(useAppStore.getState().workbenchImage?.filePath).toBe("history.png");
    expect(useAppStore.getState().i2iOriginalImage?.filePath).toBe("history.png");

    expect(useAppStore.getState().currentImage?.id).toBe(item.id);
    expect(useAppStore.getState().params.positivePrompt).toBe("keep this editor prompt");
    expect(useAppStore.getState().params.seed).toBe(456);

    const nextItem = { ...item, id: "next", filePath: "next.png" };
    useAppStore.setState({ inpaintMask: "existing mask" });
    useAppStore.getState().selectImage(nextItem);
    expect(useAppStore.getState().currentImage?.id).toBe(nextItem.id);
    expect(useAppStore.getState().workbenchImage?.filePath).toBe("history.png");
    expect(useAppStore.getState().inpaintMask).toBe("existing mask");
    expect(loadImageFromPath).toHaveBeenCalledTimes(1);
  });
});
