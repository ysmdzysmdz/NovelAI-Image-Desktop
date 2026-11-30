import { ipcMain, shell } from "electron";
import fs from "node:fs/promises";
import { standbyDialog as dialog } from "./standby-dialog";
import { getSetting, setReferencePresetDir } from "./store";
import {
  createReferencePresetGroup,
  defaultReferencePresetDirectory,
  deleteReferencePreset,
  deleteReferencePresetGroup,
  exportReferencePresets,
  importReferencePresets,
  listReferencePresets,
  moveReferencePresetToGroup,
  readReferencePreset,
  saveReferencePreset,
  updateReferencePresetNote,
  withReferencePresetLock,
} from "./reference-presets";

export function registerReferencePresetIpc() {
  const withDirectory = <T>(operation: (directory: string) => Promise<T>) =>
    withReferencePresetLock(() => operation(getSetting("referencePresetDir")));

  ipcMain.handle("referencePreset:selectDir", async (_event, copyExisting: boolean) => {
    const result = await dialog.showOpenDialog({
      title: "选择参考预设目录",
      defaultPath: getSetting("referencePresetDir"),
      properties: ["openDirectory", "createDirectory"],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    return setReferencePresetDir(result.filePaths[0], copyExisting);
  });
  ipcMain.handle("referencePreset:setDir", (_event, directory: string, copyExisting: boolean) =>
    setReferencePresetDir(directory, copyExisting),
  );
  ipcMain.handle("referencePreset:resetDir", (_event, copyExisting: boolean) =>
    setReferencePresetDir(defaultReferencePresetDirectory(), copyExisting),
  );
  ipcMain.handle("referencePreset:openDir", () => withDirectory(async directory => {
    await fs.mkdir(directory, { recursive: true });
    const error = await shell.openPath(directory);
    if (error) throw new Error(error);
  }));

  ipcMain.handle("referencePreset:list", () => withDirectory(listReferencePresets));
  ipcMain.handle("referencePreset:save", (_event, request) =>
    withDirectory(directory => saveReferencePreset(request, directory)),
  );
  ipcMain.handle("referencePreset:read", (_event, presetId: string) =>
    withDirectory(directory => readReferencePreset(presetId, directory)),
  );
  ipcMain.handle("referencePreset:delete", (_event, presetId: string) =>
    withDirectory(directory => deleteReferencePreset(presetId, directory)),
  );
  ipcMain.handle("referencePreset:createGroup", (_event, name: string) =>
    withDirectory(directory => createReferencePresetGroup(name, directory)),
  );
  ipcMain.handle("referencePreset:deleteGroup", (_event, name: string) =>
    withDirectory(directory => deleteReferencePresetGroup(name, directory)),
  );
  ipcMain.handle("referencePreset:updateNote", (_event, presetId: string, note: string) =>
    withDirectory(directory => updateReferencePresetNote(presetId, note, directory)),
  );
  ipcMain.handle("referencePreset:moveToGroup", (_event, presetId: string, group: string) =>
    withDirectory(directory => moveReferencePresetToGroup(presetId, group, directory)),
  );
  ipcMain.handle("referencePreset:import", () => withDirectory(importReferencePresets));
  ipcMain.handle("referencePreset:export", (_event, request) =>
    withDirectory(directory => exportReferencePresets(request, directory)),
  );
}
