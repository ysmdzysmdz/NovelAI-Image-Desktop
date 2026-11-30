import fs from "node:fs";
import path from "node:path";
import type { AppSettings, PositivePromptPreset, StylePromptPreset, StylePromptPreviewImage } from "../../src/shared/types";
import { atomicWriteFileSync, rotateBackupsSync } from "./atomic-json-file";
import { toLocalMediaUrl } from "./local-media-protocol";
import { normalizeStylePresetRatings } from "../../src/shared/style-preset-rating";
import { promptPresetGroup, normalizePositivePromptPresetCharCaptions } from "../../src/features/presets/positive-prompt-presets";

export const PRESET_LIBRARY_NAME = "presets.json";
export const PRESET_LIBRARY_KEYS = ["stylePromptPresets", "stylePromptPresetGroups", "positivePromptPresets", "positivePromptPresetGroups"] as const;
export type PresetLibrary = Pick<AppSettings, typeof PRESET_LIBRARY_KEYS[number]>;

export function presetImageStorageId(id: string) {
  return id.trim().replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 96);
}

export function emptyPresetLibrary(): PresetLibrary {
  return { stylePromptPresets: [], stylePromptPresetGroups: ["Default"], positivePromptPresets: [], positivePromptPresetGroups: ["Default"] };
}

type StoredImage = Omit<StylePromptPreviewImage, "filePath" | "fileUrl"> & { fileName: string };
type StoredLibrary = {
  version: 1;
  stylePromptPresetGroups: string[];
  positivePromptPresetGroups?: string[];
  stylePromptPresets: Array<Omit<StylePromptPreset, "previewImages"> & { previewImages: StoredImage[] }>;
  positivePromptPresets: Array<Omit<PositivePromptPreset, "previewImages"> & { previewImages: StoredImage[] }>;
};

function parseLibrary(raw: string, root: string): PresetLibrary {
  const library = JSON.parse(raw) as StoredLibrary;
  if (!library || library.version !== 1 || !Array.isArray(library.stylePromptPresets)
    || !Array.isArray(library.positivePromptPresets) || !Array.isArray(library.stylePromptPresetGroups)) {
    throw new Error("Invalid preset library");
  }
  const hydrate = (images: StoredImage[] | undefined, storageId: string) => (Array.isArray(images) ? images : [])
    .filter(image => image && typeof image.id === "string" && typeof image.fileName === "string"
      && path.basename(image.fileName) === image.fileName && /\.(png|jpe?g|webp)$/i.test(image.fileName))
    .map(image => {
      const { fileName, ...metadata } = image;
      const filePath = path.join(root, presetImageStorageId(storageId), fileName);
      return { ...metadata, filePath, fileUrl: toLocalMediaUrl(filePath) };
    });
  return {
    positivePromptPresetGroups: library.positivePromptPresetGroups ?? ["Default"],
    stylePromptPresetGroups: library.stylePromptPresetGroups,
    stylePromptPresets: library.stylePromptPresets.filter(preset => preset && typeof preset.id === "string")
      .map(preset => ({ ...preset, ...normalizeStylePresetRatings(preset), previewImages: hydrate(preset.previewImages, preset.id) })),
    positivePromptPresets: library.positivePromptPresets.filter(preset => preset && typeof preset.id === "string")
      .map(preset => ({ ...preset, group: promptPresetGroup(preset.group),
        ...(preset.charCaptions !== undefined ? { charCaptions: normalizePositivePromptPresetCharCaptions(preset.charCaptions) } : {}),
        previewImages: hydrate(preset.previewImages, `positive-prompt-${preset.id}`) })),
  };
}

/** A present but unreadable library must never silently become an empty library. */
export function readPresetLibrary(root: string): PresetLibrary | null {
  const file = path.join(root, PRESET_LIBRARY_NAME);
  let found = false;
  for (const candidate of [file, `${file}.bak`, `${file}.bak2`]) {
    if (!fs.existsSync(candidate)) continue;
    found = true;
    let result: PresetLibrary;
    let raw: string;
    try { raw = fs.readFileSync(candidate, "utf8"); result = parseLibrary(raw, root); }
    catch { continue; }
    if (candidate !== file) {
      try { atomicWriteFileSync(file, raw); } catch { /* Still usable in memory when repair cannot be written. */ }
    }
    return result;
  }
  if (found) throw new Error(`预设库读取失败，原文件已保留，请检查目录权限或恢复备份：${file}`);
  return null;
}

/** Store portable image names, and roll back the library if the config commit fails. */
export function preparePresetLibraryWrite(settings: AppSettings) {
  const root = settings.presetImageDir;
  const file = path.join(root, PRESET_LIBRARY_NAME);
  const created: string[] = [];
  let snapshots: Array<{ file: string; bytes?: Buffer }> = [];
  const rollback = () => {
    for (const snapshot of snapshots) {
      try {
        if (snapshot.bytes) atomicWriteFileSync(snapshot.file, snapshot.bytes.toString("utf8"));
        else if (fs.existsSync(snapshot.file)) fs.unlinkSync(snapshot.file);
      } catch { /* Originals and any remaining backup files stay recoverable. */ }
    }
    for (const image of created) { try { fs.unlinkSync(image); } catch { /* The original image remains intact. */ } }
  };
  const storeImages = (images: StylePromptPreviewImage[] | undefined, storageId: string): StoredImage[] => (images ?? []).map(image => {
    const directory = path.join(root, presetImageStorageId(storageId));
    let fileName = path.basename(image.filePath);
    if (path.resolve(path.dirname(image.filePath)).toLowerCase() !== path.resolve(directory).toLowerCase() && fs.existsSync(image.filePath)) {
      const id = presetImageStorageId(image.id);
      const extension = path.extname(image.filePath).toLowerCase();
      if (!id || !/\.(png|jpe?g|webp)$/.test(extension)) throw new Error("预设图片格式无效。");
      fileName = `${id}${extension}`;
      const target = path.join(directory, fileName);
      fs.mkdirSync(directory, { recursive: true });
      if (fs.existsSync(target)) {
        if (!fs.readFileSync(target).equals(fs.readFileSync(image.filePath))) throw new Error(`预设目录存在同名图片：${target}`);
      } else {
        fs.copyFileSync(image.filePath, target, fs.constants.COPYFILE_EXCL);
        created.push(target);
      }
    }
    return { id: image.id, name: image.name, createdAt: image.createdAt, fileName };
  });
  try {
    const library: StoredLibrary = {
      version: 1,
      positivePromptPresetGroups: settings.positivePromptPresetGroups,
      stylePromptPresetGroups: settings.stylePromptPresetGroups,
      stylePromptPresets: settings.stylePromptPresets.map(preset => ({ ...preset, ...normalizeStylePresetRatings(preset), previewImages: storeImages(preset.previewImages, preset.id) })),
      positivePromptPresets: settings.positivePromptPresets.map(preset => ({ ...preset, group: promptPresetGroup(preset.group),
        ...(preset.charCaptions !== undefined ? { charCaptions: normalizePositivePromptPresetCharCaptions(preset.charCaptions) } : {}),
        previewImages: storeImages(preset.previewImages, `positive-prompt-${preset.id}`) })),
    };
    const raw = JSON.stringify(library, null, 2);
    const data = parseLibrary(raw, root);
    if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== raw) {
      snapshots = [file, `${file}.bak`, `${file}.bak2`].map(file => ({ file, bytes: fs.existsSync(file) ? fs.readFileSync(file) : undefined }));
      fs.mkdirSync(root, { recursive: true });
      rotateBackupsSync(file);
      atomicWriteFileSync(file, raw);
    }
    return { settings: { ...settings, ...data }, rollback };
  } catch (error) { rollback(); throw error; }
}
