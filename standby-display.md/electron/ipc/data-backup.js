"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DATA_BACKUP_CATEGORIES = void 0;
exports.exportDataBackup = exportDataBackup;
exports.inspectDataBackup = inspectDataBackup;
exports.importDataBackup = importDataBackup;
exports.getDataBackupStatus = getDataBackupStatus;
exports.selectBackupDirectory = selectBackupDirectory;
exports.openBackupDirectory = openBackupDirectory;
const external_prompt_sources_1 = require("../../src/shared/external-prompt-sources");
const electron_1 = require("electron");
const standby_dialog_1 = require("./standby-dialog");
const node_crypto_1 = __importStar(require("node:crypto"));
const promises_1 = __importDefault(require("node:fs/promises"));
const node_path_1 = __importDefault(require("node:path"));
const jszip_1 = __importDefault(require("jszip"));
const types_1 = require("../../src/shared/types");
const store_1 = require("./store");
const reference_presets_1 = require("./reference-presets");
const style_preset_images_1 = require("./style-preset-images");
const local_media_protocol_1 = require("./local-media-protocol");
const preset_image_directory_1 = require("./preset-image-directory");
const positive_prompt_presets_1 = require("../../src/features/presets/positive-prompt-presets");
const style_preset_rating_1 = require("../../src/shared/style-preset-rating");
const backup_workspace_1 = require("../../src/shared/backup-workspace");
const backup_configuration_1 = require("../../src/shared/backup-configuration");
const comic_project_backup_1 = require("./comic-project-backup");
const FORMAT = "langbai-novelai-studio-backup";
const FORMAT_VERSION = 1;
const MAX_JSON_BYTES = 128 * 1024 * 1024;
const MAX_ASSET_BYTES = 256 * 1024 * 1024;
const ALL_CATEGORIES = [
    "configuration",
    "apiCredentials",
    "referencePresets",
    "promptPresets",
    "workspaceData",
];
exports.DATA_BACKUP_CATEGORIES = ALL_CATEGORIES;
const API_SETTING_KEYS = [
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
const PRESET_SETTING_KEYS = [
    "stylePromptPresets",
    "stylePromptPresetGroups",
    "positivePromptPresets",
];
const DEVICE_PATH_KEYS = ["outputDir", "localDataDir", "wallpaperDir", "presetImageDir", "presetGalleryDir", "imageToTextPromptDir", "localGalleryDir", "onlineGalleryDownloadDir", "logDir", "backupDir"];
function sanitizeCategories(categories) {
    if (!Array.isArray(categories))
        return [...ALL_CATEGORIES];
    const selected = new Set(categories.filter((value) => typeof value === "string" && ALL_CATEGORIES.includes(value)));
    return ALL_CATEGORIES.filter((category) => selected.has(category));
}
function sha256(bytes) {
    return node_crypto_1.default.createHash("sha256").update(bytes).digest("hex");
}
async function sha256File(filePath) {
    try {
        return sha256(await promises_1.default.readFile(filePath));
    }
    catch {
        return null;
    }
}
function safeFileName(value, fallback = "image") {
    const parsed = node_path_1.default.parse(String(value ?? ""));
    const base = parsed.name
        .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-")
        .replace(/^\.+/, "")
        .trim()
        .slice(0, 150) || fallback;
    const extension = /^\.[a-zA-Z0-9]{1,8}$/.test(parsed.ext) ? parsed.ext.toLowerCase() : ".png";
    return `${base}${extension}`;
}
async function atomicWrite(filePath, bytes) {
    await promises_1.default.mkdir(node_path_1.default.dirname(filePath), { recursive: true });
    const temporary = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    await promises_1.default.writeFile(temporary, bytes, { flag: "wx" });
    try {
        await promises_1.default.rename(temporary, filePath);
    }
    catch (error) {
        await promises_1.default.rm(temporary, { force: true }).catch(() => undefined);
        throw error;
    }
}
function cloneJson(value) {
    if (value === undefined || value === null)
        return value;
    return JSON.parse(JSON.stringify(value));
}
function pickSettings(settings, keys) {
    const result = {};
    for (const key of keys)
        result[key] = cloneJson(settings[key]);
    return result;
}
function portableConfiguration(settings) {
    const result = cloneJson(settings);
    for (const key of [...API_SETTING_KEYS, ...PRESET_SETTING_KEYS])
        delete result[key];
    delete result.randomArtistDefaultGroups;
    delete result.randomArtistGroupDefaults;
    delete result.randomArtistFixedDefault;
    return result;
}
async function addAsset(zip, filePath, assetByHash) {
    if (!filePath)
        return undefined;
    let bytes;
    try {
        const stat = await promises_1.default.stat(filePath);
        if (!stat.isFile() || stat.size <= 0 || stat.size > MAX_ASSET_BYTES)
            return undefined;
        bytes = await promises_1.default.readFile(filePath);
    }
    catch {
        return undefined;
    }
    const digest = sha256(bytes);
    const existing = assetByHash.get(digest);
    if (existing)
        return existing;
    const extension = node_path_1.default.extname(filePath).toLowerCase();
    const safeExtension = /^\.[a-z0-9]{1,8}$/.test(extension) ? extension : ".bin";
    const reference = {
        asset: `assets/${digest}${safeExtension}`,
        sha256: digest,
        bytes: bytes.length,
        originalName: safeFileName(node_path_1.default.basename(filePath)),
    };
    // PNG/JPEG/WebP payloads are already compressed. Asking DEFLATE to process
    // hundreds of them again wastes CPU without a meaningful size reduction.
    zip.file(reference.asset, bytes, { binary: true, compression: "STORE" });
    assetByHash.set(digest, reference);
    return reference;
}
function summary(category, items = 0, bytes = 0) {
    return { category, items, bytes };
}
async function buildArchive(requestedCategories, workspaceData, configurationPreferences) {
    const categories = sanitizeCategories(requestedCategories);
    const selected = new Set(categories);
    const zip = new jszip_1.default();
    const data = (0, store_1.readStore)();
    const assetByHash = new Map();
    const summaries = [];
    const warnings = [];
    if (selected.has("configuration")) {
        const payload = portableConfiguration(data.settings);
        const generationParams = data.settings.lastGenerationState?.params ?? types_1.DEFAULT_PARAMS;
        zip.file("data/configuration.json", JSON.stringify(payload));
        const preferences = (0, backup_configuration_1.filterConfigurationPreferences)(configurationPreferences);
        zip.file("data/configuration-preferences.json", JSON.stringify(preferences));
        zip.file("data/generation-params.json", JSON.stringify(generationParams));
        summaries.push(summary("configuration", Object.keys(payload).length + Object.keys(generationParams).length + Object.keys(preferences).length));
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
        const library = await (0, reference_presets_1.listReferencePresets)(electron_1.app.getPath("userData"));
        const presets = [];
        for (const preset of library.presets) {
            const { filePath: _filePath, fileUrl: _fileUrl, ...stored } = cloneJson(preset);
            presets.push({
                ...stored,
                asset: await addAsset(zip, preset.filePath, assetByHash),
            });
        }
        zip.file("data/reference-presets.json", JSON.stringify({ groups: library.groups, presets }));
        summaries.push(summary("referencePresets", presets.length, presets.reduce((total, preset) => total + (preset.asset?.bytes ?? 0), 0)));
    }
    if (selected.has("promptPresets")) {
        const styles = [];
        for (const preset of data.settings.stylePromptPresets ?? []) {
            const previewImages = [];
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
        const positivePrompts = [];
        for (const preset of data.settings.positivePromptPresets ?? []) {
            const previewImages = [];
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
        summaries.push(summary("promptPresets", styles.length + positivePrompts.length));
    }
    if (selected.has("workspaceData")) {
        const comic = await (0, comic_project_backup_1.packComicWorkspace)((0, backup_workspace_1.filterPortableWorkspaceData)(workspaceData), (filePath) => addAsset(zip, filePath, assetByHash));
        zip.file("data/workspace.json", JSON.stringify(comic.data));
        summaries.push(summary("workspaceData", comic.items, comic.bytes));
        if (comic.missing)
            warnings.push(`${comic.missing} 张漫画图片无法读取，仅保存了对应项目数据。`);
    }
    const manifest = {
        format: FORMAT,
        version: FORMAT_VERSION,
        createdAt: new Date().toISOString(),
        source: {
            platform: process.platform,
            appVersion: electron_1.app.getVersion(),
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
function configuredBackupDirectory(settings = (0, store_1.readStore)().settings) {
    const configured = String(settings.backupDir ?? "").trim();
    return configured ? node_path_1.default.resolve(configured) : node_path_1.default.join(electron_1.app.getPath("userData"), "backups");
}
function stampForFile(date = new Date()) {
    return date.toISOString().replace(/[:.]/g, "-");
}
async function saveBuiltArchive(filePath, built) {
    await atomicWrite(filePath, built.bytes);
    return {
        ok: true,
        message: ["备份已创建。", ...built.warnings].join(" "),
        path: filePath,
        categories: built.categories,
    };
}
async function createInternalBackup(prefix, workspaceData, categories = ALL_CATEGORIES, configurationPreferences) {
    const directory = configuredBackupDirectory();
    await promises_1.default.mkdir(directory, { recursive: true });
    const built = await buildArchive(categories, workspaceData, configurationPreferences);
    return saveBuiltArchive(node_path_1.default.join(directory, `${prefix}-${stampForFile()}.naisbackup`), built);
}
async function exportDataBackup(request) {
    if (request.destination !== undefined && request.destination !== "dialog" && request.destination !== "internal") {
        return { ok: false, message: "不支持的备份目标。" };
    }
    const categories = sanitizeCategories(request.categories);
    if (!categories.length)
        return { ok: false, message: "请至少选择一类数据。" };
    if (request.destination === "internal") {
        return createInternalBackup("manual", request.workspaceData, categories, request.configurationPreferences);
    }
    const result = await standby_dialog_1.standbyDialog.showSaveDialog({
        title: "导出 NovelAI Image Desktop 数据",
        defaultPath: node_path_1.default.join(electron_1.app.getPath("documents"), `NovelAI-Image-Desktop-${stampForFile()}.naisbackup`),
        filters: [{ name: "NovelAI Image Desktop 备份", extensions: ["naisbackup"] }],
    });
    if (result.canceled || !result.filePath) {
        return { ok: false, cancelled: true, message: "已取消导出。" };
    }
    try {
        return await saveBuiltArchive(result.filePath, await buildArchive(categories, request.workspaceData, request.configurationPreferences));
    }
    catch (error) {
        return { ok: false, message: `导出失败：${error?.message ?? String(error)}` };
    }
}
async function loadArchive(filePath) {
    const stat = await promises_1.default.stat(filePath);
    if (!stat.isFile() || stat.size <= 0)
        throw new Error("备份文件为空。");
    const zip = await jszip_1.default.loadAsync(await promises_1.default.readFile(filePath), {
        checkCRC32: true,
        createFolders: false,
    });
    const manifestEntry = zip.file("manifest.json");
    if (!manifestEntry)
        throw new Error("缺少备份清单。");
    const manifestText = await manifestEntry.async("string");
    if (Buffer.byteLength(manifestText) > MAX_JSON_BYTES)
        throw new Error("备份清单过大。");
    const manifest = JSON.parse(manifestText);
    if (manifest.format !== FORMAT || manifest.version !== FORMAT_VERSION) {
        throw new Error("备份格式或版本不受支持。");
    }
    return { zip, manifest };
}
async function readJsonEntry(zip, entryName, fallback) {
    const entry = zip.file(entryName);
    if (!entry)
        return fallback;
    const text = await entry.async("string");
    if (Buffer.byteLength(text) > MAX_JSON_BYTES)
        throw new Error(`${entryName} 过大。`);
    return JSON.parse(text);
}
async function inspectDataBackup() {
    const result = await standby_dialog_1.standbyDialog.showOpenDialog({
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
            requiresConfigurationConfirmation: manifest.categories.some((item) => item.category === "configuration" || item.category === "apiCredentials"),
        };
    }
    catch (error) {
        return { ok: false, categories: [], message: `无法读取备份：${error?.message ?? String(error)}` };
    }
}
function validAssetReference(value) {
    if (!value || typeof value !== "object")
        return false;
    const ref = value;
    return typeof ref.asset === "string"
        && /^assets\/[a-f0-9]{64}\.[a-z0-9]{1,8}$/.test(ref.asset)
        && !ref.asset.includes("..")
        && typeof ref.sha256 === "string"
        && /^[a-f0-9]{64}$/.test(ref.sha256)
        && Number.isFinite(ref.bytes)
        && Number(ref.bytes) > 0
        && Number(ref.bytes) <= MAX_ASSET_BYTES;
}
async function readAsset(zip, value) {
    if (!validAssetReference(value))
        return null;
    const entry = zip.file(value.asset);
    if (!entry)
        return null;
    const bytes = await entry.async("nodebuffer");
    if (!bytes.length || bytes.length > MAX_ASSET_BYTES || sha256(bytes) !== value.sha256) {
        throw new Error(`资源校验失败：${value.originalName || value.asset}`);
    }
    return { bytes, reference: value };
}
function uniqueLabel(existing, requested) {
    const base = String(requested ?? "").trim().slice(0, 120) || "Imported";
    let candidate = base;
    let index = 1;
    while (existing.has(candidate.toLocaleLowerCase()))
        candidate = `${base} (${index++})`;
    existing.add(candidate.toLocaleLowerCase());
    return { value: candidate, renamed: candidate !== base };
}
async function restoreReferencePresets(zip, payload, counters, overwrite = false) {
    if (overwrite) {
        await (0, reference_presets_1.resetReferencePresets)((payload.groups ?? []).filter((group) => typeof group === "string"), electron_1.app.getPath("userData"));
    }
    const existing = await (0, reference_presets_1.listReferencePresets)(electron_1.app.getPath("userData"));
    const hashes = new Set();
    for (const preset of existing.presets) {
        const digest = await sha256File(preset.filePath);
        if (digest)
            hashes.add(digest);
    }
    const names = new Set(existing.presets.map((preset) => preset.name.toLocaleLowerCase()));
    for (const raw of Array.isArray(payload.presets) ? payload.presets : []) {
        const asset = await readAsset(zip, raw.asset);
        if (!asset || (!overwrite && hashes.has(asset.reference.sha256))) {
            counters.skipped += 1;
            continue;
        }
        const name = uniqueLabel(names, raw.name);
        if (name.renamed)
            counters.renamed += 1;
        const result = await (0, reference_presets_1.saveReferencePreset)({
            name: name.value,
            group: typeof raw.group === "string" ? raw.group : "",
            kind: raw.kind === "precise" ? "precise" : "vibe",
            base64: asset.bytes.toString("base64"),
            extension: node_path_1.default.extname(asset.reference.originalName),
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
        }, electron_1.app.getPath("userData"));
        if (result.ok) {
            hashes.add(asset.reference.sha256);
            counters.count += 1;
        }
        else if (overwrite) {
            throw new Error(result.message || "参考预设恢复失败。");
        }
        else {
            counters.skipped += 1;
        }
    }
}
async function restoreStylePreviews(zip, presetId, existing, incoming, counters) {
    const previews = (0, style_preset_images_1.reconcileStylePromptPreviewImages)(presetId, existing);
    const hashes = new Set();
    for (const preview of previews) {
        const digest = await sha256File(preview.filePath);
        if (digest)
            hashes.add(digest);
    }
    const directory = (0, style_preset_images_1.stylePromptPreviewDirectory)(presetId);
    await promises_1.default.mkdir(directory, { recursive: true });
    for (const raw of incoming) {
        if (previews.length >= 3)
            break;
        const asset = await readAsset(zip, raw.asset);
        if (!asset || hashes.has(asset.reference.sha256)) {
            counters.skipped += 1;
            continue;
        }
        const extension = node_path_1.default.extname(asset.reference.originalName).toLowerCase() || ".png";
        const id = (0, node_crypto_1.randomUUID)();
        const filePath = node_path_1.default.join(directory, `${id}${extension}`);
        await atomicWrite(filePath, asset.bytes);
        previews.push({
            id,
            name: safeFileName(raw.name || asset.reference.originalName),
            filePath,
            fileUrl: (0, local_media_protocol_1.toLocalMediaUrl)(filePath),
            createdAt: typeof raw.createdAt === "string" ? raw.createdAt : new Date().toISOString(),
        });
        hashes.add(asset.reference.sha256);
        counters.count += 1;
    }
    return (0, style_preset_images_1.reconcileStylePromptPreviewImages)(presetId, previews);
}
async function restorePromptPresets(zip, payload, store, counters) {
    const styles = [...(store.settings.stylePromptPresets ?? [])];
    const styleNames = new Set(styles.map((item) => item.name.toLocaleLowerCase()));
    const styleIds = new Set(styles.map((item) => item.id));
    for (const raw of payload.stylePromptPresets ?? []) {
        if (!raw || typeof raw.name !== "string" || typeof raw.prompt !== "string")
            continue;
        let target = styles.find((item) => item.prompt === raw.prompt
            && (item.name === raw.name || (Boolean(raw.id) && item.id === raw.id)));
        if (!target) {
            const name = uniqueLabel(styleNames, raw.name);
            if (name.renamed)
                counters.renamed += 1;
            const id = raw.id && !styleIds.has(raw.id) ? raw.id : (0, node_crypto_1.randomUUID)();
            styleIds.add(id);
            target = {
                id,
                name: name.value,
                prompt: raw.prompt,
                ...(0, style_preset_rating_1.normalizeStylePresetRatings)(raw),
                group: String(raw.group || "Default"),
                createdAt: typeof raw.createdAt === "string" ? raw.createdAt : new Date().toISOString(),
                previewImages: [],
            };
            styles.push(target);
            counters.count += 1;
        }
        target.previewImages = await restoreStylePreviews(zip, target.id, target.previewImages ?? [], Array.isArray(raw.previewImages) ? raw.previewImages : [], counters);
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
            ? (0, positive_prompt_presets_1.normalizePositivePromptPresetCharCaptions)(raw.charCaptions) : undefined;
        // Named placeholders created by Copy preset must survive backup imports.
        if (!raw.name.trim())
            continue;
        const baseName = raw.name.trim().slice(0, 120) || "Imported";
        let target = positivePrompts.find((item) => item.prompt === raw.prompt
            && (item.negativePrompt ?? "") === negativePrompt
            && (item.stylePrompt ?? "") === stylePrompt
            && (0, positive_prompt_presets_1.samePositivePromptPresetCharCaptions)(item.charCaptions, charCaptions)
            // A prior import may have renamed both the name and id on collision.
            && (item.name === baseName || (Boolean(raw.id) && item.id === raw.id)
                || (item.name.startsWith(baseName) && /^ \([1-9]\d*\)$/.test(item.name.slice(baseName.length)))));
        if (!target) {
            const name = uniqueLabel(positiveNames, raw.name);
            if (name.renamed)
                counters.renamed += 1;
            const id = raw.id && !positiveIds.has(raw.id) ? raw.id : (0, node_crypto_1.randomUUID)();
            positiveIds.add(id);
            target = {
                id,
                name: name.value,
                prompt: raw.prompt,
                negativePrompt,
                stylePrompt,
                ...(charCaptions !== undefined ? { charCaptions } : {}),
                createdAt: typeof raw.createdAt === "string" ? raw.createdAt : new Date().toISOString(),
                previewImages: [],
            };
            positivePrompts.push(target);
            counters.count += 1;
        }
        target.previewImages = await restoreStylePreviews(zip, (0, positive_prompt_presets_1.positivePromptPresetStorageId)(target.id), target.previewImages ?? [], Array.isArray(raw.previewImages) ? raw.previewImages : [], counters);
    }
    store.settings.positivePromptPresets = positivePrompts;
}
async function importDataBackup(request) {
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
    let archive;
    try {
        archive = await loadArchive(request.path);
    }
    catch (error) {
        return { ok: false, message: `无法读取备份：${error?.message ?? String(error)}`, imported: 0, skipped: 0, renamed: 0 };
    }
    // Import is never allowed to be the first destructive operation. A complete
    // rescue archive is committed first; if it cannot be created, nothing else
    // is touched and the user keeps their current data exactly as-is.
    let rescue;
    try {
        rescue = await createInternalBackup("before-import", request.currentWorkspaceData, ALL_CATEGORIES, request.currentConfigurationPreferences);
    }
    catch (error) {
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
    let configurationPreferences;
    try {
        const current = (0, store_1.readStore)();
        const next = cloneJson(current);
        if (overwrite) {
            // Never clear a category because it was omitted from a partial archive,
            // and verify all supplied assets before deleting existing preset files.
            const entries = {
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
                const payload = await readJsonEntry(archive.zip, entries[category], null);
                if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
                    throw new Error(`备份缺少有效数据：${category}，未执行覆盖。`);
                }
                const arrayKeys = category === "referencePresets" ? ["groups", "presets"]
                    : category === "promptPresets" ? ["stylePromptPresetGroups", "stylePromptPresets", "positivePromptPresets"] : [];
                for (const key of arrayKeys) {
                    if (payload[key] !== undefined && !Array.isArray(payload[key])) {
                        throw new Error(`备份中的 ${key} 无效，未执行覆盖。`);
                    }
                }
                const validateAssets = async (value) => {
                    if (!value || typeof value !== "object")
                        return;
                    const object = value;
                    if (object.asset !== undefined && !validAssetReference(object)) {
                        if (!await readAsset(archive.zip, object.asset))
                            throw new Error("备份图片资源无效或缺失，未执行覆盖。");
                    }
                    for (const child of Object.values(object)) {
                        if (typeof child === "object")
                            await validateAssets(child);
                    }
                };
                await validateAssets(payload);
                // Comic snapshots are stored as JSON strings inside workspace.json.
                if (category === "workspaceData") {
                    for (const value of Object.values((0, backup_workspace_1.filterPortableWorkspaceData)(payload))) {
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
            const payload = await readJsonEntry(archive.zip, "data/reference-presets.json", {});
            await restoreReferencePresets(archive.zip, payload, counters, overwrite);
        }
        if (selected.has("promptPresets")) {
            const payload = await readJsonEntry(archive.zip, "data/prompt-presets.json", {});
            if (overwrite) {
                next.settings.stylePromptPresets = [];
                next.settings.stylePromptPresetGroups = [];
                next.settings.positivePromptPresets = [];
                // Reconciliation scans disk, so orphan images must
                // be cleared too, including directories with the same incoming IDs.
                // A custom root can contain unrelated files. Clear only app-owned
                // preview files, never the root or unrelated user subdirectories.
                const root = current.settings.presetImageDir;
                if (await promises_1.default.stat(root).then(stat => stat.isDirectory()).catch(() => false)) {
                    for (const entry of await promises_1.default.readdir(root, { withFileTypes: true })) {
                        const directory = node_path_1.default.join(root, entry.name);
                        if (!entry.isDirectory() || entry.isSymbolicLink() || !(0, preset_image_directory_1.isPresetImageFolder)(entry.name, current.settings))
                            continue;
                        for (const file of await promises_1.default.readdir(directory, { withFileTypes: true })) {
                            if (file.isFile() && /\.(png|jpe?g|webp)$/i.test(file.name)) {
                                await promises_1.default.unlink(node_path_1.default.join(directory, file.name));
                            }
                        }
                    }
                }
            }
            await restorePromptPresets(archive.zip, payload, next, counters);
        }
        if (selected.has("configuration")) {
            const incoming = await readJsonEntry(archive.zip, "data/configuration.json", null);
            if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
                throw new Error("备份缺少有效的应用配置，未执行覆盖。");
            }
            const devicePaths = pickSettings(current.settings, DEVICE_PATH_KEYS);
            const preservedPresets = pickSettings(next.settings, PRESET_SETTING_KEYS);
            const preservedApis = pickSettings(next.settings, API_SETTING_KEYS);
            next.settings = {
                ...(0, store_1.defaultSettings)(),
                ...incoming,
                ...devicePaths,
                ...preservedPresets,
                ...preservedApis,
                randomArtistDefaultGroups: current.settings.randomArtistDefaultGroups ?? [],
                randomArtistGroupDefaults: current.settings.randomArtistGroupDefaults ?? {},
                randomArtistFixedDefault: current.settings.randomArtistFixedDefault ?? { fixed: "", position: "start" },
            };
            const incomingParams = await readJsonEntry(archive.zip, "data/generation-params.json", null);
            if (incomingParams && typeof incomingParams === "object" && !Array.isArray(incomingParams)) {
                const previous = next.settings.lastGenerationState
                    ?? current.settings.lastGenerationState
                    ?? {
                        params: cloneJson(types_1.DEFAULT_PARAMS),
                        batchCount: 1,
                        i2iParams: cloneJson(types_1.DEFAULT_I2I_PARAMS),
                        inpaintModel: "nai-diffusion-5-full-inpainting",
                        inpaintStrength: 1,
                        inpaintNoise: 0,
                        inpaintPositivePrompt: "",
                        brushSize: 4,
                        brushOpacity: 0.55,
                        brushColor: "#ffffff",
                        brushShape: "round",
                        brushSizeUnit: "grid8",
                        upscaleScale: 4,
                        directorTool: "bg-removal",
                        augmentOptions: cloneJson(types_1.DEFAULT_AUGMENT_OPTIONS),
                    };
                next.settings.lastGenerationState = {
                    ...previous,
                    params: {
                        ...cloneJson(types_1.DEFAULT_PARAMS),
                        ...cloneJson(incomingParams),
                    },
                };
                counters.count += Object.keys(incomingParams).length;
            }
            counters.count += Object.keys(incoming).length;
            configurationPreferences = (0, backup_configuration_1.filterConfigurationPreferences)(await readJsonEntry(archive.zip, "data/configuration-preferences.json", {}));
            counters.count += Object.keys(configurationPreferences).length;
        }
        if (selected.has("apiCredentials")) {
            const incoming = await readJsonEntry(archive.zip, "data/api-credentials.json", null);
            if (!incoming || typeof incoming !== "object") {
                throw new Error("备份缺少有效的 API 与敏感数据，未执行覆盖。");
            }
            if (overwrite) {
                Object.assign(next.settings, pickSettings((0, store_1.defaultSettings)(), API_SETTING_KEYS));
                next.token = "";
                next.account = undefined;
            }
            for (const key of API_SETTING_KEYS) {
                if (incoming.settings && key in incoming.settings) {
                    next.settings[key] = cloneJson(incoming.settings[key]);
                    counters.count += 1;
                }
            }
            if (incoming.settings && !Array.isArray(incoming.settings.externalPromptSources)
                && ("tagServerUrl" in incoming.settings || "tagServerCommand" in incoming.settings)) {
                next.settings.externalPromptSources = (0, external_prompt_sources_1.externalPromptSources)(incoming.settings);
            }
            if (typeof incoming.token === "string")
                next.token = incoming.token;
            if (incoming.account && typeof incoming.account === "object")
                next.account = incoming.account;
        }
        let workspaceData;
        if (selected.has("workspaceData")) {
            const comic = await (0, comic_project_backup_1.restoreComicWorkspace)((0, backup_workspace_1.filterPortableWorkspaceData)(await readJsonEntry(archive.zip, "data/workspace.json", {})), (asset) => readAsset(archive.zip, asset), electron_1.app.getPath("userData"), current.settings.outputDir);
            workspaceData = comic.data;
            counters.count += comic.imported + Object.keys(comic.data).length;
            counters.skipped += comic.skipped;
            counters.renamed += comic.renamed;
        }
        (0, store_1.writeStore)(next);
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
    }
    catch (error) {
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
async function safetyBackupFiles(directory) {
    try {
        const entries = await promises_1.default.readdir(directory, { withFileTypes: true });
        const files = await Promise.all(entries
            .filter((entry) => entry.isFile() && entry.name.startsWith("before-import-") && entry.name.endsWith(".naisbackup"))
            .map(async (entry) => {
            const filePath = node_path_1.default.join(directory, entry.name);
            const stat = await promises_1.default.stat(filePath);
            return { path: filePath, createdAt: stat.mtime, bytes: stat.size };
        }));
        return files.sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime());
    }
    catch {
        return [];
    }
}
async function getDataBackupStatus() {
    const settings = (0, store_1.readStore)().settings;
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
async function selectBackupDirectory() {
    const result = await standby_dialog_1.standbyDialog.showOpenDialog({
        title: "选择备份目录",
        properties: ["openDirectory", "createDirectory"],
        defaultPath: configuredBackupDirectory(),
    });
    return result.canceled || !result.filePaths[0] ? null : result.filePaths[0];
}
async function openBackupDirectory() {
    const directory = configuredBackupDirectory();
    await promises_1.default.mkdir(directory, { recursive: true });
    const message = await electron_1.shell.openPath(directory);
    return message ? { ok: false, message } : { ok: true };
}
//# sourceMappingURL=data-backup.js.map