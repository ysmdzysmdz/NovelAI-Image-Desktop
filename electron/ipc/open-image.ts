import { shell } from "electron";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { localMediaUrlToPath } from "./local-media-protocol";

export async function openImage(filePathOrUrl: string): Promise<{ ok: boolean; message?: string }> {
  try {
    if (typeof filePathOrUrl !== "string" || !filePathOrUrl) throw new Error("请选择本地图片。");
    const source = localMediaUrlToPath(filePathOrUrl)
      ?? (filePathOrUrl.startsWith("file://") ? fileURLToPath(filePathOrUrl) : filePathOrUrl);
    if (!path.isAbsolute(source)) throw new Error("只能打开本地图片。");
    const target = await fs.realpath(source);
    if (!/\.(png|jpe?g|webp|gif|bmp|avif|tiff?|ico)$/i.test(target) || !(await fs.stat(target)).isFile()) {
      throw new Error("只能打开本地图片文件。");
    }
    const message = await shell.openPath(target);
    return message ? { ok: false, message } : { ok: true };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
}
