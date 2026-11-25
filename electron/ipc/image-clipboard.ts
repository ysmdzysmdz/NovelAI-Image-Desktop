import { app, clipboard, nativeImage } from "electron";
import sharp from "sharp";
import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { MAX_IMAGE_BYTES, MAX_IMAGE_PIXELS, processableImage, validateImage } from "./image-codec";
import { localMediaUrlToPath } from "./local-media-protocol";
import { copyPngToWindowsClipboard } from "./windows-png-clipboard";

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const pngClipboardFormat = process.platform === "win32" ? "PNG" : process.platform === "darwin" ? "public.png" : "image/png";
const isPng = (bytes: Buffer) => bytes.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE);

/** Preserve original PNG metadata alongside pixels for ordinary image paste. */
export async function copyImageToClipboard(filePath: string): Promise<void> {
  if (typeof filePath !== "string" || !path.isAbsolute(filePath)
    || !/\.(png|jpe?g|webp|gif|avif|tiff?|bmp)$/i.test(filePath)) throw new Error("请选择本地图片。");
  const stat = await fs.stat(filePath);
  if (!stat.isFile() || stat.size > MAX_IMAGE_BYTES) throw new Error("图片不存在或超过 32 MB。");
  const bytes = await fs.readFile(filePath);
  let image = nativeImage.createFromBuffer(await processableImage(bytes));
  if (image.isEmpty()) {
    const png = await sharp(bytes, { limitInputPixels: MAX_IMAGE_PIXELS, pages: 1 }).rotate().png().toBuffer();
    image = nativeImage.createFromBuffer(png);
  }
  const size = image.getSize();
  if (image.isEmpty() || size.width * size.height > MAX_IMAGE_PIXELS) throw new Error("无法复制图片，或图片超过 64 百万像素。");
  if (isPng(bytes)) {
    if (process.platform === "win32") await copyPngToWindowsClipboard(bytes);
    else clipboard.writeBuffer(pngClipboardFormat, bytes);
  } else clipboard.writeImage(image);
}

export async function copyLocalMediaToClipboard(url: unknown, target: unknown): Promise<void> {
  const filePath = typeof url === "string" ? localMediaUrlToPath(url) : null;
  if (!filePath || (target !== "image" && target !== "path")) throw new Error("请选择本地图片。");
  if (target === "path") clipboard.writeText(filePath);
  else await copyImageToClipboard(filePath);
}

/** Called only on an explicit paste gesture, never polled in the background. */
export async function readClipboardImageFiles(): Promise<Array<{name:string;bytes:Uint8Array}>> {
  // Read encoded PNG before nativeImage, which loses embedded generation data.
  const png = clipboard.readBuffer(pngClipboardFormat);
  if (isPng(png)) {
    await validateImage(png);
    return [{name:"clipboard.png",bytes:png}];
  }
  const image = clipboard.readImage();
  if (!image.isEmpty()) {
    const size = image.getSize();
    if (size.width * size.height > MAX_IMAGE_PIXELS) throw new Error("Clipboard image exceeds 64 megapixels");
    const bytes = image.toPNG();
    if (bytes.length > MAX_IMAGE_BYTES) throw new Error("Clipboard image exceeds 32 MB");
    return [{name:"clipboard.png",bytes}];
  }
  if (!clipboard.availableFormats().includes("FileNameW")) return [];
  const file = clipboard.readBuffer("FileNameW").toString("utf16le").replace(/\0+$/, "");
  if (!path.isAbsolute(file) || !/\.(png|jpe?g|webp|gif|avif)$/i.test(file)) return [];
  const stat = await fs.stat(file);
  if (!stat.isFile() || stat.size > MAX_IMAGE_BYTES) return [];
  return [{name:path.basename(file),bytes:await fs.readFile(file)}];
}

export async function savePastedImageFiles(raw: unknown) {
  if (!Array.isArray(raw) || raw.length > 16) throw new Error("Paste up to 16 images at a time");
  const inputs = raw.map((value) => {
    if (!value || !(value.bytes instanceof Uint8Array)) throw new Error("Invalid image bytes");
    return Buffer.from(value.bytes);
  });
  if (inputs.reduce((sum,b)=>sum+b.length,0) > 64 * 1024 * 1024) throw new Error("Clipboard images exceed 64 MB");
  const metadata = await Promise.all(inputs.map(validateImage));
  // Keep inputs available throughout the session; main clears them on will-quit.
  const directory = path.join(app.getPath("userData"), "image-inputs");
  await fs.mkdir(directory, {recursive:true});
  const saved: string[] = [];
  try {
    for (let i=0;i<inputs.length;i++) {
      const file = path.join(directory, `${randomUUID()}.${metadata[i].extension}`);
      await fs.writeFile(file, inputs[i], {flag:"wx"}); saved.push(file);
    }
    return saved;
  } catch (error) {
    await Promise.all(saved.map(file=>fs.unlink(file).catch(()=>{}))); throw error;
  }
}
