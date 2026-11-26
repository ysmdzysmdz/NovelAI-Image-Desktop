"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.loadLocalOutfits = loadLocalOutfits;
const promises_1 = require("node:fs/promises");
const node_path_1 = __importDefault(require("node:path"));
const local_outfit_1 = require("../../src/shared/local-outfit");
const local_media_protocol_1 = require("./local-media-protocol");
async function loadLocalOutfits(directory, collection) {
    if (!local_outfit_1.OUTFIT_COLLECTIONS.includes(collection))
        throw new Error("Unknown outfit collection");
    const rows = JSON.parse(await (0, promises_1.readFile)(node_path_1.default.join(directory, "data", local_outfit_1.OUTFIT_MANIFESTS[collection]), "utf8"));
    function mediaUrl(relative, folder) {
        const filename = node_path_1.default.posix.basename(relative);
        if (relative !== `${folder}/costumes/${collection}/${filename}` || !/^[\w-]+\.(webp|jpg|png)$/i.test(filename)) {
            throw new Error("Invalid outfit media path");
        }
        return (0, local_media_protocol_1.toLocalMediaUrl)(node_path_1.default.join(directory, relative));
    }
    return rows.map(row => ({
        id: row.id, collection, category: row.分类, name: row.服装名称, tags: row.标签, prompt: row.关键词,
        searchText: [row.id, row.分类, row.服装名称, ...row.标签, row.关键词, row.检索].join(" ").normalize("NFKC").toLowerCase(),
        thumbnailUrl: mediaUrl(row.缩略图, "thumbs"), imageUrl: mediaUrl(row.原图, "img"),
        views: (row.views ?? []).map(view => ({ id: view.id, imageUrl: mediaUrl(view.原图, "img") })),
    }));
}
//# sourceMappingURL=local-outfits.js.map