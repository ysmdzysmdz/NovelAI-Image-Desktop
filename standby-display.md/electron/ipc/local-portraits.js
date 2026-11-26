"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.loadLocalPortraits = loadLocalPortraits;
const promises_1 = require("node:fs/promises");
const node_path_1 = __importDefault(require("node:path"));
const local_media_protocol_1 = require("./local-media-protocol");
async function loadLocalPortraits(directory) {
    const manifest = await (0, promises_1.readFile)(node_path_1.default.join(directory, "data", "portrait-zh.json"), "utf8");
    const rows = JSON.parse(manifest);
    function mediaUrl(relative, folder) {
        const filename = node_path_1.default.posix.basename(relative);
        if (relative !== `${folder}/portrait/${filename}` || !/^[\w-]+\.webp$/i.test(filename)) {
            throw new Error("Invalid portrait media path");
        }
        return (0, local_media_protocol_1.toLocalMediaUrl)(node_path_1.default.join(directory, relative));
    }
    return rows.map(row => ({
        id: row.id, section: row.分区, length: row.发长, style: row.发型名称, title: row.标题,
        width: row.宽, height: row.高, search: [row.检索, row.标题, row.id, row.分区, row.发长, row.发型名称].join(" ").toLowerCase(),
        thumbnailUrl: mediaUrl(row.缩略图, "thumbs"), imageUrl: mediaUrl(row.原图, "img"),
    }));
}
//# sourceMappingURL=local-portraits.js.map