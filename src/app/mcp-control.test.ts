import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMcpController } from "./mcp-control";
import { useAppStore } from "./store";
import { DEFAULT_PARAMS, type AppSettings, type GenerateParams } from "../shared/types";
import type { McpJob } from "../shared/mcp";
import { useRandomArtistSession, rollCurrentArtistString } from "../features/artists/random-artist-session";
import { defaultGroupRule } from "../features/artists/random-artist-string";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}
const account = { hasToken: true, anlasBalance: 100 };
function result(params: GenerateParams, id: string = crypto.randomUUID()) {
  return { ok: true, message: "ok", actualSeed: params.seed, items: [{ id, filePath: `${id}.png`, fileUrl: "", date: "2026-10-10", createdAt: "2026-10-10T00:00:00Z", params, actualSeed: params.seed, model: params.model, width: params.width, height: params.height }] };
}
let controller: ReturnType<typeof createMcpController>;
let api: ReturnType<typeof mockApi>;
function mockApi() {
  return {
    quoteAnlas: vi.fn().mockResolvedValue({ ok: true, amount: 2, source: "official-api", account }),
    generate: vi.fn(async (params: GenerateParams) => result(params)),
    hasToken: vi.fn().mockResolvedValue(account), cancel: vi.fn().mockResolvedValue(undefined),
    getHistory: vi.fn().mockResolvedValue([]), getHistoryDates: vi.fn().mockResolvedValue([]), getHistoryGroups: vi.fn().mockResolvedValue([]),
    setSetting: vi.fn().mockResolvedValue(undefined),
  };
}
const submit = async (args: Record<string, unknown>) => (await controller.call("enqueue_generation", args)).structuredContent!.job as McpJob;
const readJob = async (id: string, timeoutMs?: number) => (await controller.call("get_job", {
  jobId: id, ...(timeoutMs === undefined ? {} : { timeoutMs }),
})).structuredContent!.job as McpJob;

describe("desktop MCP generation control", () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState(), true);
    useRandomArtistSession.setState(useRandomArtistSession.getInitialState(), true);
    api = mockApi();
    vi.stubGlobal("window", { naiDesktop: api });
    useAppStore.setState({ bootDone: true, account, params: { ...DEFAULT_PARAMS, positivePrompt: "landscape", seedMode: "fixed", seed: 42 } });
    controller = createMcpController();
  });
  afterEach(async () => {
    await useAppStore.getState().cancel();
    controller.dispose();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each(["original", "fresh"])("accepts a corrected prompt with a %s ID after validation rejects it", async retryId => {
    await expect(submit({ requestId: "original", parameters: { positivePrompt: " " } })).rejects.toThrow("positive prompt");
    expect((await controller.call("get_state", {})).structuredContent!.jobs).toEqual([]);
    const job = await submit({ requestId: retryId, parameters: { positivePrompt: "cat" } });
    expect((await readJob(job.id, 1000)).status).toBe("completed");
    expect(api.generate).toHaveBeenCalledTimes(1);
  });

  it.each(["quote", "generation"])("requires a fresh ID to start again after %s failure", async stage => {
    if (stage === "quote") api.quoteAnlas.mockResolvedValueOnce({ ok: false, message: "quote failed" });
    else api.generate.mockResolvedValueOnce({ ...result(DEFAULT_PARAMS), ok: false, items: [] });
    const job = await submit({ requestId: "original" });
    expect((await readJob(job.id, 1000)).status).toBe("failed");
    expect(await submit({ requestId: "original" })).toMatchObject({ id: job.id, status: "failed" });
    const next = await submit({ requestId: "fresh" });
    expect(next.id).not.toBe(job.id);
    expect((await readJob(next.id, 1000)).status).toBe("completed");
    expect(api.generate).toHaveBeenCalledTimes(stage === "quote" ? 1 : 2);
  });

  it("appends an immediate retry of slot 2 behind the remaining 20-image batch", async () => {
    const third = deferred<ReturnType<typeof result>>();
    const positions: number[] = [];
    api.generate.mockImplementation(async params => {
      const position = params.seed - 41;
      positions.push(position);
      if (positions.length === 2) return { ...result(params), ok: false, items: [] };
      if (position === 3) return third.promise;
      return result(params, positions.length === 21 ? "repair" : String(position));
    });
    const job = await submit({ requestId: "batch-20", count: 20 });
    await vi.waitFor(() => expect(positions).toEqual([1, 2, 3]));
    const retry = { jobId: job.id, position: 2, requestId: "retry-2" };
    expect((await readJob(job.id)).slots[1].status).toBe("failed");
    await controller.call("retry_job_image", retry);
    await vi.waitFor(async () => {
      const running = await readJob(job.id);
      expect(running.status).toBe("running");
      expect(running.slots[1].status).toBe("queued");
      expect(running.slots[2].status).toBe("running");
    });
    expect((await controller.call("retry_job_image", retry)).structuredContent!.reused).toBe(true);
    await expect(controller.call("retry_job_image", { ...retry, requestId: "duplicate" })).rejects.toThrow("failed position");
    third.resolve(result(job.params, "3"));
    const complete = await readJob(job.id, 2000);
    const original = Array.from({ length: 20 }, (_, index) => index + 1);
    expect(positions).toEqual([...original, 2]);
    expect(complete.status).toBe("completed");
    expect(complete.outputIds).toEqual(original.map(position => position === 2 ? "repair" : String(position)));
  });

  it.each(["fixed", "random"])("repairs only the middle slot in original order with %s seeds", async seedMode => {
    const names = ["A", "B", "failed", "D", "E", "F"];
    api.generate.mockImplementation(async params => {
      const name = names.shift()!;
      return name === "failed" ? { ...result(params), ok: false, failureKind: "blocked_tags", items: [] } : result(params, name);
    });
    const batch = await submit({ requestId: "batch", count: 5, parameters: { seedMode } });
    const partial = await readJob(batch.id, 1000);
    expect(partial.outputIds).toEqual(["A", "B", "D", "E"]);
    expect(partial.slots[2]).toMatchObject({ position: 3, status: "failed", outputIds: [] });
    const retry = { jobId: batch.id, position: 3, requestId: "repair", parameters: { positivePrompt: "corrected" } };
    await expect(controller.call("retry_job_image", { ...retry, position: 2 })).rejects.toThrow("failed position");
    await controller.call("retry_job_image", retry);
    expect((await controller.call("retry_job_image", retry)).structuredContent!.reused).toBe(true);
    const repaired = await readJob(batch.id, 1000);
    expect(repaired).toMatchObject({ status: "completed", completed: 5, failed: 0, outputIds: ["A", "B", "F", "D", "E"] });
    expect(api.generate).toHaveBeenCalledTimes(6);
    expect(api.generate.mock.calls[5][0]).toEqual({ ...api.generate.mock.calls[2][0], positivePrompt: "corrected" });
    expect((api.generate.mock.calls as unknown[][])[5][1]).toMatchObject({ historyBatch: { jobId: batch.id, position: 3 } });
    expect(api.quoteAnlas).toHaveBeenLastCalledWith(expect.objectContaining({ batchCount: 1 }));
  });

  it("turns off automatic artist rolls for MCP batches and preserves the supplied style", async () => {
    useRandomArtistSession.setState({ rollBeforeGeneration: true, keywords: [{ text: "unexpected random style", position: "end", weightMin: 1, weightMax: 1 }] });
    await controller.call("quote_generation", {});
    expect(useRandomArtistSession.getState().rollBeforeGeneration).toBe(true);
    const args = { requestId: "disable-auto-roll", count: 2, parameters: { stylePrompt: "requested style" } };
    const job = await submit(args);
    expect(useRandomArtistSession.getState().rollBeforeGeneration).toBe(false);
    await vi.waitFor(async () => expect((await readJob(job.id)).status).toBe("completed"));
    expect(api.generate).toHaveBeenCalledTimes(2);
    expect(api.generate.mock.calls.map(call => call[0].stylePrompt)).toEqual(["requested style", "requested style"]);
    useRandomArtistSession.setState({ rollBeforeGeneration: true });
    await submit(args);
    expect(useRandomArtistSession.getState().rollBeforeGeneration).toBe(false);
    expect(api.generate).toHaveBeenCalledTimes(2);
  });

  it("uses persisted default selections before the tool is opened, while session choices override them", async () => {
    useAppStore.setState({ settings: { randomArtistDefaultGroups: ["artists"], stylePromptPresets: [
      { id: "a", name: "A", group: "artists", prompt: "artist:a", ratingVersion: 2, rating: 3, aestheticRating: 3, sunRating: 3, createdAt: "" },
    ] } as AppSettings });
    expect((await controller.call("roll_random_artist_string", {})).structuredContent!.count).toBe(1);
    useRandomArtistSession.setState({ rules: { artists: { ...defaultGroupRule(), enabled: false } } });
    expect((await controller.call("roll_random_artist_string", {})).structuredContent!.count).toBe(0);
  });

  it("rolls through MCP using live shared artist conditions without changing generation parameters", async () => {
    useAppStore.setState({ settings: { stylePromptPresetGroups: ["artists"], stylePromptPresets: [
      { id: "a", name: "Artist A", group: "artists", prompt: "artist:a, year 2025", ratingVersion: 2, rating: 3, aestheticRating: 3, sunRating: 3, createdAt: "" },
    ] } as AppSettings });
    useRandomArtistSession.setState({ keywords: [{ text: "intro", position: "start", weightMin: 1, weightMax: 1 }], rules: { artists: {
      ...defaultGroupRule(), enabled: true, countMin: 1, countMax: 1, weightMin: 0.5, weightMax: 0.5,
    } } });
    const params = useAppStore.getState().params;
    const result = await controller.call("roll_random_artist_string", {});
    expect(result.structuredContent).toEqual({ prompt: "intro, 0.5::artist:a::", count: 1, shortages: [] });
    expect(result.structuredContent).toEqual(rollCurrentArtistString(useAppStore.getState().settings));
    useRandomArtistSession.setState({ keywords: [{ text: "changed", position: "end", weightMin: 1, weightMax: 1 }] });
    expect((await controller.call("roll_random_artist_string", {})).structuredContent!.prompt).toBe("0.5::artist:a::, changed");
    expect(useAppStore.getState().params).toBe(params);
    expect(api.generate).not.toHaveBeenCalled();
  });

  it("reads, replaces, preserves and clears desktop characters", async () => {
    await controller.call("set_parameters", { parameters: {}, charCaptions: [{ prompt: "red hair" }] });
    const expected = [{ prompt: "red hair", negativePrompt: "", useCoords: false, x: 0.5, y: 0.5 }];
    expect((await controller.call("get_state", {})).structuredContent!.charCaptions).toEqual(expected);
    await controller.call("set_parameters", { parameters: { seed: 8 } });
    expect(useAppStore.getState().charCaptions).toMatchObject(expected);
    await controller.call("set_parameters", { parameters: {}, charCaptions: [] });
    expect(useAppStore.getState().charCaptions).toEqual([]);
  });

  it("quotes characters without changing the UI and snapshots multiple characters through generation", async () => {
    const charCaptions = [
      { prompt: "red hair", negativePrompt: "hat", useCoords: true, x: 0, y: 0.5 },
      { prompt: "blue hair", negativePrompt: "glasses", useCoords: true, x: 1, y: 0.5 },
    ];
    await controller.call("quote_generation", { charCaptions });
    expect(useAppStore.getState().charCaptions).toEqual([]);
    expect((api.quoteAnlas.mock.calls as unknown[][])[0][0]).toMatchObject({ extras: { charCaptions } });
    const quote = deferred<any>();
    api.quoteAnlas.mockReturnValue(quote.promise);
    const job = await submit({ requestId: "characters", charCaptions });
    expect(job.charCaptions).toEqual(charCaptions);
    expect(useAppStore.getState().charCaptions).toMatchObject(charCaptions);
    useAppStore.getState().setCharCaptions([]);
    charCaptions[0].prompt = "changed by caller";
    quote.resolve({ ok: true, amount: 2, account });
    await vi.waitFor(async () => expect((await readJob(job.id)).status).toBe("completed"));
    expect((api.generate.mock.calls as unknown[][])[0][1]).toMatchObject({ charCaptions: job.charCaptions });
    expect((await readJob(job.id)).charCaptions).toEqual(job.charCaptions);
    await expect(submit({ requestId: "characters", charCaptions })).rejects.toThrow("different arguments");
  });

  it.each([
    null, {}, [{ prompt: " " }], [{ prompt: "a", x: -0.1 }],
    [{ prompt: "a", y: 1.1 }], [{ prompt: "a", x: NaN }],
    [{ prompt: "a", useCoords: "true" }], [{ prompt: "a", id: "unknown" }],
    [{ prompt: "a", useCoords: true, x: 0.5 }], Array.from({ length: 23 }, () => ({ prompt: "a" })),
  ])("rejects invalid character input before changes or quoting: %j", async charCaptions => {
    await expect(controller.call("set_parameters", { parameters: { seed: 9 }, charCaptions })).rejects.toThrow();
    expect(useAppStore.getState().params.seed).toBe(42);
    expect(api.quoteAnlas).not.toHaveBeenCalled();
  });

  it("enforces model limits including inherited characters", async () => {
    const charCaptions = Array.from({ length: 7 }, () => ({ prompt: "character" }));
    await expect(controller.call("quote_generation", { parameters: { model: "nai-diffusion-4-5-full" }, charCaptions })).rejects.toThrow("at most 6");
    const v5Characters = Array.from({ length: 22 }, () => ({ prompt: "character" }));
    await controller.call("set_parameters", { parameters: { model: "nai-diffusion-5-full" }, charCaptions: v5Characters });
    expect(useAppStore.getState().charCaptions).toHaveLength(22);
    await expect(controller.call("quote_generation", { parameters: { model: "nai-diffusion-3" } })).rejects.toThrow("at most 0");
    await controller.call("quote_generation", { parameters: { model: "nai-diffusion-3" }, charCaptions: [] });
  });

  it("accepts Medium through MCP and normalizes settings, quotes and queued generation", async () => {
    const parameters = { model: "nai-diffusion-5-full-medium", steps: 50,
      sampler: "k_dpmpp_2m", cfgRescale: 1, ucPreset: 3, negativePrompt: "keep locally" };
    const expected = { model: parameters.model, steps: 14, sampler: "k_euler_ancestral",
      cfgRescale: 0, ucPreset: 0, negativePrompt: "keep locally" };
    await controller.call("set_parameters", { parameters });
    expect(useAppStore.getState().params).toMatchObject(expected);
    await controller.call("quote_generation", { parameters });
    expect((api.quoteAnlas.mock.calls as unknown[][]).at(-1)?.[0]).toMatchObject({ params: expected });
    const job = await submit({ requestId: "medium-mcp", parameters });
    expect(job.params).toMatchObject(expected);
    await vi.waitFor(async () => expect((await readJob(job.id)).status).toBe("completed"));
    expect(api.generate.mock.calls[0][0]).toMatchObject(expected);
  });

  it("returns immediately, deduplicates reconnects, executes exactly the requested images and records their outputs", async () => {
    const quote = deferred<any>();
    api.quoteAnlas.mockReturnValue(quote.promise);
    const job = await submit({ requestId: "phone-1", count: 2 });
    expect(job.status).toBe("quoting");
    expect(api.generate).not.toHaveBeenCalled();
    useAppStore.setState(state => ({ params: { ...state.params, positivePrompt: "edited while pricing" } }));
    const duplicate = await controller.call("enqueue_generation", { count: 2, requestId: "phone-1" });
    expect(duplicate.structuredContent).toMatchObject({ reused: true, job: { id: job.id } });
    expect(api.quoteAnlas).toHaveBeenCalledTimes(1);
    quote.resolve({ ok: true, amount: 4, source: "official-api", account });
    await vi.waitFor(async () => expect((await readJob(job.id)).status).toBe("completed"));
    expect(api.generate).toHaveBeenCalledTimes(2);
    expect(api.generate.mock.calls.map(call => call[0].positivePrompt)).toEqual(["landscape", "landscape"]);
    expect(api.generate.mock.calls.map(call => call[0].seed)).toEqual([42, 43]);
    expect((await readJob(job.id)).outputIds).toHaveLength(2);
    expect(useAppStore.getState().queueProgress).toMatchObject({ done: 2, total: 2 });
    await expect(submit({ requestId: "phone-1", count: 3 })).rejects.toThrow("different arguments");
  });

  it("waits for the whole batch and returns its final outputs to concurrent callers", async () => {
    const first = deferred<ReturnType<typeof result>>();
    const second = deferred<ReturnType<typeof result>>();
    api.generate.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const job = await submit({ requestId: "wait-batch", count: 2 });
    const onResult = vi.fn();
    const waiting = readJob(job.id, 25_000).then(onResult);
    const alsoWaiting = readJob(job.id, 25_000);

    first.resolve(result(job.params, "first"));
    await vi.waitFor(() => expect(api.generate).toHaveBeenCalledTimes(2));
    expect(await readJob(job.id, 0)).toMatchObject({ status: "running", completed: 1, outputIds: ["first"] });
    expect(onResult).not.toHaveBeenCalled();

    second.resolve(result(job.params, "second"));
    const expected = { status: "completed", completed: 2, outputIds: ["first", "second"] };
    await waiting;
    expect(onResult).toHaveBeenCalledWith(expect.objectContaining(expected));
    expect(await alsoWaiting).toMatchObject(expected);
    expect(await readJob(job.id, 25_000)).toMatchObject(expected);
  });

  it("returns the current job when waiting times out and lets it finish in the background", async () => {
    vi.useFakeTimers();
    const quote = deferred<any>();
    api.quoteAnlas.mockReturnValue(quote.promise);
    const job = await submit({ requestId: "wait-timeout" });
    const waiting = readJob(job.id, 500);
    await vi.advanceTimersByTimeAsync(500);
    expect(await waiting).toMatchObject({ status: "quoting", completed: 0 });

    const nextWait = readJob(job.id, 25_000);
    quote.resolve({ ok: true, amount: 2, account });
    await vi.advanceTimersByTimeAsync(0);
    expect(await nextWait).toMatchObject({ status: "completed", completed: 1 });
  });

  it("cancels during pricing without sending images, and preserves the cancelled idempotency record", async () => {
    const quote = deferred<any>();
    api.quoteAnlas.mockReturnValue(quote.promise);
    const job = await submit({ requestId: "cancel-price" });
    const waiting = readJob(job.id, 25_000);
    await controller.call("cancel_job", { jobId: job.id });
    expect(await waiting).toMatchObject({ status: "cancelled", cancelled: 1 });
    quote.resolve({ ok: true, amount: 2, account });
    await Promise.resolve();
    expect((await submit({ requestId: "cancel-price" })).status).toBe("cancelled");
    expect(api.generate).not.toHaveBeenCalled();
  });

  it("honors desktop cancellation while a remote quote is still in flight", async () => {
    const quote = deferred<any>();
    api.quoteAnlas.mockReturnValue(quote.promise);
    const job = await submit({ requestId: "desktop-stop-during-price" });
    await useAppStore.getState().cancel();
    quote.resolve({ ok: true, amount: 2, account });
    await vi.waitFor(async () => expect((await readJob(job.id)).status).toBe("cancelled"));
    expect(api.generate).not.toHaveBeenCalled();
  });

  it.each([
    { quote: { ok: false, message: "price unavailable" }, maxAnlas: 10 },
    { quote: { ok: true, amount: 5 }, maxAnlas: 4 },
    { quote: { ok: true, amount: 2, insufficient: true }, maxAnlas: 10 },
  ])("fails before sending images when the quote is unacceptable ($maxAnlas)", async ({ quote, maxAnlas }) => {
    api.quoteAnlas.mockResolvedValue(quote);
    const job = await submit({ requestId: "budget", count: 2, maxAnlas });
    expect(await readJob(job.id, 25_000)).toMatchObject({ status: "failed", failed: 2 });
    expect(api.generate).not.toHaveBeenCalled();
    expect(useAppStore.getState().generationQueue).toHaveLength(0);
  });

  it("keeps MCP jobs that join a desktop batch while its initial quote is pending", async () => {
    const firstQuote = deferred<any>();
    const firstImage = deferred<any>();
    api.quoteAnlas.mockReturnValueOnce(firstQuote.promise);
    api.generate.mockReturnValueOnce(firstImage.promise);
    const running = useAppStore.getState().generate();
    const job = await submit({ requestId: "during-desktop-preflight", parameters: { positivePrompt: "remote prompt" } });
    await vi.waitFor(() => expect(useAppStore.getState().generationQueue).toHaveLength(1));
    firstQuote.resolve({ ok: true, amount: 2, account });
    await vi.waitFor(() => expect(api.generate).toHaveBeenCalledTimes(1));
    firstImage.resolve(result(useAppStore.getState().params, "desktop-first"));
    await running;
    expect(api.generate.mock.calls.map(call => call[0].positivePrompt)).toEqual(["landscape", "remote prompt"]);
    expect((await readJob(job.id)).status).toBe("completed");
    expect(useAppStore.getState().queueProgress?.total).toBe(2);
  });

  it("removes only a waiting MCP job and lets the active desktop image finish", async () => {
    const current = deferred<any>();
    api.generate.mockReturnValueOnce(current.promise);
    const running = useAppStore.getState().generate();
    await vi.waitFor(() => expect(api.generate).toHaveBeenCalledTimes(1));
    const job = await submit({ requestId: "waiting-cancel", count: 2 });
    await vi.waitFor(() => expect(useAppStore.getState().generationQueue).toHaveLength(2));
    const cancelled = await controller.call("cancel_job", { jobId: job.id });
    expect(cancelled.structuredContent).toMatchObject({ cancelledSharedQueue: false, job: { status: "cancelled", cancelled: 2 } });
    expect(api.cancel).not.toHaveBeenCalled();
    current.resolve(result(useAppStore.getState().params));
    await running;
    expect(api.generate).toHaveBeenCalledTimes(1);
  });

  it("honors a desktop queue clear during the initial batch preflight", async () => {
    const initialQuote = deferred<any>();
    api.quoteAnlas.mockReturnValueOnce(initialQuote.promise);
    const running = useAppStore.getState().generate();
    const job = await submit({ requestId: "clear-before-initial-request" });
    await vi.waitFor(() => expect(useAppStore.getState().generationQueue).toHaveLength(1));
    useAppStore.getState().clearQueue();
    initialQuote.resolve({ ok: true, amount: 2, account });
    await running;
    expect((await readJob(job.id)).status).toBe("cancelled");
    expect(api.generate).not.toHaveBeenCalled();
  });

  it("pauses between images, resumes, and reports shared-run cancellation accurately", async () => {
    const current = deferred<any>();
    api.generate.mockReturnValueOnce(current.promise);
    const first = await submit({ requestId: "pause", count: 2 });
    await vi.waitFor(() => expect(api.generate).toHaveBeenCalledTimes(1));
    await controller.call("set_queue_paused", { paused: true });
    current.resolve(result(useAppStore.getState().params));
    await vi.waitFor(async () => expect((await readJob(first.id)).completed).toBe(1));
    expect(api.generate).toHaveBeenCalledTimes(1);
    expect(useAppStore.getState().queuePaused).toBe(true);
    const second = deferred<any>();
    api.generate.mockReturnValueOnce(second.promise);
    await controller.call("set_queue_paused", { paused: false });
    await vi.waitFor(() => expect(api.generate).toHaveBeenCalledTimes(2));
    const waiting = await submit({ requestId: "behind-running" });
    await vi.waitFor(() => expect(useAppStore.getState().generationQueue).toHaveLength(1));
    const cancelled = await controller.call("cancel_job", { jobId: first.id });
    expect(cancelled.structuredContent?.cancelledSharedQueue).toBe(true);
    expect((await readJob(first.id)).status).toBe("partial");
    expect((await readJob(waiting.id)).status).toBe("cancelled");
    second.resolve(result(useAppStore.getState().params));
  });

  it("records a failed request once and does not resend paid images", async () => {
    api.generate.mockRejectedValue(new Error("connection lost after send"));
    const job = await submit({ requestId: "uncertain-failure" });
    await vi.waitFor(async () => expect((await readJob(job.id)).status).toBe("failed"));
    await submit({ requestId: "uncertain-failure" });
    expect(api.generate).toHaveBeenCalledTimes(1);
  });

  it("reflects UI parameters while excluding credentials and reference bytes", async () => {
    useAppStore.setState({
      settings: { positivePromptPresets: [{ id: "positive", name: "Watercolor", prompt: "forest", negativePrompt: "blur", stylePrompt: "watercolor" }], stylePromptPresets: [{ id: "style", name: "Ink", prompt: "ink", group: "Default" }], proxyUrl: "sensitive-proxy", tagServerHeaders: "secret" } as unknown as AppSettings,
      vibeImages: [{ base64: "private-image-bytes", infoExtracted: 1, strength: 1 } as any],
    });
    await controller.call("set_parameters", { parameters: { seed: 7, seedMode: "fixed" }, batchCount: 3 });
    expect(useAppStore.getState().params).toMatchObject({ seed: 7, seedMode: "fixed" });
    const state = JSON.stringify(await controller.call("get_state", {}));
    expect(state).not.toContain("private-image-bytes");
    expect(state).not.toContain("sensitive-proxy");
    expect(state).not.toContain("secret");
    await expect(controller.call("set_parameters", { parameters: { width: 833 } })).rejects.toThrow("multiples of 64");
    await expect(controller.call("set_parameters", { parameters: { token: "hidden" } })).rejects.toThrow("Unknown argument");
    await expect(submit({ requestId: "too-large", count: 21 })).rejects.toThrow("range");
    await expect(submit({ requestId: "bad-type", count: "2" })).rejects.toThrow("integer");
  });
});
