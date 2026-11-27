import { app, ipcMain, shell } from "electron";
import { standbyDialog as dialog } from "./standby-dialog";
import fs from "node:fs";
import path from "node:path";
import { getSetting, setSetting } from "./store";
import { addPresetGalleryRow, copyPresetGalleryImages, movePresetGalleryRow, presetGalleryDirectory, readPresetGallery, removePresetGalleryItem, reorderPresetGalleryImages, savePresetGalleryLink, savePresetGalleryRowName } from "./preset-gallery-storage";

export function registerPresetGallery() {
  const root = () => getSetting("presetGalleryDir");
  // Serialize mutations across dialogs and asynchronous recycle operations.
  let pending: Promise<unknown> = Promise.resolve();
  const mutate = <T>(operation: () => Promise<T> | T) => {
    const result = pending.then(operation);
    pending = result.catch(() => undefined);
    return result;
  };
  ipcMain.handle("presetGallery:read", (_event, presetId: string) => pending.then(() => readPresetGallery(root(), presetId)));
  ipcMain.handle("presetGallery:link", (_event, presetId: string, link: string, automatic?: boolean) => mutate(() => savePresetGalleryLink(root(), presetId, link, automatic === true)));
  ipcMain.handle("presetGallery:addRow", (_event, presetId: string) => mutate(() => addPresetGalleryRow(root(), presetId)));
  ipcMain.handle("presetGallery:rowName", (_event, presetId: string, rowId: string, name: string) => mutate(() => savePresetGalleryRowName(root(), presetId, rowId, name)));
  ipcMain.handle("presetGallery:moveRow", (_event, presetId: string, rowId: string, direction: -1 | 1) => mutate(() => movePresetGalleryRow(root(), presetId, rowId, direction)));
  ipcMain.handle("presetGallery:reorderImages", (_event, presetId: string, rowId: string, imageIds: string[]) => mutate(() => reorderPresetGalleryImages(root(), presetId, rowId, imageIds)));
  ipcMain.handle("presetGallery:import", (_event, presetId: string, rowId: string, paths?: string[]) => mutate(async () => {
    const directory = root();
    const row = readPresetGallery(directory, presetId).rows.find(row => row.id === rowId);
    if (!row || row.images.length >= 3) return readPresetGallery(directory, presetId);
    if (!paths) {
      const result = await dialog.showOpenDialog({ properties: ["openFile", "multiSelections"], filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp"] }] });
      if (result.canceled) return readPresetGallery(directory, presetId);
      paths = result.filePaths;
    }
    if (!Array.isArray(paths) || paths.some(item => typeof item !== "string")) throw new Error("Invalid image paths");
    return copyPresetGalleryImages(directory, presetId, rowId, paths);
  }));
  ipcMain.handle("presetGallery:deleteImage", (_event, presetId: string, rowId: string, imageId: string) => mutate(() =>
    removePresetGalleryItem(root(), presetId, rowId, imageId, file => shell.trashItem(file))));
  ipcMain.handle("presetGallery:deleteRow", (_event, presetId: string, rowId: string) => mutate(() =>
    removePresetGalleryItem(root(), presetId, rowId, undefined, file => shell.trashItem(file))));
  ipcMain.handle("presetGallery:delete", (_event, presetId: string) => mutate(async () => {
    const directory = presetGalleryDirectory(root(), presetId);
    if (fs.existsSync(directory)) await shell.trashItem(directory);
  }));
  ipcMain.handle("presetGallery:openDir", async (_event, presetId?: string) => {
    const directory = presetId ? presetGalleryDirectory(root(), presetId) : root();
    fs.mkdirSync(directory, { recursive: true });
    const error = await shell.openPath(directory);
    if (error) throw new Error(error);
  });
  ipcMain.handle("presetGallery:setDir", (_event, directory: string, copyExisting: boolean) => mutate(() => {
    if (typeof copyExisting !== "boolean") throw new Error("请选择是否复制原目录文件。");
    return setSetting("presetGalleryDir", directory, { copyExisting });
  }));
  ipcMain.handle("presetGallery:selectDir", (_event, copyExisting: boolean) => mutate(async () => {
    if (typeof copyExisting !== "boolean") throw new Error("请选择是否复制原目录文件。");
    const result = await dialog.showOpenDialog({ title: "选择风格预设目录", defaultPath: root(), properties: ["openDirectory", "createDirectory"] });
    if (result.canceled || !result.filePaths.length) return null;
    return setSetting("presetGalleryDir", result.filePaths[0], { copyExisting });
  }));
  ipcMain.handle("presetGallery:resetDir", (_event, copyExisting: boolean) => mutate(() => {
    if (typeof copyExisting !== "boolean") throw new Error("请选择是否复制原目录文件。");
    return setSetting("presetGalleryDir", path.join(app.getPath("userData"), "style-preset-gallery"), { copyExisting });
  }));
}
