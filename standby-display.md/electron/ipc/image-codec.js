"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_IMAGE_PIXELS = exports.MAX_IMAGE_BYTES = void 0;
exports.isWebp = isWebp;
exports.processableImage = processableImage;
exports.validateImage = validateImage;
const sharp_1 = __importDefault(require("sharp"));
exports.MAX_IMAGE_BYTES = 32 * 1024 * 1024;
exports.MAX_IMAGE_PIXELS = 64 * 1024 * 1024;
function isWebp(bytes) {
    return bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
}
/** Electron nativeImage does not decode WebP on every platform. Keep source files
 * untouched; use the first composited frame as the static processing input. */
async function processableImage(bytes) {
    if (!isWebp(bytes))
        return bytes;
    if (bytes.length > exports.MAX_IMAGE_BYTES)
        throw new Error("Image exceeds 32 MB");
    return (0, sharp_1.default)(bytes, { limitInputPixels: exports.MAX_IMAGE_PIXELS, pages: 1 }).rotate().png().toBuffer();
}
async function validateImage(bytes) {
    if (!bytes.length || bytes.length > exports.MAX_IMAGE_BYTES)
        throw new Error("Image is empty or exceeds 32 MB");
    const meta = await (0, sharp_1.default)(bytes, { limitInputPixels: exports.MAX_IMAGE_PIXELS, pages: 1 }).metadata();
    if (!meta.width || !meta.height || !["png", "jpeg", "webp", "gif", "avif", "tiff"].includes(meta.format ?? ""))
        throw new Error("Unsupported image data");
    // Decoding, not just the filename/header, validates the clipboard payload.
    await (0, sharp_1.default)(bytes, { limitInputPixels: exports.MAX_IMAGE_PIXELS, pages: 1 }).resize({ width: 1, height: 1 }).raw().toBuffer();
    return { width: meta.width, height: meta.pageHeight ?? meta.height, extension: meta.format === "jpeg" ? "jpg" : meta.format };
}
//# sourceMappingURL=image-codec.js.map