"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.scanOutputImages = scanOutputImages;
const promises_1 = __importDefault(require("node:fs/promises"));
const node_path_1 = __importDefault(require("node:path"));
const node_crypto_1 = require("node:crypto");
const sharp_1 = __importDefault(require("sharp"));
const types_1 = require("../../src/shared/types");
const local_media_protocol_1 = require("./local-media-protocol");
/** Scan real output files, only in the selected directory, without following links. */
async function scanOutputImages(root, known) {
    const byPath = new Map(known.map(item => [node_path_1.default.resolve(item.filePath).toLowerCase(), item]));
    const images = [];
    async function visit(directory) {
        let entries;
        try {
            entries = await promises_1.default.readdir(directory, { withFileTypes: true });
        }
        catch (error) {
            if (directory === root && error.code !== "ENOENT")
                throw error;
            return;
        }
        for (const entry of entries) {
            const filePath = node_path_1.default.join(directory, entry.name);
            if (!entry.isFile() || !/\.(png|jpe?g|webp|gif|avif|tiff?|bmp)$/i.test(entry.name))
                continue;
            try {
                const previous = byPath.get(node_path_1.default.resolve(filePath).toLowerCase());
                if (previous) {
                    images.push({ ...previous, filePath, fileUrl: (0, local_media_protocol_1.toLocalMediaUrl)(filePath) });
                    continue;
                }
                const stat = await promises_1.default.stat(filePath);
                const metadata = await (0, sharp_1.default)(filePath).metadata();
                const createdAt = stat.mtime.toISOString();
                images.push({
                    id: `output-${(0, node_crypto_1.createHash)("sha256").update(node_path_1.default.resolve(filePath).toLowerCase()).digest("hex")}`,
                    filePath, fileUrl: (0, local_media_protocol_1.toLocalMediaUrl)(filePath), createdAt, date: createdAt.slice(0, 10),
                    params: { ...types_1.DEFAULT_PARAMS }, actualSeed: 0, model: "", feature: "local",
                    width: metadata.width ?? 1, height: metadata.height ?? 1,
                });
            }
            catch { /* An unreadable or invalid file must not hide the remaining images. */ }
        }
    }
    await visit(root);
    return images.sort((a, b) => node_path_1.default.parse(a.filePath).name.localeCompare(node_path_1.default.parse(b.filePath).name, "zh-CN", { numeric: true, sensitivity: "base" }) || a.filePath.localeCompare(b.filePath, "zh-CN", { numeric: true }));
}
//# sourceMappingURL=output-images.js.map