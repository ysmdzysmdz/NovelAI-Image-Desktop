"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.loadLocalPoses = loadLocalPoses;
const promises_1 = require("node:fs/promises");
const node_path_1 = __importDefault(require("node:path"));
const local_media_protocol_1 = require("./local-media-protocol");
const systems = ["全身单人・标准系", "上半身单人", "全身单人・性感系", "双人缠绵"];
const angles = ["正面", "俯视", "仰视", "侧面", "斜侧"];
function order(value, values) {
    const index = values.indexOf(value);
    return index < 0 ? values.length : index;
}
async function loadLocalPoses(directory) {
    const rows = JSON.parse(await (0, promises_1.readFile)(node_path_1.default.join(directory, "data", "pose-zh.json"), "utf8"));
    const groups = new Map();
    for (const row of rows) {
        if (!/^[\w-]+$/.test(row.id) || row.缩略图 !== `thumbs/pose/mesh/${row.id}.jpg` || row.原图 !== `img/pose/mesh/${row.id}.png`) {
            throw new Error("Invalid pose media path");
        }
        const key = row.体系 + "/" + row.姿势编号;
        let pose = groups.get(key);
        if (!pose) {
            pose = { id: key, system: row.体系, number: row.姿势编号, category: row.分类, name: row.姿势名称, views: [] };
            groups.set(key, pose);
        }
        pose.views.push({
            id: row.id, angle: row.角度,
            search: [row.检索, row.id, row.姿势编号, row.角度, row.体系, row.分类, row.姿势名称].join(" ").toLowerCase(),
            thumbnailUrl: (0, local_media_protocol_1.toLocalMediaUrl)(node_path_1.default.join(directory, row.缩略图)),
            imageUrl: (0, local_media_protocol_1.toLocalMediaUrl)(node_path_1.default.join(directory, row.原图)),
            depthThumbnailUrl: (0, local_media_protocol_1.toLocalMediaUrl)(node_path_1.default.join(directory, "thumbs/pose/depth", row.id + ".webp")),
            depthUrl: (0, local_media_protocol_1.toLocalMediaUrl)(node_path_1.default.join(directory, "img/pose/depth", row.id + ".webp")),
        });
    }
    for (const pose of groups.values()) {
        pose.views.sort((a, b) => order(a.angle, angles) - order(b.angle, angles));
    }
    return [...groups.values()].sort((a, b) => order(a.system, systems) - order(b.system, systems) || a.number.localeCompare(b.number, "en", { numeric: true }));
}
//# sourceMappingURL=local-poses.js.map