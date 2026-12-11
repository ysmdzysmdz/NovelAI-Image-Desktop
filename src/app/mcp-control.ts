import { isNAIV5Model, supportsNAIPreciseReference, type PreciseReferenceType } from "../shared/types";
import { useAppStore, buildExtras, type QueuedGenerationJob } from "./store";
import { rollCurrentArtistString, useRandomArtistSession } from "../features/artists/random-artist-session";
import { mapCharacterPrompts, normalizeGenerationParamsPrompts, normalizeGenerationTags } from "../features/prompt-editor/prompt-normalize";
import { resolvePromptRequestOptions } from "../shared/prompt-request-options";
import { subscribeGenerationQueue } from "./generation-events";
import { mcpParameters, mcpResult, validateMcpCall, validateMcpParameters, type McpJob, type McpRequest, type McpToolResult } from "../shared/mcp";
import { maxNAICharacterPrompts, normalizeGenerateParams, seedForBatch, type CharCaptionItem, type GenerateParams } from "../shared/types";

const terminal = (job: McpJob) => ["completed", "failed", "cancelled", "partial"].includes(job.status);
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`).join(",")}}`;
  return JSON.stringify(value);
}

/** Owns only MCP job records; every image is executed by the existing UI runner. */
export function createMcpController() {
  const jobs = new Map<string, McpJob>();
  const requests = new Map<string, { fingerprint: string; jobId: string }>();
  const images = new Map<string, { jobId: string; position: number; settled: boolean }>();
  const snapshots = new Map<string, { extras: ReturnType<typeof buildExtras>; referenceArgs: Record<string, unknown> }>();
  const jobWaiters = new Map<(error?: Error) => void, McpJob>();
  let disposed = false;
  const touch = (job: McpJob) => {
    job.completed = job.slots.filter(slot => slot.status === "completed").length;
    job.failed = job.slots.filter(slot => slot.status === "failed").length;
    job.cancelled = job.slots.filter(slot => slot.status === "cancelled").length;
    job.outputIds = job.slots.flatMap(slot => slot.outputIds);
    if (terminal(job) && !job.failed) snapshots.delete(job.id);
    job.updatedAt = new Date().toISOString();
    if (terminal(job)) {
      for (const [finish, waitingJob] of jobWaiters) {
        if (waitingJob === job) finish();
      }
    }
  };
  const publicJob = (job: McpJob) => JSON.parse(JSON.stringify(job)) as McpJob;
  const getJob = (id: string) => {
    const job = jobs.get(id);
    if (!job) throw new Error("MCP job not found. Records last until the desktop app closes or reloads.");
    return job;
  };
  const settleStatus = (job: McpJob) => {
    if (job.slots.every(slot => ["completed", "failed", "cancelled"].includes(slot.status))) {
      const status = job.slots[0].status;
      job.status = job.slots.every(slot => slot.status === status) ? status : "partial";
    } else {
      if (job.slots.some(slot => slot.status === "running")) job.status = "running";
      else if (job.slots.some(slot => slot.status === "queued")) job.status = "queued";
      else job.status = "quoting";
    }
    touch(job);
  };
  const unsubscribe = subscribeGenerationQueue(event => {
    const image = images.get(event.id);
    if (!image || image.settled) return;
    const job = getJob(image.jobId);
    const slot = job.slots[image.position - 1];
    if (event.type === "started") {
      slot.status = "running";
      job.status = "running";
      touch(job);
      return;
    }
    image.settled = true;
    if (event.type === "cancelled") {
      slot.status = "cancelled";
      job.message = event.reason;
    } else if (event.result.ok && event.result.items.length) {
      slot.status = "completed";
      slot.outputIds.push(...event.result.items.map(item => item.id));
    } else {
      slot.status = "failed";
      job.message = event.result.message;
    }
    settleStatus(job);
  });

  function paramsFor(patch: Record<string, unknown> = {}): GenerateParams {
    const current = useAppStore.getState().params;
    validateMcpParameters(current, patch);
    // A metadata replay payload must not silently override remotely edited fields.
    return normalizeGenerateParams({ ...current, ...patch, metadataReplay: undefined });
  }

  async function loadReferences(extras: ReturnType<typeof buildExtras>, args: Record<string, unknown>) {
    if (args.preciseReferences === undefined) return;
    const references = [];
    for (const ref of args.preciseReferences as { path: string; type: PreciseReferenceType; strength: number }[]) {
      const base64 = await window.naiDesktop.readMcpReference(ref.path);
      references.push({ base64, type: ref.type, strength: ref.strength, fidelity: 1 });
    }
    extras.preciseReferences = references;
  }

  async function prepareJob(job: McpJob, slots: McpJob["slots"], queueVersion: number) {
    const snapshot = snapshots.get(job.id)!;
    const params = { ...job.params, ...slots[0].prompts };
    try {
      await loadReferences(snapshot.extras, snapshot.referenceArgs);
      const extras = { ...snapshot.extras, charCaptions: slots[0].charCaptions ?? snapshot.extras.charCaptions };
      snapshot.referenceArgs = {};
      const quote = await window.naiDesktop.quoteAnlas({ feature: "generate", params, extras, batchCount: slots.length, refreshAccount: true });
      if (disposed || slots.some(slot => slot.status !== "quoting")) return;
      if (useAppStore.getState().queueVersion !== queueVersion) {
        for (const slot of slots) slot.status = "cancelled";
        job.message = "Desktop queue cancelled or cleared while this job was being quoted.";
        settleStatus(job);
        return;
      }
      if (!quote.ok || typeof quote.amount !== "number" || !Number.isFinite(quote.amount)) throw new Error(quote.message || "Generation quote is unavailable; no images were sent.");
      if (slots === job.slots) {
        job.quotedAnlas = quote.amount;
        job.quoteSource = quote.source;
      }
      if (job.maxAnlas !== undefined && quote.amount > job.maxAnlas) throw new Error(`Quoted ${quote.amount} Anlas exceeds maxAnlas ${job.maxAnlas}; no images were sent.`);
      if (quote.insufficient) throw new Error("Insufficient Anlas balance for this quote; no images were sent.");
      const state = useAppStore.getState();
      if (state.isGenerating && !state.isGenerateQueueRunning) throw new Error("Another image operation is running. Wait for it to finish before submitting text-to-image jobs.");
      if (state.generationQueue.length + slots.length > 100) throw new Error("The shared queue can accept at most 100 waiting images through MCP.");
      if (quote.account) useAppStore.setState({ account: quote.account });
      const queued: QueuedGenerationJob[] = slots.map(slot => {
        const id = crypto.randomUUID();
        slot.status = "queued";
        images.set(id, { jobId: job.id, position: slot.position, settled: false });
        return {
          id, params: { ...params, seed: slot.seed, seedMode: "fixed" },
          extras: { ...extras, historyBatch: { jobId: job.id, position: slot.position } },
          quotedAnlas: quote.amount! / slots.length, quotePending: false, addedAt: Date.now(),
          label: params.positivePrompt.trim().slice(0, 60),
        };
      });
      settleStatus(job);
      useAppStore.setState(current => ({
        generationQueue: [...current.generationQueue, ...queued],
        queueProgress: current.isGenerateQueueRunning && current.queueProgress
          ? { ...current.queueProgress, total: current.queueProgress.total + queued.length }
          : current.queueProgress,
      }));
      if (!useAppStore.getState().isGenerating) {
        void useAppStore.getState().generate(true).catch(async () => {
          // No retry: a rejected paid request may already have been charged.
          await useAppStore.getState().cancel();
        });
      }
    } catch (error) {
      if (disposed || slots.some(slot => slot.status !== "quoting")) return;
      for (const slot of slots) slot.status = "failed";
      job.message = error instanceof Error ? error.message : "Unable to prepare generation.";
      settleStatus(job);
    }
  }

  function extrasFor(state: ReturnType<typeof useAppStore.getState>, params: GenerateParams, args: Record<string, unknown>) {
    const extras = buildExtras(state, params.model);
    if (args.preciseReferences !== undefined) {
      const selected = args.preciseReferences as { path: string; type: PreciseReferenceType; strength: number }[];
      if (selected.length && !(isNAIV5Model(params.model) && supportsNAIPreciseReference(params.model))) {
        throw new Error("Explicit precise references require V5 Full or V5 Curated.");
      }

    }
    if (args.charCaptions !== undefined) {
      extras.charCaptions = (args.charCaptions as Partial<CharCaptionItem>[]).map((caption, index) => {
        if (caption.useCoords && (caption.x === undefined || caption.y === undefined)) {
          throw new Error(`charCaptions[${index}] requires x and y when useCoords is true.`);
        }
        return { prompt: caption.prompt!, negativePrompt: caption.negativePrompt ?? "", useCoords: caption.useCoords ?? false, x: caption.x ?? 0.5, y: caption.y ?? 0.5 };
      });
    }
    const limit = maxNAICharacterPrompts(params.model);
    if (extras.charCaptions.length > limit) throw new Error(`Model ${params.model} supports at most ${limit} character prompts. Supply charCaptions within this limit, or [] to clear them.`);
    return extras;
  }

  async function call(name: string, args: Record<string, unknown>): Promise<McpToolResult> {
    validateMcpCall(name, args);
    const state = useAppStore.getState();
    if (disposed) throw new Error("MCP controller has stopped.");
    if (!state.bootDone && name !== "get_state") throw new Error("The desktop app is still starting. Retry once it is ready.");
    switch (name) {
      case "roll_random_artist_string": return mcpResult(rollCurrentArtistString(state.settings));
      case "get_state":
        return mcpResult({
          ready: state.bootDone, parameters: mcpParameters(state.params), batchCount: state.batchCount,
          charCaptions: buildExtras(state).charCaptions,
          maxCharacterPrompts: maxNAICharacterPrompts(state.params.model),
          account: state.account, isGenerating: state.isGenerating,
          isGenerateQueueRunning: state.isGenerateQueueRunning, phase: state.generationPhase,
          paused: state.queuePaused, progress: state.queueProgress, activeQueueJobId: state.activeQueueJobId,
          statusText: state.statusText, lastError: state.lastError,
          references: {
            precise: state.preciseReferences.map(({ id, type, strength, enabled }) => ({ id, type, strength, enabled: enabled !== false })),
            vibeCount: state.vibeImages.length, preciseCount: state.preciseReferences.length, characterCount: state.charCaptions.length,
          },
          waitingCount: state.generationQueue.length,
          queue: state.generationQueue.map(job => ({ id: job.id, label: job.label, model: job.params.model, quotePending: job.quotePending, quotedAnlas: job.quotedAnlas })),
          jobs: [...jobs.values()].slice(-50).map(job => ({
            id: job.id, requestId: job.requestId, status: job.status, count: job.count,
            completed: job.completed, failed: job.failed, cancelled: job.cancelled,
            outputIds: [...job.outputIds], quotedAnlas: job.quotedAnlas, message: job.message,
          })),
        });
      case "set_parameters": {
        const params = paramsFor(args.parameters as Record<string, unknown>);
        const extras = extrasFor(state, params, args);
        state.applyParams(params);
        if (args.charCaptions !== undefined) state.setCharCaptions(extras.charCaptions);
        if (args.batchCount !== undefined) state.setBatchCount(args.batchCount as number);
        return mcpResult({ parameters: useAppStore.getState().params, charCaptions: extras.charCaptions, batchCount: useAppStore.getState().batchCount });
      }
      case "quote_generation": {
        const params = paramsFor(args.parameters as Record<string, unknown> | undefined);
        const extras = extrasFor(state, params, args);
        await loadReferences(extras, args);
        const quote = await window.naiDesktop.quoteAnlas({ feature: "generate", params, extras, batchCount: Number(args.count ?? 1), refreshAccount: true });
        return mcpResult({ parameters: params, charCaptions: extras.charCaptions, count: args.count ?? 1, quote });
      }
      case "enqueue_generation": {
        useRandomArtistSession.setState({ rollBeforeGeneration: false });
        const requestId = String(args.requestId);
        const fingerprint = canonical({ ...args, count: args.count ?? 1, parameters: args.parameters ?? {} });
        const previous = requests.get(requestId);
        if (previous) {
          if (previous.fingerprint !== fingerprint) throw new Error("requestId was already used with different arguments. Query its existing job instead.");
          return mcpResult({ job: publicJob(getJob(previous.jobId)), reused: true });
        }
        if (jobs.size >= 500) throw new Error("This desktop session has reached its 500 MCP job limit. Existing job IDs remain queryable.");
        if (!state.account.hasToken) throw new Error("Configure the NovelAI API token in the desktop app first.");
        if (state.isGenerating && !state.isGenerateQueueRunning) throw new Error("Another image operation is running.");
        const inputParams = paramsFor(args.parameters as Record<string, unknown> | undefined);
        const { normalizeTags } = resolvePromptRequestOptions(inputParams);
        const params = normalizeTags ? normalizeGenerationParamsPrompts(inputParams) : inputParams;
        if (!params.positivePrompt.trim()) throw new Error("A positive prompt is required.");
        const extras = extrasFor(state, params, args);
        if (normalizeTags) extras.charCaptions = mapCharacterPrompts(extras.charCaptions, normalizeGenerationTags);
        const now = new Date().toISOString();
        const job: McpJob = {
          id: crypto.randomUUID(), requestId, status: "quoting", count: Number(args.count ?? 1),
          completed: 0, failed: 0, cancelled: 0, outputIds: [], params,
          charCaptions: extras.charCaptions.map(caption => ({ ...caption })),
          ...(args.maxAnlas !== undefined ? { maxAnlas: args.maxAnlas as number } : {}),
          slots: Array.from({ length: Number(args.count ?? 1) }, (_, index) => ({
            position: index + 1, status: "quoting", outputIds: [],
            seed: params.seedMode === "random" ? crypto.getRandomValues(new Uint32Array(1))[0] : seedForBatch(params.seed, index),
          })),
          createdAt: now, updatedAt: now,
        };
        requests.set(requestId, { fingerprint, jobId: job.id });
        jobs.set(job.id, job);
        state.applyParams(params);
        if (args.charCaptions !== undefined) state.setCharCaptions(extras.charCaptions);
        snapshots.set(job.id, { extras, referenceArgs: args });
        void prepareJob(job, job.slots, state.queueVersion);
        return mcpResult({ job: publicJob(job), reused: false });
      }
      case "retry_job_image": {
        const job = getJob(String(args.jobId));
        const requestId = String(args.requestId);
        const fingerprint = canonical({ tool: name, ...args });
        const previous = requests.get(requestId);
        if (previous) {
          if (previous.fingerprint !== fingerprint) throw new Error("requestId was already used with different arguments.");
          return mcpResult({ job: publicJob(job), reused: true });
        }
        const slot = job.slots[Number(args.position) - 1];
        if (slot?.status !== "failed") throw new Error("Select a failed position in the batch.");
        const prompts = { ...slot.prompts, ...(args.parameters as typeof slot.prompts) };
        const params = { ...job.params, ...prompts };
        const normalize = resolvePromptRequestOptions(params).normalizeTags;
        if (normalize && args.parameters) {
          const normalized = normalizeGenerationParamsPrompts(params);
          for (const key of Object.keys(args.parameters) as (keyof typeof prompts)[]) prompts[key] = normalized[key];
        }
        if (!(prompts.positivePrompt ?? job.params.positivePrompt).trim()) throw new Error("A positive prompt is required.");
        if (args.charCaptions !== undefined) {
          const captions = extrasFor(state, params, args).charCaptions;
          slot.charCaptions = normalize ? mapCharacterPrompts(captions, normalizeGenerationTags) : captions;
        }
        if (args.parameters) slot.prompts = prompts;
        requests.set(requestId, { fingerprint, jobId: job.id });
        slot.status = "quoting";
        if (!job.slots.some(other => other.status === "failed")) delete job.message;
        settleStatus(job);
        void prepareJob(job, [slot], state.queueVersion);
        return mcpResult({ job: publicJob(job), reused: false });
      }
      case "get_job": {
        const job = getJob(String(args.jobId));
        const timeoutMs = Number(args.timeoutMs ?? 0);
        if (timeoutMs > 0 && !terminal(job)) {
          await new Promise<void>((resolve, reject) => {
            const finish = (error?: Error) => {
              clearTimeout(timer);
              jobWaiters.delete(finish);
              if (error) reject(error);
              else resolve();
            };
            const timer = setTimeout(finish, timeoutMs);
            jobWaiters.set(finish, job);
          });
        }
        return mcpResult({ job: publicJob(job) });
      }
      case "cancel_job": {
        const job = getJob(String(args.jobId));
        let cancelledSharedQueue = false;
        if (!terminal(job)) {
          for (const slot of job.slots) if (slot.status === "quoting") slot.status = "cancelled";
          settleStatus(job);
          if (state.activeQueueJobId && images.get(state.activeQueueJobId)?.jobId === job.id) {
            cancelledSharedQueue = true;
            await state.cancel();
          } else {
            for (const [id, image] of images) if (image.jobId === job.id && !image.settled) state.removeQueueJob(id);
          }
        }
        return mcpResult({ job: publicJob(job), cancelledSharedQueue });
      }
      case "set_queue_paused":
        if (state.isGenerateQueueRunning && state.queuePaused !== args.paused) state.togglePause();
        return mcpResult({ paused: useAppStore.getState().queuePaused, running: state.isGenerateQueueRunning });
      default: throw new Error("This tool is handled by the Electron main process.");
    }
  }

  return {
    call,
    dispose() {
      disposed = true;
      unsubscribe();
      for (const finish of jobWaiters.keys()) finish(new Error("MCP controller has stopped."));
    },
  };
}

export function installMcpControl(): () => void {
  const api = window.naiDesktop;
  if (!api?.onMcpRequest) return () => undefined;
  const controller = createMcpController();
  const remove = api.onMcpRequest((request: McpRequest) => {
    void controller.call(request.name, request.arguments).then(
      result => api.replyMcpRequest({ id: request.id, result }),
      error => api.replyMcpRequest({ id: request.id, error: error instanceof Error ? error.message : "MCP operation failed." }),
    );
  });
  api.mcpReady();
  return () => { remove(); controller.dispose(); };
}
