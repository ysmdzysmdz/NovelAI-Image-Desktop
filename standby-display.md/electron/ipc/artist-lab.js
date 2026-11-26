"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.searchArtistTags = searchArtistTags;
exports.loadPopularArtistTags = loadPopularArtistTags;
exports.loadPopularArtistPool = loadPopularArtistPool;
exports.loadPopularArtistRanking = loadPopularArtistRanking;
exports.artistStylePreview = artistStylePreview;
exports.artistStylePreviewPage = artistStylePreviewPage;
const electron_1 = require("electron");
const axios_1 = __importDefault(require("axios"));
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const crypto_1 = __importDefault(require("crypto"));
const local_media_protocol_1 = require("./local-media-protocol");
const curated_artists_1 = require("../../src/features/artists/curated-artists");
const proxy_1 = require("./proxy");
const DANBOORU_TAGS_URL = "https://danbooru.donmai.us/tags.json";
const DANBOORU_POSTS_URL = "https://danbooru.donmai.us/posts.json";
const POPULAR_ARTIST_CACHE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const DANBOORU_TAG_PAGE_SIZE = 1000;
const DANBOORU_MAX_NUMBERED_PAGE = 1000;
function popularArtistCacheFile() {
    return path_1.default.join(electron_1.app.getPath("userData"), "artist-lab-popular-artists.json");
}
function artistRankingCountCacheFile() {
    return path_1.default.join(electron_1.app.getPath("userData"), "artist-lab-ranking-counts.json");
}
function stylePreviewCacheDir() {
    return path_1.default.join(electron_1.app.getPath("userData"), "artist-style-preview-cache");
}
function safeArtistQuery(value) {
    return typeof value === "string"
        ? value.trim().toLowerCase().replace(/\s+/g, "_").slice(0, 120)
        : "";
}
function canonicalArtistName(value) {
    const normalized = typeof value === "string"
        ? value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, "_")
        : "";
    return curated_artists_1.ARTIST_TAG_ALIASES[normalized] ?? normalized;
}
async function searchArtistTags(rawQuery, rawLimit) {
    const query = safeArtistQuery(rawQuery);
    const limit = Math.max(1, Math.min(100, Number(rawLimit) || 40));
    return fetchArtistTagsPage(query, limit, 1);
}
async function fetchArtistTagsPage(query, limit, page) {
    const response = await axios_1.default.get(DANBOORU_TAGS_URL, {
        timeout: 30_000,
        headers: {
            Accept: "application/json",
            "User-Agent": "NovelAI-Image-Desktop/Artist-Lab",
        },
        params: {
            limit,
            page,
            "search[category]": 1,
            "search[order]": "count",
            "search[is_deprecated]": "no",
            ...(query ? { "search[name_matches]": `*${query}*` } : {}),
        },
        ...(0, proxy_1.proxyConfig)("resources"),
    });
    if (!Array.isArray(response.data))
        throw new ArtistPoolError("invalid-response");
    return response.data
        .map((item) => {
        const id = Number(item?.id);
        const name = typeof item?.name === "string" ? item.name.trim() : "";
        if (!Number.isSafeInteger(id) || !name || Number(item?.category) !== 1)
            return null;
        return {
            id,
            name,
            postCount: Math.max(0, Number(item?.post_count) || 0),
            deprecated: Boolean(item?.is_deprecated),
        };
    })
        .filter((item) => Boolean(item) && !item.deprecated);
}
function normalizeRankedArtists(items) {
    const result = [];
    const seenIds = new Set();
    const seenNames = new Set();
    for (const item of items) {
        if (!item || !Number.isSafeInteger(item.id) || item.id <= 0 || item.deprecated)
            continue;
        const name = canonicalArtistName(item.name);
        if (!name || seenIds.has(item.id) || seenNames.has(name))
            continue;
        seenIds.add(item.id);
        seenNames.add(name);
        result.push({ ...item, name, postCount: Number.isFinite(Number(item.postCount)) ? Math.max(0, Number(item.postCount)) : 0 });
    }
    return result;
}
async function loadPopularArtistTags(rawLimit, rawForce) {
    const result = await requestPopularArtistPool(rawLimit, rawForce === true, false);
    if (result.issue && result.items.length === 0)
        throw new ArtistPoolError(result.issue);
    return result.items;
}
class ArtistPoolError extends Error {
    issue;
    constructor(issue) {
        super(issue);
        this.issue = issue;
    }
}
const artistPoolRequests = new Map();
// Random artist draws always use a fresh Danbooru response: no static additions
// and no disk-cache substitution, including when the request fails.
function loadPopularArtistPool(rawLimit) {
    return requestPopularArtistPool(rawLimit, true, true);
}
function requestPopularArtistPool(rawLimit, force, liveOnly) {
    const limit = Math.max(20, Math.min(5000, Math.floor(Number(rawLimit) || 300)));
    const key = JSON.stringify([popularArtistCacheFile(), limit, force, liveOnly]);
    const pending = artistPoolRequests.get(key);
    if (pending)
        return pending;
    const request = readPopularArtistPool(limit, force, liveOnly).finally(() => { artistPoolRequests.delete(key); });
    artistPoolRequests.set(key, request);
    return request;
}
async function readPopularArtistPool(limit, force, liveOnly) {
    let cachedItems = [];
    let savedAt = null;
    const snapshot = (items, source, issue = null) => {
        const ranked = normalizeRankedArtists(items).slice(0, limit);
        return { items: ranked, source, issue,
            requested: limit, rankedCount: ranked.length, savedAt: source === "empty" ? null : savedAt };
    };
    if (!liveOnly)
        try {
            const cached = JSON.parse(fs_1.default.readFileSync(popularArtistCacheFile(), "utf8"));
            if (Array.isArray(cached.items))
                cachedItems = normalizeRankedArtists(cached.items);
            savedAt = Number.isFinite(cached.savedAt) ? Number(cached.savedAt) : null;
            if (!force) {
                if (Number.isFinite(cached.savedAt) &&
                    Date.now() >= Number(cached.savedAt) && Date.now() - Number(cached.savedAt) < POPULAR_ARTIST_CACHE_MAX_AGE &&
                    cachedItems.length >= limit) {
                    return snapshot(cachedItems, "cache");
                }
            }
        }
        catch {
            // Missing or unreadable cache falls through to the live ranking.
        }
    // Rebuild from page one with a FIXED page size: resuming a partially cached
    // page or changing the last page's limit changes offsets and skips artists.
    const output = [];
    const seen = new Set();
    try {
        const pageSize = Math.min(DANBOORU_TAG_PAGE_SIZE, limit);
        for (let page = 1; page <= Math.ceil(limit / pageSize); page += 1) {
            const batch = await fetchArtistTagsPage("", pageSize, page);
            if (batch.length === 0)
                throw new ArtistPoolError("empty-response");
            const previousSize = output.length;
            for (const artist of normalizeRankedArtists(batch)) {
                if (!seen.has(artist.id)) {
                    seen.add(artist.id);
                    output.push(artist);
                }
            }
            if (output.length === previousSize)
                throw new ArtistPoolError(previousSize ? "repeated-page" : "invalid-response");
            if (batch.length < pageSize)
                break;
        }
    }
    catch (error) {
        const detail = error;
        const issue = error instanceof ArtistPoolError ? error.issue
            : ["ETIMEDOUT", "ECONNABORTED"].includes(detail?.code ?? "") ? "timeout" : "network";
        // Preserve the cache file on failure, but NEVER use it (or a partial
        // response) as a substitute for the live-only random candidate pool.
        const available = liveOnly ? [] : cachedItems.length ? cachedItems : output;
        const source = liveOnly || !available.length ? "empty" : cachedItems.length ? "cache" : "network";
        const result = snapshot(available, source, issue);
        if (Number.isInteger(detail?.response?.status))
            result.httpStatus = detail.response.status;
        return result;
    }
    output.splice(0, output.length, ...normalizeRankedArtists(output));
    output.sort((left, right) => right.postCount - left.postCount || left.name.localeCompare(right.name));
    // A truncated response is usable, but must not erase a larger saved pool.
    if (output.length < Math.min(limit, cachedItems.length))
        return snapshot(cachedItems, "cache", "empty-response");
    savedAt = Date.now();
    const cacheFile = popularArtistCacheFile();
    const temporaryFile = `${cacheFile}.${crypto_1.default.randomUUID()}.tmp`;
    try {
        // A concurrent larger load or a smaller requested limit must not shrink a
        // good cache. Atomic replacement also avoids a half-written JSON on exit.
        let existingSize = cachedItems.length;
        try {
            existingSize = Math.max(existingSize, normalizeRankedArtists(JSON.parse(fs_1.default.readFileSync(cacheFile, "utf8")).items ?? []).length);
        }
        catch { /* unreadable cache */ }
        if (output.length >= existingSize) {
            fs_1.default.writeFileSync(temporaryFile, JSON.stringify({ savedAt, items: output }), "utf8");
            fs_1.default.renameSync(temporaryFile, cacheFile);
        }
    }
    catch {
        // The ranking is still usable for this session if persistence fails.
    }
    finally {
        try {
            fs_1.default.unlinkSync(temporaryFile);
        }
        catch { /* only our temporary file */ }
    }
    return snapshot(output, "network");
}
function readArtistRankingCountCache() {
    try {
        const parsed = JSON.parse(fs_1.default.readFileSync(artistRankingCountCacheFile(), "utf8"));
        return parsed && typeof parsed === "object" ? parsed : {};
    }
    catch {
        return {};
    }
}
function writeArtistRankingCountCache(cache) {
    try {
        const compact = Object.fromEntries(Object.entries(cache)
            .sort((left, right) => right[1].savedAt - left[1].savedAt)
            .slice(0, 100));
        fs_1.default.writeFileSync(artistRankingCountCacheFile(), JSON.stringify(compact), "utf8");
    }
    catch {
        // A read-only profile still gets a working live ranking for this session.
    }
}
async function countActiveArtistTags(query, force) {
    const key = query || "__all__";
    const cache = readArtistRankingCountCache();
    const cached = cache[key];
    if (!force && cached && Date.now() - cached.savedAt < POPULAR_ARTIST_CACHE_MAX_AGE) {
        return cached;
    }
    // Danbooru doesn't expose a tag-count endpoint. Its numbered API permits up
    // to 1,000 pages, so use the maximum 1,000 rows per page and binary-search
    // the final non-empty page. This covers up to one million active artist tags
    // without downloading the complete collection into renderer memory.
    let low = 1;
    let high = DANBOORU_MAX_NUMBERED_PAGE;
    let lastPage = 0;
    let lastItems = [];
    while (low <= high) {
        const page = Math.floor((low + high) / 2);
        const items = await fetchArtistTagsPage(query, DANBOORU_TAG_PAGE_SIZE, page);
        if (items.length > 0) {
            lastPage = page;
            lastItems = items;
            low = page + 1;
        }
        else {
            high = page - 1;
        }
    }
    if (lastPage > 0 && lastItems.length === DANBOORU_TAG_PAGE_SIZE) {
        lastItems = await fetchArtistTagsPage(query, DANBOORU_TAG_PAGE_SIZE, lastPage);
    }
    const result = {
        total: lastPage === 0 ? 0 : (lastPage - 1) * DANBOORU_TAG_PAGE_SIZE + lastItems.length,
        savedAt: Date.now(),
    };
    cache[key] = result;
    writeArtistRankingCountCache(cache);
    return result;
}
/** A server-paged ranking over every active Danbooru artist tag. */
async function loadPopularArtistRanking(rawPage, rawPageSize, rawQuery, rawForce) {
    const requestedPage = Math.max(1, Math.floor(Number(rawPage) || 1));
    const pageSize = Math.max(1, Math.min(100, Math.floor(Number(rawPageSize) || 12)));
    const query = safeArtistQuery(rawQuery);
    const count = await countActiveArtistTags(query, rawForce === true);
    const pageCount = Math.max(1, Math.ceil(count.total / pageSize));
    const page = Math.min(requestedPage, pageCount);
    const offset = (page - 1) * pageSize;
    const apiPage = Math.floor(offset / DANBOORU_TAG_PAGE_SIZE) + 1;
    const offsetInApiPage = offset % DANBOORU_TAG_PAGE_SIZE;
    const first = await fetchArtistTagsPage(query, DANBOORU_TAG_PAGE_SIZE, apiPage);
    let window = first;
    if (offsetInApiPage + pageSize > first.length && apiPage < DANBOORU_MAX_NUMBERED_PAGE) {
        window = [...first, ...await fetchArtistTagsPage(query, DANBOORU_TAG_PAGE_SIZE, apiPage + 1)];
    }
    const items = window.slice(offsetInApiPage, offsetInApiPage + pageSize);
    return {
        items,
        savedAt: count.savedAt,
        page,
        pageSize,
        total: count.total,
        hasMore: offset + items.length < count.total,
        query,
    };
}
function absoluteDanbooruMediaUrl(value) {
    if (typeof value !== "string")
        return "";
    const trimmed = value.trim();
    if (!trimmed)
        return "";
    if (trimmed.startsWith("//"))
        return `https:${trimmed}`;
    if (trimmed.startsWith("/"))
        return `https://danbooru.donmai.us${trimmed}`;
    if (/^http:\/\//i.test(trimmed))
        return trimmed.replace(/^http:\/\//i, "https://");
    return /^https:\/\//i.test(trimmed) ? trimmed : "";
}
const danbooruImageHeaders = {
    Accept: "image/*",
    Referer: "https://danbooru.donmai.us/",
    "User-Agent": "NovelAI-Image-Desktop/Artist-Preview",
};
const pendingStylePreviews = new Map();
function safeStylePreviewTag(value) {
    if (typeof value !== "string")
        return "";
    const tag = value.normalize("NFKC").trim().toLocaleLowerCase().replace(/\s+/g, "_");
    // Reject Danbooru metatags (rating:, order:, -tag, etc.). The picker only
    // sends canonical tag names, and the renderer never gets to change the safe
    // rating/order constraints appended below.
    return /^[a-z0-9][a-z0-9_()!'.+\-]{0,159}$/.test(tag) ? tag : "";
}
function stylePreviewFiles(tag, sourceUrl) {
    const key = crypto_1.default.createHash("sha1").update(tag).digest("hex").slice(0, 20);
    const manifestFile = path_1.default.join(stylePreviewCacheDir(), `${key}.json`);
    if (!sourceUrl)
        return { manifestFile, imageFile: "" };
    const extension = (() => {
        try {
            const ext = path_1.default.extname(new URL(sourceUrl).pathname).toLocaleLowerCase();
            return [".png", ".jpg", ".jpeg", ".webp"].includes(ext) ? ext : ".jpg";
        }
        catch {
            return ".jpg";
        }
    })();
    return { manifestFile, imageFile: path_1.default.join(stylePreviewCacheDir(), `${key}${extension}`) };
}
async function loadArtistStylePreview(tag) {
    const { manifestFile } = stylePreviewFiles(tag);
    try {
        const manifest = JSON.parse(fs_1.default.readFileSync(manifestFile, "utf8"));
        if (manifest.tag === tag && path_1.default.isAbsolute(manifest.filePath) && fs_1.default.existsSync(manifest.filePath)) {
            return {
                tag,
                imageUrl: (0, local_media_protocol_1.toLocalMediaUrl)(manifest.filePath),
                sourceUrl: manifest.sourceUrl,
                postUrl: manifest.postUrl,
                width: manifest.width,
                height: manifest.height,
            };
        }
    }
    catch {
        // Missing or stale cache: resolve one safe-rated representative below.
    }
    const posts = [];
    const seenPosts = new Set();
    const baseTag = tag.replace(/_\(style\)$/i, "");
    const queries = [
        `${tag} rating:g order:score`,
        `${tag} rating:s order:score`,
        `${tag} order:score`,
        tag,
    ];
    if (baseTag && baseTag !== tag)
        queries.push(`${baseTag} rating:g order:score`, `${baseTag} order:score`, baseTag);
    for (const tags of queries) {
        try {
            const response = await axios_1.default.get(DANBOORU_POSTS_URL, {
                timeout: 30_000,
                headers: { Accept: "application/json", "User-Agent": "NovelAI-Image-Desktop/Style-Preview" },
                params: { limit: 40, tags },
                ...(0, proxy_1.proxyConfig)("resources"),
            });
            for (const candidate of Array.isArray(response.data) ? response.data : []) {
                const id = Number(candidate?.id);
                if (!Number.isFinite(id) || seenPosts.has(id))
                    continue;
                seenPosts.add(id);
                posts.push(candidate);
            }
            if (posts.length > 0)
                break;
        }
        catch {
            // Try the next, less restrictive form. Some Danbooru deployments reject
            // ranking metatags for anonymous requests even though plain tag lookup works.
        }
    }
    const ratingPriority = { g: 0, s: 1, q: 2, e: 3 };
    posts.sort((left, right) => (ratingPriority[String(left.rating)] ?? 4) - (ratingPriority[String(right.rating)] ?? 4));
    fs_1.default.mkdirSync(stylePreviewCacheDir(), { recursive: true });
    for (const post of posts.slice(0, 16)) {
        const urls = [post.preview_file_url, post.large_file_url, post.file_url]
            .map(absoluteDanbooruMediaUrl)
            .filter(Boolean);
        for (const sourceUrl of [...new Set(urls)]) {
            try {
                const { imageFile } = stylePreviewFiles(tag, sourceUrl);
                if (!fs_1.default.existsSync(imageFile)) {
                    const image = await axios_1.default.get(sourceUrl, {
                        responseType: "arraybuffer",
                        timeout: 45_000,
                        maxContentLength: 12 * 1024 * 1024,
                        headers: danbooruImageHeaders,
                        ...(0, proxy_1.proxyConfig)("resources"),
                    });
                    const bytes = Buffer.from(image.data);
                    if (bytes.length < 128 || bytes.length > 12 * 1024 * 1024)
                        continue;
                    fs_1.default.writeFileSync(imageFile, bytes);
                }
                const result = {
                    tag,
                    imageUrl: (0, local_media_protocol_1.toLocalMediaUrl)(imageFile),
                    sourceUrl,
                    postUrl: Number.isFinite(Number(post.id)) ? `https://danbooru.donmai.us/posts/${Number(post.id)}` : "https://danbooru.donmai.us/",
                    width: Math.max(0, Number(post.image_width) || 0),
                    height: Math.max(0, Number(post.image_height) || 0),
                };
                const manifest = { ...result, imageUrl: "", filePath: imageFile, savedAt: Date.now() };
                fs_1.default.writeFileSync(manifestFile, JSON.stringify(manifest), "utf8");
                return result;
            }
            catch {
                // A removed CDN object should not make the entire style unavailable;
                // continue through the other post/URL candidates.
            }
        }
    }
    return null;
}
/** Fetch one Danbooru example lazily, preferring general/sensitive ratings. */
async function artistStylePreview(rawTag) {
    const tag = safeStylePreviewTag(rawTag);
    if (!tag)
        return null;
    const pending = pendingStylePreviews.get(tag);
    if (pending)
        return pending;
    const request = loadArtistStylePreview(tag).finally(() => pendingStylePreviews.delete(tag));
    pendingStylePreviews.set(tag, request);
    return request;
}
const ARTIST_PREVIEW_POST_TTL_MS = 10 * 60 * 1000;
const artistPreviewPostCache = new Map();
const pendingArtistPreviewPosts = new Map();
async function loadArtistPreviewPosts(tag) {
    const cached = artistPreviewPostCache.get(tag);
    if (cached && cached.expiresAt > Date.now())
        return cached.posts;
    const pending = pendingArtistPreviewPosts.get(tag);
    if (pending)
        return pending;
    const request = (async () => {
        const response = await axios_1.default.get(DANBOORU_POSTS_URL, {
            timeout: 30_000,
            headers: { Accept: "application/json", "User-Agent": "NovelAI-Image-Desktop/Artist-Gallery" },
            params: { limit: 200, tags: `${tag} order:score` },
            ...(0, proxy_1.proxyConfig)("resources"),
        });
        const seen = new Set();
        const posts = (Array.isArray(response.data) ? response.data : [])
            .filter((post) => {
            const id = Number(post?.id);
            const rating = String(post?.rating ?? "");
            if (!Number.isFinite(id) || seen.has(id) || !["g", "s"].includes(rating))
                return false;
            seen.add(id);
            return true;
        });
        artistPreviewPostCache.set(tag, { expiresAt: Date.now() + ARTIST_PREVIEW_POST_TTL_MS, posts });
        return posts;
    })().finally(() => pendingArtistPreviewPosts.delete(tag));
    pendingArtistPreviewPosts.set(tag, request);
    return request;
}
function pagedStylePreviewFile(tag, postId, sourceUrl) {
    const tagKey = crypto_1.default.createHash("sha1").update(tag).digest("hex").slice(0, 16);
    const mediaKey = crypto_1.default.createHash("sha1").update(`${postId}:${sourceUrl}`).digest("hex").slice(0, 12);
    const extension = (() => {
        try {
            const ext = path_1.default.extname(new URL(sourceUrl).pathname).toLocaleLowerCase();
            return [".png", ".jpg", ".jpeg", ".webp"].includes(ext) ? ext : ".jpg";
        }
        catch {
            return ".jpg";
        }
    })();
    return path_1.default.join(stylePreviewCacheDir(), `${tagKey}-${mediaKey}${extension}`);
}
/** Return twelve safe-rated representative works at a time for the ranking gallery. */
async function mapLimit(items, limit, task) {
    const output = new Array(items.length);
    let cursor = 0;
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
        while (cursor < items.length) {
            const index = cursor++;
            output[index] = await task(items[index]);
        }
    }));
    return output;
}
async function artistStylePreviewPage(rawTag, rawPage, rawPageSize) {
    const tag = safeStylePreviewTag(rawTag);
    const page = Math.max(1, Math.floor(Number(rawPage) || 1));
    const pageSize = Math.max(1, Math.min(24, Math.floor(Number(rawPageSize) || 12)));
    if (!tag)
        return { tag: "", page, pageSize, total: 0, hasMore: false, items: [] };
    const posts = await loadArtistPreviewPosts(tag);
    const offset = (page - 1) * pageSize;
    const selected = posts.slice(offset, offset + pageSize);
    fs_1.default.mkdirSync(stylePreviewCacheDir(), { recursive: true });
    const items = (await mapLimit(selected, 4, async (post) => {
        const postId = Number(post.id);
        const sourceUrl = [post.preview_file_url, post.large_file_url, post.file_url]
            .map(absoluteDanbooruMediaUrl)
            .find(Boolean);
        if (!sourceUrl || !Number.isFinite(postId))
            return null;
        try {
            const imageFile = pagedStylePreviewFile(tag, postId, sourceUrl);
            if (!fs_1.default.existsSync(imageFile)) {
                const image = await axios_1.default.get(sourceUrl, {
                    responseType: "arraybuffer",
                    timeout: 45_000,
                    maxContentLength: 12 * 1024 * 1024,
                    headers: danbooruImageHeaders,
                    ...(0, proxy_1.proxyConfig)("resources"),
                });
                const bytes = Buffer.from(image.data);
                if (bytes.length < 128 || bytes.length > 12 * 1024 * 1024)
                    return null;
                fs_1.default.writeFileSync(imageFile, bytes);
            }
            return {
                tag,
                imageUrl: (0, local_media_protocol_1.toLocalMediaUrl)(imageFile),
                sourceUrl,
                postUrl: `https://danbooru.donmai.us/posts/${postId}`,
                width: Math.max(0, Number(post.image_width) || 0),
                height: Math.max(0, Number(post.image_height) || 0),
            };
        }
        catch {
            return null;
        }
    })).filter((item) => Boolean(item));
    return {
        tag,
        page,
        pageSize,
        total: posts.length,
        hasMore: offset + pageSize < posts.length,
        items,
    };
}
//# sourceMappingURL=artist-lab.js.map