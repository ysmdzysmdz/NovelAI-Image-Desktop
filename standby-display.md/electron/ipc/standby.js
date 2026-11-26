"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getStandbyBackground = getStandbyBackground;
exports.selectStandbyBackground = selectStandbyBackground;
const electron_1 = require("electron");
const standby_dialog_1 = require("./standby-dialog");
const promises_1 = __importDefault(require("node:fs/promises"));
const node_path_1 = __importDefault(require("node:path"));
const store_1 = require("./store");
const local_media_protocol_1 = require("./local-media-protocol");
async function getStandbyBackground() {
    const file = (0, store_1.getSetting)("standbyBackgroundImage");
    if (!file)
        return "";
    try {
        await promises_1.default.access(file);
        return (0, local_media_protocol_1.toLocalMediaUrl)(file);
    }
    catch {
        return "";
    }
}
async function selectStandbyBackground(win) {
    const result = await standby_dialog_1.standbyDialog.showOpenDialog(win, {
        title: "选择待机背景", properties: ["openFile"],
        filters: [{ name: "图片", extensions: ["png", "jpg", "jpeg", "webp", "bmp"] }],
    });
    if (result.canceled || !result.filePaths[0])
        return null;
    let image = electron_1.nativeImage.createFromPath(result.filePaths[0]);
    if (image.isEmpty())
        throw new Error("无法读取这张图片，请选择其他图片。");
    const size = image.getSize();
    if (Math.max(size.width, size.height) > 3840) {
        image = image.resize(size.width >= size.height ? { width: 3840 } : { height: 3840 });
    }
    const directory = node_path_1.default.join(electron_1.app.getPath("userData"), "standby");
    await promises_1.default.mkdir(directory, { recursive: true });
    const file = node_path_1.default.join(directory, `background-${Date.now()}.png`);
    await promises_1.default.writeFile(file, image.toPNG());
    const previous = (0, store_1.getSetting)("standbyBackgroundImage");
    (0, store_1.setSetting)("standbyBackgroundImage", file);
    if (previous && node_path_1.default.dirname(previous) === directory && previous !== file)
        await promises_1.default.unlink(previous).catch(() => undefined);
    return (0, local_media_protocol_1.toLocalMediaUrl)(file);
}
//# sourceMappingURL=standby.js.map