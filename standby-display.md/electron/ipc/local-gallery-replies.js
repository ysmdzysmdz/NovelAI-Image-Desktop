"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.GALLERY_REPLIES_FILENAME = void 0;
exports.readGalleryAiReply = readGalleryAiReply;
exports.saveGalleryAiReply = saveGalleryAiReply;
exports.preserveGalleryAiReplies = preserveGalleryAiReplies;
const node_crypto_1 = require("node:crypto");
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const atomic_json_file_1 = require("./atomic-json-file");
exports.GALLERY_REPLIES_FILENAME = "local-gallery-ai-replies.json";
function replyStorePath(database) {
    return node_path_1.default.join(database, "data", exports.GALLERY_REPLIES_FILENAME);
}
function replyKey(database, imagePath) {
    const relative = node_path_1.default.relative(database, imagePath);
    if (!relative.startsWith(`img${node_path_1.default.sep}`))
        throw new Error("请选择当前图库中的原图。");
    return relative.split(node_path_1.default.sep).join("/");
}
function isRegularReplyFile(file) {
    const stat = node_fs_1.default.lstatSync(file, { throwIfNoEntry: false });
    if (stat && !stat.isFile())
        throw new Error("AI 回答记录必须是普通文件。");
    return !!stat;
}
function readReplies(file) {
    if (!isRegularReplyFile(file))
        return {};
    const data = JSON.parse(node_fs_1.default.readFileSync(file, "utf8"));
    if (!data || typeof data !== "object" || Array.isArray(data)
        || Object.values(data).some(reply => typeof reply !== "string"))
        throw new Error("AI 回答记录格式无效。");
    return data;
}
function writeReplies(file, replies) {
    (0, atomic_json_file_1.atomicWriteFileSync)(file, JSON.stringify(replies, null, 2) + "\n");
}
function readLegacyReply(imagePath, userDataDirectory) {
    const nativePath = process.platform === "win32" ? imagePath.toLowerCase() : imagePath;
    const legacyFilename = (0, node_crypto_1.createHash)("sha256").update(nativePath).digest("hex") + ".txt";
    const legacy = node_path_1.default.join(userDataDirectory, "local-gallery-ai-replies", legacyFilename);
    return isRegularReplyFile(legacy) ? node_fs_1.default.readFileSync(legacy, "utf8") : undefined;
}
function readGalleryAiReply(database, imagePath, userDataDirectory, group) {
    const imageKey = replyKey(database, imagePath);
    const key = group?.key ?? imageKey;
    const file = replyStorePath(database);
    const replies = readReplies(file);
    if (Object.hasOwn(replies, key))
        return replies[key];
    const earlierReplies = new Set();
    for (const original of group?.imagePaths ?? [imagePath]) {
        const originalKey = replyKey(database, original);
        const reply = Object.hasOwn(replies, originalKey) ? replies[originalKey] : readLegacyReply(original, userDataDirectory);
        if (reply !== undefined)
            earlierReplies.add(reply);
        delete replies[originalKey];
    }
    if (!earlierReplies.size)
        return "";
    const reply = [...earlierReplies].filter(Boolean).join("\n\n---\n\n");
    replies[key] = reply;
    writeReplies(file, replies);
    return reply;
}
function saveGalleryAiReply(database, imagePath, reply, group) {
    const imageKey = replyKey(database, imagePath);
    const file = replyStorePath(database);
    const replies = readReplies(file);
    for (const original of group?.imagePaths ?? [])
        delete replies[replyKey(database, original)];
    replies[group?.key ?? imageKey] = reply;
    writeReplies(file, replies);
}
function preserveGalleryAiReplies(database, incoming) {
    const file = replyStorePath(database);
    if (isRegularReplyFile(file))
        node_fs_1.default.copyFileSync(file, replyStorePath(incoming), node_fs_1.default.constants.COPYFILE_EXCL);
}
//# sourceMappingURL=local-gallery-replies.js.map