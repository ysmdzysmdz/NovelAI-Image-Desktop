import { shell } from "electron";
import { standbyDialog as dialog } from "./standby-dialog";
import fs from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";
import { getHistory, getSetting, setSetting } from "./store";
import type { WallpaperSaveResult } from "../../src/shared/wallpaper";

/** Exclusive copies preserve the original file, including its embedded metadata. */
export async function copyWallpaper(source: string, directory: string): Promise<WallpaperSaveResult> {
  if (!path.isAbsolute(directory)) throw new Error("壁纸目录必须为绝对路径。");
  if (typeof source !== "string" || !path.isAbsolute(source)) throw new Error("请选择本地图片。");
  if (!/\.(png|jpe?g|webp|gif|avif|tiff?|bmp)$/i.test(source) || !(await fs.stat(source)).isFile()) throw new Error("原图片不存在或格式不受支持。");
  await fs.mkdir(directory, { recursive: true });
  const parsed = path.parse(source);
  for (let index = 0; index < 10000; index++) {
    const target = path.join(directory, index === 0 ? parsed.base : `${parsed.name} (${index})${parsed.ext}`);
    try {
      await fs.copyFile(source, target, constants.COPYFILE_EXCL);
      return { filePath: target, alreadySaved: false };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const targetStat = await fs.lstat(target);
      if (targetStat.isFile() && !targetStat.isSymbolicLink()) {
        const [original, existing] = await Promise.all([fs.readFile(source), fs.readFile(target)]);
        if (original.equals(existing)) return { filePath: target, alreadySaved: true };
      }
    }
  }
  throw new Error("壁纸目录存在过多同名图片，请重命名后重试。");
}

let pending: Promise<unknown> = Promise.resolve();
function saveWallpaper(source: () => string): Promise<WallpaperSaveResult> {
  const result = pending.then(() => copyWallpaper(source(), getSetting("wallpaperDir")));
  pending = result.catch(() => undefined);
  return result;
}

export function favoriteWallpaper(id: string): Promise<WallpaperSaveResult> {
  return saveWallpaper(() => {
    const item = getHistory().find(item => item.id === id);
    if (!item) throw new Error("图片不存在，请刷新缩略图后重试。");
    return item.filePath;
  });
}

export function favoriteWallpaperFile(filePath: string): Promise<WallpaperSaveResult> {
  return saveWallpaper(() => filePath);
}

export async function selectWallpaperDir() {
  const result = await dialog.showOpenDialog({ title: "选择壁纸目录", defaultPath: getSetting("wallpaperDir"), properties: ["openDirectory", "createDirectory"] });
  if (result.canceled || !result.filePaths.length) return null;
  return setSetting("wallpaperDir", result.filePaths[0]);
}

export async function openWallpaperDir() {
  const directory = getSetting("wallpaperDir");
  await fs.mkdir(directory, { recursive: true });
  const error = await shell.openPath(directory);
  if (error) throw new Error(error);
}
