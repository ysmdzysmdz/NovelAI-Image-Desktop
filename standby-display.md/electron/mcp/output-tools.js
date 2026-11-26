"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.callMcpOutputTool = callMcpOutputTool;
const promises_1 = __importDefault(require("node:fs/promises"));
const sharp_1 = __importDefault(require("sharp"));
const mcp_1 = require("../../src/shared/mcp");
async function callMcpOutputTool(name, args, getHistory) {
    if (name === "list_outputs") {
        const items = [...getHistory(args.date, args.groupId)]
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
        const offset = Number(args.offset ?? 0);
        return (0, mcp_1.mcpResult)({ total: items.length, offset, outputs: items.slice(offset, offset + Number(args.limit ?? 20)).map(item => ({
                id: item.id, filePath: item.filePath, date: item.date, createdAt: item.createdAt,
                groupId: item.groupId, actualSeed: item.actualSeed, model: item.model,
                width: item.width, height: item.height, feature: item.feature,
                parameters: (0, mcp_1.mcpParameters)(item.params),
            })) });
    }
    const item = getHistory().find(output => output.id === args.outputId);
    if (!item)
        throw new Error("Output not found. Use an existing history ID from list_outputs or get_job.");
    const info = await promises_1.default.stat(item.filePath);
    if (!info.isFile() || info.size > 64 * 1024 * 1024)
        throw new Error("Output is missing or too large to preview.");
    const { data, info: thumbnail } = await (0, sharp_1.default)(item.filePath, { limitInputPixels: 50_000_000 })
        .rotate().resize(Number(args.maxSize ?? 768), Number(args.maxSize ?? 768), { fit: "inside", withoutEnlargement: true })
        .png().toBuffer({ resolveWithObject: true });
    if (data.length > 4 * 1024 * 1024)
        throw new Error("Preview is too large. Request a smaller maxSize.");
    return {
        ...(0, mcp_1.mcpResult)({ outputId: item.id, width: thumbnail.width, height: thumbnail.height }),
        content: [{ type: "text", text: JSON.stringify({ outputId: item.id, width: thumbnail.width, height: thumbnail.height }) }, { type: "image", mimeType: "image/png", data: data.toString("base64") }],
    };
}
//# sourceMappingURL=output-tools.js.map