"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerLocalGalleryIpc = registerLocalGalleryIpc;
const node_fs_1 = __importDefault(require("node:fs"));
const promises_1 = require("node:fs/promises");
const node_path_1 = __importDefault(require("node:path"));
const promises_2 = require("node:stream/promises");
const axios_1 = __importDefault(require("axios"));
const electron_1 = require("electron");
const tar_1 = require("tar");
const github_repository_1 = require("../../src/shared/github-repository");
const local_gallery_1 = require("../../src/shared/local-gallery");
const local_outfit_1 = require("../../src/shared/local-outfit");
const app_mode_1 = require("./app-mode");
const local_gallery_replies_1 = require("./local-gallery-replies");
const local_media_protocol_1 = require("./local-media-protocol");
const local_outfits_1 = require("./local-outfits");
const local_portraits_1 = require("./local-portraits");
const local_poses_1 = require("./local-poses");
const proxy_1 = require("./proxy");
const standby_dialog_1 = require("./standby-dialog");
const store_1 = require("./store");
const update_output_protection_1 = require("./update-output-protection");
const CODELOAD = "https://codeload.github.com";
const INSTALL_MARKER = ".novelai-image-desktop-gallery";
const MANIFESTS = ["portrait-zh.json", "pose-zh.json", ...Object.values(local_outfit_1.OUTFIT_MANIFESTS)];
function hasDatabase(directory) {
    return ["data", "img", "thumbs"].every(name => node_fs_1.default.lstatSync(node_path_1.default.join(directory, name), { throwIfNoEntry: false })?.isDirectory())
        && MANIFESTS.every(name => node_fs_1.default.lstatSync(node_path_1.default.join(directory, "data", name), { throwIfNoEntry: false })?.isFile());
}
function databaseDirectory(folder) {
    const downloaded = node_path_1.default.join(folder, local_gallery_1.LOCAL_GALLERY_FOLDER);
    if (node_fs_1.default.lstatSync(downloaded, { throwIfNoEntry: false })?.isDirectory() && hasDatabase(downloaded))
        return downloaded;
    return hasDatabase(folder) ? folder : null;
}
function activeDatabase() {
    const directory = databaseDirectory((0, store_1.getSetting)("localGalleryDir"));
    if (!directory)
        throw new Error("请在「设置 → 数据与存储」下载本地数据库或选择已有目录。");
    return directory;
}
function galleryImagePath(imageUrl) {
    const imagePath = typeof imageUrl === "string" ? (0, local_media_protocol_1.localMediaUrlToPath)(imageUrl) : null;
    if (!imagePath)
        throw new Error("请选择本地图片。");
    return imagePath;
}
function writableDirectory(folder) {
    (0, update_output_protection_1.assertSafeDataDirectory)(folder, (0, app_mode_1.installedAppDir)());
    return (0, update_output_protection_1.canonicalDataPath)(folder);
}
function downloadedDirectoryAvailable(directory) {
    const info = node_fs_1.default.lstatSync(directory, { throwIfNoEntry: false });
    if (!info)
        return true;
    return info.isDirectory()
        && node_fs_1.default.lstatSync(node_path_1.default.join(directory, INSTALL_MARKER), { throwIfNoEntry: false })?.isFile() === true;
}
function archiveExtractor(directory) {
    let archiveRoot;
    let rejected;
    const names = new Map();
    const stream = (0, tar_1.extract)({
        cwd: directory,
        strip: 1,
        strict: true,
        filter(name, entry) {
            const parts = name.replace(/\/$/, "").split("/");
            const valid = parts.every(part => part && !/[<>:"\\|?*\x00-\x1f]|[. ]$/.test(part)
                && !/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])$/i.test(part.split(".", 1)[0].trimEnd()));
            if (!valid || (archiveRoot && archiveRoot !== parts[0]) || !("type" in entry)
                || !["Directory", "File", "OldFile", "ContiguousFile"].includes(entry.type)
                || (parts.length === 1 && entry.type !== "Directory")) {
                rejected ??= name;
                return false;
            }
            archiveRoot = parts[0];
            if (parts[1]?.toLowerCase() === "data" && parts[2]?.toLowerCase() === local_gallery_replies_1.GALLERY_REPLIES_FILENAME)
                return false;
            let prefix = "";
            for (const part of parts.slice(1)) {
                prefix += (prefix ? "/" : "") + part;
                const key = prefix.toLowerCase();
                const previous = names.get(key);
                if (previous && previous !== prefix) {
                    rejected ??= name;
                    return false;
                }
                names.set(key, prefix);
            }
            return true;
        },
    });
    return { stream, rejectedPath: () => rejected };
}
async function downloadDatabase(folder, repository, onProgress) {
    const parent = writableDirectory(folder);
    const destination = node_path_1.default.join(parent, local_gallery_1.LOCAL_GALLERY_FOLDER);
    const checkDestination = () => {
        if (!downloadedDirectoryAvailable(destination)) {
            throw new Error(`同名目录已存在，请选择其他下载位置：${destination}`);
        }
    };
    checkDestination();
    await (0, promises_1.mkdir)(parent, { recursive: true });
    const stage = await (0, promises_1.mkdtemp)(node_path_1.default.join(parent, ".local-gallery-download-"));
    const incoming = node_path_1.default.join(stage, "incoming");
    const previous = node_path_1.default.join(stage, "previous");
    let keepPrevious = false;
    try {
        await (0, promises_1.mkdir)(incoming);
        const url = `${CODELOAD}/${repository}/tar.gz/HEAD`;
        const { data } = await axios_1.default.get(url, {
            ...await (0, proxy_1.sourceProxyConfig)((0, store_1.getSetting)("proxyForGitHubDownloads"), url),
            responseType: "stream",
            timeout: 60_000,
            maxRedirects: 0,
            onDownloadProgress: ({ loaded, total }) => onProgress({ loaded, total }),
        });
        const archive = archiveExtractor(incoming);
        await (0, promises_2.pipeline)(data, archive.stream);
        const rejected = archive.rejectedPath();
        if (rejected !== undefined)
            throw new Error(`仓库归档包含不支持的路径或文件类型：${rejected}`);
        if (!hasDatabase(incoming))
            throw new Error("下载的仓库缺少本地数据库文件。");
        for (const name of MANIFESTS) {
            const rows = JSON.parse(await (0, promises_1.readFile)(node_path_1.default.join(incoming, "data", name), "utf8"));
            if (!Array.isArray(rows) || !rows.length || rows.some(row => !row || typeof row.id !== "string")) {
                throw new Error(`数据库索引无效：${name}`);
            }
        }
        await (0, promises_1.writeFile)(node_path_1.default.join(incoming, INSTALL_MARKER), "NovelAI Image Desktop\n", { flag: "wx" });
        if ((0, store_1.getSetting)("localGalleryDir") !== folder || writableDirectory(folder) !== parent) {
            throw new Error("保存目录已更改，请重新下载。");
        }
        checkDestination();
        const replacing = node_fs_1.default.existsSync(destination);
        const currentDatabase = databaseDirectory(parent) ?? (replacing ? destination : null);
        if (currentDatabase)
            (0, local_gallery_replies_1.preserveGalleryAiReplies)(currentDatabase, incoming);
        if (replacing)
            node_fs_1.default.renameSync(destination, previous);
        try {
            node_fs_1.default.renameSync(incoming, destination);
        }
        catch (error) {
            if (replacing) {
                try {
                    node_fs_1.default.renameSync(previous, destination);
                }
                catch {
                    keepPrevious = true;
                    throw new Error(`安装数据库失败，原数据库保存在：${previous}`);
                }
            }
            throw error;
        }
    }
    catch (error) {
        if (!axios_1.default.isAxiosError(error))
            throw error;
        error.response?.data?.destroy?.();
        const status = error.response?.status;
        if (status === 404)
            throw new Error("GitHub 仓库为空或不可公开访问，请检查链接和默认分支。");
        throw new Error(`GitHub 数据库下载失败${status ? `（HTTP ${status}）` : `：${error.message}`}`);
    }
    finally {
        if (!keepPrevious)
            await (0, promises_1.rm)(stage, { recursive: true, force: true, maxRetries: 3 }).catch(error => {
                console.warn("[local-gallery] Could not remove temporary download", error);
            });
    }
}
function registerLocalGalleryIpc() {
    let progress = null;
    const replyGroups = new Map();
    function registerReplyGroup(key, urls) {
        const imagePaths = [...new Set(urls.map(galleryImagePath))];
        const group = { key, imagePaths };
        for (const imagePath of imagePaths)
            replyGroups.set(imagePath, group);
    }
    electron_1.ipcMain.handle("localPortraits:list", () => (0, local_portraits_1.loadLocalPortraits)(activeDatabase()));
    electron_1.ipcMain.handle("localPoses:list", () => (0, local_poses_1.loadLocalPoses)(activeDatabase()).then(poses => {
        for (const pose of poses)
            registerReplyGroup(`pose/${pose.id}`, pose.views.flatMap(view => [view.imageUrl, view.depthUrl]));
        return poses;
    }));
    electron_1.ipcMain.handle("localOutfits:list", (_event, collection) => (0, local_outfits_1.loadLocalOutfits)(activeDatabase(), collection).then(outfits => {
        if (collection === local_outfit_1.ANCIENT_CHINESE_OUTFIT_COLLECTION) {
            for (const outfit of outfits) {
                registerReplyGroup(`outfit/${collection}/${outfit.id}`, [outfit.imageUrl, ...outfit.views.map(view => view.imageUrl)]);
            }
        }
        return outfits;
    }));
    electron_1.ipcMain.handle("localGallery:readAiReply", (_event, imageUrl) => {
        const imagePath = galleryImagePath(imageUrl);
        return (0, local_gallery_replies_1.readGalleryAiReply)(activeDatabase(), imagePath, electron_1.app.getPath("userData"), replyGroups.get(imagePath));
    });
    electron_1.ipcMain.handle("localGallery:saveAiReply", (_event, imageUrl, reply) => {
        if (typeof reply !== "string")
            throw new Error("回答内容无效。");
        const imagePath = galleryImagePath(imageUrl);
        (0, local_gallery_replies_1.saveGalleryAiReply)(activeDatabase(), imagePath, reply, replyGroups.get(imagePath));
    });
    electron_1.ipcMain.handle("localGallery:status", () => ({
        databaseDirectory: databaseDirectory((0, store_1.getSetting)("localGalleryDir")), progress,
    }));
    electron_1.ipcMain.handle("localGallery:selectDir", async () => {
        const result = await standby_dialog_1.standbyDialog.showOpenDialog({
            defaultPath: (0, store_1.getSetting)("localGalleryDir"),
            properties: ["openDirectory", "createDirectory"],
        });
        return result.canceled || !result.filePaths[0] ? null : (0, store_1.setSetting)("localGalleryDir", result.filePaths[0]);
    });
    electron_1.ipcMain.handle("localGallery:resetDir", () => (0, store_1.setSetting)("localGalleryDir", (0, store_1.defaultLocalGalleryDir)()));
    electron_1.ipcMain.handle("localGallery:openDir", async () => {
        const folder = (0, store_1.getSetting)("localGalleryDir");
        const directory = databaseDirectory(folder) ?? writableDirectory(folder);
        await (0, promises_1.mkdir)(directory, { recursive: true });
        const error = await electron_1.shell.openPath(directory);
        if (error)
            throw new Error(error);
    });
    electron_1.ipcMain.handle("localGallery:download", async (event, folder, repositoryUrl) => {
        if (progress)
            throw new Error("数据库正在下载，请等待下载完成。");
        if (folder !== (0, store_1.getSetting)("localGalleryDir"))
            throw new Error("保存目录已更改，请重新下载。");
        const repository = (0, github_repository_1.parseGitHubRepository)(repositoryUrl);
        if (!repository)
            throw new Error("请输入有效的 GitHub 仓库 HTTPS 链接。");
        const updateProgress = (value) => {
            progress = value;
            if (!event.sender.isDestroyed())
                event.sender.send("localGallery:progress", value);
        };
        updateProgress({ loaded: 0 });
        let downloading = true;
        try {
            await downloadDatabase(folder, repository, value => { if (downloading)
                updateProgress(value); });
            replyGroups.clear();
            if (!event.sender.isDestroyed())
                event.sender.send("localGallery:installed");
        }
        finally {
            downloading = false;
            updateProgress(null);
        }
    });
}
//# sourceMappingURL=local-gallery.js.map