"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.pruneAitagCache = pruneAitagCache;
exports.cacheAitagImage = cacheAitagImage;
exports.cacheOnlineGalleryImage = cacheOnlineGalleryImage;
exports.aitagCacheStats = aitagCacheStats;
exports.clearAitagCache = clearAitagCache;
const gallery_download_1 = require("../../src/features/online-gallery/gallery-download");
const electron_1 = require("electron");
const axios_1 = __importDefault(require("axios"));
const crypto_1 = require("crypto");
const fs_1 = require("fs");
const path_1 = __importDefault(require("path"));
const proxy_1 = require("./proxy");
const local_media_protocol_1 = require("./local-media-protocol");
const MAX_IMAGE_BYTES = 64 * 1024 * 1024;
const AUTOMATIC_PRUNE_INTERVAL_MS = 30 * 60_000;
let lastAutomaticPruneAt = 0;
let automaticPruneInFlight = null;
const imageRequests = new Map();
function isSupportedImageBuffer(bytes) {
    return (0, gallery_download_1.galleryImageExtension)(bytes) !== null || (bytes.length >= 12
        && bytes.subarray(4, 8).toString("ascii") === "ftyp"
        && /^(?:mif1|msf1|heic|heix)$/i.test(bytes.subarray(8, 12).toString("ascii")));
}
async function isUsableCachedImage(file) {
    try {
        const info = await fs_1.promises.stat(file);
        if (!info.isFile() || info.size < 12 || info.size > MAX_IMAGE_BYTES)
            return false;
        const handle = await fs_1.promises.open(file, "r");
        try {
            const header = Buffer.alloc(Math.min(32, info.size));
            await handle.read(header, 0, header.length, 0);
            return isSupportedImageBuffer(header);
        }
        finally {
            await handle.close();
        }
    }
    catch {
        return false;
    }
}
function cacheDir() {
    return path_1.default.join(electron_1.app.getPath("userData"), "aitag-image-cache");
}
function safeImageUrl(raw) {
    if (typeof raw !== "string")
        throw new Error("Invalid AITag image URL");
    const url = new URL(raw);
    if (url.protocol !== "https:")
        throw new Error("Only HTTPS AITag images can be cached");
    return url;
}
function cacheName(url) {
    const ext = path_1.default.extname(url.pathname).toLowerCase();
    const safeExt = /^\.(?:png|jpe?g|webp|gif|avif)$/.test(ext) ? ext : ".webp";
    return `${(0, crypto_1.createHash)("sha256").update(url.toString()).digest("hex")}${safeExt}`;
}
function retentionDays(raw) {
    const value = Number(raw);
    return Number.isFinite(value) ? Math.max(0, Math.min(3650, Math.trunc(value))) : 30;
}
async function pruneAitagCacheFiles(rawDays) {
    const days = retentionDays(rawDays);
    if (days === 0)
        return;
    const threshold = Date.now() - days * 86_400_000;
    try {
        const entries = await fs_1.promises.readdir(cacheDir(), { withFileTypes: true });
        await Promise.all(entries.filter((entry) => entry.isFile()).map(async (entry) => {
            const file = path_1.default.join(cacheDir(), entry.name);
            const info = await fs_1.promises.stat(file);
            if (info.mtimeMs < threshold)
                await fs_1.promises.rm(file, { force: true });
        }));
    }
    catch { /* Empty cache. */ }
}
async function ensureAutomaticPrune(rawDays) {
    if (Date.now() - lastAutomaticPruneAt < AUTOMATIC_PRUNE_INTERVAL_MS)
        return;
    if (!automaticPruneInFlight) {
        automaticPruneInFlight = pruneAitagCacheFiles(rawDays).finally(() => {
            lastAutomaticPruneAt = Date.now();
            automaticPruneInFlight = null;
        });
    }
    await automaticPruneInFlight;
}
async function pruneAitagCache(rawDays) {
    await pruneAitagCacheFiles(rawDays);
    lastAutomaticPruneAt = Date.now();
    return aitagCacheStats();
}
function safeGallerySource(value) {
    return value === "danbooru" || value === "safebooru" || value === "gelbooru" || value === "quicktag"
        ? value
        : "aitag";
}
async function cacheGalleryImage(rawSource, rawUrl, rawDays, rawForce) {
    await ensureAutomaticPrune(rawDays);
    const url = safeImageUrl(rawUrl);
    const source = safeGallerySource(rawSource);
    const dir = cacheDir();
    const target = path_1.default.join(dir, cacheName(url));
    const force = rawForce === true;
    if (!force && await isUsableCachedImage(target)) {
        const now = new Date();
        await fs_1.promises.utimes(target, now, now);
        return (0, local_media_protocol_1.toLocalMediaUrl)(target);
    }
    // Older builds accepted any non-empty response as an image. Remove a stale
    // HTML/error body or an explicitly forced retry before downloading again.
    if (force || await fs_1.promises.stat(target).then(() => true, () => false)) {
        await fs_1.promises.rm(target, { force: true });
    }
    const existingRequest = imageRequests.get(target);
    if (existingRequest)
        return existingRequest;
    const request = (async () => {
        await fs_1.promises.mkdir(dir, { recursive: true });
        const response = await axios_1.default.get(url.toString(), {
            responseType: "arraybuffer",
            timeout: 30_000,
            maxContentLength: MAX_IMAGE_BYTES,
            maxBodyLength: MAX_IMAGE_BYTES,
            // Third-party galleries commonly reject renderer hotlinks. Fetch in the
            // main process with the matching source context and expose only a
            // validated cached file through the allow-listed local media protocol.
            headers: (0, gallery_download_1.galleryImageHeaders)(source),
            ...(0, proxy_1.proxyConfig)("resources"),
        });
        const bytes = Buffer.from(response.data);
        const contentType = String(response.headers?.["content-type"] ?? "").toLowerCase();
        if (!bytes.length
            || bytes.length > MAX_IMAGE_BYTES
            || (contentType && !contentType.startsWith("image/"))
            || !isSupportedImageBuffer(bytes)) {
            throw new Error("Invalid AITag image response");
        }
        const temporary = `${target}.${process.pid}.${Date.now()}.tmp`;
        await fs_1.promises.writeFile(temporary, bytes);
        try {
            await fs_1.promises.rename(temporary, target);
        }
        catch {
            await fs_1.promises.rm(temporary, { force: true });
        }
        return (0, local_media_protocol_1.toLocalMediaUrl)(target);
    })();
    imageRequests.set(target, request);
    try {
        return await request;
    }
    finally {
        imageRequests.delete(target);
    }
}
function cacheAitagImage(rawUrl, rawDays, rawForce) {
    return cacheGalleryImage("aitag", rawUrl, rawDays, rawForce);
}
function cacheOnlineGalleryImage(rawSource, rawUrl, rawDays, rawForce) {
    return cacheGalleryImage(rawSource, rawUrl, rawDays, rawForce);
}
async function aitagCacheStats() {
    try {
        const entries = await fs_1.promises.readdir(cacheDir(), { withFileTypes: true });
        let bytes = 0;
        let files = 0;
        for (const entry of entries) {
            if (!entry.isFile())
                continue;
            const info = await fs_1.promises.stat(path_1.default.join(cacheDir(), entry.name));
            bytes += info.size;
            files += 1;
        }
        return { bytes, files };
    }
    catch {
        return { bytes: 0, files: 0 };
    }
}
async function clearAitagCache() {
    await fs_1.promises.rm(cacheDir(), { recursive: true, force: true });
    lastAutomaticPruneAt = 0;
    return { bytes: 0, files: 0 };
}
//# sourceMappingURL=aitag-cache.js.map