"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.copyWallpaper = copyWallpaper;
exports.favoriteWallpaper = favoriteWallpaper;
exports.favoriteWallpaperFile = favoriteWallpaperFile;
exports.selectWallpaperDir = selectWallpaperDir;
exports.openWallpaperDir = openWallpaperDir;
const electron_1 = require("electron");
const standby_dialog_1 = require("./standby-dialog");
const promises_1 = __importDefault(require("node:fs/promises"));
const node_fs_1 = require("node:fs");
const node_path_1 = __importDefault(require("node:path"));
const store_1 = require("./store");
/** Exclusive copies preserve the original file, including its embedded metadata. */
async function copyWallpaper(source, directory) {
    if (!node_path_1.default.isAbsolute(directory))
        throw new Error("壁纸目录必须为绝对路径。");
    if (typeof source !== "string" || !node_path_1.default.isAbsolute(source))
        throw new Error("请选择本地图片。");
    if (!/\.(png|jpe?g|webp|gif|avif|tiff?|bmp)$/i.test(source) || !(await promises_1.default.stat(source)).isFile())
        throw new Error("原图片不存在或格式不受支持。");
    await promises_1.default.mkdir(directory, { recursive: true });
    const parsed = node_path_1.default.parse(source);
    for (let index = 0; index < 10000; index++) {
        const target = node_path_1.default.join(directory, index === 0 ? parsed.base : `${parsed.name} (${index})${parsed.ext}`);
        try {
            await promises_1.default.copyFile(source, target, node_fs_1.constants.COPYFILE_EXCL);
            return { filePath: target, alreadySaved: false };
        }
        catch (error) {
            if (error.code !== "EEXIST")
                throw error;
            const targetStat = await promises_1.default.lstat(target);
            if (targetStat.isFile() && !targetStat.isSymbolicLink()) {
                const [original, existing] = await Promise.all([promises_1.default.readFile(source), promises_1.default.readFile(target)]);
                if (original.equals(existing))
                    return { filePath: target, alreadySaved: true };
            }
        }
    }
    throw new Error("壁纸目录存在过多同名图片，请重命名后重试。");
}
let pending = Promise.resolve();
function saveWallpaper(source) {
    const result = pending.then(() => copyWallpaper(source(), (0, store_1.getSetting)("wallpaperDir")));
    pending = result.catch(() => undefined);
    return result;
}
function favoriteWallpaper(id) {
    return saveWallpaper(() => {
        const item = (0, store_1.getHistory)().find(item => item.id === id);
        if (!item)
            throw new Error("图片不存在，请刷新缩略图后重试。");
        return item.filePath;
    });
}
function favoriteWallpaperFile(filePath) {
    return saveWallpaper(() => filePath);
}
async function selectWallpaperDir() {
    const result = await standby_dialog_1.standbyDialog.showOpenDialog({ title: "选择壁纸目录", defaultPath: (0, store_1.getSetting)("wallpaperDir"), properties: ["openDirectory", "createDirectory"] });
    if (result.canceled || !result.filePaths.length)
        return null;
    return (0, store_1.setSetting)("wallpaperDir", result.filePaths[0]);
}
async function openWallpaperDir() {
    const directory = (0, store_1.getSetting)("wallpaperDir");
    await promises_1.default.mkdir(directory, { recursive: true });
    const error = await electron_1.shell.openPath(directory);
    if (error)
        throw new Error(error);
}
//# sourceMappingURL=wallpaper.js.map