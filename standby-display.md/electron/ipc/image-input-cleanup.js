"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.clearImageInputs = clearImageInputs;
const promises_1 = __importDefault(require("node:fs/promises"));
const node_path_1 = __importDefault(require("node:path"));
/** Only remove the app-owned input directory, never a redirected directory. */
async function clearImageInputs(userData) {
    const root = await promises_1.default.realpath(userData);
    const target = node_path_1.default.resolve(root, "image-inputs");
    if (node_path_1.default.dirname(target) !== root)
        throw new Error("Invalid image input directory");
    let stat;
    try {
        stat = await promises_1.default.lstat(target);
    }
    catch (error) {
        if (error.code === "ENOENT")
            return;
        throw error;
    }
    if (stat.isSymbolicLink() || !stat.isDirectory())
        throw new Error("Image input directory is redirected or not a directory");
    const resolved = await promises_1.default.realpath(target);
    if (node_path_1.default.relative(root, resolved) !== "image-inputs")
        throw new Error("Image input directory is outside user data");
    await promises_1.default.rm(target, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 });
}
//# sourceMappingURL=image-input-cleanup.js.map