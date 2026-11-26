"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createArtistCatalogService = createArtistCatalogService;
const node_worker_threads_1 = require("node:worker_threads");
const node_crypto_1 = require("node:crypto");
const artist_pool_options_1 = require("../../src/features/artists/artist-pool-options");
const artist_pool_selected_1 = require("./artist-pool-selected");
function createArtistCatalogService(config) {
    let worker = null;
    const jobs = new Map();
    const failAll = (message) => { for (const job of jobs.values()) {
        clearTimeout(job.timer);
        job.controller.abort();
        job.reject(new Error(message));
    } jobs.clear(); };
    function ensureWorker() {
        if (worker)
            return worker;
        const current = new node_worker_threads_1.Worker(config.workerPath, { workerData: { bundled: config.bundled, current: config.current } });
        worker = current;
        current.on("message", async (message) => {
            const id = String(message.id), job = jobs.get(id);
            if (!job)
                return;
            if (message.type === "fetch" && job.update) {
                try {
                    if (!/^(?:1|b[1-9]\d*)$/.test(String(message.page)))
                        throw new Error("Invalid catalog cursor");
                    const rows = await (0, artist_pool_selected_1.readArtistCatalogPage)(message.page, job.controller.signal);
                    if (worker === current)
                        current.postMessage({ type: "page", request: message.request, rows });
                }
                catch (error) {
                    const detail = error;
                    if (worker === current)
                        current.postMessage({ type: "page", request: message.request, error: job.controller.signal.aborted ? "Catalog update cancelled" : `Catalog network request failed${detail?.response?.status ? ` (${detail.response.status})` : ""}` });
                }
            }
            else if (message.type === "progress") {
                job.progress?.({ requestId: id, loaded: message.loaded, pages: message.pages, state: "loading" });
            }
            else if (message.type === "result") {
                clearTimeout(job.timer);
                jobs.delete(id);
                if (message.error)
                    job.reject(new Error(message.error));
                else
                    job.resolve(message.result);
            }
        });
        current.on("error", () => { if (worker === current) {
            worker = null;
            failAll("Catalog worker failed");
        } });
        current.on("exit", () => { if (worker === current) {
            worker = null;
            failAll("Catalog worker stopped");
        } });
        current.unref();
        return current;
    }
    function request(owner, id, type, payload, progress) {
        if (typeof id !== "string" || !id || id.length > 120 || jobs.has(id))
            return Promise.reject(new Error("Invalid catalog request ID"));
        if (type === "update" && [...jobs.values()].some(job => job.update))
            return Promise.reject(new Error("Catalog update already running"));
        return new Promise((resolve, reject) => {
            const current = ensureWorker(), controller = new AbortController();
            const timer = setTimeout(() => { controller.abort(); current.postMessage({ type: "cancel", id }); jobs.delete(id); reject(new Error("Catalog operation timed out")); }, type === "update" ? 45 * 60_000 : 30_000);
            timer.unref();
            jobs.set(id, { owner, update: type === "update", controller, resolve, reject, timer, progress });
            current.postMessage({ type, id, ...payload });
        });
    }
    const cancel = (owner, id) => {
        const job = jobs.get(id);
        if (!job || job.owner !== owner)
            return false;
        job.controller.abort();
        worker?.postMessage({ type: "cancel", id });
        return true;
    };
    return {
        select(owner, count, mode, seed) {
            if (mode !== "random" && mode !== "ranked")
                return Promise.reject(new Error("Invalid selection mode"));
            return request(owner, (0, node_crypto_1.randomUUID)(), "select", { count: (0, artist_pool_options_1.normalizeArtistPoolCount)(count), mode, seed: Number(seed) >>> 0 });
        },
        update(owner, id, progress) { return request(owner, id, "update", {}, progress); },
        cancel,
        disposeOwner(owner) { for (const [id, job] of jobs)
            if (job.owner === owner)
                cancel(owner, id); },
        dispose() { const current = worker; worker = null; failAll("Catalog closed"); void current?.terminate(); },
    };
}
//# sourceMappingURL=artist-catalog-service.js.map