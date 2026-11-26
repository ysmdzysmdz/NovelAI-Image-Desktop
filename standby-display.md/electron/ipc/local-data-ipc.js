"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerLocalDataIpc = registerLocalDataIpc;
const electron_1 = require("electron");
const node_path_1 = __importDefault(require("node:path"));
const github_repository_1 = require("../../src/shared/github-repository");
const inspiration_tools_1 = require("../mcp/inspiration-tools");
const app_mode_1 = require("./app-mode");
const inspiration_catalog_1 = require("./inspiration-catalog");
const inspiration_download_1 = require("./inspiration-download");
const local_data_1 = require("./local-data");
const standby_dialog_1 = require("./standby-dialog");
const store_1 = require("./store");
const update_output_protection_1 = require("./update-output-protection");
function registerLocalDataIpc() {
    const indexDirectory = (directory) => (0, inspiration_catalog_1.loadInspirationCatalog)(directory, { allowMissing: true });
    let service = new local_data_1.LocalDataService((0, store_1.getSetting)("localDataDir"));
    let ready = service.initialize();
    let catalog = ready.then(() => indexDirectory(service.directory));
    let pending = catalog.then(() => { }, error => console.error("[inspiration] Failed to load local CSVs", error));
    let downloading = false;
    // A directory switch must see edits already in progress, and future edits must use the new service.
    function enqueue(operation) {
        const result = pending.then(operation);
        pending = result.then(() => { }, () => { });
        return result;
    }
    function setDirectory(value) {
        return enqueue(async () => {
            if (typeof value !== "string" || !value.trim())
                throw new Error("请选择本地数据目录，保存位置不可留空。");
            const requested = value.trim();
            (0, update_output_protection_1.assertSafeDataDirectory)(requested, (0, app_mode_1.installedAppDir)());
            const destination = new local_data_1.LocalDataService(node_path_1.default.resolve(requested));
            await destination.initialize();
            await destination.validateDirectory();
            const index = await indexDirectory(destination.directory);
            const saved = (0, store_1.setSetting)("localDataDir", destination.directory);
            service = destination;
            ready = Promise.resolve();
            catalog = Promise.resolve(index);
            return saved;
        });
    }
    function update(operation) {
        return enqueue(async () => {
            await ready;
            await operation(service);
            catalog = indexDirectory(service.directory);
            await catalog;
        });
    }
    electron_1.ipcMain.handle("localData:selectDirectory", async () => {
        const result = await standby_dialog_1.standbyDialog.showOpenDialog({
            properties: ["openDirectory", "createDirectory"],
            defaultPath: service.directory,
        });
        const selected = result.filePaths[0];
        return result.canceled || !selected ? null : setDirectory(selected);
    });
    electron_1.ipcMain.handle("localData:resetDirectory", () => setDirectory((0, store_1.defaultLocalDataDir)()));
    electron_1.ipcMain.handle("localData:openDirectory", () => enqueue(async () => {
        await ready;
        const error = await electron_1.shell.openPath(service.directory);
        if (error)
            throw new Error(error);
    }));
    electron_1.ipcMain.handle("localData:availableSources", () => enqueue(() => Promise.resolve(service.availableSources())));
    electron_1.ipcMain.handle("localData:download", async (event, directory, repositoryUrl) => {
        if (downloading)
            throw new Error("灵感胶囊数据库正在下载，请等待下载完成。");
        if (directory !== service.directory)
            throw new Error("保存目录已更改，请重新下载。");
        const repository = (0, github_repository_1.parseGitHubRepository)(repositoryUrl);
        if (!repository)
            throw new Error("请输入有效的 GitHub 仓库 HTTPS 链接。");
        (0, update_output_protection_1.assertSafeDataDirectory)(directory, (0, app_mode_1.installedAppDir)());
        const original = (0, update_output_protection_1.canonicalDataPath)(directory);
        downloading = true;
        try {
            const files = await (0, inspiration_download_1.downloadInspirationCsvs)(repository, (0, store_1.getSetting)("proxyForGitHubDownloads"));
            await enqueue(async () => {
                if (service.directory !== directory || (0, update_output_protection_1.canonicalDataPath)(directory) !== original) {
                    throw new Error("保存目录已更改，请重新下载。");
                }
                (0, update_output_protection_1.assertSafeDataDirectory)(directory, (0, app_mode_1.installedAppDir)());
                await service.installCsvs(files);
                ready = Promise.resolve();
                catalog = indexDirectory(directory);
                await catalog;
            });
            if (!event.sender.isDestroyed())
                event.sender.send("localData:downloaded");
        }
        finally {
            downloading = false;
        }
    });
    electron_1.ipcMain.handle("localData:list", (_event, request) => enqueue(async () => {
        await ready;
        return service.list(request);
    }));
    electron_1.ipcMain.handle("localData:series", (_event, request) => update(current => current.updateSeries(request)));
    electron_1.ipcMain.handle("localData:category", (_event, request) => update(current => current.updateCategory(request)));
    electron_1.ipcMain.handle("localData:update", (_event, request) => update(current => current.update(request)));
    electron_1.ipcMain.handle("inspiration:search", async (_event, request) => (await catalog).search(request));
    return {
        setDirectory,
        searchInspiration: async (args) => (0, inspiration_tools_1.callMcpInspirationTool)(args, await catalog),
    };
}
//# sourceMappingURL=local-data-ipc.js.map