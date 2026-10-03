import { app, dialog, shell } from "electron";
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
  HistoryItem,
  PositivePromptPreset,
  ReferencePreset,
  StylePromptPreset,
  StylePromptPreviewImage,
} from "../../src/shared/types";
import { DEFAULT_AUGMENT_OPTIONS, DEFAULT_I2I_PARAMS, DEFAULT_PARAMS } from "../../src/shared/types";
import {
  defaultSettings,
  readStore,
  writeStore,
  type PersistedData,
} from "./store";
import {
  ARTIST_FAVORITE_COLLECTIONS,
  loadArtistFavoriteLibrary,
  saveArtistFavoriteCollection,
} from "./artist-favorites";
import {
  listReferencePresets,
  saveReferencePreset,
} from "./reference-presets";
import {
  reconcileStylePromptPreviewImages,
  stylePromptPreviewDirectory,
} from "./style-preset-images";
import { toLocalMediaUrl } from "./local-media-protocol";
import { positivePromptPresetStorageId } from "../../src/features/presets/positive-prompt-presets";
const FORMAT = "langbai-novelai-studio-backup";
const FORMAT_VERSION = 1;
const MAX_JSON_BYTES = 128 * 1024 * 1024;
const MAX_ASSET_BYTES = 256 * 1024 * 1024;
const ALL_CATEGORIES: DataBackupCategory[] = [
  "configuration",
  "apiCredentials",
  "artistLibrary",
  "referencePresets",
  "promptPresets",
  "workspaceData",
];
const API_SETTING_KEYS: Array<keyof AppSettings> = [
  "apiBaseUrl",
  "imageBaseUrl",
  "allowCustomEndpoint",
  "allowCustomEndpointFallback",
  "tagServerEnabled",
  "tagServerUrl",
  "tagServerApiKey",
  "tagServerType",
  "tagServerCommand",
  "tagServerArgs",
  "tagServerTool",
  "mcpForAutocomplete",
  "mcpForCapsule",
];
const PRESET_SETTING_KEYS: Array<keyof AppSettings> = [
  "stylePromptPresets",
  "stylePromptPresetGroups",
  "positivePromptPresets",
];
const DEVICE_PATH_KEYS: Array<keyof AppSettings> = ["outputDir", "onlineGalleryDownloadDir", "logDir", "backupDir"];

type AssetReference = {
  asset: string;
  sha256: string;
  bytes: number;
  originalName: string;
};

type PortableHistoryItem = Omit<HistoryItem, "filePath" | "fileUrl"> & {
  filePath?: string;
  fileUrl?: string;
  asset?: AssetReference;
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

async function uniqueDestination(directory: string, requested: string) {
  const safe = safeFileName(requested);
  const parsed = path.parse(safe);
  let candidate = path.join(directory, safe);
  let index = 1;
  while (true) {
    try {
      await fs.access(candidate);
      candidate = path.join(directory, `${parsed.name} (${index++})${parsed.ext}`);
    } catch {
      return { filePath: candidate, renamed: index > 1 };
    }
  }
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

async function portableHistory(
  item: HistoryItem,
  zip: JSZip,
  assetByHash: Map<string, AssetReference>,
): Promise<PortableHistoryItem> {
  const { fileUrl: _fileUrl, ...stored } = cloneJson(item);
  return {
    ...stored,
    filePath: "",
    asset: await addAsset(zip, item.filePath, assetByHash),
  };
}

async function portableFavorite(
  favorite: unknown,
  zip: JSZip,
  assetByHash: Map<string, AssetReference>,
) {
  const cloned = cloneJson(favorite) as Record<string, unknown>;
  const image = cloned?.image as HistoryItem | undefined;
  if (image?.filePath) cloned.image = await portableHistory(image, zip, assetByHash);
  return cloned;
}

function normalizeArtistFavoriteForDesktop(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object") return null;
  const favorite = cloneJson(value) as Record<string, unknown>;
  const nested = favorite.recipe && typeof favorite.recipe === "object"
    ? favorite.recipe as Record<string, unknown>
    : undefined;
  if (nested) {
    for (const key of [
      "id",
      "pairId",
      "variant",
      "prompt",
      "basePrompt",
      "artistPrompt",
      "artists",
      "auxiliary",
      "mutations",
      "franchiseStyles",
    ]) {
      if (favorite[key] === undefined && nested[key] !== undefined) favorite[key] = nested[key];
    }
  }

  const id = typeof favorite.id === "string" ? favorite.id.trim() : "";
  if (!id) return null;
  const prompt = String(favorite.artistPrompt ?? favorite.prompt ?? "");
  const weights = new Map<string, number>();
  const pattern = /(-?\d+(?:\.\d+)?)\s*::\s*artist\s*:\s*([^,]+?)\s*::/gi;
  for (const match of prompt.matchAll(pattern)) {
    const name = String(match[2] ?? "").trim();
    const weight = Number(match[1]);
    if (name && Number.isFinite(weight)) weights.set(name.toLowerCase().replace(/\s+/g, "_"), weight);
  }
  favorite.artists = (Array.isArray(favorite.artists) ? favorite.artists : [])
    .map((entry) => {
      if (entry && typeof entry === "object") {
        const artist = entry as Record<string, unknown>;
        const name = typeof artist.name === "string" ? artist.name.trim() : "";
        if (!name) return null;
        const rawWeight = Number(artist.weight);
        return {
          name,
          weight: Number.isFinite(rawWeight)
            ? rawWeight
            : weights.get(name.toLowerCase().replace(/\s+/g, "_")) ?? 1,
        };
      }
      const name = String(entry ?? "").trim();
      if (!name) return null;
      return {
        name,
        weight: weights.get(name.toLowerCase().replace(/\s+/g, "_")) ?? 1,
      };
    })
    .filter(Boolean);
  favorite.id = id;
  favorite.pairId = typeof favorite.pairId === "string" && favorite.pairId.trim()
    ? favorite.pairId
    : id;
  favorite.variant = favorite.variant === "mutated" ? "mutated" : "plain";
  favorite.prompt = String(favorite.prompt ?? favorite.basePrompt ?? prompt);
  favorite.basePrompt = String(favorite.basePrompt ?? favorite.prompt);
  favorite.auxiliary = Array.isArray(favorite.auxiliary) ? favorite.auxiliary : [];
  favorite.mutations = Array.isArray(favorite.mutations) ? favorite.mutations : [];
  favorite.franchiseStyles = Array.isArray(favorite.franchiseStyles) ? favorite.franchiseStyles : [];
  favorite.sequence = Number.isFinite(Number(favorite.sequence)) ? Number(favorite.sequence) : 1;
  favorite.status = ["pending", "generating", "done", "failed"].includes(String(favorite.status))
    ? favorite.status
    : "done";
  favorite.generationSeed ??= favorite.seed;
  favorite.liked = true;
  delete favorite.saving;
  return favorite;
}

function summary(category: DataBackupCategory, items = 0, bytes = 0): DataBackupCategorySummary {
  return { category, items, bytes };
}

async function buildArchive(
  requestedCategories: DataBackupCategory[],
  workspaceData?: Record<string, string>,
): Promise<BuiltArchive> {
  const categories = sanitizeCategories(requestedCategories);
  const selected = new Set(categories);
  const zip = new JSZip();
  const data = readStore();
  const assetByHash = new Map<string, AssetReference>();
  const summaries: DataBackupCategorySummary[] = [];

  if (selected.has("configuration")) {
    const payload = portableConfiguration(data.settings);
    const generationParams = data.settings.lastGenerationState?.params ?? DEFAULT_PARAMS;
    zip.file("data/configuration.json", JSON.stringify(payload));
    zip.file("data/generation-params.json", JSON.stringify(generationParams));
    summaries.push(summary(
      "configuration",
      Object.keys(payload).length + Object.keys(generationParams).length,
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

  if (selected.has("artistLibrary")) {
    const library = await loadArtistFavoriteLibrary(app.getPath("userData"));
    const collections: Record<string, unknown[]> = {};
    for (const collection of ARTIST_FAVORITE_COLLECTIONS) {
      collections[collection] = [];
      for (const favorite of library.collections[collection]) {
        collections[collection].push(await portableFavorite(favorite, zip, assetByHash));
      }
    }
    zip.file("data/artist-library.json", JSON.stringify({ ...library, collections }));
    summaries.push(summary(
      "artistLibrary",
      Object.values(collections).reduce((total, items) => total + items.length, 0),
    ));
  }

  if (selected.has("referencePresets")) {
    const library = await listReferencePresets(app.getPath("userData"));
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
    const owned = Object.fromEntries(
      Object.entries(workspaceData ?? {}).filter(([key, value]) =>
        key.startsWith("langbai.") && typeof value === "string"),
    );
    zip.file("data/workspace.json", JSON.stringify(owned));
    summaries.push(summary("workspaceData", Object.keys(owned).length));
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
    message: "备份已创建。",
    path: filePath,
    categories: built.categories,
  } satisfies DataBackupOperationResult;
}

async function createInternalBackup(
  prefix: "before-import" | "manual",
  workspaceData?: Record<string, string>,
  categories = ALL_CATEGORIES,
) {
  const directory = configuredBackupDirectory();
  await fs.mkdir(directory, { recursive: true });
  const built = await buildArchive(categories, workspaceData);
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
    return createInternalBackup("manual", request.workspaceData, categories);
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
      await buildArchive(categories, request.workspaceData),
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

async function historyHashIndex(items: HistoryItem[]) {
  const index = new Map<string, HistoryItem>();
  for (const item of items) {
    const digest = await sha256File(item.filePath);
    if (digest && !index.has(digest)) index.set(digest, item);
  }
  return index;
}

function dateFolder(value: unknown) {
  const date = String(value ?? "");
  return /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? date
    : new Date().toISOString().slice(0, 10);
}

function safeHistoryShape(raw: PortableHistoryItem): Omit<HistoryItem, "id" | "filePath" | "fileUrl" | "groupId"> {
  return {
    date: dateFolder(raw.date),
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : new Date().toISOString(),
    params: raw.params && typeof raw.params === "object" ? raw.params : cloneJson(DEFAULT_PARAMS),
    actualSeed: Number.isFinite(Number(raw.actualSeed)) ? Number(raw.actualSeed) : 0,
    model: String(raw.model ?? "unknown"),
    width: Math.max(0, Math.trunc(Number(raw.width) || 0)),
    height: Math.max(0, Math.trunc(Number(raw.height) || 0)),
    feature: typeof raw.feature === "string" ? raw.feature : undefined,
    comicProjectId: typeof raw.comicProjectId === "string" ? raw.comicProjectId : undefined,
    comicPanelNo: Number.isFinite(Number(raw.comicPanelNo)) ? Number(raw.comicPanelNo) : undefined,
  };
}

async function restoreHistoryItem(
  zip: JSZip,
  raw: PortableHistoryItem,
  state: {
    store: PersistedData;
    outputDir: string;
    groupIdMap: Map<string, string>;
    historyByHash: Map<string, HistoryItem>;
    historyBySourceId: Map<string, HistoryItem>;
    importedIds: Set<string>;
    imported: { count: number; skipped: number; renamed: number };
  },
) {
  const asset = await readAsset(zip, raw.asset);
  if (!asset) {
    state.imported.skipped += 1;
    return null;
  }
  const duplicate = state.historyByHash.get(asset.reference.sha256);
  if (duplicate) {
    state.imported.skipped += 1;
    if (typeof raw.id === "string") state.historyBySourceId.set(raw.id, duplicate);
    return duplicate;
  }
  const groupId = raw.groupId ? state.groupIdMap.get(raw.groupId) : undefined;
  const folder = state.outputDir;
  await fs.mkdir(folder, { recursive: true });
  const destination = await uniqueDestination(folder, asset.reference.originalName);
  await atomicWrite(destination.filePath, asset.bytes);
  if (destination.renamed) state.imported.renamed += 1;
  let id = typeof raw.id === "string" && raw.id && !state.importedIds.has(raw.id)
    ? raw.id
    : randomUUID();
  if (state.importedIds.has(id)) id = randomUUID();
  state.importedIds.add(id);
  const item: HistoryItem = {
    id,
    filePath: destination.filePath,
    fileUrl: toLocalMediaUrl(destination.filePath),
    groupId,
    ...safeHistoryShape(raw),
  };
  state.store.history.push(item);
  state.historyByHash.set(asset.reference.sha256, item);
  if (typeof raw.id === "string") state.historyBySourceId.set(raw.id, item);
  state.imported.count += 1;
  return item;
}

function uniqueLabel(existing: Set<string>, requested: string) {
  const base = String(requested ?? "").trim().slice(0, 120) || "Imported";
  let candidate = base;
  let index = 1;
  while (existing.has(candidate.toLocaleLowerCase())) candidate = `${base} (${index++})`;
  existing.add(candidate.toLocaleLowerCase());
  return { value: candidate, renamed: candidate !== base };
}

async function restoreArtistLibrary(
  zip: JSZip,
  payload: { collections?: Record<string, unknown[]> },
  storeState: Parameters<typeof restoreHistoryItem>[2],
  counters: { count: number; skipped: number; renamed: number },
) {
  const existing = await loadArtistFavoriteLibrary(app.getPath("userData"));
  for (const collection of ARTIST_FAVORITE_COLLECTIONS) {
    const current = [...existing.collections[collection]] as Array<Record<string, unknown>>;
    const ids = new Set(current.map((item) => String(item?.id ?? "")).filter(Boolean));
    for (const rawValue of payload.collections?.[collection] ?? []) {
      const favorite = normalizeArtistFavoriteForDesktop(rawValue);
      const incomingId = favorite?.id as string | undefined;
      if (!favorite || !incomingId || ids.has(incomingId)) {
        counters.skipped += 1;
        continue;
      }
      const image = favorite.image as PortableHistoryItem | undefined;
      if (image?.asset) favorite.image = await restoreHistoryItem(zip, image, storeState) ?? undefined;
      current.push(favorite);
      ids.add(incomingId);
      counters.count += 1;
    }
    await saveArtistFavoriteCollection(app.getPath("userData"), collection, current);
  }
}

async function restoreReferencePresets(
  zip: JSZip,
  payload: { groups?: string[]; presets?: PortableReferencePreset[] },
  counters: { count: number; skipped: number; renamed: number },
) {
  const existing = await listReferencePresets(app.getPath("userData"));
  const hashes = new Set<string>();
  for (const preset of existing.presets) {
    const digest = await sha256File(preset.filePath);
    if (digest) hashes.add(digest);
  }
  const names = new Set(existing.presets.map((preset) => preset.name.toLocaleLowerCase()));
  for (const raw of Array.isArray(payload.presets) ? payload.presets : []) {
    const asset = await readAsset(zip, raw.asset);
    if (!asset || hashes.has(asset.reference.sha256)) {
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
    }, app.getPath("userData"));
    if (result.ok) {
      hashes.add(asset.reference.sha256);
      counters.count += 1;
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
  const previews = reconcileStylePromptPreviewImages(presetId, existing, app.getPath("userData"));
  const hashes = new Set<string>();
  for (const preview of previews) {
    const digest = await sha256File(preview.filePath);
    if (digest) hashes.add(digest);
  }
  const directory = stylePromptPreviewDirectory(presetId, app.getPath("userData"));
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
  return reconcileStylePromptPreviewImages(presetId, previews, app.getPath("userData"));
}

async function restorePromptPresets(
  zip: JSZip,
  payload: {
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
    if (!raw.prompt.trim() && !negativePrompt.trim() && !stylePrompt.trim()) continue;
    const baseName = raw.name.trim().slice(0, 120) || "Imported";
    let target = positivePrompts.find((item) =>
      item.prompt === raw.prompt
      && (item.negativePrompt ?? "") === negativePrompt
      && (item.stylePrompt ?? "") === stylePrompt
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


}

export async function importDataBackup(
  request: DataBackupImportRequest,
): Promise<DataBackupImportResult> {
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
    rescue = await createInternalBackup("before-import", request.currentWorkspaceData);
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
  try {
    const current = readStore();
    const next = cloneJson(current);
    const outputDir = current.settings.outputDir;
    const artistPayload = await readJsonEntry<{ collections?: Record<string, unknown[]> }>(
      archive.zip,
      "data/artist-library.json",
      {},
    );

    const storeState = {
      store: next,
      outputDir,
      groupIdMap: new Map<string, string>(),
      historyByHash: await historyHashIndex(next.history),
      historyBySourceId: new Map<string, HistoryItem>(),
      importedIds: new Set(next.history.map((item) => item.id)),
      imported: counters,
    };

    if (selected.has("artistLibrary")) {
      await restoreArtistLibrary(archive.zip, artistPayload, storeState, counters);
    }

    if (selected.has("referencePresets")) {
      const payload = await readJsonEntry<{
        groups?: string[];
        presets?: PortableReferencePreset[];
      }>(archive.zip, "data/reference-presets.json", {});
      await restoreReferencePresets(archive.zip, payload, counters);
    }

    if (selected.has("promptPresets")) {
      const payload = await readJsonEntry<{
        stylePromptPresetGroups?: string[];
        stylePromptPresets?: PortableStylePreset[];
        positivePromptPresets?: PortablePositivePromptPreset[];
      }>(archive.zip, "data/prompt-presets.json", {});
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
      for (const key of API_SETTING_KEYS) {
        if (incoming.settings && key in incoming.settings) {
          (next.settings as unknown as Record<string, unknown>)[key] = cloneJson(incoming.settings[key]);
          counters.count += 1;
        }
      }
      if (typeof incoming.token === "string") next.token = incoming.token;
      if (incoming.account && typeof incoming.account === "object") next.account = incoming.account;
    }

    next.history.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    writeStore(next);

    const workspaceData = selected.has("workspaceData")
      ? await readJsonEntry<Record<string, string>>(archive.zip, "data/workspace.json", {})
      : undefined;
    return {
      ok: true,
      message: `导入完成：新增 ${counters.count} 项，跳过 ${counters.skipped} 项，重命名 ${counters.renamed} 项。`,
      imported: counters.count,
      skipped: counters.skipped,
      renamed: counters.renamed,
      workspaceData,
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
