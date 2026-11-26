"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.collectArtistCatalog = collectArtistCatalog;
const artist_catalog_codec_1 = require("./artist-catalog-codec");
/** Full cursor scan; only a terminal empty page permits a new fixed snapshot. */
async function collectArtistCatalog(read, check, progress, now = () => Date.now()) {
    const rows = [], ids = new Set();
    let cursor = null, pages = 0;
    for (;;) {
        check();
        const batch = await read(cursor === null ? 1 : `b${cursor}`);
        check();
        if (!Array.isArray(batch) || batch.length > 1000)
            throw new Error("Invalid catalog response");
        if (!batch.length) {
            if (!rows.length)
                throw new Error("Empty catalog response");
            break;
        }
        let next = cursor ?? Number.MAX_SAFE_INTEGER;
        for (const raw of batch) {
            const row = raw;
            if (!row || !Number.isSafeInteger(row.id) || Number(row.id) <= 0 || typeof row.name !== "string" || !row.name.trim() || row.category !== 1 || row.is_deprecated !== false || !Number.isSafeInteger(row.post_count) || Number(row.post_count) < 0)
                throw new Error("Invalid catalog artist");
            const id = Number(row.id);
            if (ids.has(id) || (cursor !== null && id >= cursor))
                throw new Error("Repeated catalog page");
            ids.add(id);
            next = Math.min(next, id);
            rows.push({ id, name: row.name.trim(), postCount: Number(row.post_count), deprecated: false });
        }
        cursor = next;
        pages++;
        progress(rows.length, pages);
    }
    check();
    const packed = (0, artist_catalog_codec_1.encodeArtistCatalog)(rows, now()), catalog = (0, artist_catalog_codec_1.decodeArtistCatalog)(packed);
    return { packed, catalog, pages, rawCount: rows.length };
}
//# sourceMappingURL=artist-catalog-update.js.map