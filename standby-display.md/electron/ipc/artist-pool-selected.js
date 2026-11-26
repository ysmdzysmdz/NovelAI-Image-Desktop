"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.readArtistCatalogPage = readArtistCatalogPage;
exports.loadSelectedArtistPool = loadSelectedArtistPool;
exports.fetchArtistPoolTotal = fetchArtistPoolTotal;
exports.createArtistPoolTotalService = createArtistPoolTotalService;
exports.createSelectedArtistPoolManager = createSelectedArtistPoolManager;
const axios_1 = __importDefault(require("axios"));
const artist_pool_options_1 = require("../../src/features/artists/artist-pool-options");
const proxy_1 = require("./proxy");
const artist_request_scheduler_1 = require("./artist-request-scheduler");
const PAGE_SIZE = 1000, MAX_PAGE = 1000;
class PoolError extends Error {
    issue;
    constructor(issue) {
        super(issue);
        this.issue = issue;
    }
}
function check(signal) { if (signal?.aborted)
    throw new PoolError("cancelled"); }
async function pause(ms, signal) {
    check(signal);
    if (ms <= 0)
        return;
    await new Promise((resolve, reject) => {
        const cancel = () => { clearTimeout(timer); signal?.removeEventListener("abort", cancel); reject(new PoolError("cancelled")); };
        const timer = setTimeout(() => { signal?.removeEventListener("abort", cancel); resolve(); }, ms);
        signal?.addEventListener("abort", cancel, { once: true });
    });
}
function reader(signal, onRetry) {
    return async (page, limit, idsOnly = false, byDate = false) => {
        for (let attempt = 0;; attempt++) {
            const release = await artist_request_scheduler_1.artistRequestScheduler.acquire(signal, idsOnly);
            try {
                check(signal);
                const r = await axios_1.default.get("https://danbooru.donmai.us/tags.json", {
                    ...(0, proxy_1.proxyConfig)("resources"), signal, timeout: 12_000,
                    headers: { Accept: "application/json", "User-Agent": "NovelAI-Image-Desktop/Selected-Artists" },
                    params: { page, limit, "search[category]": 1, "search[is_deprecated]": "false",
                        "search[order]": idsOnly || byDate ? "date" : "count", only: idsOnly ? "id" : "id,name,post_count,category,is_deprecated" },
                });
                if (!Array.isArray(r.data) || r.data.length > limit)
                    throw new PoolError("invalid-response");
                return r.data;
            }
            catch (e) {
                check(signal);
                const d = e;
                const status = d?.response?.status;
                if (attempt >= 2 || !(status === 429 || (status != null && status >= 500) || ["ETIMEDOUT", "ECONNABORTED", "ECONNRESET"].includes(d?.code ?? "")))
                    throw e;
                const retry = d?.response?.headers?.["retry-after"];
                const serverDelay = retry == null ? 0 : Number.isFinite(Number(retry)) ? Number(retry) * 1000 : Date.parse(retry) - Date.now();
                const delay = Math.max(1000 * 2 ** attempt, Number.isFinite(serverDelay) ? serverDelay : 0);
                if (delay > 120_000)
                    throw e;
                artist_request_scheduler_1.artistRequestScheduler.backoff(delay);
                onRetry?.(delay);
                release();
                await pause(delay, signal);
            }
            finally {
                release();
            }
        }
    };
}
function readArtistCatalogPage(page, signal) {
    return reader(signal)(page, 1000, false, true);
}
/** Fetch only the requested leading ranking window; never load the whole catalog first. */
async function loadSelectedArtistPool(rawCount, options = {}) {
    const requested = (0, artist_pool_options_1.normalizeArtistPoolCount)(rawCount), startedAt = Date.now();
    const items = [], ids = new Set(), names = new Set();
    let pages = 0;
    const notify = (state = "loading", retryAfterMs) => options.onProgress?.({ loaded: items.length, pages, state, retryAfterMs });
    const controller = new AbortController();
    const cancel = () => controller.abort();
    if (options.signal?.aborted)
        cancel();
    else
        options.signal?.addEventListener("abort", cancel, { once: true });
    const finishSelection = artist_request_scheduler_1.artistRequestScheduler.beginSelection();
    const read = reader(controller.signal, delay => notify("retrying", delay));
    try {
        // Keep a fixed page size: changing the last page's limit would change offsets.
        const pageSize = Math.min(PAGE_SIZE, requested);
        const pending = new Map();
        let nextPage = 1;
        const fill = () => {
            const lastNeeded = Math.min(MAX_PAGE, pages + Math.ceil((requested - items.length) / pageSize));
            while (pending.size < 2 && nextPage <= lastNeeded) {
                const page = nextPage++;
                pending.set(page, read(page, pageSize).then(rows => ({ rows }), error => ({ error })));
            }
        };
        notify();
        fill();
        for (let page = 1; page <= MAX_PAGE && items.length < requested; page++) {
            const result = await pending.get(page);
            pending.delete(page);
            check(options.signal);
            if ("error" in result)
                throw result.error;
            const batch = result.rows;
            if (!batch.length) {
                if (!items.length)
                    throw new PoolError("empty-response");
                break;
            }
            const previous = items.length;
            for (const raw of batch) {
                const r = raw;
                if (!r || !Number.isSafeInteger(r.id) || Number(r.id) <= 0 || typeof r.name !== "string" || !r.name.trim()
                    || r.category !== 1 || r.is_deprecated !== false || !Number.isSafeInteger(r.post_count) || Number(r.post_count) < 0)
                    throw new PoolError("invalid-response");
                const name = r.name.trim(), id = Number(r.id);
                if (!ids.has(id) && !names.has(name) && items.length < requested) {
                    ids.add(id);
                    names.add(name);
                    items.push({ id, name, postCount: Number(r.post_count), deprecated: false });
                }
            }
            if (items.length === previous)
                throw new PoolError("repeated-page");
            pages++;
            notify();
            if (batch.length < pageSize)
                break;
            if (page === MAX_PAGE && items.length < requested)
                throw new PoolError("empty-response");
            fill();
        }
        items.sort((a, b) => b.postCount - a.postCount || a.id - b.id);
        return { items, source: "network", requested, rankedCount: items.length, savedAt: Date.now(), issue: null, complete: true, startedAt, pages };
    }
    catch (e) {
        const d = e;
        const issue = options.signal?.aborted ? "cancelled" : e instanceof PoolError ? e.issue : ["ETIMEDOUT", "ECONNABORTED"].includes(d?.code ?? "") ? "timeout" : "network";
        return { items: [], source: "empty", requested, rankedCount: 0, savedAt: null, issue, complete: false, startedAt, pages,
            ...(Number.isInteger(d?.response?.status) ? { httpStatus: d.response.status } : {}) };
    }
    finally {
        controller.abort();
        options.signal?.removeEventListener("abort", cancel);
        finishSelection();
    }
}
/** No tag-count API exists. Probe the final numbered page with ONLY IDs (<=10 small responses).
 * This sends no catalog to the renderer and does not block the selected pool.
 * At the API's numbered-page ceiling, report a lower bound, never an exact invented total.
 */
async function fetchArtistPoolTotal(previous) {
    const read = reader();
    let low = 1, high = MAX_PAGE, lastPage = 0, lastSize = 0;
    const result = (page, size) => ({
        total: page ? (page - 1) * PAGE_SIZE + size : 0, checkedAt: Date.now(),
        lowerBound: page === MAX_PAGE && size === PAGE_SIZE, issue: null,
    });
    const probe = async (page) => {
        const rows = await read(page, PAGE_SIZE, true), ids = new Set();
        for (const raw of rows) {
            const id = raw?.id;
            if (!Number.isSafeInteger(id) || Number(id) <= 0 || ids.has(Number(id)))
                throw new PoolError("invalid-response");
            ids.add(Number(id));
        }
        return rows.length;
    };
    try {
        // Revalidate the last observed boundary, not the whole binary search every click.
        // Usually one request; a full boundary needs its next page. Large changes fall back.
        if (previous?.total != null && Number.isSafeInteger(previous.total) && previous.total >= 0) {
            const page = Math.max(1, Math.min(MAX_PAGE, Math.ceil(previous.total / PAGE_SIZE)));
            const size = await probe(page);
            if (size > 0) {
                if (size < PAGE_SIZE || page === MAX_PAGE)
                    return result(page, size);
                const next = await probe(page + 1);
                if (next === 0)
                    return result(page, size);
                if (next < PAGE_SIZE || page + 1 === MAX_PAGE)
                    return result(page + 1, next);
                lastPage = page + 1;
                lastSize = next;
                low = page + 2;
            }
            else {
                high = page - 1;
            }
        }
        while (low <= high) {
            const page = Math.floor((low + high) / 2), size = await probe(page);
            if (size) {
                if (size < PAGE_SIZE)
                    return result(page, size);
                lastPage = page;
                lastSize = size;
                low = page + 1;
            }
            else
                high = page - 1;
        }
        return result(lastPage, lastSize);
    }
    catch (e) {
        return { total: null, checkedAt: null, lowerBound: false, issue: e instanceof PoolError ? "invalid-response" : "network" };
    }
}
function createArtistPoolTotalService() {
    let pending = null, last = null;
    return (force = false) => {
        if (pending)
            return pending;
        if (!force && last?.checkedAt && Date.now() - last.checkedAt < 15 * 60_000)
            return Promise.resolve(last);
        pending = fetchArtistPoolTotal(last).then(r => { if (r.total !== null)
            last = r; return r; }).finally(() => { pending = null; });
        return pending;
    };
}
function createSelectedArtistPoolManager() {
    const jobs = new Map();
    return {
        start(owner, id, rawCount, onProgress) {
            if (typeof id !== "string" || !id || id.length > 120)
                throw new Error("Invalid artist sync request ID");
            const count = (0, artist_pool_options_1.normalizeArtistPoolCount)(rawCount), old = jobs.get(owner);
            if (old?.id === id && old.count === count)
                return old.result;
            old?.controller.abort();
            const controller = new AbortController();
            const result = loadSelectedArtistPool(count, { signal: controller.signal, onProgress: p => onProgress({ ...p, requestId: id }) })
                .finally(() => { if (jobs.get(owner)?.controller === controller)
                jobs.delete(owner); });
            jobs.set(owner, { id, count, controller, result });
            return result;
        },
        cancel(owner, id) { const j = jobs.get(owner); if (j?.id !== id)
            return false; j.controller.abort(); return true; },
        dispose(owner) { jobs.get(owner)?.controller.abort(); },
    };
}
//# sourceMappingURL=artist-pool-selected.js.map