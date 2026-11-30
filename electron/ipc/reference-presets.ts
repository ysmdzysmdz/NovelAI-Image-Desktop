import { app } from "electron";
import { standbyDialog as dialog } from "./standby-dialog";
import fs, { constants } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { toLocalMediaUrl } from "./local-media-protocol";
import { canonicalDataPath } from "./update-output-protection";
import JSZip from "jszip";
import {
  MAX_NAI_PRECISE_REFERENCE_STRENGTH,
  normalizePreciseReferenceType,
  type ReferencePreset,
  type ReferencePresetExportRequest,
  type ReferencePresetLibrary,
  type ReferencePresetOperationResult,
  type ReferencePresetSaveRequest,
} from "../../src/shared/types";

const FORMAT = "langbai-reference-presets";
const ARCHIVE_VERSION = 1;
const LIBRARY_VERSION = 2;
const MAX_PRESETS = 5000;
const MAX_IMAGE_BYTES = 50 * 1024 * 1024;
const SUPPORTED_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp"]);
const GENERATED_PRESET_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const LEGACY_REFERENCE_PRESET_GROUPS = [
  "原神", "妮姬", "崩坏三", "明日方舟", "星穹铁道", "绝区零",
  "蔚蓝档案", "鸣潮", "终末地", "异环",
] as const;

function normalizedGroups(groups: string[]) {
  return [...new Set(groups)].filter(Boolean);
}

function migrateLegacyGroups(groups: string[], presets: Array<Pick<ReferencePreset, "group">>) {
  const occupied = new Set(presets.map((preset) => preset.group).filter(Boolean));
  return normalizedGroups(groups)
    .filter((group) => !LEGACY_REFERENCE_PRESET_GROUPS.includes(group as typeof LEGACY_REFERENCE_PRESET_GROUPS[number]) || occupied.has(group));
}

export function defaultReferencePresetDirectory(userDataRoot = app.getPath("userData")) {
  return path.join(userDataRoot, "reference-presets");
}

function presetMetadataPath(presetId: string, directory: string) {
  const safeId = cleanText(presetId, 96).replace(/[^a-zA-Z0-9_-]/g, "_");
  return path.join(directory, `${safeId}.preset.json`);
}

let referencePresetQueue: Promise<unknown> = Promise.resolve();

export function withReferencePresetLock<T>(operation: () => Promise<T>): Promise<T> {
  const result = referencePresetQueue.then(operation);
  referencePresetQueue = result.catch(() => undefined);
  return result;
}

function cleanText(value: unknown, max = 120) {
  return String(value ?? "").trim().slice(0, max);
}

function cleanLocalizedMap(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const allowed = new Set(["zh-CN", "zh-TW", "ja-JP", "ko-KR", "en-US"]);
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([key]) => allowed.has(key))
    .map(([key, item]) => [key, cleanText(item, 160)] as const)
    .filter(([, item]) => Boolean(item));
  return entries.length ? Object.fromEntries(entries) : undefined;
}

function numberIn(value: unknown, fallback: number, min = 0, max = 1) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

function cleanExtension(value: unknown) {
  const raw = String(value ?? "").toLowerCase();
  const extension = raw.startsWith(".") ? raw : `.${raw}`;
  return SUPPORTED_EXTENSIONS.has(extension) ? extension : ".png";
}

function publicPreset(preset: Omit<ReferencePreset, "fileUrl">): ReferencePreset {
  return { ...preset, fileUrl: toLocalMediaUrl(preset.filePath) };
}

function serializablePreset(preset: ReferencePreset | Omit<ReferencePreset, "fileUrl">) {
  const { fileUrl: _fileUrl, ...stored } = preset as ReferencePreset;
  return stored;
}

function normalizePreset(raw: Record<string, unknown>, filePath: string) {
  const kind = raw.kind === "precise" ? "precise" : "vibe";
  const name = cleanText(raw.name);
  if (!name) return null;
  return publicPreset({
    id: cleanText(raw.id, 96) || randomUUID(),
    name,
    note: typeof raw.note === "string" ? raw.note.trim() || undefined : undefined,
    group: cleanText(raw.group),
    kind,
    filePath,
    createdAt: cleanText(raw.createdAt, 64) || new Date().toISOString(),
    infoExtracted: numberIn(raw.infoExtracted, 1),
    strength: numberIn(raw.strength, 1, 0, kind === "precise" ? MAX_NAI_PRECISE_REFERENCE_STRENGTH : 1),
    preciseType: normalizePreciseReferenceType(raw.preciseType),
    fidelity: numberIn(raw.fidelity, 1),
    informationExtracted: numberIn(raw.informationExtracted, 1),
    width: Math.max(0, Math.floor(Number(raw.width) || 0)),
    height: Math.max(0, Math.floor(Number(raw.height) || 0)),
    sourceId: cleanText(raw.sourceId, 180) || undefined,
    sourceNames: cleanLocalizedMap(raw.sourceNames),
    sourceGameNames: cleanLocalizedMap(raw.sourceGameNames),
    sourceGameId: cleanText(raw.sourceGameId, 120) || undefined,
    sourceCategory: cleanText(raw.sourceCategory, 80) || undefined,
  } satisfies Omit<ReferencePreset, "fileUrl">);
}

async function fileExists(filePath: string) {
  try {
    return (await fs.lstat(filePath)).isFile();
  } catch {
    return false;
  }
}

function storedImagePath(raw: Record<string, unknown>, directory: string) {
  // Older indexes store absolute paths. Resolve the filename within the active
  // folder so a copied library always uses its own images.
  const name = path.basename(cleanText(raw.filePath, 4096));
  if (!SUPPORTED_EXTENSIONS.has(path.extname(name).toLowerCase())) return null;
  return path.join(directory, name);
}

async function writeJson(file: string, json: string) {
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(temp, json, { flag: "wx" });
    await fs.rename(temp, file);
  } finally {
    await fs.rm(temp, { force: true }).catch(() => undefined);
  }
}

async function writeLibrary(library: ReferencePresetLibrary, directory: string) {
  await fs.mkdir(directory, { recursive: true });
  const payload = JSON.stringify({
    version: LIBRARY_VERSION,
    groups: normalizedGroups(library.groups.map((group) => cleanText(group)).filter(Boolean)),
    presets: library.presets.map(serializablePreset),
  });
  const target = path.join(directory, "library.json");
  try {
    if (await fileExists(target)) {
      await writeJson(`${target}.bak`, await fs.readFile(target, "utf8"));
    }
  } catch {
    // The previous index is a best-effort backup.
  }
  await writeJson(target, payload);
  await Promise.all(
    library.presets.map((preset) =>
      writeJson(
        presetMetadataPath(preset.id, directory),
        JSON.stringify(serializablePreset(preset)),
      ).catch(() => undefined),
    ),
  );
}

async function recoverDetachedPresets(
  presets: ReferencePreset[],
  root: string,
) {
  await fs.mkdir(root, { recursive: true });
  const recovered = new Map(presets.map((preset) => [preset.id, preset]));
  const entries = await fs.readdir(root, { withFileTypes: true });

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".preset.json")) continue;
    try {
      const raw = JSON.parse(await fs.readFile(path.join(root, entry.name), "utf8")) as Record<string, unknown>;
      const id = cleanText(raw.id, 96);
      const storedPath = storedImagePath(raw, root);
      if (!id || !storedPath || !(await fileExists(storedPath))) continue;
      const normalized = normalizePreset(raw, storedPath);
      if (normalized && !recovered.has(normalized.id)) recovered.set(normalized.id, normalized);
    } catch {
      // A damaged sidecar must not hide other valid presets.
    }
  }

  let recoveredIndex = 1;
  const recoverLegacyImages = path.relative(defaultReferencePresetDirectory(), root) === "";
  for (const entry of entries) {
    if (!entry.isFile() || !SUPPORTED_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) continue;
    const id = path.parse(entry.name).name;
    if (recovered.has(id) || (!recoverLegacyImages && !GENERATED_PRESET_ID.test(id))) continue;
    const filePath = path.join(root, entry.name);
    const normalized = normalizePreset(
      {
        id,
        name: `已恢复预设 ${recoveredIndex++}`,
        group: "",
        kind: "precise",
        preciseType: "character",
        strength: 1,
        fidelity: 1,
        informationExtracted: 1,
        createdAt: (await fs.stat(filePath)).mtime.toISOString(),
      },
      filePath,
    );
    if (normalized) recovered.set(id, normalized);
  }
  return [...recovered.values()].slice(0, MAX_PRESETS);
}

export async function listReferencePresets(
  directory = defaultReferencePresetDirectory(),
): Promise<ReferencePresetLibrary> {
  const target = path.join(directory, "library.json");
  try {
    const parsed = JSON.parse(await fs.readFile(target, "utf8")) as {
      version?: number;
      groups?: unknown[];
      presets?: Record<string, unknown>[];
    };
    const presets: ReferencePreset[] = [];
    for (const raw of Array.isArray(parsed.presets) ? parsed.presets : []) {
      if (!raw || typeof raw !== "object") continue;
      const storedPath = storedImagePath(raw, directory);
      if (!storedPath || !(await fileExists(storedPath))) continue;
      const normalized = normalizePreset(raw, storedPath);
      if (normalized) presets.push(normalized);
      if (presets.length >= MAX_PRESETS) break;
    }
    const recoveredPresets = await recoverDetachedPresets(presets, directory);
    const library = {
      groups: Number(parsed.version ?? 1) < LIBRARY_VERSION
        ? migrateLegacyGroups((parsed.groups ?? []).map((value) => cleanText(value)).filter(Boolean), recoveredPresets)
        : normalizedGroups((parsed.groups ?? []).map((value) => cleanText(value)).filter(Boolean)),
      presets: recoveredPresets,
    };
    if ((parsed.presets?.length ?? 0) !== recoveredPresets.length || Number(parsed.version ?? 1) < LIBRARY_VERSION) {
      await writeLibrary(library, directory);
    }
    return library;
  } catch {
    const presets = await recoverDetachedPresets([], directory);
    const library = {
      groups: normalizedGroups(presets.map((preset) => preset.group).filter(Boolean)),
      presets,
    };
    if (presets.length) await writeLibrary(library, directory);
    return library;
  }
}

/** Used only after the backup importer has committed a complete safety archive. */
export async function resetReferencePresets(groups: string[], directory = defaultReferencePresetDirectory()) {
  const library = await listReferencePresets(directory);
  for (const preset of library.presets) {
    await fs.rm(preset.filePath, { force: true });
    await fs.rm(presetMetadataPath(preset.id, directory), { force: true });
  }
  await writeLibrary({ groups, presets: [] }, directory);
}

export async function relocateReferencePresets(source: string, target: string, copyExisting: boolean) {
  const from = canonicalDataPath(source);
  const to = canonicalDataPath(target);
  if (path.relative(from, to) === "") return;
  const within = (parent: string, child: string) => {
    const relative = path.relative(parent, child);
    return relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
  };
  if (within(from, to) || within(to, from)) {
    throw new Error("参考预设目录不能与当前目录互相包含，请选择独立的文件夹。");
  }

  await fs.mkdir(target, { recursive: true });
  const probe = path.join(target, `.write-test-${randomUUID()}`);
  await fs.writeFile(probe, "", { flag: "wx" });
  await fs.unlink(probe);

  const index = path.join(target, "library.json");
  try {
    const stat = await fs.lstat(index);
    const data = stat.isFile() ? JSON.parse(await fs.readFile(index, "utf8")) : null;
    if (!data || !Array.isArray(data.presets) || !Array.isArray(data.groups)) throw new Error();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw new Error("目标目录的 library.json 不是可用的参考预设索引，请选择其他文件夹。");
    }
  }
  if (!copyExisting) return;

  const original = await listReferencePresets(source);
  const destination = await listReferencePresets(target);
  const merged = new Map(destination.presets.map(preset => [preset.id, preset]));
  const copied: string[] = [];
  try {
    for (const preset of original.presets) {
      const filePath = path.join(target, path.basename(preset.filePath));
      const existing = merged.get(preset.id);
      if (existing && path.relative(existing.filePath, filePath) !== "") {
        throw new Error(`目标目录包含同 ID 的其他参考预设：${preset.name}`);
      }
      try {
        await fs.copyFile(preset.filePath, filePath, constants.COPYFILE_EXCL);
        copied.push(filePath);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
        if (!await fileExists(filePath) || !(await fs.readFile(filePath)).equals(await fs.readFile(preset.filePath))) {
          throw new Error(`目标目录有不同内容的同名文件：${path.basename(filePath)}`);
        }
      }
      merged.set(preset.id, publicPreset({ ...serializablePreset(preset), filePath }));
    }
    if (merged.size > MAX_PRESETS) throw new Error("合并后的参考预设数量超过上限。");
    await writeLibrary({
      groups: normalizedGroups([...destination.groups, ...original.groups]),
      presets: [...merged.values()],
    }, target);
  } catch (error) {
    await Promise.all(copied.map(file => fs.rm(file, { force: true }).catch(() => undefined)));
    throw error;
  }
}

export async function saveReferencePreset(
  request: ReferencePresetSaveRequest,
  directory = defaultReferencePresetDirectory(),
): Promise<ReferencePresetOperationResult> {
  const name = cleanText(request.name);
  if (!name) return { ok: false, message: "请输入预设名称。" };
  const base64 = String(request.base64 ?? "").replace(/^data:[^,]+,/, "");
  let bytes: Buffer;
  try {
    bytes = Buffer.from(base64, "base64");
  } catch {
    return { ok: false, message: "参考图片数据无效。" };
  }
  if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) {
    return { ok: false, message: "参考图片为空或超过 50 MB。" };
  }
  const library = await listReferencePresets(directory);
  if (library.presets.length >= MAX_PRESETS) {
    return { ok: false, message: "预设数量已达到上限。" };
  }
  const id = randomUUID();
  const filePath = path.join(directory, `${id}${cleanExtension(request.extension)}`);
  await fs.writeFile(filePath, bytes, { flag: "wx" });
  const preset = normalizePreset(
    {
      ...request,
      id,
      name,
      group: cleanText(request.group),
      createdAt: new Date().toISOString(),
    },
    filePath,
  );
  if (!preset) {
    await fs.rm(filePath, { force: true });
    return { ok: false, message: "预设参数无效。" };
  }
  const groups = preset.group
    ? [...new Set([...library.groups, preset.group])]
    : library.groups;
  const next = { groups, presets: [...library.presets, preset] };
  try {
    await writeLibrary(next, directory);
  } catch {
    await fs.rm(filePath, { force: true });
    return { ok: false, message: "预设保存失败，未创建分组。" };
  }
  return { ok: true, preset, library: next };
}

export async function readReferencePreset(
  presetId: string,
  directory = defaultReferencePresetDirectory(),
): Promise<ReferencePresetOperationResult> {
  const library = await listReferencePresets(directory);
  const preset = library.presets.find((item) => item.id === presetId);
  if (!preset) return { ok: false, message: "找不到该参考图预设。" };
  try {
    return {
      ok: true,
      preset,
      base64: (await fs.readFile(preset.filePath)).toString("base64"),
    };
  } catch {
    return { ok: false, message: "预设图片不存在，请重新导入。" };
  }
}

export async function deleteReferencePreset(
  presetId: string,
  directory = defaultReferencePresetDirectory(),
): Promise<ReferencePresetOperationResult> {
  const library = await listReferencePresets(directory);
  const preset = library.presets.find((item) => item.id === presetId);
  if (!preset) return { ok: true, library };
  await fs.rm(preset.filePath, { force: true });
  await fs.rm(presetMetadataPath(preset.id, directory), { force: true });
  const next = {
    groups: library.groups,
    presets: library.presets.filter((item) => item.id !== presetId),
  };
  await writeLibrary(next, directory);
  return { ok: true, library: next };
}

export async function createReferencePresetGroup(
  value: string,
  directory = defaultReferencePresetDirectory(),
): Promise<ReferencePresetOperationResult> {
  const name = cleanText(value);
  if (!name) return { ok: false, message: "请输入分组名称。" };
  const library = await listReferencePresets(directory);
  const next = { ...library, groups: [...new Set([...library.groups, name])] };
  await writeLibrary(next, directory);
  return { ok: true, library: next };
}

export async function deleteReferencePresetGroup(
  value: string,
  directory = defaultReferencePresetDirectory(),
): Promise<ReferencePresetOperationResult> {
  const name = cleanText(value);
  if (!name) return { ok: false, message: "请选择要删除的分组。" };
  const library = await listReferencePresets(directory);
  if (!library.groups.includes(name)) return { ok: true, library };
  const next = {
    groups: library.groups.filter((group) => group !== name),
    presets: library.presets.map((preset) =>
      preset.group === name ? { ...preset, group: "" } : preset,
    ),
  };
  await writeLibrary(next, directory);
  return { ok: true, library: next };
}

export async function updateReferencePresetNote(
  presetId: string,
  note: string,
  directory = defaultReferencePresetDirectory(),
): Promise<ReferencePresetOperationResult> {
  const library = await listReferencePresets(directory);
  const preset = library.presets.find(item => item.id === presetId);
  if (!preset) return { ok: false, message: "找不到该参考图预设。" };
  preset.note = note.trim() || undefined;
  await writeLibrary(library, directory);
  return { ok: true, preset, library };
}

export async function moveReferencePresetToGroup(
  presetId: string,
  value: string,
  directory = defaultReferencePresetDirectory(),
): Promise<ReferencePresetOperationResult> {
  const library = await listReferencePresets(directory);
  const preset = library.presets.find((item) => item.id === presetId);
  if (!preset) return { ok: false, message: "找不到该参考图预设。" };
  const group = cleanText(value);
  const next = {
    groups: group
      ? [...new Set([...library.groups, group])]
      : library.groups,
    presets: library.presets.map((item) =>
      item.id === presetId ? { ...item, group } : item,
    ),
  };
  await writeLibrary(next, directory);
  return {
    ok: true,
    preset: next.presets.find((item) => item.id === presetId),
    library: next,
  };
}

export async function exportReferencePresets(
  request: ReferencePresetExportRequest = {},
  directory = defaultReferencePresetDirectory(),
): Promise<ReferencePresetOperationResult> {
  const library = await listReferencePresets(directory);
  const presets = request.presetId
    ? library.presets.filter((item) => item.id === request.presetId)
    : request.group !== undefined
      ? library.presets.filter((item) => item.group === request.group)
      : library.presets;
  if (!presets.length) return { ok: false, message: "没有可导出的预设。" };
  const result = await dialog.showSaveDialog({
    title: "导出参考图预设",
    defaultPath: `${request.presetId ? presets[0].name : request.group || "reference-presets"}.nairp`,
    filters: [{ name: "NovelAI Image Desktop 参考图预设", extensions: ["nairp"] }],
  });
  if (result.canceled || !result.filePath) return { ok: false, message: "已取消导出。" };
  const zip = new JSZip();
  const manifestPresets: Record<string, unknown>[] = [];
  for (let index = 0; index < presets.length; index++) {
    const preset = presets[index];
    const extension = cleanExtension(path.extname(preset.filePath));
    const asset = `images/${index + 1}${extension}`;
    const bytes = await fs.readFile(preset.filePath);
    zip.file(asset, bytes);
    manifestPresets.push({
      ...serializablePreset(preset),
      filePath: "",
      asset,
    });
  }
  zip.file(
    "manifest.json",
    JSON.stringify({
      format: FORMAT,
      version: ARCHIVE_VERSION,
      groups: library.groups,
      presets: manifestPresets,
    }),
  );
  await fs.writeFile(
    result.filePath,
    await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }),
  );
  return { ok: true, path: result.filePath, count: presets.length };
}

export async function importReferencePresets(
  directory = defaultReferencePresetDirectory(),
): Promise<ReferencePresetOperationResult> {
  const result = await dialog.showOpenDialog({
    title: "导入参考图预设",
    properties: ["openFile"],
    filters: [{ name: "NovelAI Image Desktop 参考图预设", extensions: ["nairp", "zip"] }],
  });
  if (result.canceled || !result.filePaths[0]) return { ok: false, message: "已取消导入。" };
  try {
    const zip = await JSZip.loadAsync(await fs.readFile(result.filePaths[0]));
    const manifestEntry = zip.file("manifest.json");
    if (!manifestEntry) throw new Error("Missing manifest");
    const manifest = JSON.parse(await manifestEntry.async("string")) as {
      format?: string;
      version?: number;
      groups?: unknown[];
      presets?: Record<string, unknown>[];
    };
    if (manifest.format !== FORMAT || Number(manifest.version) !== ARCHIVE_VERSION) {
      throw new Error("Unsupported format");
    }
    const library = await listReferencePresets(directory);
    const imported: ReferencePreset[] = [];
    for (const raw of (manifest.presets ?? []).slice(0, MAX_PRESETS - library.presets.length)) {
      const asset = cleanText(raw.asset, 512).replace(/\\/g, "/");
      if (!/^images\/[a-zA-Z0-9._-]+$/.test(asset) || asset.includes("..")) continue;
      const entry = zip.file(asset);
      if (!entry) continue;
      const bytes = await entry.async("nodebuffer");
      if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) continue;
      const id = randomUUID();
      const filePath = path.join(directory, `${id}${cleanExtension(path.extname(asset))}`);
      await fs.writeFile(filePath, bytes, { flag: "wx" });
      const preset = normalizePreset({ ...raw, id }, filePath);
      if (preset) imported.push(preset);
      else await fs.rm(filePath, { force: true });
    }
    const groups = [...new Set([
      ...library.groups,
      ...(manifest.groups ?? []).map((value) => cleanText(value)).filter(Boolean),
      ...imported.map((preset) => preset.group).filter(Boolean),
    ])];
    const next = { groups, presets: [...library.presets, ...imported] };
    await writeLibrary(next, directory);
    return { ok: true, count: imported.length, library: next };
  } catch {
    return { ok: false, message: "预设文件无效或已损坏，导入失败。" };
  }
}
