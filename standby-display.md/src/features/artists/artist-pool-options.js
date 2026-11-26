"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_ARTIST_POOL_COUNT = exports.DEFAULT_ARTIST_POOL_COUNT = void 0;
exports.normalizeArtistPoolCount = normalizeArtistPoolCount;
exports.DEFAULT_ARTIST_POOL_COUNT = 1000;
exports.MAX_ARTIST_POOL_COUNT = 1_000_000;
function normalizeArtistPoolCount(value) {
    const n = typeof value === "number" || (typeof value === "string" && value.trim()) ? Number(value) : NaN;
    return Number.isFinite(n) ? Math.max(1, Math.min(exports.MAX_ARTIST_POOL_COUNT, Math.floor(n))) : exports.DEFAULT_ARTIST_POOL_COUNT;
}
//# sourceMappingURL=artist-pool-options.js.map