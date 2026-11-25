import fs from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import axios from "axios";
import { app, ipcMain, shell } from "electron";
import { extract } from "tar";
import { parseGitHubRepository } from "../../src/shared/github-repository";
import { LOCAL_GALLERY_FOLDER, type LocalGalleryProgress, type LocalGalleryStatus } from "../../src/shared/local-gallery";
import { ANCIENT_CHINESE_OUTFIT_COLLECTION, OUTFIT_MANIFESTS, type OutfitCollection } from "../../src/shared/local-outfit";
import { installedAppDir } from "./app-mode";
import { GALLERY_REPLIES_FILENAME, preserveGalleryAiReplies, readGalleryAiReply, saveGalleryAiReply, type GalleryReplyGroup } from "./local-gallery-replies";
import { localMediaUrlToPath } from "./local-media-protocol";
import { loadLocalOutfits } from "./local-outfits";
import { loadLocalPortraits } from "./local-portraits";
import { loadLocalPoses } from "./local-poses";
import { sourceProxyConfig } from "./proxy";
import { standbyDialog } from "./standby-dialog";
import { defaultLocalGalleryDir, getSetting, setSetting } from "./store";
import { assertSafeDataDirectory, canonicalDataPath } from "./update-output-protection";

const CODELOAD = "https://codeload.github.com";
const INSTALL_MARKER = ".novelai-image-desktop-gallery";
const MANIFESTS = ["portrait-zh.json", "pose-zh.json", ...Object.values(OUTFIT_MANIFESTS)];

function hasDatabase(directory: string): boolean {
  return ["data", "img", "thumbs"].every(name => fs.lstatSync(path.join(directory, name), { throwIfNoEntry: false })?.isDirectory())
    && MANIFESTS.every(name => fs.lstatSync(path.join(directory, "data", name), { throwIfNoEntry: false })?.isFile());
}

function databaseDirectory(folder: string): string | null {
  const downloaded = path.join(folder, LOCAL_GALLERY_FOLDER);
  if (fs.lstatSync(downloaded, { throwIfNoEntry: false })?.isDirectory() && hasDatabase(downloaded)) return downloaded;
  return hasDatabase(folder) ? folder : null;
}

function activeDatabase(): string {
  const directory = databaseDirectory(getSetting("localGalleryDir"));
  if (!directory) throw new Error("请在「设置 → 数据与存储」下载本地数据库或选择已有目录。");
  return directory;
}

function galleryImagePath(imageUrl: unknown): string {
  const imagePath = typeof imageUrl === "string" ? localMediaUrlToPath(imageUrl) : null;
  if (!imagePath) throw new Error("请选择本地图片。");
  return imagePath;
}

function writableDirectory(folder: string): string {
  assertSafeDataDirectory(folder, installedAppDir());
  return canonicalDataPath(folder);
}

function downloadedDirectoryAvailable(directory: string): boolean {
  const info = fs.lstatSync(directory, { throwIfNoEntry: false });
  if (!info) return true;
  return info.isDirectory()
    && fs.lstatSync(path.join(directory, INSTALL_MARKER), { throwIfNoEntry: false })?.isFile() === true;
}

function archiveExtractor(directory: string) {
  let archiveRoot: string | undefined;
  let rejected: string | undefined;
  const names = new Map<string, string>();
  const stream = extract({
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
      if (parts[1]?.toLowerCase() === "data" && parts[2]?.toLowerCase() === GALLERY_REPLIES_FILENAME) return false;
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

async function downloadDatabase(
  folder: string, repository: string, onProgress: (progress: LocalGalleryProgress) => void,
) {
  const parent = writableDirectory(folder);
  const destination = path.join(parent, LOCAL_GALLERY_FOLDER);
  const checkDestination = () => {
    if (!downloadedDirectoryAvailable(destination)) {
      throw new Error(`同名目录已存在，请选择其他下载位置：${destination}`);
    }
  };
  checkDestination();
  await mkdir(parent, { recursive: true });
  const stage = await mkdtemp(path.join(parent, ".local-gallery-download-"));
  const incoming = path.join(stage, "incoming");
  const previous = path.join(stage, "previous");
  let keepPrevious = false;
  try {
    await mkdir(incoming);
    const url = `${CODELOAD}/${repository}/tar.gz/HEAD`;
    const { data } = await axios.get<Readable>(url, {
      ...await sourceProxyConfig(getSetting("proxyForGitHubDownloads"), url),
      responseType: "stream",
      timeout: 60_000,
      maxRedirects: 0,
      onDownloadProgress: ({ loaded, total }) => onProgress({ loaded, total }),
    });
    const archive = archiveExtractor(incoming);
    await pipeline(data, archive.stream);
    const rejected = archive.rejectedPath();
    if (rejected !== undefined) throw new Error(`仓库归档包含不支持的路径或文件类型：${rejected}`);
    if (!hasDatabase(incoming)) throw new Error("下载的仓库缺少本地数据库文件。");
    for (const name of MANIFESTS) {
      const rows: unknown = JSON.parse(await readFile(path.join(incoming, "data", name), "utf8"));
      if (!Array.isArray(rows) || !rows.length || rows.some(row => !row || typeof row.id !== "string")) {
        throw new Error(`数据库索引无效：${name}`);
      }
    }
    await writeFile(path.join(incoming, INSTALL_MARKER), "NovelAI Image Desktop\n", { flag: "wx" });

    if (getSetting("localGalleryDir") !== folder || writableDirectory(folder) !== parent) {
      throw new Error("保存目录已更改，请重新下载。");
    }
    checkDestination();
    const replacing = fs.existsSync(destination);
    const currentDatabase = databaseDirectory(parent) ?? (replacing ? destination : null);
    if (currentDatabase) preserveGalleryAiReplies(currentDatabase, incoming);
    if (replacing) fs.renameSync(destination, previous);
    try {
      fs.renameSync(incoming, destination);
    } catch (error) {
      if (replacing) {
        try { fs.renameSync(previous, destination); }
        catch {
          keepPrevious = true;
          throw new Error(`安装数据库失败，原数据库保存在：${previous}`);
        }
      }
      throw error;
    }
  } catch (error) {
    if (!axios.isAxiosError<Readable>(error)) throw error;
    error.response?.data?.destroy?.();
    const status = error.response?.status;
    if (status === 404) throw new Error("GitHub 仓库为空或不可公开访问，请检查链接和默认分支。");
    throw new Error(`GitHub 数据库下载失败${status ? `（HTTP ${status}）` : `：${error.message}`}`);
  } finally {
    if (!keepPrevious) await rm(stage, { recursive: true, force: true, maxRetries: 3 }).catch(error => {
      console.warn("[local-gallery] Could not remove temporary download", error);
    });
  }
}

export function registerLocalGalleryIpc() {
  let progress: LocalGalleryProgress | null = null;
  const replyGroups = new Map<string, GalleryReplyGroup>();

  function registerReplyGroup(key: string, urls: string[]) {
    const imagePaths = [...new Set(urls.map(galleryImagePath))];
    const group = { key, imagePaths };
    for (const imagePath of imagePaths) replyGroups.set(imagePath, group);
  }

  ipcMain.handle("localPortraits:list", () => loadLocalPortraits(activeDatabase()));
  ipcMain.handle("localPoses:list", () => loadLocalPoses(activeDatabase()).then(poses => {
    for (const pose of poses) registerReplyGroup(`pose/${pose.id}`, pose.views.flatMap(view => [view.imageUrl, view.depthUrl]));
    return poses;
  }));
  ipcMain.handle("localOutfits:list", (_event, collection: OutfitCollection) => loadLocalOutfits(activeDatabase(), collection).then(outfits => {
    if (collection === ANCIENT_CHINESE_OUTFIT_COLLECTION) {
      for (const outfit of outfits) {
        registerReplyGroup(`outfit/${collection}/${outfit.id}`, [outfit.imageUrl, ...outfit.views.map(view => view.imageUrl)]);
      }
    }
    return outfits;
  }));
  ipcMain.handle("localGallery:readAiReply", (_event, imageUrl: unknown) => {
    const imagePath = galleryImagePath(imageUrl);
    return readGalleryAiReply(activeDatabase(), imagePath, app.getPath("userData"), replyGroups.get(imagePath));
  });
  ipcMain.handle("localGallery:saveAiReply", (_event, imageUrl: unknown, reply: unknown) => {
    if (typeof reply !== "string") throw new Error("回答内容无效。");
    const imagePath = galleryImagePath(imageUrl);
    saveGalleryAiReply(activeDatabase(), imagePath, reply, replyGroups.get(imagePath));
  });
  ipcMain.handle("localGallery:status", (): LocalGalleryStatus => ({
    databaseDirectory: databaseDirectory(getSetting("localGalleryDir")), progress,
  }));
  ipcMain.handle("localGallery:selectDir", async () => {
    const result = await standbyDialog.showOpenDialog({
      defaultPath: getSetting("localGalleryDir"),
      properties: ["openDirectory", "createDirectory"],
    });
    return result.canceled || !result.filePaths[0] ? null : setSetting("localGalleryDir", result.filePaths[0]);
  });
  ipcMain.handle("localGallery:resetDir", () => setSetting("localGalleryDir", defaultLocalGalleryDir()));
  ipcMain.handle("localGallery:openDir", async () => {
    const folder = getSetting("localGalleryDir");
    const directory = databaseDirectory(folder) ?? writableDirectory(folder);
    await mkdir(directory, { recursive: true });
    const error = await shell.openPath(directory);
    if (error) throw new Error(error);
  });
  ipcMain.handle("localGallery:download", async (event, folder: string, repositoryUrl: string) => {
    if (progress) throw new Error("数据库正在下载，请等待下载完成。");
    if (folder !== getSetting("localGalleryDir")) throw new Error("保存目录已更改，请重新下载。");
    const repository = parseGitHubRepository(repositoryUrl);
    if (!repository) throw new Error("请输入有效的 GitHub 仓库 HTTPS 链接。");
    const updateProgress = (value: LocalGalleryProgress | null) => {
      progress = value;
      if (!event.sender.isDestroyed()) event.sender.send("localGallery:progress", value);
    };
    updateProgress({ loaded: 0 });
    let downloading = true;
    try {
      await downloadDatabase(folder, repository, value => { if (downloading) updateProgress(value); });
      replyGroups.clear();
      if (!event.sender.isDestroyed()) event.sender.send("localGallery:installed");
    } finally {
      downloading = false;
      updateProgress(null);
    }
  });
}
