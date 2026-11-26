"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_worker_threads_1 = require("node:worker_threads");
const node_fs_1 = require("node:fs");
const node_path_1 = __importDefault(require("node:path"));
const artist_catalog_codec_1 = require("./artist-catalog-codec");
const artist_catalog_update_1 = require("./artist-catalog-update");
const port = node_worker_threads_1.parentPort;
const config = node_worker_threads_1.workerData;
let catalog = null, source = "bundled", loading = null;
let updateId = null, sequence = 0;
const cancelled = new Set();
const reads = new Map();
async function load() {
    if (catalog)
        return;
    if (loading)
        return loading;
    loading = (async () => {
        try {
            catalog = (0, artist_catalog_codec_1.decodeArtistCatalog)(await node_fs_1.promises.readFile(config.current));
            source = "downloaded";
        }
        catch {
            catalog = (0, artist_catalog_codec_1.decodeArtistCatalog)(await node_fs_1.promises.readFile(config.bundled));
            source = "bundled";
        }
    })().finally(() => { loading = null; });
    return loading;
}
function check(id) { if (cancelled.has(id))
    throw new Error("Catalog update cancelled"); }
function read(id, page) {
    check(id);
    const request = ++sequence;
    return new Promise((resolve, reject) => { reads.set(request, { resolve, reject }); port.postMessage({ type: "fetch", id, request, page }); });
}
port.on("message", async (message) => {
    if (message.type === "page") {
        const request = reads.get(message.request);
        if (!request)
            return;
        reads.delete(message.request);
        if (message.error)
            request.reject(new Error(message.error));
        else
            request.resolve(message.rows);
        return;
    }
    if (message.type === "cancel") {
        if (updateId === message.id) {
            cancelled.add(message.id);
            for (const request of reads.values())
                request.reject(new Error("Catalog update cancelled"));
            reads.clear();
        }
        return;
    }
    const id = String(message.id);
    try {
        if (message.type === "select") {
            await load();
            const current = catalog;
            const count = Math.max(1, Math.min(1_000_000, Math.floor(Number(message.count) || 1000)));
            const mode = message.mode === "ranked" ? "ranked" : "random", seed = Number(message.seed) >>> 0;
            const indices = mode === "random" ? (0, artist_catalog_codec_1.sampleArtistIndices)(current.total, count, seed) : Array.from({ length: Math.min(count, current.total) }, (_, i) => i);
            port.postMessage({ type: "result", id, result: { items: indices.map(i => current.row(i)), source: "cache", requested: count, rankedCount: indices.length,
                    complete: true, issue: null, savedAt: current.savedAt, mode, seed, catalog: { total: current.total, savedAt: current.savedAt, source } } });
        }
        else if (message.type === "update") {
            if (updateId)
                throw new Error("Catalog update already running");
            updateId = id;
            const temporary = config.current + ".pending";
            try {
                await load();
                const result = await (0, artist_catalog_update_1.collectArtistCatalog)(page => read(id, page), () => check(id), (loaded, pages) => port.postMessage({ type: "progress", id, loaded, pages }));
                check(id);
                await node_fs_1.promises.mkdir(node_path_1.default.dirname(config.current), { recursive: true });
                await node_fs_1.promises.writeFile(temporary, result.packed);
                check(id);
                await node_fs_1.promises.rename(temporary, config.current);
                catalog = result.catalog;
                source = "downloaded";
                port.postMessage({ type: "result", id, result: { total: catalog.total, savedAt: catalog.savedAt, source, pages: result.pages } });
            }
            finally {
                await node_fs_1.promises.unlink(temporary).catch(() => { });
                updateId = null;
                cancelled.delete(id);
            }
        }
        else
            throw new Error("Unknown catalog operation");
    }
    catch (error) {
        port.postMessage({ type: "result", id, error: error instanceof Error ? error.message : "Catalog operation failed" });
    }
});
//# sourceMappingURL=artist-catalog-worker.js.map