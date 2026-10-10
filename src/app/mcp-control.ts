import { useAppStore, buildExtras, type QueuedGenerationJob } from "./store";
import { subscribeGenerationQueue } from "./generation-events";
import { mcpParameters, mcpResult, validateMcpCall, validateMcpParameters, type McpJob, type McpRequest, type McpToolResult } from "../shared/mcp";
import { normalizeGenerateParams, seedForBatch, type GenerateParams } from "../shared/types";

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
  const images = new Map<string, { jobId: string; settled: boolean }>();
  let disposed = false;
  const touch = (job: McpJob) => { job.updatedAt = new Date().toISOString(); };
  const publicJob = (job: McpJob) => JSON.parse(JSON.stringify(job)) as McpJob;
  const getJob = (id: string) => {
    const job = jobs.get(id);
    if (!job) throw new Error("MCP job not found. Records last until the desktop app closes or reloads.");
    return job;
  };
  const settleStatus = (job: McpJob) => {
    if (job.completed + job.failed + job.cancelled === job.count) {
      job.status = job.completed === job.count ? "completed" : job.cancelled === job.count ? "cancelled" : job.failed === job.count ? "failed" : "partial";
    } else {
      const currentId = useAppStore.getState().activeQueueJobId;
      job.status = currentId && images.get(currentId)?.jobId === job.id ? "running" : "queued";
    }
    touch(job);
  };
  const unsubscribe = subscribeGenerationQueue(event => {
    const image = images.get(event.id);
    if (!image || image.settled) return;
    const job = getJob(image.jobId);
    if (event.type === "started") {
      job.status = "running";
      touch(job);
      return;
    }
    image.settled = true;
    if (event.type === "cancelled") {
      job.cancelled++;
      job.message = event.reason;
    } else if (event.result.ok && event.result.items.length) {
      job.completed++;
      job.outputIds.push(...event.result.items.map(item => item.id));
    } else {
      job.failed++;
      job.message = event.result.message;
    }
    settleStatus(job);
  });

  function paramsFor(patch: Record<string, unknown> = {}): GenerateParams {
    const current = useAppStore.getState().params;
    validateMcpParameters(current, patch);
    // A metadata replay payload must not silently override remotely edited fields.
    return normalizeGenerateParams({ ...current, ...patch, preservePromptText: false, metadataReplay: undefined });
  }

  async function prepareJob(job: McpJob, extras: ReturnType<typeof buildExtras>, queueVersion: number) {
    try {
      const quote = await window.naiDesktop.quoteAnlas({ feature: "generate", params: job.params, extras, batchCount: job.count, refreshAccount: true });
      if (disposed || job.status === "cancelled") return;
      if (useAppStore.getState().queueVersion !== queueVersion) {
        job.status = "cancelled";
        job.cancelled = job.count;
        job.message = "Desktop queue cancelled or cleared while this job was being quoted.";
        touch(job);
        return;
      }
      if (!quote.ok || typeof quote.amount !== "number" || !Number.isFinite(quote.amount)) throw new Error(quote.message || "Generation quote is unavailable; no images were sent.");
      job.quotedAnlas = quote.amount;
      job.quoteSource = quote.source;
      if (job.maxAnlas !== undefined && quote.amount > job.maxAnlas) throw new Error(`Quoted ${quote.amount} Anlas exceeds maxAnlas ${job.maxAnlas}; no images were sent.`);
      if (quote.insufficient) throw new Error("Insufficient Anlas balance for this quote; no images were sent.");
      const state = useAppStore.getState();
      if (state.isGenerating && !state.isGenerateQueueRunning) throw new Error("Another image operation is running. Wait for it to finish before submitting text-to-image jobs.");
      if (state.generationQueue.length + job.count > 100) throw new Error("The shared queue can accept at most 100 waiting images through MCP.");
      if (quote.account) useAppStore.setState({ account: quote.account });
      const queued: QueuedGenerationJob[] = Array.from({ length: job.count }, (_, index) => {
        const id = `${job.id}:${index}`;
        images.set(id, { jobId: job.id, settled: false });
        return {
          id, params: { ...job.params, seed: seedForBatch(job.params.seed, index) }, extras,
          quotedAnlas: quote.amount! / job.count, quotePending: false, addedAt: Date.now(),
          label: job.params.positivePrompt.trim().slice(0, 60),
        };
      });
      job.status = "queued";
      touch(job);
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
      if (disposed || terminal(job)) return;
      job.status = "failed";
      job.failed = job.count;
      job.message = error instanceof Error ? error.message : "Unable to prepare generation.";
      touch(job);
    }
  }

  async function call(name: string, args: Record<string, unknown>): Promise<McpToolResult> {
    validateMcpCall(name, args);
    const state = useAppStore.getState();
    if (disposed) throw new Error("MCP controller has stopped.");
    if (!state.bootDone && name !== "get_state") throw new Error("The desktop app is still starting. Retry once it is ready.");
    switch (name) {
      case "get_state":
        return mcpResult({
          ready: state.bootDone, parameters: mcpParameters(state.params), batchCount: state.batchCount,
          account: state.account, isGenerating: state.isGenerating,
          isGenerateQueueRunning: state.isGenerateQueueRunning, phase: state.generationPhase,
          paused: state.queuePaused, progress: state.queueProgress, activeQueueJobId: state.activeQueueJobId,
          statusText: state.statusText, lastError: state.lastError,
          references: { vibeCount: state.vibeImages.length, preciseCount: state.preciseReferences.length, characterCount: state.charCaptions.length },
          waitingCount: state.generationQueue.length,
          queue: state.generationQueue.map(job => ({ id: job.id, label: job.label, model: job.params.model, quotePending: job.quotePending, quotedAnlas: job.quotedAnlas })),
          jobs: [...jobs.values()].slice(-50).map(job => ({
            id: job.id, requestId: job.requestId, status: job.status, count: job.count,
            completed: job.completed, failed: job.failed, cancelled: job.cancelled,
            outputIds: [...job.outputIds], quotedAnlas: job.quotedAnlas, message: job.message,
          })),
        });
      case "set_parameters": {
        state.applyParams(paramsFor(args.parameters as Record<string, unknown>));
        if (args.batchCount !== undefined) state.setBatchCount(args.batchCount as number);
        return mcpResult({ parameters: useAppStore.getState().params, batchCount: useAppStore.getState().batchCount });
      }
      case "list_presets": {
        const kind = args.kind ?? "all";
        const query = String(args.query ?? "").toLocaleLowerCase();
        const presets = [
          ...(kind === "style" ? [] : (state.settings?.positivePromptPresets ?? []).map(item => ({ id: item.id, name: item.name, kind: "positive", positivePrompt: item.prompt, negativePrompt: item.negativePrompt ?? "", stylePrompt: item.stylePrompt ?? "" }))),
          ...(kind === "positive" ? [] : (state.settings?.stylePromptPresets ?? []).map(item => ({ id: item.id, name: item.name, kind: "style", stylePrompt: item.prompt, group: item.group }))),
        ].filter(item => !query || canonical(item).toLocaleLowerCase().includes(query));
        return mcpResult({ presets: presets.slice(0, Number(args.limit ?? 50)), total: presets.length });
      }
      case "apply_preset": {
        if (args.kind === "positive") {
          const preset = state.settings?.positivePromptPresets.find(item => item.id === args.id);
          if (!preset) throw new Error("Positive prompt preset not found.");
          state.applyParams(paramsFor({ positivePrompt: preset.prompt, negativePrompt: preset.negativePrompt ?? "", ...(args.replaceStyle ? { stylePrompt: preset.stylePrompt ?? "" } : {}) }));
        } else {
          const preset = state.settings?.stylePromptPresets.find(item => item.id === args.id);
          if (!preset) throw new Error("Style preset not found.");
          state.applyParams(paramsFor({ stylePrompt: preset.prompt }));
        }
        return mcpResult({ parameters: useAppStore.getState().params });
      }
      case "quote_generation": {
        const params = paramsFor(args.parameters as Record<string, unknown> | undefined);
        const quote = await window.naiDesktop.quoteAnlas({ feature: "generate", params, extras: buildExtras(state), batchCount: Number(args.count ?? 1), refreshAccount: true });
        return mcpResult({ parameters: params, count: args.count ?? 1, quote });
      }
      case "enqueue_generation": {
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
        const params = paramsFor(args.parameters as Record<string, unknown> | undefined);
        if (!params.positivePrompt.trim()) throw new Error("A positive prompt is required.");
        const now = new Date().toISOString();
        const job: McpJob = {
          id: crypto.randomUUID(), requestId, status: "quoting", count: Number(args.count ?? 1),
          completed: 0, failed: 0, cancelled: 0, outputIds: [], params,
          ...(args.maxAnlas !== undefined ? { maxAnlas: args.maxAnlas as number } : {}),
          createdAt: now, updatedAt: now,
        };
        requests.set(requestId, { fingerprint, jobId: job.id });
        jobs.set(job.id, job);
        state.applyParams(params);
        void prepareJob(job, buildExtras(state), state.queueVersion);
        return mcpResult({ job: publicJob(job), reused: false });
      }
      case "get_job": return mcpResult({ job: publicJob(getJob(String(args.jobId))) });
      case "cancel_job": {
        const job = getJob(String(args.jobId));
        let cancelledSharedQueue = false;
        if (!terminal(job)) {
          if (job.status === "quoting") {
            job.status = "cancelled";
            job.cancelled = job.count;
            touch(job);
          } else if (state.activeQueueJobId && images.get(state.activeQueueJobId)?.jobId === job.id) {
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

  return { call, dispose() { disposed = true; unsubscribe(); } };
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
