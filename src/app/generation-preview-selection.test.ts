import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "./store";
import type { GenerateResult, HistoryItem } from "../shared/types";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

function image(id: string): HistoryItem {
  return {
    id, date: "2026-10-06", createdAt: "2026-10-06T00:00:00Z",
    filePath: `${id}.png`, fileUrl: `local-media://${id}.png`,
    params: { ...useAppStore.getState().params }, actualSeed: 7,
    model: "nai-diffusion-5-full", width: 832, height: 1216,
  };
}

function setup(existing: HistoryItem[] = []) {
  const request = deferred<GenerateResult>();
  let saved = [...existing];
  const generate = vi.fn(async () => {
    const result = await request.promise;
    saved = [...saved, ...result.items];
    return result;
  });
  const naiDesktop = {
    quoteAnlas: vi.fn().mockResolvedValue({ ok: true, amount: 0, balance: 100 }),
    hasToken: vi.fn().mockResolvedValue({ hasToken: true, anlasBalance: 100 }),
    generate, generateI2I: generate,
    getHistoryDates: vi.fn().mockResolvedValue(["2026-10-06"]),
    getHistoryGroups: vi.fn().mockResolvedValue([]),
    getHistory: vi.fn(async () => saved),
    loadImageFromPath: vi.fn().mockResolvedValue({ ok: false }),
    cancel: vi.fn().mockResolvedValue(undefined),
  };
  vi.stubGlobal("window", { naiDesktop });
  useAppStore.setState(state => ({
    account: { hasToken: true, anlasBalance: 100 },
    params: { ...state.params, positivePrompt: "landscape" },
    history: existing, currentImage: existing.at(-1) ?? null,
    workbenchImage: { filePath: "source.png", fileUrl: "local-media://source.png", width: 832, height: 1216 },
    batchCount: 1,
  }));
  return { request, naiDesktop };
}

describe("generation thumbnails and manual preview selection", () => {
  beforeEach(() => useAppStore.setState(useAppStore.getInitialState(), true));
  afterEach(() => vi.unstubAllGlobals());

  it.each([false, true])("preserves manual history selection during generation and completion (stream: %s)", async stream => {
    const first = image("first"), second = image("second"), result = image("result");
    const { request, naiDesktop } = setup([first, second]);
    const running = useAppStore.getState().generate();
    expect(useAppStore.getState().generationSlotId).toBeTruthy();
    expect(useAppStore.getState().selectedGenerationSlotId).toBeNull();
    expect(useAppStore.getState().currentImage?.id).toBe(second.id);
    await vi.waitFor(() => expect(naiDesktop.generate).toHaveBeenCalledOnce());
    if (stream) useAppStore.setState({
      generationPhase: "streaming",
      generationPreview: { requestId: useAppStore.getState().activeGenerationRunId!, imageDataUrl: "data:image/png;base64,frame", progress: .5, sampleIndex: 0 },
    });
    useAppStore.getState().selectImage(first);
    expect(useAppStore.getState().currentImage?.id).toBe(first.id);
    request.resolve({ ok: true, message: "ok", items: [result] });
    await running;
    await vi.waitFor(() => expect(useAppStore.getState().history).toHaveLength(3));
    expect(useAppStore.getState().currentImage?.id).toBe(first.id);
    expect(useAppStore.getState().generationSlotId).toBeNull();
    expect(useAppStore.getState().selectedGenerationSlotId).toBeNull();
  });

  it("keeps an empty canvas unselected after its first result and history refresh", async () => {
    const { request, naiDesktop } = setup();
    const result = image("first-result");
    const running = useAppStore.getState().generate();
    await vi.waitFor(() => expect(naiDesktop.generate).toHaveBeenCalledOnce());
    request.resolve({ ok: true, message: "ok", items: [result] });
    await running;
    await useAppStore.getState().refreshHistory();
    expect(useAppStore.getState().history.map(item => item.id)).toEqual([result.id]);
    expect(useAppStore.getState().currentImage).toBeNull();
  });

  it.each(["generate", "generateI2I"] as const)("keeps a manually selected result while the next batch slot runs (%s)", async action => {
    const { request, naiDesktop } = setup();
    const next = deferred<GenerateResult>();
    const first = image("batch-first"), second = image("batch-second");
    naiDesktop.generate.mockImplementationOnce(async () => ({ ok: true, message: "ok", items: [first] }))
      .mockImplementationOnce(() => next.promise);
    // This test controls disk reconciliation separately from the request stub.
    naiDesktop.getHistory.mockResolvedValue([first, second]);
    useAppStore.setState({ batchCount: 2 });
    const running = useAppStore.getState()[action]();
    const firstSlot = useAppStore.getState().generationSlotId;
    useAppStore.setState({ selectedGenerationSlotId: firstSlot });
    await vi.waitFor(() => expect(naiDesktop.generate).toHaveBeenCalledTimes(2));
    expect(useAppStore.getState().generationSlotId).not.toBe(firstSlot);
    expect(useAppStore.getState().selectedGenerationSlotId).toBeNull();
    expect(useAppStore.getState().currentImage?.id).toBe(first.id);
    next.resolve({ ok: true, message: "ok", items: [second] });
    await running;
    expect(useAppStore.getState().currentImage?.id).toBe(first.id);
    request.resolve({ ok: false, message: "unused", items: [] });
  });

  it("honors switching away from the slot while the saved PNG decodes", async () => {
    const old = image("old"), result = image("decode-result");
    const { request, naiDesktop } = setup([old]);
    const decode = deferred<void>();
    let preloader!: { onload: (() => void) | null };
    vi.stubGlobal("Image", class {
      onload = null; onerror = null; src = "";
      decode = () => decode.promise;
      constructor() { preloader = this; }
    });
    const running = useAppStore.getState().generate();
    useAppStore.setState({ selectedGenerationSlotId: useAppStore.getState().generationSlotId });
    await vi.waitFor(() => expect(naiDesktop.generate).toHaveBeenCalledOnce());
    request.resolve({ ok: true, message: "ok", items: [result] });
    await vi.waitFor(() => expect(useAppStore.getState().generationPhase).toBe("saving"));
    useAppStore.getState().selectImage(old);
    preloader.onload?.(); decode.resolve();
    await running;
    expect(useAppStore.getState().currentImage?.id).toBe(old.id);
  });

  it.each(["cancel", "failure"])("removes the pending slot on %s without changing the viewed image", async outcome => {
    const old = image("old");
    const { request, naiDesktop } = setup([old]);
    const running = useAppStore.getState().generate();
    await vi.waitFor(() => expect(naiDesktop.generate).toHaveBeenCalledOnce());
    useAppStore.setState({ selectedGenerationSlotId: useAppStore.getState().generationSlotId });
    if (outcome === "cancel") await useAppStore.getState().cancel();
    request.resolve({ ok: false, message: "failed", items: [] });
    await running;
    expect(useAppStore.getState().generationSlotId).toBeNull();
    expect(useAppStore.getState().selectedGenerationSlotId).toBeNull();
    expect(useAppStore.getState().generationPreview).toBeNull();
    expect(useAppStore.getState().currentImage?.id).toBe(old.id);
  });
});
