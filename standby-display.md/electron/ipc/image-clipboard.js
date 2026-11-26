"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.copyImageToClipboard = copyImageToClipboard;
exports.copyLocalMediaToClipboard = copyLocalMediaToClipboard;
exports.readClipboardImageFiles = readClipboardImageFiles;
exports.savePastedImageFiles = savePastedImageFiles;
const electron_1 = require("electron");
const sharp_1 = __importDefault(require("sharp"));
const promises_1 = __importDefault(require("node:fs/promises"));
const node_path_1 = __importDefault(require("node:path"));
const node_crypto_1 = require("node:crypto");
const image_codec_1 = require("./image-codec");
const local_media_protocol_1 = require("./local-media-protocol");
const windows_png_clipboard_1 = require("./windows-png-clipboard");
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const pngClipboardFormat = process.platform === "win32" ? "PNG" : process.platform === "darwin" ? "public.png" : "image/png";
const isPng = (bytes) => bytes.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE);
/** Preserve original PNG metadata alongside pixels for ordinary image paste. */
async function copyImageToClipboard(filePath) {
    if (typeof filePath !== "string" || !node_path_1.default.isAbsolute(filePath)
        || !/\.(png|jpe?g|webp|gif|avif|tiff?|bmp)$/i.test(filePath))
        throw new Error("请选择本地图片。");
    const stat = await promises_1.default.stat(filePath);
    if (!stat.isFile() || stat.size > image_codec_1.MAX_IMAGE_BYTES)
        throw new Error("图片不存在或超过 32 MB。");
    const bytes = await promises_1.default.readFile(filePath);
    let image = electron_1.nativeImage.createFromBuffer(await (0, image_codec_1.processableImage)(bytes));
    if (image.isEmpty()) {
        const png = await (0, sharp_1.default)(bytes, { limitInputPixels: image_codec_1.MAX_IMAGE_PIXELS, pages: 1 }).rotate().png().toBuffer();
        image = electron_1.nativeImage.createFromBuffer(png);
    }
    const size = image.getSize();
    if (image.isEmpty() || size.width * size.height > image_codec_1.MAX_IMAGE_PIXELS)
        throw new Error("无法复制图片，或图片超过 64 百万像素。");
    if (isPng(bytes)) {
        if (process.platform === "win32")
            await (0, windows_png_clipboard_1.copyPngToWindowsClipboard)(bytes);
        else
            electron_1.clipboard.writeBuffer(pngClipboardFormat, bytes);
    }
    else
        electron_1.clipboard.writeImage(image);
}
async function copyLocalMediaToClipboard(url, target) {
    const filePath = typeof url === "string" ? (0, local_media_protocol_1.localMediaUrlToPath)(url) : null;
    if (!filePath || (target !== "image" && target !== "path"))
        throw new Error("请选择本地图片。");
    if (target === "path")
        electron_1.clipboard.writeText(filePath);
    else
        await copyImageToClipboard(filePath);
}
/** Called only on an explicit paste gesture, never polled in the background. */
async function readClipboardImageFiles() {
    // Read encoded PNG before nativeImage, which loses embedded generation data.
    const png = electron_1.clipboard.readBuffer(pngClipboardFormat);
    if (isPng(png)) {
        await (0, image_codec_1.validateImage)(png);
        return [{ name: "clipboard.png", bytes: png }];
    }
    const image = electron_1.clipboard.readImage();
    if (!image.isEmpty()) {
        const size = image.getSize();
        if (size.width * size.height > image_codec_1.MAX_IMAGE_PIXELS)
            throw new Error("Clipboard image exceeds 64 megapixels");
        const bytes = image.toPNG();
        if (bytes.length > image_codec_1.MAX_IMAGE_BYTES)
            throw new Error("Clipboard image exceeds 32 MB");
        return [{ name: "clipboard.png", bytes }];
    }
    if (!electron_1.clipboard.availableFormats().includes("FileNameW"))
        return [];
    const file = electron_1.clipboard.readBuffer("FileNameW").toString("utf16le").replace(/\0+$/, "");
    if (!node_path_1.default.isAbsolute(file) || !/\.(png|jpe?g|webp|gif|avif)$/i.test(file))
        return [];
    const stat = await promises_1.default.stat(file);
    if (!stat.isFile() || stat.size > image_codec_1.MAX_IMAGE_BYTES)
        return [];
    return [{ name: node_path_1.default.basename(file), bytes: await promises_1.default.readFile(file) }];
}
async function savePastedImageFiles(raw) {
    if (!Array.isArray(raw) || raw.length > 16)
        throw new Error("Paste up to 16 images at a time");
    const inputs = raw.map((value) => {
        if (!value || !(value.bytes instanceof Uint8Array))
            throw new Error("Invalid image bytes");
        return Buffer.from(value.bytes);
    });
    if (inputs.reduce((sum, b) => sum + b.length, 0) > 64 * 1024 * 1024)
        throw new Error("Clipboard images exceed 64 MB");
    const metadata = await Promise.all(inputs.map(image_codec_1.validateImage));
    // Keep inputs available throughout the session; main clears them on will-quit.
    const directory = node_path_1.default.join(electron_1.app.getPath("userData"), "image-inputs");
    await promises_1.default.mkdir(directory, { recursive: true });
    const saved = [];
    try {
        for (let i = 0; i < inputs.length; i++) {
            const file = node_path_1.default.join(directory, `${(0, node_crypto_1.randomUUID)()}.${metadata[i].extension}`);
            await promises_1.default.writeFile(file, inputs[i], { flag: "wx" });
            saved.push(file);
        }
        return saved;
    }
    catch (error) {
        await Promise.all(saved.map(file => promises_1.default.unlink(file).catch(() => { })));
        throw error;
    }
}
//# sourceMappingURL=image-clipboard.js.map