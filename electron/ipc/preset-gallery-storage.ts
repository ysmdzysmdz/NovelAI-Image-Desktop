import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { PresetGallery, StylePromptPreviewImage } from "../../src/shared/types";
import { validatePresetGalleryLink } from "../../src/shared/preset-gallery";
import { atomicWriteFileSync, readWithBackupRecoverySync, rotateBackupsSync } from "./atomic-json-file";
import { canonicalDataPath } from "./update-output-protection";
import { toLocalMediaUrl } from "./local-media-protocol";

type StoredImage = Omit<StylePromptPreviewImage, "filePath" | "fileUrl"> & { fileName: string };
type StoredGallery = { version: 1; link?: string; linkIsDefault?: boolean; rows: Array<{ id: string; name?: string; images: StoredImage[] }> };
const extensions = new Set([".png", ".jpg", ".jpeg", ".webp"]);

function safeId(id: string) {
  if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,120}$/.test(id)) throw new Error("Invalid gallery id");
  return id;
}
export const presetGalleryDirectory = (root: string, presetId: string) => path.join(root, safeId(presetId));

function readStored(root: string, presetId: string): StoredGallery {
  const file = path.join(presetGalleryDirectory(root, presetId), "gallery.json");
  const parsed = readWithBackupRecoverySync<StoredGallery>(file, value => {
    const data = JSON.parse(value) as StoredGallery;
    if (!data || data.version !== 1 || !Array.isArray(data.rows)) throw new Error("Invalid gallery");
    if (data.link !== undefined) validatePresetGalleryLink(data.link);
    const rows = new Set<string>();
    for (const row of data.rows) {
      safeId(row.id);
      if (row.name !== undefined && typeof row.name !== "string") throw new Error("Invalid gallery row name");
      if (rows.has(row.id) || !Array.isArray(row.images) || row.images.length > 3) throw new Error("Invalid gallery row");
      rows.add(row.id);
      const ids = new Set<string>();
      for (const image of row.images) {
        safeId(image.id);
        if (ids.has(image.id) || typeof image.fileName !== "string" || image.fileName !== path.basename(image.fileName)
          || !extensions.has(path.extname(image.fileName).toLowerCase())) throw new Error("Invalid gallery image");
        ids.add(image.id);
      }
    }
    return data;
  }, value => JSON.stringify(value, null, 2));
  if (parsed) return parsed.value;
  if ([file, `${file}.bak`, `${file}.bak2`].some(item => fs.existsSync(item))) throw new Error(`作品图库读取失败，请检查或恢复备份：${file}`);
  return { version: 1, rows: [] };
}

function saveStored(root: string, presetId: string, data: StoredGallery) {
  const directory = presetGalleryDirectory(root, presetId);
  fs.mkdirSync(directory, { recursive: true });
  const file = path.join(directory, "gallery.json");
  rotateBackupsSync(file);
  atomicWriteFileSync(file, JSON.stringify(data, null, 2));
}

export function readPresetGallery(root: string, presetId: string): PresetGallery {
  const data = readStored(root, presetId);
  return { link: data.link, linkIsDefault: data.linkIsDefault, rows: data.rows.map(row => ({ id: row.id, name: row.name ?? "", images: row.images.flatMap(image => {
    const filePath = path.join(presetGalleryDirectory(root, presetId), row.id, image.fileName);
    if (!fs.existsSync(filePath)) return [];
    const { fileName: _fileName, ...metadata } = image;
    return [{ ...metadata, filePath, fileUrl: toLocalMediaUrl(filePath) }];
  }) })) };
}

export function savePresetGalleryLink(root: string, presetId: string, link: string, automatic = false) {
  const data = readStored(root, presetId);
  data.link = validatePresetGalleryLink(link);
  data.linkIsDefault = automatic;
  saveStored(root, presetId, data);
  return readPresetGallery(root, presetId);
}

export function addPresetGalleryRow(root: string, presetId: string) {
  const data = readStored(root, presetId);
  data.rows.push({ id: randomUUID(), name: "", images: [] });
  saveStored(root, presetId, data);
  return readPresetGallery(root, presetId);
}

export function savePresetGalleryRowName(root: string, presetId: string, rowId: string, name: string) {
  if (typeof name !== "string") throw new Error("Invalid gallery row name");
  const data = readStored(root, presetId);
  const row = data.rows.find(row => row.id === safeId(rowId));
  if (!row) throw new Error("作品图行不存在，请重新打开卡片。");
  row.name = name.trim();
  saveStored(root, presetId, data);
  return readPresetGallery(root, presetId);
}

export function movePresetGalleryRow(root: string, presetId: string, rowId: string, direction: -1 | 1) {
  if (direction !== -1 && direction !== 1) throw new Error("Invalid gallery row direction");
  const data = readStored(root, presetId);
  const index = data.rows.findIndex(row => row.id === safeId(rowId));
  if (index < 0) throw new Error("作品图行不存在，请重新打开卡片。");
  const target = index + direction;
  if (target < 0 || target >= data.rows.length) return readPresetGallery(root, presetId);
  [data.rows[index], data.rows[target]] = [data.rows[target], data.rows[index]];
  saveStored(root, presetId, data);
  return readPresetGallery(root, presetId);
}

export function reorderPresetGalleryImages(root: string, presetId: string, rowId: string, imageIds: string[]) {
  const data = readStored(root, presetId);
  const row = data.rows.find(row => row.id === safeId(rowId));
  if (!row) throw new Error("作品图行不存在，请重新打开卡片。");
  const directory = path.join(presetGalleryDirectory(root, presetId), row.id);
  const images = row.images.filter(image => fs.existsSync(path.join(directory, image.fileName)));
  if (!Array.isArray(imageIds) || imageIds.length !== images.length || new Set(imageIds).size !== images.length
    || imageIds.some(id => typeof id !== "string" || !images.some(image => image.id === id))) {
    throw new Error("Invalid gallery image order");
  }
  if (row.images.length === imageIds.length && row.images.every((image, index) => image.id === imageIds[index])) {
    return readPresetGallery(root, presetId);
  }
  row.images = imageIds.map(id => images.find(image => image.id === id)!);
  saveStored(root, presetId, data);
  return readPresetGallery(root, presetId);
}

export function copyPresetGalleryImages(root: string, presetId: string, rowId: string, sources: string[]) {
  const data = readStored(root, presetId);
  const row = data.rows.find(row => row.id === safeId(rowId));
  if (!row) throw new Error("作品图行不存在，请重新打开卡片。");
  const directory = path.join(presetGalleryDirectory(root, presetId), row.id);
  // Files removed outside the app no longer consume a slot.
  row.images = row.images.filter(image => fs.existsSync(path.join(directory, image.fileName)));
  fs.mkdirSync(directory, { recursive: true });
  const created: string[] = [];
  try {
    for (const source of sources) {
      if (row.images.length >= 3) break;
      const extension = path.extname(source).toLowerCase();
      if (!extensions.has(extension) || !fs.statSync(source).isFile()) continue;
      const id = randomUUID();
      const fileName = `${id}${extension}`;
      const target = path.join(directory, fileName);
      fs.copyFileSync(source, target, fs.constants.COPYFILE_EXCL);
      created.push(target);
      row.images.push({ id, fileName, name: path.basename(source), createdAt: new Date().toISOString() });
    }
    saveStored(root, presetId, data);
  } catch (error) {
    for (const file of created) fs.unlinkSync(file);
    throw error;
  }
  return readPresetGallery(root, presetId);
}

export async function removePresetGalleryItem(root: string, presetId: string, rowId: string, imageId: string | undefined, trash: (file: string) => Promise<void>) {
  const data = readStored(root, presetId);
  const row = data.rows.find(row => row.id === safeId(rowId));
  if (!row) return readPresetGallery(root, presetId);
  const directory = path.join(presetGalleryDirectory(root, presetId), row.id);
  if (imageId !== undefined) {
    const image = row.images.find(image => image.id === safeId(imageId));
    if (image) {
      const file = path.join(directory, image.fileName);
      if (fs.existsSync(file)) await trash(file);
      row.images = row.images.filter(item => item.id !== imageId);
    }
  } else {
    if (fs.existsSync(directory)) await trash(directory);
    data.rows = data.rows.filter(item => item.id !== rowId);
  }
  saveStored(root, presetId, data);
  return readPresetGallery(root, presetId);
}

export function relocatePresetGallery(source: string, target: string, copy: boolean, commit: () => void) {
  const from = canonicalDataPath(source), to = canonicalDataPath(target);
  if (from.toLowerCase() === to.toLowerCase()) { commit(); return; }
  const inside = (a: string, b: string) => { const rel = path.relative(a, b); return rel === "" || (!rel.startsWith(`..${path.sep}`) && rel !== ".." && !path.isAbsolute(rel)); };
  if (inside(from, to) || inside(to, from)) throw new Error("风格预设目录不能与当前目录互相包含。");
  fs.mkdirSync(target, { recursive: true });
  const probe = path.join(target, `.write-test-${randomUUID()}`);
  fs.writeFileSync(probe, "", { flag: "wx" });
  fs.unlinkSync(probe);
  const files: Array<{ source: string; target: string }> = [];
  if (copy && fs.existsSync(source)) for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    if (!entry.isDirectory() || !/^[a-zA-Z0-9_-]{1,120}$/.test(entry.name)
      || !fs.existsSync(path.join(source, entry.name, "gallery.json"))) continue;
    const data = readStored(source, entry.name);
    const add = (relative: string) => {
      const sourceFile = path.join(source, entry.name, relative), targetFile = path.join(target, entry.name, relative);
      if (!fs.existsSync(sourceFile)) return;
      if (fs.existsSync(targetFile)) {
        if (!fs.lstatSync(targetFile).isFile() || !fs.readFileSync(sourceFile).equals(fs.readFileSync(targetFile))) throw new Error(`目标目录已有不同的作品图或链接，请选择空目录：${targetFile}`);
      } else files.push({ source: sourceFile, target: targetFile });
    };
    for (const suffix of ["", ".bak", ".bak2"]) add(`gallery.json${suffix}`);
    for (const row of data.rows) for (const image of row.images) add(path.join(row.id, image.fileName));
  }
  const created: string[] = [];
  try {
    for (const file of files) {
      fs.mkdirSync(path.dirname(file.target), { recursive: true });
      fs.copyFileSync(file.source, file.target, fs.constants.COPYFILE_EXCL);
      created.push(file.target);
    }
    commit();
  } catch (error) {
    for (const file of created.reverse()) fs.unlinkSync(file);
    throw error;
  }
}
