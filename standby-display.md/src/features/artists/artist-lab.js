"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createArtistLabRandom = createArtistLabRandom;
/** Deterministic candidate planning keeps the preview queue identical to the generated round. */
function createArtistLabRandom(seed) {
    let state = (Math.floor(seed) >>> 0) || 0x6d2b79f5;
    return () => {
        state += 0x6d2b79f5;
        let value = state;
        value = Math.imul(value ^ (value >>> 15), value | 1);
        value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
}
//# sourceMappingURL=artist-lab.js.map