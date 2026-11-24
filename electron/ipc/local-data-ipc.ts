import { ipcMain, shell } from "electron";
import path from "node:path";
import { parseGitHubRepository } from "../../src/shared/github-repository";
import type { InspirationSearchRequest } from "../../src/shared/inspiration";
import type { LocalCategoryUpdate, LocalDataQuery, LocalDataUpdate, LocalSeriesUpdate } from "../../src/shared/local-data";
import { callMcpInspirationTool } from "../mcp/inspiration-tools";
import { installedAppDir } from "./app-mode";
import { loadInspirationCatalog } from "./inspiration-catalog";
import { downloadInspirationCsvs } from "./inspiration-download";
import { LocalDataService } from "./local-data";
import { standbyDialog } from "./standby-dialog";
import { defaultLocalDataDir, getSetting, setSetting } from "./store";
import { assertSafeDataDirectory, canonicalDataPath } from "./update-output-protection";

export function registerLocalDataIpc() {
  const indexDirectory = (directory: string) => loadInspirationCatalog(directory, { allowMissing: true });
  let service = new LocalDataService(getSetting("localDataDir"));
  let ready = service.initialize();
  let catalog = ready.then(() => indexDirectory(service.directory));
  let pending = catalog.then(() => {}, error => console.error("[inspiration] Failed to load local CSVs", error));
  let downloading = false;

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
      await destination.initialize();
      await destination.validateDirectory();
      const index = await indexDirectory(destination.directory);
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
      catalog = indexDirectory(service.directory);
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
  ipcMain.handle("localData:resetDirectory", () => setDirectory(defaultLocalDataDir()));
  ipcMain.handle("localData:openDirectory", () => enqueue(async () => {
    await ready;
    const error = await shell.openPath(service.directory);
    if (error) throw new Error(error);
  }));
  ipcMain.handle("localData:availableSources", () => enqueue(() => Promise.resolve(service.availableSources())));
  ipcMain.handle("localData:download", async (event, directory: string, repositoryUrl: string) => {
    if (downloading) throw new Error("灵感胶囊数据库正在下载，请等待下载完成。");
    if (directory !== service.directory) throw new Error("保存目录已更改，请重新下载。");
    const repository = parseGitHubRepository(repositoryUrl);
    if (!repository) throw new Error("请输入有效的 GitHub 仓库 HTTPS 链接。");
    assertSafeDataDirectory(directory, installedAppDir());
    const original = canonicalDataPath(directory);
    downloading = true;
    try {
      const files = await downloadInspirationCsvs(repository, getSetting("proxyForGitHubDownloads"));
      await enqueue(async () => {
        if (service.directory !== directory || canonicalDataPath(directory) !== original) {
          throw new Error("保存目录已更改，请重新下载。");
        }
        assertSafeDataDirectory(directory, installedAppDir());
        await service.installCsvs(files);
        ready = Promise.resolve();
        catalog = indexDirectory(directory);
        await catalog;
      });
      if (!event.sender.isDestroyed()) event.sender.send("localData:downloaded");
    } finally {
      downloading = false;
    }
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
