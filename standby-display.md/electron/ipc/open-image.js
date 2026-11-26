"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.openImage = openImage;
const electron_1 = require("electron");
const promises_1 = __importDefault(require("node:fs/promises"));
const node_path_1 = __importDefault(require("node:path"));
const node_url_1 = require("node:url");
const local_media_protocol_1 = require("./local-media-protocol");
async function openImage(filePathOrUrl) {
    try {
        if (typeof filePathOrUrl !== "string" || !filePathOrUrl)
            throw new Error("请选择本地图片。");
        const source = (0, local_media_protocol_1.localMediaUrlToPath)(filePathOrUrl)
            ?? (filePathOrUrl.startsWith("file://") ? (0, node_url_1.fileURLToPath)(filePathOrUrl) : filePathOrUrl);
        if (!node_path_1.default.isAbsolute(source))
            throw new Error("只能打开本地图片。");
        const target = await promises_1.default.realpath(source);
        if (!/\.(png|jpe?g|webp|gif|bmp|avif|tiff?|ico)$/i.test(target) || !(await promises_1.default.stat(target)).isFile()) {
            throw new Error("只能打开本地图片文件。");
        }
        const message = await electron_1.shell.openPath(target);
        return message ? { ok: false, message } : { ok: true };
    }
    catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
}
//# sourceMappingURL=open-image.js.map