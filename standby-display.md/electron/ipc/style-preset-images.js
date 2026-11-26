"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.stylePromptPreviewDirectory = stylePromptPreviewDirectory;
exports.reconcileStylePromptPreviewImages = reconcileStylePromptPreviewImages;
exports.copyStylePromptPreviewImages = copyStylePromptPreviewImages;
exports.importStylePromptPresetImages = importStylePromptPresetImages;
exports.deleteStylePromptPresetImage = deleteStylePromptPresetImage;
exports.deleteStylePromptPresetImages = deleteStylePromptPresetImages;
exports.setPresetImageDir = setPresetImageDir;
exports.selectPresetImageDir = selectPresetImageDir;
exports.resetPresetImageDir = resetPresetImageDir;
exports.openPresetImageDir = openPresetImageDir;
const electron_1 = require("electron");
const standby_dialog_1 = require("./standby-dialog");
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const crypto_1 = require("crypto");
const local_media_protocol_1 = require("./local-media-protocol");
const store_1 = require("./store");
const preset_image_directory_1 = require("./preset-image-directory");
const preset_library_1 = require("./preset-library");
const MAX_PREVIEW_IMAGES = 3;
const SUPPORTED_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp"]);
function stylePromptPreviewDirectory(presetId, userDataRoot) {
    const safeId = (0, preset_image_directory_1.presetImageStorageId)(presetId);
    if (!safeId)
        throw new Error("Invalid style preset id.");
    const root = userDataRoot === undefined ? (0, store_1.getSetting)("presetImageDir") : (0, preset_image_directory_1.defaultPresetImageDirectory)(userDataRoot);
    return path_1.default.join(root, safeId);
}
function storedPreviewImages(presetId, userDataRoot) {
    const library = userDataRoot === undefined
        ? { stylePromptPresets: (0, store_1.getSetting)("stylePromptPresets"), positivePromptPresets: (0, store_1.getSetting)("positivePromptPresets") }
        : (0, preset_library_1.readPresetLibrary)((0, preset_image_directory_1.defaultPresetImageDirectory)(userDataRoot));
    const storageId = (0, preset_image_directory_1.presetImageStorageId)(presetId);
    return library?.stylePromptPresets.find(preset => (0, preset_image_directory_1.presetImageStorageId)(preset.id) === storageId)?.previewImages
        ?? library?.positivePromptPresets.find(preset => (0, preset_image_directory_1.presetImageStorageId)(`positive-prompt-${preset.id}`) === storageId)?.previewImages
        ?? [];
}
/** Save through the store so presets.json remains the only image metadata file. */
function savePreviewImages(presetId, images, userDataRoot) {
    if (userDataRoot !== undefined)
        return;
    const storageId = (0, preset_image_directory_1.presetImageStorageId)(presetId);
    const styles = (0, store_1.getSetting)("stylePromptPresets");
    if (styles.some(preset => (0, preset_image_directory_1.presetImageStorageId)(preset.id) === storageId)) {
        (0, store_1.setSetting)("stylePromptPresets", styles.map(preset => (0, preset_image_directory_1.presetImageStorageId)(preset.id) === storageId
            ? { ...preset, previewImages: images } : preset));
        return;
    }
    const prompts = (0, store_1.getSetting)("positivePromptPresets");
    if (prompts.some(preset => (0, preset_image_directory_1.presetImageStorageId)(`positive-prompt-${preset.id}`) === storageId)) {
        (0, store_1.setSetting)("positivePromptPresets", prompts.map(preset => (0, preset_image_directory_1.presetImageStorageId)(`positive-prompt-${preset.id}`) === storageId
            ? { ...preset, previewImages: images } : preset));
    }
}
function normalizeStoredImage(image, directory) {
    if (typeof image.id !== "string" || !image.id.trim())
        return null;
    const safeId = image.id.trim().replace(/[^a-zA-Z0-9_-]/g, "");
    if (!safeId)
        return null;
    const matchingFile = fs_1.default.existsSync(directory)
        ? fs_1.default.readdirSync(directory).find((name) => {
            const parsed = path_1.default.parse(name);
            return parsed.name === safeId && SUPPORTED_EXTENSIONS.has(parsed.ext.toLowerCase())
                && fs_1.default.lstatSync(path_1.default.join(directory, name)).isFile();
        })
        : undefined;
    if (!matchingFile)
        return null;
    const filePath = path_1.default.join(directory, matchingFile);
    return {
        id: safeId,
        name: typeof image.name === "string" && image.name.trim()
            ? image.name.trim()
            : matchingFile,
        filePath,
        fileUrl: (0, local_media_protocol_1.toLocalMediaUrl)(filePath),
        createdAt: typeof image.createdAt === "string" && image.createdAt
            ? image.createdAt
            : fs_1.default.statSync(filePath).mtime.toISOString(),
    };
}
/**
 * Reconnect preview files using presets.json and caller metadata. Directory
 * scanning also restores orphaned files without creating per-preset manifests.
 */
function reconcileStylePromptPreviewImages(presetId, knownImages = [], userDataRoot) {
    const directory = stylePromptPreviewDirectory(presetId, userDataRoot);
    if (!fs_1.default.existsSync(directory))
        return [];
    const candidates = [...knownImages, ...storedPreviewImages(presetId, userDataRoot)];
    const restored = new Map();
    for (const candidate of candidates) {
        const normalized = normalizeStoredImage(candidate, directory);
        if (normalized && !restored.has(normalized.id))
            restored.set(normalized.id, normalized);
    }
    const orphaned = [];
    const seen = new Set(restored.keys());
    for (const name of fs_1.default.readdirSync(directory)) {
        const parsed = path_1.default.parse(name);
        if (!SUPPORTED_EXTENSIONS.has(parsed.ext.toLowerCase()) || seen.has(parsed.name))
            continue;
        const filePath = path_1.default.join(directory, name);
        const stats = fs_1.default.lstatSync(filePath);
        if (!stats.isFile())
            continue;
        seen.add(parsed.name);
        orphaned.push({
            id: parsed.name,
            name,
            filePath,
            fileUrl: (0, local_media_protocol_1.toLocalMediaUrl)(filePath),
            createdAt: stats.mtime.toISOString(),
        });
    }
    // Metadata array order is the user's saved order. Only orphaned files need
    // a time-based fallback, and newly discovered files follow the saved images.
    orphaned.sort((left, right) => left.createdAt.localeCompare(right.createdAt));
    const images = [...restored.values(), ...orphaned].slice(0, MAX_PREVIEW_IMAGES);
    return images;
}
function copyStylePromptPreviewImages(sourcePaths, presetId, availableSlots, userDataRoot) {
    const directory = stylePromptPreviewDirectory(presetId, userDataRoot);
    fs_1.default.mkdirSync(directory, { recursive: true });
    const existing = reconcileStylePromptPreviewImages(presetId, [], userDataRoot);
    const count = Math.max(0, Math.min(MAX_PREVIEW_IMAGES - existing.length, Math.floor(availableSlots)));
    if (count === 0)
        return [];
    const copied = [];
    try {
        for (const sourcePath of sourcePaths.slice(0, count)) {
            const extension = path_1.default.extname(sourcePath).toLowerCase();
            if (!SUPPORTED_EXTENSIONS.has(extension) || !fs_1.default.existsSync(sourcePath))
                continue;
            const id = (0, crypto_1.randomUUID)();
            const filePath = path_1.default.join(directory, `${id}${extension}`);
            fs_1.default.copyFileSync(sourcePath, filePath, fs_1.default.constants.COPYFILE_EXCL);
            copied.push({
                id,
                name: path_1.default.basename(sourcePath),
                filePath,
                fileUrl: (0, local_media_protocol_1.toLocalMediaUrl)(filePath),
                createdAt: new Date().toISOString(),
            });
        }
        if (copied.length)
            savePreviewImages(presetId, [...existing, ...copied], userDataRoot);
    }
    catch (error) {
        for (const image of copied) {
            try {
                fs_1.default.unlinkSync(image.filePath);
            }
            catch { /* The original source remains intact. */ }
        }
        throw error;
    }
    return copied;
}
async function importStylePromptPresetImages(presetId, availableSlots, dialogTitle = "Images") {
    const count = Math.max(0, Math.min(MAX_PREVIEW_IMAGES, Math.floor(availableSlots)));
    if (count === 0)
        return [];
    const result = await standby_dialog_1.standbyDialog.showOpenDialog({
        title: dialogTitle,
        properties: ["openFile", "multiSelections"],
        filters: [
            { name: dialogTitle, extensions: ["png", "jpg", "jpeg", "webp"] },
        ],
    });
    if (result.canceled)
        return [];
    return copyStylePromptPreviewImages(result.filePaths, presetId, count);
}
async function deleteStylePromptPresetImage(presetId, imageId, userDataRoot) {
    const safeImageId = imageId.trim().replace(/[^a-zA-Z0-9_-]/g, "");
    if (!safeImageId)
        return { ok: false };
    const directory = stylePromptPreviewDirectory(presetId, userDataRoot);
    if (!fs_1.default.existsSync(directory))
        return { ok: true };
    for (const name of fs_1.default.readdirSync(directory)) {
        const parsed = path_1.default.parse(name);
        if (parsed.name !== safeImageId || !SUPPORTED_EXTENSIONS.has(parsed.ext.toLowerCase()))
            continue;
        const filePath = path_1.default.join(directory, name);
        if (!fs_1.default.lstatSync(filePath).isFile())
            continue;
        await electron_1.shell.trashItem(filePath);
    }
    savePreviewImages(presetId, reconcileStylePromptPreviewImages(presetId, [], userDataRoot), userDataRoot);
    return { ok: true };
}
async function deleteStylePromptPresetImages(presetId, userDataRoot) {
    const directory = stylePromptPreviewDirectory(presetId, userDataRoot);
    if (fs_1.default.existsSync(directory))
        await electron_1.shell.trashItem(directory);
    return { ok: true };
}
function setPresetImageDir(directory, copyExisting) {
    if (typeof copyExisting !== "boolean")
        throw new Error("请选择是否复制原目录文件。");
    return (0, store_1.setSetting)("presetImageDir", directory, { copyExisting });
}
async function selectPresetImageDir(copyExisting = true) {
    const result = await standby_dialog_1.standbyDialog.showOpenDialog({
        title: "选择预设图片目录",
        defaultPath: (0, store_1.getSetting)("presetImageDir"),
        properties: ["openDirectory", "createDirectory"],
    });
    if (result.canceled || !result.filePaths.length)
        return null;
    return setPresetImageDir(result.filePaths[0], copyExisting);
}
function resetPresetImageDir(copyExisting = true) {
    return setPresetImageDir((0, preset_image_directory_1.defaultPresetImageDirectory)(), copyExisting);
}
async function openPresetImageDir() {
    const directory = (0, store_1.getSetting)("presetImageDir");
    fs_1.default.mkdirSync(directory, { recursive: true });
    const error = await electron_1.shell.openPath(directory);
    if (error)
        throw new Error(error);
}
//# sourceMappingURL=style-preset-images.js.map