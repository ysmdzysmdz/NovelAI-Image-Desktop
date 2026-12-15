import { externalPromptSources } from "../../src/shared/external-prompt-sources";
import { app, shell } from "electron";
import { standbyDialog as dialog } from "./standby-dialog";
import crypto, { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";
import type {
  AppSettings,
  DataBackupCategory,
  DataBackupCategorySummary,
  DataBackupExportRequest,
  DataBackupImportRequest,
  DataBackupImportResult,
  DataBackupInspectResult,
  DataBackupOperationResult,
  DataBackupStatus,
  PositivePromptPreset,
  ReferencePreset,
  StylePromptPreset,
  StylePromptPreviewImage,
} from "../../src/shared/types";
import { DEFAULT_AUGMENT_OPTIONS, DEFAULT_I2I_PARAMS, DEFAULT_PARAMS } from "../../src/shared/types";
import {
  defaultSettings,
  getSetting,
  readStore,
  writeStore,
  type PersistedData,
} from "./store";
import {
  listReferencePresets,
  resetReferencePresets,
  saveReferencePreset,
  withReferencePresetLock,
} from "./reference-presets";
import {
  reconcileStylePromptPreviewImages,
  stylePromptPreviewDirectory,
} from "./style-preset-images";
import { toLocalMediaUrl } from "./local-media-protocol";
import { isPresetImageFolder } from "./preset-image-directory";
import {
  promptPresetGroup,
  normalizePositivePromptPresetCharCaptions,
  positivePromptPresetStorageId,
  samePositivePromptPresetCharCaptions,
} from "../../src/features/presets/positive-prompt-presets";
import { normalizeStylePresetRatings } from "../../src/shared/style-preset-rating";
import { filterPortableWorkspaceData } from "../../src/shared/backup-workspace";
import { filterConfigurationPreferences, type BackupConfigurationPreferences } from "../../src/shared/backup-configuration";
import { packComicWorkspace, restoreComicWorkspace } from "./comic-project-backup";
const FORMAT = "langbai-novelai-studio-backup";
const FORMAT_VERSION = 1;
const MAX_JSON_BYTES = 128 * 1024 * 1024;
const MAX_ASSET_BYTES = 256 * 1024 * 1024;
const ALL_CATEGORIES: DataBackupCategory[] = [
  "configuration",
  "apiCredentials",
  "referencePresets",
  "promptPresets",
  "workspaceData",
];
const API_SETTING_KEYS: Array<keyof AppSettings> = [
  "externalPromptSources",
  "apiBaseUrl",
  "imageBaseUrl",
  "allowCustomEndpoint",
  "allowCustomEndpointFallback",
  "tagServerUrl",
  "tagServerApiKey",
  "tagServerType",
  "tagServerCommand",
  "tagServerArgs",
  "tagServerTool",
];
const PRESET_SETTING_KEYS: Array<keyof AppSettings> = [
  "stylePromptPresets",
  "stylePromptPresetGroups",
  "positivePromptPresetGroups",
  "positivePromptPresets",
];
const DEVICE_PATH_KEYS: Array<keyof AppSettings> = ["outputDir", "localDataDir", "wallpaperDir", "presetImageDir", "presetGalleryDir", "referencePresetDir", "imageToTextPromptDir", "localGalleryDir", "onlineGalleryDownloadDir", "logDir", "backupDir"];

export type AssetReference = {
  asset: string;
  sha256: string;
  bytes: number;
  originalName: string;
};

type PortableReferencePreset = Omit<ReferencePreset, "filePath" | "fileUrl"> & {
  asset?: AssetReference;
};

type PortableStylePreview = Omit<StylePromptPreviewImage, "filePath" | "fileUrl"> & {
  asset?: AssetReference;
};

type PortableStylePreset = Omit<StylePromptPreset, "previewImages"> & {
  previewImages: PortableStylePreview[];
};

type PortablePositivePromptPreset = Omit<PositivePromptPreset, "previewImages"> & {
  previewImages: PortableStylePreview[];
};

type BackupManifest = {
  format: typeof FORMAT;
  version: typeof FORMAT_VERSION;
  createdAt: string;
  source: {
    platform: string;
    appVersion: string;
  };
  categories: DataBackupCategorySummary[];
};

type BuiltArchive = {
  bytes: Buffer;
  categories: DataBackupCategorySummary[];
  warnings: string[];
};

function sanitizeCategories(categories: unknown): DataBackupCategory[] {
  if (!Array.isArray(categories)) return [...ALL_CATEGORIES];
  const selected = new Set(
    categories.filter((value): value is DataBackupCategory =>
      typeof value === "string" && ALL_CATEGORIES.includes(value as DataBackupCategory)),
  );
  return ALL_CATEGORIES.filter((category) => selected.has(category));
}

function sha256(bytes: Uint8Array) {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

async function sha256File(filePath: string): Promise<string | null> {
  try {
    return sha256(await fs.readFile(filePath));
  } catch {
    return null;
  }
}

function safeFileName(value: string, fallback = "image") {
  const parsed = path.parse(String(value ?? ""));
  const base = parsed.name
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, 150) || fallback;
  const extension = /^\.[a-zA-Z0-9]{1,8}$/.test(parsed.ext) ? parsed.ext.toLowerCase() : ".png";
  return `${base}${extension}`;
}

async function atomicWrite(filePath: string, bytes: Uint8Array) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const temporary = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(temporary, bytes, { flag: "wx" });
  try {
    await fs.rename(temporary, filePath);
  } catch (error) {
    await fs.rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
}

function cloneJson<T>(value: T): T {
  if (value === undefined || value === null) return value;
  return JSON.parse(JSON.stringify(value)) as T;
}

function pickSettings(settings: AppSettings, keys: Array<keyof AppSettings>) {
  const result: Record<string, unknown> = {};
  for (const key of keys) result[key] = cloneJson(settings[key]);
  return result;
}

function portableConfiguration(settings: AppSettings) {
  const result = cloneJson(settings) as unknown as Record<string, unknown>;
  for (const key of [...API_SETTING_KEYS, ...PRESET_SETTING_KEYS]) delete result[key];
  delete result.randomArtistDefaultGroups;
  delete result.randomArtistGroupDefaults;
  delete result.randomArtistFixedDefault;
  delete result.randomArtistKeywordDefault;
  return result;
}

async function addAsset(
  zip: JSZip,
  filePath: string | undefined,
  assetByHash: Map<string, AssetReference>,
): Promise<AssetReference | undefined> {
  if (!filePath) return undefined;
  let bytes: Buffer;
  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile() || stat.size <= 0 || stat.size > MAX_ASSET_BYTES) return undefined;
    bytes = await fs.readFile(filePath);
  } catch {
    return undefined;
  }
  const digest = sha256(bytes);
  const existing = assetByHash.get(digest);
  if (existing) return existing;
  const extension = path.extname(filePath).toLowerCase();
  const safeExtension = /^\.[a-z0-9]{1,8}$/.test(extension) ? extension : ".bin";
  const reference: AssetReference = {
    asset: `assets/${digest}${safeExtension}`,
    sha256: digest,
    bytes: bytes.length,
    originalName: safeFileName(path.basename(filePath)),
  };
  // PNG/JPEG/WebP payloads are already compressed. Asking DEFLATE to process
  // hundreds of them again wastes CPU without a meaningful size reduction.
  zip.file(reference.asset, bytes, { binary: true, compression: "STORE" });
  assetByHash.set(digest, reference);
  return reference;
}

function summary(category: DataBackupCategory, items = 0, bytes = 0): DataBackupCategorySummary {
  return { category, items, bytes };
}

async function buildArchive(
  requestedCategories: DataBackupCategory[],
  workspaceData?: Record<string, string>,
  configurationPreferences?: BackupConfigurationPreferences,
): Promise<BuiltArchive> {
  const categories = sanitizeCategories(requestedCategories);
  const selected = new Set(categories);
  const zip = new JSZip();
  const data = readStore();
  const assetByHash = new Map<string, AssetReference>();
  const summaries: DataBackupCategorySummary[] = [];
  const warnings: string[] = [];

  if (selected.has("configuration")) {
    const payload = portableConfiguration(data.settings);
    const generationParams = data.settings.lastGenerationState?.params ?? DEFAULT_PARAMS;
    zip.file("data/configuration.json", JSON.stringify(payload));
    const preferences = filterConfigurationPreferences(configurationPreferences);
    zip.file("data/configuration-preferences.json", JSON.stringify(preferences));
    zip.file("data/generation-params.json", JSON.stringify(generationParams));
    summaries.push(summary(
      "configuration",
      Object.keys(payload).length + Object.keys(generationParams).length + Object.keys(preferences).length,
    ));
  }

  if (selected.has("apiCredentials")) {
    const payload = {
      token: data.token ?? "",
      account: data.account ?? null,
      settings: pickSettings(data.settings, API_SETTING_KEYS),
    };
    zip.file("data/api-credentials.json", JSON.stringify(payload));
    summaries.push(summary("apiCredentials", API_SETTING_KEYS.length + (data.token ? 1 : 0)));
  }

  if (selected.has("referencePresets")) {
    const library = await listReferencePresets(data.settings.referencePresetDir);
    const presets: PortableReferencePreset[] = [];
    for (const preset of library.presets) {
      const { filePath: _filePath, fileUrl: _fileUrl, ...stored } = cloneJson(preset);
      presets.push({
        ...stored,
        asset: await addAsset(zip, preset.filePath, assetByHash),
      });
    }
    zip.file("data/reference-presets.json", JSON.stringify({ groups: library.groups, presets }));
    summaries.push(summary(
      "referencePresets",
      presets.length,
      presets.reduce((total, preset) => total + (preset.asset?.bytes ?? 0), 0),
    ));
  }

  if (selected.has("promptPresets")) {
    const styles: PortableStylePreset[] = [];
    for (const preset of data.settings.stylePromptPresets ?? []) {
      const previewImages: PortableStylePreview[] = [];
      for (const preview of preset.previewImages ?? []) {
        const { filePath: _filePath, fileUrl: _fileUrl, ...stored } = cloneJson(preview);
        previewImages.push({
          ...stored,
          asset: await addAsset(zip, preview.filePath, assetByHash),
        });
      }
      const { previewImages: _previews, ...storedPreset } = cloneJson(preset);
      styles.push({ ...storedPreset, previewImages });
    }
    const positivePrompts: PortablePositivePromptPreset[] = [];
    for (const preset of data.settings.positivePromptPresets ?? []) {
      const previewImages: PortableStylePreview[] = [];
      for (const preview of preset.previewImages ?? []) {
        const { filePath: _filePath, fileUrl: _fileUrl, ...stored } = cloneJson(preview);
        previewImages.push({
          ...stored,
          asset: await addAsset(zip, preview.filePath, assetByHash),
        });
      }
      const { previewImages: _previews, ...storedPreset } = cloneJson(preset);
      positivePrompts.push({ ...storedPreset, stylePrompt: preset.stylePrompt ?? "", previewImages });
    }
    const payload = {
      positivePromptPresetGroups: data.settings.positivePromptPresetGroups ?? [],
      stylePromptPresetGroups: data.settings.stylePromptPresetGroups ?? [],
      stylePromptPresets: styles,
      positivePromptPresets: positivePrompts,
    };
    zip.file("data/prompt-presets.json", JSON.stringify(payload));
    summaries.push(summary(
      "promptPresets",
      styles.length + positivePrompts.length,
    ));
  }

  if (selected.has("workspaceData")) {
    const comic = await packComicWorkspace(
      filterPortableWorkspaceData(workspaceData),
      (filePath) => addAsset(zip, filePath, assetByHash),
    );
    zip.file("data/workspace.json", JSON.stringify(comic.data));
    summaries.push(summary("workspaceData", comic.items, comic.bytes));
    if (comic.missing) warnings.push(`${comic.missing} 张漫画图片无法读取，仅保存了对应项目数据。`);
  }

  const manifest: BackupManifest = {
    format: FORMAT,
    version: FORMAT_VERSION,
    createdAt: new Date().toISOString(),
    source: {
      platform: process.platform,
      appVersion: app.getVersion(),
    },
    categories: summaries,
  };
  zip.file("manifest.json", JSON.stringify(manifest, null, 2));
  return {
    bytes: await zip.generateAsync({
      type: "nodebuffer",
      compression: "DEFLATE",
      // Level 1 is enough for JSON and avoids a prolonged main-process CPU
      // spike. Image entries above are stored as-is.
      compressionOptions: { level: 1 },
      platform: "UNIX",
    }),
    categories: summaries,
    warnings,
  };
}

function configuredBackupDirectory(settings = readStore().settings) {
  const configured = String(settings.backupDir ?? "").trim();
  return configured ? path.resolve(configured) : path.join(app.getPath("userData"), "backups");
}

function stampForFile(date = new Date()) {
  return date.toISOString().replace(/[:.]/g, "-");
}

async function saveBuiltArchive(filePath: string, built: BuiltArchive) {
  await atomicWrite(filePath, built.bytes);
  return {
    ok: true,
    message: ["备份已创建。", ...built.warnings].join(" "),
    path: filePath,
    categories: built.categories,
  } satisfies DataBackupOperationResult;
}

async function createInternalBackup(
  prefix: "before-import" | "manual",
  workspaceData?: Record<string, string>,
  categories = ALL_CATEGORIES,
  configurationPreferences?: BackupConfigurationPreferences,
) {
  const directory = configuredBackupDirectory();
  await fs.mkdir(directory, { recursive: true });
  const built = await buildArchive(categories, workspaceData, configurationPreferences);
  return saveBuiltArchive(
    path.join(directory, `${prefix}-${stampForFile()}.naisbackup`),
    built,
  );
}

export async function exportDataBackup(
  request: DataBackupExportRequest,
): Promise<DataBackupOperationResult> {
  if (request.destination !== undefined && request.destination !== "dialog" && request.destination !== "internal") {
    return { ok: false, message: "不支持的备份目标。" };
  }
  const categories = sanitizeCategories(request.categories);
  if (!categories.length) return { ok: false, message: "请至少选择一类数据。" };
  if (request.destination === "internal") {
    return withReferencePresetLock(() => createInternalBackup("manual", request.workspaceData, categories, request.configurationPreferences));
  }
  const result = await dialog.showSaveDialog({
    title: "导出 NovelAI Image Desktop 数据",
    defaultPath: path.join(
      app.getPath("documents"),
      `NovelAI-Image-Desktop-${stampForFile()}.naisbackup`,
    ),
    filters: [{ name: "NovelAI Image Desktop 备份", extensions: ["naisbackup"] }],
  });
  if (result.canceled || !result.filePath) {
    return { ok: false, cancelled: true, message: "已取消导出。" };
  }
  try {
    return await saveBuiltArchive(
      result.filePath,
      await withReferencePresetLock(() => buildArchive(categories, request.workspaceData, request.configurationPreferences)),
    );
  } catch (error: any) {
    return { ok: false, message: `导出失败：${error?.message ?? String(error)}` };
  }
}

async function loadArchive(filePath: string) {
  const stat = await fs.stat(filePath);
  if (!stat.isFile() || stat.size <= 0) throw new Error("备份文件为空。");
  const zip = await JSZip.loadAsync(await fs.readFile(filePath), {
    checkCRC32: true,
    createFolders: false,
  });
  const manifestEntry = zip.file("manifest.json");
  if (!manifestEntry) throw new Error("缺少备份清单。");
  const manifestText = await manifestEntry.async("string");
  if (Buffer.byteLength(manifestText) > MAX_JSON_BYTES) throw new Error("备份清单过大。");
  const manifest = JSON.parse(manifestText) as BackupManifest;
  if (manifest.format !== FORMAT || manifest.version !== FORMAT_VERSION) {
    throw new Error("备份格式或版本不受支持。");
  }
  return { zip, manifest };
}

async function readJsonEntry<T>(zip: JSZip, entryName: string, fallback: T): Promise<T> {
  const entry = zip.file(entryName);
  if (!entry) return fallback;
  const text = await entry.async("string");
  if (Buffer.byteLength(text) > MAX_JSON_BYTES) throw new Error(`${entryName} 过大。`);
  return JSON.parse(text) as T;
}

export async function inspectDataBackup(): Promise<DataBackupInspectResult> {
  const result = await dialog.showOpenDialog({
    title: "选择 NovelAI Image Desktop 备份",
    properties: ["openFile"],
    filters: [
      { name: "NovelAI Image Desktop 备份", extensions: ["naisbackup", "zip"] },
    ],
  });
  if (result.canceled || !result.filePaths[0]) {
    return { ok: false, cancelled: true, categories: [], message: "已取消导入。" };
  }
  try {
    const { manifest } = await loadArchive(result.filePaths[0]);
    return {
      ok: true,
      path: result.filePaths[0],
      formatVersion: manifest.version,
      createdAt: manifest.createdAt,
      sourcePlatform: manifest.source?.platform,
      appVersion: manifest.source?.appVersion,
      categories: Array.isArray(manifest.categories)
        ? manifest.categories.filter((item) => ALL_CATEGORIES.includes(item.category))
        : [],
      requiresConfigurationConfirmation: manifest.categories.some((item) =>
        item.category === "configuration" || item.category === "apiCredentials"),
    };
  } catch (error: any) {
    return { ok: false, categories: [], message: `无法读取备份：${error?.message ?? String(error)}` };
  }
}

function validAssetReference(value: unknown): value is AssetReference {
  if (!value || typeof value !== "object") return false;
  const ref = value as Partial<AssetReference>;
  return typeof ref.asset === "string"
    && /^assets\/[a-f0-9]{64}\.[a-z0-9]{1,8}$/.test(ref.asset)
    && !ref.asset.includes("..")
    && typeof ref.sha256 === "string"
    && /^[a-f0-9]{64}$/.test(ref.sha256)
    && Number.isFinite(ref.bytes)
    && Number(ref.bytes) > 0
    && Number(ref.bytes) <= MAX_ASSET_BYTES;
}

async function readAsset(zip: JSZip, value: unknown) {
  if (!validAssetReference(value)) return null;
  const entry = zip.file(value.asset);
  if (!entry) return null;
  const bytes = await entry.async("nodebuffer");
  if (!bytes.length || bytes.length > MAX_ASSET_BYTES || sha256(bytes) !== value.sha256) {
    throw new Error(`资源校验失败：${value.originalName || value.asset}`);
  }
  return { bytes, reference: value };
}

function uniqueLabel(existing: Set<string>, requested: string) {
  const base = String(requested ?? "").trim().slice(0, 120) || "Imported";
  let candidate = base;
  let index = 1;
  while (existing.has(candidate.toLocaleLowerCase())) candidate = `${base} (${index++})`;
  existing.add(candidate.toLocaleLowerCase());
  return { value: candidate, renamed: candidate !== base };
}

async function restoreReferencePresets(
  zip: JSZip,
  payload: { groups?: string[]; presets?: PortableReferencePreset[] },
  counters: { count: number; skipped: number; renamed: number },
  overwrite = false,
) {
  const directory = getSetting("referencePresetDir");
  if (overwrite) {
    await resetReferencePresets(
      (payload.groups ?? []).filter((group) => typeof group === "string"),
      directory,
    );
  }
  const existing = await listReferencePresets(directory);
  const hashes = new Set<string>();
  for (const preset of existing.presets) {
    const digest = await sha256File(preset.filePath);
    if (digest) hashes.add(digest);
  }
  const names = new Set(existing.presets.map((preset) => preset.name.toLocaleLowerCase()));
  for (const raw of Array.isArray(payload.presets) ? payload.presets : []) {
    const asset = await readAsset(zip, raw.asset);
    if (!asset || (!overwrite && hashes.has(asset.reference.sha256))) {
      counters.skipped += 1;
      continue;
    }
    const name = uniqueLabel(names, raw.name);
    if (name.renamed) counters.renamed += 1;
    const result = await saveReferencePreset({
      name: name.value,
      group: typeof raw.group === "string" ? raw.group : "",
      kind: raw.kind === "precise" ? "precise" : "vibe",
      base64: asset.bytes.toString("base64"),
      extension: path.extname(asset.reference.originalName),
      infoExtracted: raw.infoExtracted,
      strength: raw.strength,
      preciseType: raw.preciseType,
      fidelity: raw.fidelity,
      informationExtracted: raw.informationExtracted,
      width: raw.width,
      height: raw.height,
      sourceId: raw.sourceId,
      sourceNames: raw.sourceNames,
      sourceGameNames: raw.sourceGameNames,
      sourceGameId: raw.sourceGameId,
      sourceCategory: raw.sourceCategory,
    }, directory);
    if (result.ok) {
      hashes.add(asset.reference.sha256);
      counters.count += 1;
    } else if (overwrite) {
      throw new Error(result.message || "参考预设恢复失败。");
    } else {
      counters.skipped += 1;
    }
  }
}

async function restoreStylePreviews(
  zip: JSZip,
  presetId: string,
  existing: StylePromptPreviewImage[],
  incoming: PortableStylePreview[],
  counters: { count: number; skipped: number; renamed: number },
) {
  const previews = reconcileStylePromptPreviewImages(presetId, existing);
  const hashes = new Set<string>();
  for (const preview of previews) {
    const digest = await sha256File(preview.filePath);
    if (digest) hashes.add(digest);
  }
  const directory = stylePromptPreviewDirectory(presetId);
  await fs.mkdir(directory, { recursive: true });
  for (const raw of incoming) {
    if (previews.length >= 3) break;
    const asset = await readAsset(zip, raw.asset);
    if (!asset || hashes.has(asset.reference.sha256)) {
      counters.skipped += 1;
      continue;
    }
    const extension = path.extname(asset.reference.originalName).toLowerCase() || ".png";
    const id = randomUUID();
    const filePath = path.join(directory, `${id}${extension}`);
    await atomicWrite(filePath, asset.bytes);
    previews.push({
      id,
      name: safeFileName(raw.name || asset.reference.originalName),
      filePath,
      fileUrl: toLocalMediaUrl(filePath),
      createdAt: typeof raw.createdAt === "string" ? raw.createdAt : new Date().toISOString(),
    });
    hashes.add(asset.reference.sha256);
    counters.count += 1;
  }
  return reconcileStylePromptPreviewImages(presetId, previews);
}

async function restorePromptPresets(
  zip: JSZip,
  payload: {
    positivePromptPresetGroups?: string[];
    stylePromptPresetGroups?: string[];
    stylePromptPresets?: PortableStylePreset[];
    positivePromptPresets?: PortablePositivePromptPreset[];
  },
  store: PersistedData,
  counters: { count: number; skipped: number; renamed: number },
) {
  const styles = [...(store.settings.stylePromptPresets ?? [])];
  const styleNames = new Set(styles.map((item) => item.name.toLocaleLowerCase()));
  const styleIds = new Set(styles.map((item) => item.id));
  for (const raw of payload.stylePromptPresets ?? []) {
    if (!raw || typeof raw.name !== "string" || typeof raw.prompt !== "string") continue;
    let target = styles.find((item) =>
      item.prompt === raw.prompt
      && (item.name === raw.name || (Boolean(raw.id) && item.id === raw.id)));
    if (!target) {
      const name = uniqueLabel(styleNames, raw.name);
      if (name.renamed) counters.renamed += 1;
      const id = raw.id && !styleIds.has(raw.id) ? raw.id : randomUUID();
      styleIds.add(id);
      target = {
        id,
        name: name.value,
        prompt: raw.prompt,
        ...normalizeStylePresetRatings(raw),
        group: String(raw.group || "Default"),
        createdAt: typeof raw.createdAt === "string" ? raw.createdAt : new Date().toISOString(),
        previewImages: [],
      };
      styles.push(target);
      counters.count += 1;
    }
    target.previewImages = await restoreStylePreviews(
      zip,
      target.id,
      target.previewImages ?? [],
      Array.isArray(raw.previewImages) ? raw.previewImages : [],
      counters,
    );
  }
  store.settings.stylePromptPresets = styles;
  store.settings.stylePromptPresetGroups = Array.from(new Set([
    "Default",
    ...(store.settings.stylePromptPresetGroups ?? []),
    ...(payload.stylePromptPresetGroups ?? []).filter((value) => typeof value === "string" && value.trim()),
    ...styles.map((item) => item.group).filter(Boolean),
  ]));

  const positivePrompts = [...(store.settings.positivePromptPresets ?? [])];
  const positiveNames = new Set(positivePrompts.map((item) => item.name.toLocaleLowerCase()));
  const positiveIds = new Set(positivePrompts.map((item) => item.id));
  for (const raw of payload.positivePromptPresets ?? []) {
    if (!raw || typeof raw.name !== "string" || typeof raw.prompt !== "string") {
      continue;
    }
    const stylePrompt = typeof raw.stylePrompt === "string" ? raw.stylePrompt : "";
    const negativePrompt = typeof raw.negativePrompt === "string" ? raw.negativePrompt : "";
    const charCaptions = raw.charCaptions !== undefined
      ? normalizePositivePromptPresetCharCaptions(raw.charCaptions) : undefined;
    // Named placeholders created by Copy preset must survive backup imports.
    if (!raw.name.trim()) continue;
    const baseName = raw.name.trim().slice(0, 120) || "Imported";
    const group = promptPresetGroup(raw.group);
    let target = positivePrompts.find((item) =>
      item.prompt === raw.prompt
      && (item.negativePrompt ?? "") === negativePrompt
      && (item.stylePrompt ?? "") === stylePrompt
      && (item.group || "Default") === group
      && samePositivePromptPresetCharCaptions(item.charCaptions, charCaptions)
      // A prior import may have renamed both the name and id on collision.
      && (item.name === baseName || (Boolean(raw.id) && item.id === raw.id)
        || (item.name.startsWith(baseName) && /^ \([1-9]\d*\)$/.test(item.name.slice(baseName.length)))));
    if (!target) {
      const name = uniqueLabel(positiveNames, raw.name);
      if (name.renamed) counters.renamed += 1;
      const id = raw.id && !positiveIds.has(raw.id) ? raw.id : randomUUID();
      positiveIds.add(id);
      target = {
        id,
        name: name.value,
        prompt: raw.prompt,
        negativePrompt,
        stylePrompt,
        group,
        ...(charCaptions !== undefined ? { charCaptions } : {}),
        createdAt: typeof raw.createdAt === "string" ? raw.createdAt : new Date().toISOString(),
        previewImages: [],
      };
      positivePrompts.push(target);
      counters.count += 1;
    }
    target.previewImages = await restoreStylePreviews(
      zip,
      positivePromptPresetStorageId(target.id),
      target.previewImages ?? [],
      Array.isArray(raw.previewImages) ? raw.previewImages : [],
      counters,
    );
  }
  store.settings.positivePromptPresets = positivePrompts;
  store.settings.positivePromptPresetGroups = [...new Set([
    ...(store.settings.positivePromptPresetGroups ?? []),
    ...(payload.positivePromptPresetGroups ?? []).filter(value => typeof value === "string" && value.trim()),
    "Default",
    ...positivePrompts.map(item => item.group || "Default"),
  ])];
}

export function importDataBackup(request: DataBackupImportRequest): Promise<DataBackupImportResult> {
  return withReferencePresetLock(() => importDataBackupLocked(request));
}

async function importDataBackupLocked(
  request: DataBackupImportRequest,
): Promise<DataBackupImportResult> {
  if (request.mode !== undefined && request.mode !== "merge" && request.mode !== "overwrite") {
    return { ok: false, message: "无效的备份导入方式。", imported: 0, skipped: 0, renamed: 0 };
  }
  const overwrite = request.mode === "overwrite";
  const categories = sanitizeCategories(request.categories);
  const requiresConfirmation = categories.includes("configuration") || categories.includes("apiCredentials");
  if (requiresConfirmation && request.confirmConfigurationOverwrite !== true) {
    return {
      ok: false,
      message: "配置与 API 数据需要第二次确认后才能覆盖。",
      imported: 0,
      skipped: 0,
      renamed: 0,
    };
  }
  if (!categories.length) {
    return { ok: false, message: "请至少选择一类数据。", imported: 0, skipped: 0, renamed: 0 };
  }

  let archive: Awaited<ReturnType<typeof loadArchive>>;
  try {
    archive = await loadArchive(request.path);
  } catch (error: any) {
    return { ok: false, message: `无法读取备份：${error?.message ?? String(error)}`, imported: 0, skipped: 0, renamed: 0 };
  }

  // Import is never allowed to be the first destructive operation. A complete
  // rescue archive is committed first; if it cannot be created, nothing else
  // is touched and the user keeps their current data exactly as-is.
  let rescue: DataBackupOperationResult;
  try {
    rescue = await createInternalBackup("before-import", request.currentWorkspaceData, ALL_CATEGORIES, request.currentConfigurationPreferences);
  } catch (error: any) {
    return {
      ok: false,
      message: `导入前安全备份失败，已停止导入：${error?.message ?? String(error)}`,
      imported: 0,
      skipped: 0,
      renamed: 0,
    };
  }

  const selected = new Set(categories);
  const counters = { count: 0, skipped: 0, renamed: 0 };
  let configurationPreferences: BackupConfigurationPreferences | undefined;
  try {
    const current = readStore();
    const next = cloneJson(current);
    if (overwrite) {
      // Never clear a category because it was omitted from a partial archive,
      // and verify all supplied assets before deleting existing preset files.
      const entries: Record<DataBackupCategory, string> = {
        configuration: "data/configuration.json",
        apiCredentials: "data/api-credentials.json",
        referencePresets: "data/reference-presets.json",
        promptPresets: "data/prompt-presets.json",
        workspaceData: "data/workspace.json",
      };
      for (const category of categories) {
        if (!archive.manifest.categories.some((item) => item.category === category)) {
          throw new Error(`备份不包含所选类别：${category}，未执行覆盖。`);
        }
        const payload = await readJsonEntry<Record<string, unknown> | null>(archive.zip, entries[category], null);
        if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
          throw new Error(`备份缺少有效数据：${category}，未执行覆盖。`);
        }
        const arrayKeys = category === "referencePresets" ? ["groups", "presets"]
          : category === "promptPresets" ? ["stylePromptPresetGroups", "positivePromptPresetGroups", "stylePromptPresets", "positivePromptPresets"] : [];
        for (const key of arrayKeys) {
          if (payload[key] !== undefined && !Array.isArray(payload[key])) {
            throw new Error(`备份中的 ${key} 无效，未执行覆盖。`);
          }
        }
        const validateAssets = async (value: unknown): Promise<void> => {
          if (!value || typeof value !== "object") return;
          const object = value as Record<string, unknown>;
          if (object.asset !== undefined && !validAssetReference(object)) {
            if (!await readAsset(archive.zip, object.asset)) throw new Error("备份图片资源无效或缺失，未执行覆盖。");
          }
          for (const child of Object.values(object)) {
            if (typeof child === "object") await validateAssets(child);
          }
        };
        await validateAssets(payload);
        // Comic snapshots are stored as JSON strings inside workspace.json.
        if (category === "workspaceData") {
          for (const value of Object.values(filterPortableWorkspaceData(payload as Record<string, string>))) {
            const project = JSON.parse(value);
            if (!project || project.schemaVersion !== 2 || !Array.isArray(project.panels)) {
              throw new Error("备份中的漫画项目无效，未执行覆盖。");
            }
            await validateAssets(project);
          }
        }
      }
    }
    if (selected.has("referencePresets")) {
      const payload = await readJsonEntry<{
        groups?: string[];
        presets?: PortableReferencePreset[];
      }>(archive.zip, "data/reference-presets.json", {});
      await restoreReferencePresets(archive.zip, payload, counters, overwrite);
    }

    if (selected.has("promptPresets")) {
      const payload = await readJsonEntry<{
        positivePromptPresetGroups?: string[];
        stylePromptPresetGroups?: string[];
        stylePromptPresets?: PortableStylePreset[];
        positivePromptPresets?: PortablePositivePromptPreset[];
      }>(archive.zip, "data/prompt-presets.json", {});
      if (overwrite) {
        next.settings.stylePromptPresets = [];
        next.settings.stylePromptPresetGroups = [];
        next.settings.positivePromptPresets = [];
        next.settings.positivePromptPresetGroups = [];
        // Reconciliation scans disk, so orphan images must
        // be cleared too, including directories with the same incoming IDs.
        // A custom root can contain unrelated files. Clear only app-owned
        // preview files, never the root or unrelated user subdirectories.
        const root = current.settings.presetImageDir;
        if (await fs.stat(root).then(stat => stat.isDirectory()).catch(() => false)) {
          for (const entry of await fs.readdir(root, { withFileTypes: true })) {
            const directory = path.join(root, entry.name);
            if (!entry.isDirectory() || entry.isSymbolicLink() || !isPresetImageFolder(entry.name, current.settings)) continue;
            for (const file of await fs.readdir(directory, { withFileTypes: true })) {
              if (file.isFile() && /\.(png|jpe?g|webp)$/i.test(file.name)) {
                await fs.unlink(path.join(directory, file.name));
              }
            }
          }
        }
      }
      await restorePromptPresets(archive.zip, payload, next, counters);
    }

    if (selected.has("configuration")) {
      const incoming = await readJsonEntry<Record<string, unknown> | null>(
        archive.zip,
        "data/configuration.json",
        null,
      );
      if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
        throw new Error("备份缺少有效的应用配置，未执行覆盖。");
      }
      const devicePaths = pickSettings(current.settings, DEVICE_PATH_KEYS);
      const preservedPresets = pickSettings(next.settings, PRESET_SETTING_KEYS);
      const preservedApis = pickSettings(next.settings, API_SETTING_KEYS);
      next.settings = {
        ...defaultSettings(),
        ...incoming,
        ...devicePaths,
        ...preservedPresets,
        ...preservedApis,
        randomArtistDefaultGroups: current.settings.randomArtistDefaultGroups ?? [],
        randomArtistGroupDefaults: current.settings.randomArtistGroupDefaults ?? {},
        randomArtistKeywordDefault: current.settings.randomArtistKeywordDefault,
      } as AppSettings;
      const incomingParams = await readJsonEntry<Record<string, unknown> | null>(
        archive.zip,
        "data/generation-params.json",
        null,
      );
      if (incomingParams && typeof incomingParams === "object" && !Array.isArray(incomingParams)) {
        const previous = next.settings.lastGenerationState
          ?? current.settings.lastGenerationState
          ?? {
            params: cloneJson(DEFAULT_PARAMS),
            batchCount: 1,
            i2iParams: cloneJson(DEFAULT_I2I_PARAMS),
            inpaintModel: "nai-diffusion-5-full-inpainting" as const,
            inpaintStrength: 1,
            inpaintNoise: 0,
            inpaintPositivePrompt: "",
            brushSize: 4,
            brushOpacity: 0.55,
            brushColor: "#ffffff",
            brushShape: "round" as const,
            brushSizeUnit: "grid8" as const,
            upscaleScale: 4 as const,
            directorTool: "bg-removal" as const,
            augmentOptions: cloneJson(DEFAULT_AUGMENT_OPTIONS),
          };
        next.settings.lastGenerationState = {
          ...previous,
          params: {
            ...cloneJson(DEFAULT_PARAMS),
            ...cloneJson(incomingParams),
          },
        };
        counters.count += Object.keys(incomingParams).length;
      }
      counters.count += Object.keys(incoming).length;
      configurationPreferences = filterConfigurationPreferences(await readJsonEntry(
        archive.zip, "data/configuration-preferences.json", {},
      ));
      counters.count += Object.keys(configurationPreferences).length;
    }

    if (selected.has("apiCredentials")) {
      const incoming = await readJsonEntry<{
        token?: string;
        account?: PersistedData["account"];
        settings?: Partial<AppSettings>;
      } | null>(archive.zip, "data/api-credentials.json", null);
      if (!incoming || typeof incoming !== "object") {
        throw new Error("备份缺少有效的 API 与敏感数据，未执行覆盖。");
      }
      if (overwrite) {
        Object.assign(next.settings, pickSettings(defaultSettings(), API_SETTING_KEYS));
        next.token = "";
        next.account = undefined;
      }
      for (const key of API_SETTING_KEYS) {
        if (incoming.settings && key in incoming.settings) {
          (next.settings as unknown as Record<string, unknown>)[key] = cloneJson(incoming.settings[key]);
          counters.count += 1;
        }
      }
      if (incoming.settings && !Array.isArray(incoming.settings.externalPromptSources)
        && ("tagServerUrl" in incoming.settings || "tagServerCommand" in incoming.settings)) {
        next.settings.externalPromptSources = externalPromptSources(incoming.settings);
      }
      if (typeof incoming.token === "string") next.token = incoming.token;
      if (incoming.account && typeof incoming.account === "object") next.account = incoming.account;
    }

    let workspaceData: Record<string, string> | undefined;
    if (selected.has("workspaceData")) {
      const comic = await restoreComicWorkspace(
        filterPortableWorkspaceData(await readJsonEntry<Record<string, string>>(archive.zip, "data/workspace.json", {})),
        (asset) => readAsset(archive.zip, asset),
        app.getPath("userData"),
        current.settings.outputDir,
      );
      workspaceData = comic.data;
      counters.count += comic.imported + Object.keys(comic.data).length;
      counters.skipped += comic.skipped;
      counters.renamed += comic.renamed;
    }
    writeStore(next);
    return {
      ok: true,
      message: `${overwrite ? "覆盖导入完成" : "导入完成"}：${overwrite ? "导入" : "新增"} ${counters.count} 项，跳过 ${counters.skipped} 项，重命名 ${counters.renamed} 项。`,
      imported: counters.count,
      skipped: counters.skipped,
      renamed: counters.renamed,
      workspaceData,
      configurationPreferences,
      rescueBackupPath: rescue.path,
    };
  } catch (error: any) {
    return {
      ok: false,
      message: `导入中止；当前数据的导入前备份已保留：${error?.message ?? String(error)}`,
      imported: counters.count,
      skipped: counters.skipped,
      renamed: counters.renamed,
      rescueBackupPath: rescue.path,
    };
  }
}

async function safetyBackupFiles(directory: string) {
  try {
    const entries = await fs.readdir(directory, { withFileTypes: true });
    const files = await Promise.all(entries
      .filter((entry) => entry.isFile() && entry.name.startsWith("before-import-") && entry.name.endsWith(".naisbackup"))
      .map(async (entry) => {
        const filePath = path.join(directory, entry.name);
        const stat = await fs.stat(filePath);
        return { path: filePath, createdAt: stat.mtime, bytes: stat.size };
      }));
    return files.sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime());
  } catch {
    return [];
  }
}

export async function getDataBackupStatus(): Promise<DataBackupStatus> {
  const settings = readStore().settings;
  const directory = configuredBackupDirectory(settings);
  const files = await safetyBackupFiles(directory);
  const latest = files[0];
  return {
    directory,
    latestPath: latest?.path,
    latestCreatedAt: latest?.createdAt.toISOString(),
    backupCount: files.length,
    totalBytes: files.reduce((total, file) => total + file.bytes, 0),
  };
}

export async function selectBackupDirectory() {
  const result = await dialog.showOpenDialog({
    title: "选择备份目录",
    properties: ["openDirectory", "createDirectory"],
    defaultPath: configuredBackupDirectory(),
  });
  return result.canceled || !result.filePaths[0] ? null : result.filePaths[0];
}

export async function openBackupDirectory() {
  const directory = configuredBackupDirectory();
  await fs.mkdir(directory, { recursive: true });
  const message = await shell.openPath(directory);
  return message ? { ok: false, message } : { ok: true };
}

export { ALL_CATEGORIES as DATA_BACKUP_CATEGORIES };
