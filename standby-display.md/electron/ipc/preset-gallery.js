"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerPresetGallery = registerPresetGallery;
const electron_1 = require("electron");
const standby_dialog_1 = require("./standby-dialog");
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const store_1 = require("./store");
const preset_gallery_storage_1 = require("./preset-gallery-storage");
function registerPresetGallery() {
    const root = () => (0, store_1.getSetting)("presetGalleryDir");
    // Serialize mutations across dialogs and asynchronous recycle operations.
    let pending = Promise.resolve();
    const mutate = (operation) => {
        const result = pending.then(operation);
        pending = result.catch(() => undefined);
        return result;
    };
    electron_1.ipcMain.handle("presetGallery:read", (_event, presetId) => pending.then(() => (0, preset_gallery_storage_1.readPresetGallery)(root(), presetId)));
    electron_1.ipcMain.handle("presetGallery:link", (_event, presetId, link, automatic) => mutate(() => (0, preset_gallery_storage_1.savePresetGalleryLink)(root(), presetId, link, automatic === true)));
    electron_1.ipcMain.handle("presetGallery:addRow", (_event, presetId) => mutate(() => (0, preset_gallery_storage_1.addPresetGalleryRow)(root(), presetId)));
    electron_1.ipcMain.handle("presetGallery:rowName", (_event, presetId, rowId, name) => mutate(() => (0, preset_gallery_storage_1.savePresetGalleryRowName)(root(), presetId, rowId, name)));
    electron_1.ipcMain.handle("presetGallery:moveRow", (_event, presetId, rowId, direction) => mutate(() => (0, preset_gallery_storage_1.movePresetGalleryRow)(root(), presetId, rowId, direction)));
    electron_1.ipcMain.handle("presetGallery:reorderImages", (_event, presetId, rowId, imageIds) => mutate(() => (0, preset_gallery_storage_1.reorderPresetGalleryImages)(root(), presetId, rowId, imageIds)));
    electron_1.ipcMain.handle("presetGallery:import", (_event, presetId, rowId, paths) => mutate(async () => {
        const directory = root();
        const row = (0, preset_gallery_storage_1.readPresetGallery)(directory, presetId).rows.find(row => row.id === rowId);
        if (!row || row.images.length >= 3)
            return (0, preset_gallery_storage_1.readPresetGallery)(directory, presetId);
        if (!paths) {
            const result = await standby_dialog_1.standbyDialog.showOpenDialog({ properties: ["openFile", "multiSelections"], filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp"] }] });
            if (result.canceled)
                return (0, preset_gallery_storage_1.readPresetGallery)(directory, presetId);
            paths = result.filePaths;
        }
        if (!Array.isArray(paths) || paths.some(item => typeof item !== "string"))
            throw new Error("Invalid image paths");
        return (0, preset_gallery_storage_1.copyPresetGalleryImages)(directory, presetId, rowId, paths);
    }));
    electron_1.ipcMain.handle("presetGallery:deleteImage", (_event, presetId, rowId, imageId) => mutate(() => (0, preset_gallery_storage_1.removePresetGalleryItem)(root(), presetId, rowId, imageId, file => electron_1.shell.trashItem(file))));
    electron_1.ipcMain.handle("presetGallery:deleteRow", (_event, presetId, rowId) => mutate(() => (0, preset_gallery_storage_1.removePresetGalleryItem)(root(), presetId, rowId, undefined, file => electron_1.shell.trashItem(file))));
    electron_1.ipcMain.handle("presetGallery:delete", (_event, presetId) => mutate(async () => {
        const directory = (0, preset_gallery_storage_1.presetGalleryDirectory)(root(), presetId);
        if (node_fs_1.default.existsSync(directory))
            await electron_1.shell.trashItem(directory);
    }));
    electron_1.ipcMain.handle("presetGallery:openDir", async (_event, presetId) => {
        const directory = presetId ? (0, preset_gallery_storage_1.presetGalleryDirectory)(root(), presetId) : root();
        node_fs_1.default.mkdirSync(directory, { recursive: true });
        const error = await electron_1.shell.openPath(directory);
        if (error)
            throw new Error(error);
    });
    electron_1.ipcMain.handle("presetGallery:setDir", (_event, directory, copyExisting) => mutate(() => {
        if (typeof copyExisting !== "boolean")
            throw new Error("请选择是否复制原目录文件。");
        return (0, store_1.setSetting)("presetGalleryDir", directory, { copyExisting });
    }));
    electron_1.ipcMain.handle("presetGallery:selectDir", (_event, copyExisting) => mutate(async () => {
        if (typeof copyExisting !== "boolean")
            throw new Error("请选择是否复制原目录文件。");
        const result = await standby_dialog_1.standbyDialog.showOpenDialog({ defaultPath: root(), properties: ["openDirectory", "createDirectory"] });
        if (result.canceled || !result.filePaths.length)
            return null;
        return (0, store_1.setSetting)("presetGalleryDir", result.filePaths[0], { copyExisting });
    }));
    electron_1.ipcMain.handle("presetGallery:resetDir", (_event, copyExisting) => mutate(() => {
        if (typeof copyExisting !== "boolean")
            throw new Error("请选择是否复制原目录文件。");
        return (0, store_1.setSetting)("presetGalleryDir", node_path_1.default.join(electron_1.app.getPath("userData"), "style-preset-gallery"), { copyExisting });
    }));
}
//# sourceMappingURL=preset-gallery.js.map