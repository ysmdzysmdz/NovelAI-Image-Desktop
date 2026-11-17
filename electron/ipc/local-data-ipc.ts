import { ipcMain } from "electron";
import path from "node:path";
import type { InspirationSearchRequest } from "../../src/shared/inspiration";
import type { LocalCategoryUpdate, LocalDataQuery, LocalDataUpdate, LocalSeriesUpdate } from "../../src/shared/local-data";
import { callMcpInspirationTool } from "../mcp/inspiration-tools";
import { installedAppDir } from "./app-mode";
import { loadInspirationCatalog } from "./inspiration-catalog";
import { LocalDataService } from "./local-data";
import { standbyDialog } from "./standby-dialog";
import { getSetting, setSetting } from "./store";
import { assertSafeDataDirectory } from "./update-output-protection";

export function registerLocalDataIpc(bundledDirectory: string) {
  let service = new LocalDataService(getSetting("localDataDir"));
  let ready = service.initialize(bundledDirectory);
  let catalog = ready.then(() => loadInspirationCatalog(service.directory));
  let pending = catalog.then(() => {}, error => console.error("[inspiration] Failed to load local CSVs", error));

  // A directory switch must see edits already in progress, and future edits must use the new service.
  function enqueue<T>(operation: () => Promise<T>) {
    const result = pending.then(operation);
    pending = result.then(() => {}, () => {});
    return result;
  }

  function setDirectory(value: unknown) {
    return enqueue(async () => {
      if (typeof value !== "string" || !value.trim()) throw new Error("请选择本地数据目录，保存位置不可留空。");
      const requested = value.trim();
      assertSafeDataDirectory(requested, installedAppDir());
      const destination = new LocalDataService(path.resolve(requested));
      await destination.initialize(bundledDirectory, service);
      await destination.validateDirectory();
      const index = await loadInspirationCatalog(destination.directory);
      const saved = setSetting("localDataDir", destination.directory);
      service = destination;
      ready = Promise.resolve();
      catalog = Promise.resolve(index);
      return saved;
    });
  }

  function update(operation: (current: LocalDataService) => Promise<void>) {
    return enqueue(async () => {
      await ready;
      await operation(service);
      catalog = loadInspirationCatalog(service.directory);
      await catalog;
    });
  }

  ipcMain.handle("localData:selectDirectory", async () => {
    const result = await standbyDialog.showOpenDialog({
      properties: ["openDirectory", "createDirectory"],
      defaultPath: service.directory,
    });
    const selected = result.filePaths[0];
    return result.canceled || !selected ? null : setDirectory(selected);
  });
  ipcMain.handle("localData:list", (_event, request: LocalDataQuery) => enqueue(async () => {
    await ready;
    return service.list(request);
  }));
  ipcMain.handle("localData:series", (_event, request: LocalSeriesUpdate) => update(current => current.updateSeries(request)));
  ipcMain.handle("localData:category", (_event, request: LocalCategoryUpdate) => update(current => current.updateCategory(request)));
  ipcMain.handle("localData:update", (_event, request: LocalDataUpdate) => update(current => current.update(request)));
  ipcMain.handle("inspiration:search", async (_event, request: InspirationSearchRequest) => (await catalog).search(request));

  return {
    setDirectory,
    searchInspiration: async (args: Record<string, unknown>) => callMcpInspirationTool(args, await catalog),
  };
}
