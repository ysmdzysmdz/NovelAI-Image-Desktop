"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.normalizeAitagSearchRequest = normalizeAitagSearchRequest;
exports.getAitagConfig = getAitagConfig;
exports.searchAitag = searchAitag;
exports.searchAitagFresh = searchAitagFresh;
exports.getAitagSnapshot = getAitagSnapshot;
exports.getAitagWork = getAitagWork;
exports.clearAitagDataCache = clearAitagDataCache;
exports.prewarmAitag = prewarmAitag;
const axios_1 = __importDefault(require("axios"));
const aitag_response_1 = require("./aitag-response");
const aitag_1 = require("../../src/features/tags/aitag");
const proxy_1 = require("./proxy");
const aitag_cache_1 = require("./aitag-cache");
const API_BASE = "https://aitag.win";
const AITAG_API_PAGE_SIZE = 60;
const REQUEST_TIMEOUT = 30_000;
const MAX_SEARCH_LENGTH = 2_000;
const DATA_CACHE_TTL_MS = 10 * 60_000;
let configCache = null;
const searchCache = new Map();
const workCache = new Map();
let defaultSnapshot = null;
let defaultFreshInFlight = null;
function cached(cache, load, save) {
    if (cache && cache.expires > Date.now())
        return cache.promise;
    const value = { expires: Date.now() + DATA_CACHE_TTL_MS, promise: load() };
    save(value);
    value.promise.catch(() => save({ expires: 0, promise: Promise.resolve(undefined) }));
    return value.promise;
}
function safePage(value) {
    const page = Number(value);
    return Number.isInteger(page) && page > 0 && page <= 10_000 ? page : 1;
}
function safePageSize(value) {
    const size = Number(value);
    return [12, 24, 48, 60].includes(size) ? size : aitag_1.AITAG_PAGE_SIZE;
}
function safeSearch(value) {
    return typeof value === "string" ? value.trim().slice(0, MAX_SEARCH_LENGTH) : "";
}
function normalizeAitagSearchRequest(value) {
    const request = value && typeof value === "object"
        ? value
        : {};
    return {
        page: safePage(request.page),
        pageSize: safePageSize(request.pageSize),
        query: safeSearch(request.query),
        prompt: safeSearch(request.prompt),
        sort: request.sort === "monthly" ? "monthly" : "new",
        timeRange: /^(?:all|older|current|y\d{4}|q\d{4}Q[1-4]|m\d{4}-(?:0[1-9]|1[0-2]))$/.test(request.timeRange ?? "")
            ? request.timeRange
            : request.sort === "monthly" ? "current" : "all",
    };
}
function requestConfig() {
    return {
        timeout: REQUEST_TIMEOUT,
        headers: {
            Accept: "application/json",
            // AITag requires the same source context as its public website. Without
            // this header the data endpoints return Cloudflare HTML 403, even when
            // the homepage and image CDN work. Apply to config, lists, ranks, detail.
            Referer: `${API_BASE}/`,
            "User-Agent": "NovelAI-Image-Desktop/AITag-Data-Client",
        },
        ...(0, proxy_1.proxyConfig)("resources"),
    };
}
async function requestJson(path, kind, params) {
    try {
        const response = await axios_1.default.get(`${API_BASE}${path}`, {
            ...requestConfig(), params, maxContentLength: 16 * 1024 * 1024,
            validateStatus: () => true,
        });
        return (0, aitag_response_1.readAitagResponse)(response.status, response.data, kind);
    }
    catch (reason) {
        throw (0, aitag_response_1.aitagTransportError)(reason);
    }
}
async function getAitagConfig() {
    return cached(configCache, () => requestJson("/api/config", "config"), (value) => { configCache = value.expires ? value : null; });
}
async function searchAitag(raw) {
    const request = normalizeAitagSearchRequest(raw);
    const cacheKey = JSON.stringify(request);
    return cached(searchCache.get(cacheKey), () => searchAitagNetwork(request), (value) => {
        if (value.expires)
            searchCache.set(cacheKey, value);
        else
            searchCache.delete(cacheKey);
    });
}
async function searchAitagNetwork(request) {
    const historicalRank = request.sort === "monthly" && request.timeRange !== "current";
    const endpoint = request.sort === "monthly"
        ? historicalRank ? "/api/rank/monthly/fixed" : "/api/rank/monthly/real"
        : "/api/ai_works_search";
    const clientOffset = (request.page - 1) * request.pageSize;
    const clientEnd = clientOffset + request.pageSize;
    const firstApiPage = Math.floor(clientOffset / AITAG_API_PAGE_SIZE) + 1;
    const lastApiPage = Math.floor((clientEnd - 1) / AITAG_API_PAGE_SIZE) + 1;
    const fetchApiPage = async (apiPage) => {
        const params = {
            page: apiPage,
            page_size: AITAG_API_PAGE_SIZE,
        };
        if (request.query)
            params.q = request.query;
        if (request.prompt)
            params.prompt = request.prompt;
        if (request.sort === "new") {
            params.sort = "new";
            params.time_range = request.timeRange;
        }
        else if (historicalRank) {
            params.month = request.timeRange === "older"
                ? "older"
                : request.timeRange.slice(1);
        }
        return (0, aitag_1.normalizeAitagSearch)(await requestJson(endpoint, "search", params));
    };
    const apiPages = await Promise.all(Array.from({ length: lastApiPage - firstApiPage + 1 }, (_, index) => fetchApiPage(firstApiPage + index)));
    const combinedItems = apiPages.flatMap((page) => page.items);
    const sliceStart = clientOffset - (firstApiPage - 1) * AITAG_API_PAGE_SIZE;
    return {
        page: request.page,
        page_size: request.pageSize,
        total: apiPages[0]?.total ?? 0,
        items: combinedItems.slice(sliceStart, sliceStart + request.pageSize),
    };
}
async function searchAitagFresh(raw) {
    const request = normalizeAitagSearchRequest(raw);
    const isDefault = request.page === 1 && request.pageSize === aitag_1.AITAG_PAGE_SIZE && !request.query && !request.prompt && request.sort === "new" && request.timeRange === "all";
    if (isDefault && defaultFreshInFlight)
        return defaultFreshInFlight;
    const networkRequest = searchAitagNetwork(request);
    if (isDefault)
        defaultFreshInFlight = networkRequest;
    let value;
    try {
        value = await networkRequest;
    }
    finally {
        if (isDefault)
            defaultFreshInFlight = null;
    }
    const cacheKey = JSON.stringify(request);
    searchCache.set(cacheKey, { expires: Date.now() + DATA_CACHE_TTL_MS, promise: Promise.resolve(value) });
    if (isDefault) {
        // Optional CDN/filter configuration must not discard a successful page.
        const config = await getAitagConfig().catch(() => null);
        if (config)
            defaultSnapshot = { config, search: value };
    }
    return value;
}
function getAitagSnapshot() {
    return defaultSnapshot;
}
async function getAitagWork(rawId) {
    const id = Number(rawId);
    if (!Number.isSafeInteger(id) || id <= 0)
        throw new Error("Invalid AITag work id");
    return cached(workCache.get(id), async () => {
        return requestJson(`/api/work/${id}`, "work");
    }, (value) => {
        if (value.expires)
            workCache.set(id, value);
        else
            workCache.delete(id);
    });
}
function clearAitagDataCache() {
    configCache = null;
    searchCache.clear();
    workCache.clear();
    defaultSnapshot = null;
}
async function prewarmAitag(rawRetentionDays) {
    const [rawConfig, rawSearch] = await Promise.all([
        getAitagConfig(),
        searchAitagFresh({ page: 1, query: "", prompt: "", sort: "new", timeRange: "all" }),
    ]);
    defaultSnapshot = { config: rawConfig, search: rawSearch };
    const config = (0, aitag_1.normalizeAitagConfig)(rawConfig);
    const result = (0, aitag_1.normalizeAitagSearch)(rawSearch);
    const queue = result.items.slice(0, 12);
    let cursor = 0;
    const worker = async () => {
        while (cursor < queue.length) {
            const work = queue[cursor++];
            try {
                const detail = (0, aitag_1.normalizeAitagDetail)(await getAitagWork(work.id));
                const first = detail.images[0];
                if (first)
                    await (0, aitag_cache_1.cacheAitagImage)((0, aitag_1.aitagImageUrl)(config, first), rawRetentionDays);
            }
            catch {
                // Prewarming is best effort and must never affect the workbench.
            }
        }
    };
    await Promise.all([worker(), worker(), worker()]);
    return { works: result.items.length, images: Math.min(queue.length, 12) };
}
//# sourceMappingURL=aitag.js.map