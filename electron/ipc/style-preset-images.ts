import { shell } from "electron";
import { standbyDialog as dialog } from "./standby-dialog";
import fs from "fs";
import path from "path";
import { randomUUID } from "crypto";
import { toLocalMediaUrl } from "./local-media-protocol";
import type { StylePromptPreviewImage } from "../../src/shared/types";
import { getSetting, setSetting } from "./store";
import { defaultPresetImageDirectory, presetImageStorageId } from "./preset-image-directory";
import { readPresetLibrary } from "./preset-library";

const MAX_PREVIEW_IMAGES = 3;
const SUPPORTED_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp"]);

export function stylePromptPreviewDirectory(
  presetId: string,
  userDataRoot?: string,
) {
  const safeId = presetImageStorageId(presetId);
  if (!safeId) throw new Error("Invalid style preset id.");
  const root = userDataRoot === undefined ? getSetting("presetImageDir") : defaultPresetImageDirectory(userDataRoot);
  return path.join(root, safeId);
}

function storedPreviewImages(presetId: string, userDataRoot?: string) {
  const library = userDataRoot === undefined
    ? { stylePromptPresets: getSetting("stylePromptPresets"), positivePromptPresets: getSetting("positivePromptPresets") }
    : readPresetLibrary(defaultPresetImageDirectory(userDataRoot));
  const storageId = presetImageStorageId(presetId);
  return library?.stylePromptPresets.find(preset => presetImageStorageId(preset.id) === storageId)?.previewImages
    ?? library?.positivePromptPresets.find(preset => presetImageStorageId(`positive-prompt-${preset.id}`) === storageId)?.previewImages
    ?? [];
}

/** Save through the store so presets.json remains the only image metadata file. */
function savePreviewImages(presetId: string, images: StylePromptPreviewImage[], userDataRoot?: string) {
  if (userDataRoot !== undefined) return;
  const storageId = presetImageStorageId(presetId);
  const styles = getSetting("stylePromptPresets");
  if (styles.some(preset => presetImageStorageId(preset.id) === storageId)) {
    setSetting("stylePromptPresets", styles.map(preset => presetImageStorageId(preset.id) === storageId
      ? { ...preset, previewImages: images } : preset));
    return;
  }
  const prompts = getSetting("positivePromptPresets");
  if (prompts.some(preset => presetImageStorageId(`positive-prompt-${preset.id}`) === storageId)) {
    setSetting("positivePromptPresets", prompts.map(preset => presetImageStorageId(`positive-prompt-${preset.id}`) === storageId
      ? { ...preset, previewImages: images } : preset));
  }
}

function normalizeStoredImage(
  image: Partial<StylePromptPreviewImage>,
  directory: string,
): StylePromptPreviewImage | null {
  if (typeof image.id !== "string" || !image.id.trim()) return null;
  const safeId = image.id.trim().replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safeId) return null;
  const matchingFile = fs.existsSync(directory)
    ? fs.readdirSync(directory).find((name) => {
        const parsed = path.parse(name);
        return parsed.name === safeId && SUPPORTED_EXTENSIONS.has(parsed.ext.toLowerCase())
          && fs.lstatSync(path.join(directory, name)).isFile();
      })
    : undefined;
  if (!matchingFile) return null;
  const filePath = path.join(directory, matchingFile);
  return {
    id: safeId,
    name:
      typeof image.name === "string" && image.name.trim()
        ? image.name.trim()
        : matchingFile,
    filePath,
    fileUrl: toLocalMediaUrl(filePath),
    createdAt:
      typeof image.createdAt === "string" && image.createdAt
        ? image.createdAt
        : fs.statSync(filePath).mtime.toISOString(),
  };
}

/**
 * Reconnect preview files using presets.json and caller metadata. Directory
 * scanning also restores orphaned files without creating per-preset manifests.
 */
export function reconcileStylePromptPreviewImages(
  presetId: string,
  knownImages: StylePromptPreviewImage[] = [],
  userDataRoot?: string,
): StylePromptPreviewImage[] {
  const directory = stylePromptPreviewDirectory(presetId, userDataRoot);
  if (!fs.existsSync(directory)) return [];

  const candidates = [...knownImages, ...storedPreviewImages(presetId, userDataRoot)];
  const restored = new Map<string, StylePromptPreviewImage>();
  for (const candidate of candidates) {
    const normalized = normalizeStoredImage(candidate, directory);
    if (normalized && !restored.has(normalized.id)) restored.set(normalized.id, normalized);
  }
  const orphaned: StylePromptPreviewImage[] = [];
  const seen = new Set(restored.keys());
  for (const name of fs.readdirSync(directory)) {
    const parsed = path.parse(name);
    if (!SUPPORTED_EXTENSIONS.has(parsed.ext.toLowerCase()) || seen.has(parsed.name)) continue;
    const filePath = path.join(directory, name);
    const stats = fs.lstatSync(filePath);
    if (!stats.isFile()) continue;
    seen.add(parsed.name);
    orphaned.push({
      id: parsed.name,
      name,
      filePath,
      fileUrl: toLocalMediaUrl(filePath),
      createdAt: stats.mtime.toISOString(),
    });
  }
  // Metadata array order is the user's saved order. Only orphaned files need
  // a time-based fallback, and newly discovered files follow the saved images.
  orphaned.sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  const images = [...restored.values(), ...orphaned].slice(0, MAX_PREVIEW_IMAGES);
  return images;
}

export function copyStylePromptPreviewImages(
  sourcePaths: string[],
  presetId: string,
  availableSlots: number,
  userDataRoot?: string,
): StylePromptPreviewImage[] {
  const directory = stylePromptPreviewDirectory(presetId, userDataRoot);
  fs.mkdirSync(directory, { recursive: true });
  const existing = reconcileStylePromptPreviewImages(presetId, [], userDataRoot);
  const count = Math.max(
    0,
    Math.min(MAX_PREVIEW_IMAGES - existing.length, Math.floor(availableSlots)),
  );
  if (count === 0) return [];
  const copied: StylePromptPreviewImage[] = [];
  try {
    for (const sourcePath of sourcePaths.slice(0, count)) {
      const extension = path.extname(sourcePath).toLowerCase();
      if (!SUPPORTED_EXTENSIONS.has(extension) || !fs.existsSync(sourcePath)) continue;
      const id = randomUUID();
      const filePath = path.join(directory, `${id}${extension}`);
      fs.copyFileSync(sourcePath, filePath, fs.constants.COPYFILE_EXCL);
      copied.push({
        id,
        name: path.basename(sourcePath),
        filePath,
        fileUrl: toLocalMediaUrl(filePath),
        createdAt: new Date().toISOString(),
      });
    }
    if (copied.length) savePreviewImages(presetId, [...existing, ...copied], userDataRoot);
  } catch (error) {
    for (const image of copied) {
      try { fs.unlinkSync(image.filePath); } catch { /* The original source remains intact. */ }
    }
    throw error;
  }
  return copied;
}

export async function importStylePromptPresetImages(
  presetId: string,
  availableSlots: number,
  dialogTitle = "Images",
) {
  const count = Math.max(0, Math.min(MAX_PREVIEW_IMAGES, Math.floor(availableSlots)));
  if (count === 0) return [];
  const result = await dialog.showOpenDialog({
    title: dialogTitle,
    properties: ["openFile", "multiSelections"],
    filters: [
      { name: dialogTitle, extensions: ["png", "jpg", "jpeg", "webp"] },
    ],
  });
  if (result.canceled) return [];
  return copyStylePromptPreviewImages(result.filePaths, presetId, count);
}

export async function deleteStylePromptPresetImage(
  presetId: string,
  imageId: string,
  userDataRoot?: string,
) {
  const safeImageId = imageId.trim().replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safeImageId) return { ok: false };
  const directory = stylePromptPreviewDirectory(presetId, userDataRoot);
  if (!fs.existsSync(directory)) return { ok: true };
  for (const name of fs.readdirSync(directory)) {
    const parsed = path.parse(name);
    if (parsed.name !== safeImageId || !SUPPORTED_EXTENSIONS.has(parsed.ext.toLowerCase())) continue;
    const filePath = path.join(directory, name);
    if (!fs.lstatSync(filePath).isFile()) continue;
    await shell.trashItem(filePath);
  }
  savePreviewImages(presetId, reconcileStylePromptPreviewImages(presetId, [], userDataRoot), userDataRoot);
  return { ok: true };
}

export async function deleteStylePromptPresetImages(presetId: string, userDataRoot?: string) {
  const directory = stylePromptPreviewDirectory(presetId, userDataRoot);
  if (fs.existsSync(directory)) await shell.trashItem(directory);
  return { ok: true };
}

export function setPresetImageDir(directory: string, copyExisting: boolean) {
  if (typeof copyExisting !== "boolean") throw new Error("请选择是否复制原目录文件。");
  return setSetting("presetImageDir", directory, { copyExisting });
}

export async function selectPresetImageDir(copyExisting = true) {
  const result = await dialog.showOpenDialog({
    title: "选择提示词预设目录",
    defaultPath: getSetting("presetImageDir"),
    properties: ["openDirectory", "createDirectory"],
  });
  if (result.canceled || !result.filePaths.length) return null;
  return setPresetImageDir(result.filePaths[0], copyExisting);
}

export function resetPresetImageDir(copyExisting = true) {
  return setPresetImageDir(defaultPresetImageDirectory(), copyExisting);
}

export async function openPresetImageDir() {
  const directory = getSetting("presetImageDir");
  fs.mkdirSync(directory, { recursive: true });
  const error = await shell.openPath(directory);
  if (error) throw new Error(error);
}
