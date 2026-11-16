import { app, nativeImage, type BrowserWindow } from "electron";
import { standbyDialog as dialog } from "./standby-dialog";
import fs from "node:fs/promises";
import path from "node:path";
import { getSetting, setSetting } from "./store";
import { toLocalMediaUrl } from "./local-media-protocol";

export async function getStandbyBackground(): Promise<string> {
  const file = getSetting("standbyBackgroundImage");
  if (!file) return "";
  try { await fs.access(file); return toLocalMediaUrl(file); }
  catch { return ""; }
}

export async function selectStandbyBackground(win: BrowserWindow): Promise<string | null> {
  const result = await dialog.showOpenDialog(win, {
    title: "选择待机背景", properties: ["openFile"],
    filters: [{ name: "图片", extensions: ["png", "jpg", "jpeg", "webp", "bmp"] }],
  });
  if (result.canceled || !result.filePaths[0]) return null;
  let image = nativeImage.createFromPath(result.filePaths[0]);
  if (image.isEmpty()) throw new Error("无法读取这张图片，请选择其他图片。");
  const size = image.getSize();
  if (Math.max(size.width, size.height) > 3840) {
    image = image.resize(size.width >= size.height ? { width: 3840 } : { height: 3840 });
  }
  const directory = path.join(app.getPath("userData"), "standby");
  await fs.mkdir(directory, { recursive: true });
  const file = path.join(directory, `background-${Date.now()}.png`);
  await fs.writeFile(file, image.toPNG());
  const previous = getSetting("standbyBackgroundImage");
  setSetting("standbyBackgroundImage", file);
  if (previous && path.dirname(previous) === directory && previous !== file) await fs.unlink(previous).catch(() => undefined);
  return toLocalMediaUrl(file);
}
