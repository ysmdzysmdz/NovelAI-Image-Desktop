"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PRESET_LIBRARY_KEYS = exports.PRESET_LIBRARY_NAME = void 0;
exports.presetImageStorageId = presetImageStorageId;
exports.emptyPresetLibrary = emptyPresetLibrary;
exports.readPresetLibrary = readPresetLibrary;
exports.preparePresetLibraryWrite = preparePresetLibraryWrite;
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const atomic_json_file_1 = require("./atomic-json-file");
const local_media_protocol_1 = require("./local-media-protocol");
const style_preset_rating_1 = require("../../src/shared/style-preset-rating");
const positive_prompt_presets_1 = require("../../src/features/presets/positive-prompt-presets");
exports.PRESET_LIBRARY_NAME = "presets.json";
exports.PRESET_LIBRARY_KEYS = ["stylePromptPresets", "stylePromptPresetGroups", "positivePromptPresets"];
function presetImageStorageId(id) {
    return id.trim().replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 96);
}
function emptyPresetLibrary() {
    return { stylePromptPresets: [], stylePromptPresetGroups: ["Default"], positivePromptPresets: [] };
}
function parseLibrary(raw, root) {
    const library = JSON.parse(raw);
    if (!library || library.version !== 1 || !Array.isArray(library.stylePromptPresets)
        || !Array.isArray(library.positivePromptPresets) || !Array.isArray(library.stylePromptPresetGroups)) {
        throw new Error("Invalid preset library");
    }
    const hydrate = (images, storageId) => (Array.isArray(images) ? images : [])
        .filter(image => image && typeof image.id === "string" && typeof image.fileName === "string"
        && node_path_1.default.basename(image.fileName) === image.fileName && /\.(png|jpe?g|webp)$/i.test(image.fileName))
        .map(image => {
        const { fileName, ...metadata } = image;
        const filePath = node_path_1.default.join(root, presetImageStorageId(storageId), fileName);
        return { ...metadata, filePath, fileUrl: (0, local_media_protocol_1.toLocalMediaUrl)(filePath) };
    });
    return {
        stylePromptPresetGroups: library.stylePromptPresetGroups,
        stylePromptPresets: library.stylePromptPresets.filter(preset => preset && typeof preset.id === "string")
            .map(preset => ({ ...preset, ...(0, style_preset_rating_1.normalizeStylePresetRatings)(preset), previewImages: hydrate(preset.previewImages, preset.id) })),
        positivePromptPresets: library.positivePromptPresets.filter(preset => preset && typeof preset.id === "string")
            .map(preset => ({ ...preset,
            ...(preset.charCaptions !== undefined ? { charCaptions: (0, positive_prompt_presets_1.normalizePositivePromptPresetCharCaptions)(preset.charCaptions) } : {}),
            previewImages: hydrate(preset.previewImages, `positive-prompt-${preset.id}`) })),
    };
}
/** A present but unreadable library must never silently become an empty library. */
function readPresetLibrary(root) {
    const file = node_path_1.default.join(root, exports.PRESET_LIBRARY_NAME);
    let found = false;
    for (const candidate of [file, `${file}.bak`, `${file}.bak2`]) {
        if (!node_fs_1.default.existsSync(candidate))
            continue;
        found = true;
        let result;
        let raw;
        try {
            raw = node_fs_1.default.readFileSync(candidate, "utf8");
            result = parseLibrary(raw, root);
        }
        catch {
            continue;
        }
        if (candidate !== file) {
            try {
                (0, atomic_json_file_1.atomicWriteFileSync)(file, raw);
            }
            catch { /* Still usable in memory when repair cannot be written. */ }
        }
        return result;
    }
    if (found)
        throw new Error(`预设库读取失败，原文件已保留，请检查目录权限或恢复备份：${file}`);
    return null;
}
/** Store portable image names, and roll back the library if the config commit fails. */
function preparePresetLibraryWrite(settings) {
    const root = settings.presetImageDir;
    const file = node_path_1.default.join(root, exports.PRESET_LIBRARY_NAME);
    const created = [];
    let snapshots = [];
    const rollback = () => {
        for (const snapshot of snapshots) {
            try {
                if (snapshot.bytes)
                    (0, atomic_json_file_1.atomicWriteFileSync)(snapshot.file, snapshot.bytes.toString("utf8"));
                else if (node_fs_1.default.existsSync(snapshot.file))
                    node_fs_1.default.unlinkSync(snapshot.file);
            }
            catch { /* Originals and any remaining backup files stay recoverable. */ }
        }
        for (const image of created) {
            try {
                node_fs_1.default.unlinkSync(image);
            }
            catch { /* The original image remains intact. */ }
        }
    };
    const storeImages = (images, storageId) => (images ?? []).map(image => {
        const directory = node_path_1.default.join(root, presetImageStorageId(storageId));
        let fileName = node_path_1.default.basename(image.filePath);
        if (node_path_1.default.resolve(node_path_1.default.dirname(image.filePath)).toLowerCase() !== node_path_1.default.resolve(directory).toLowerCase() && node_fs_1.default.existsSync(image.filePath)) {
            const id = presetImageStorageId(image.id);
            const extension = node_path_1.default.extname(image.filePath).toLowerCase();
            if (!id || !/\.(png|jpe?g|webp)$/.test(extension))
                throw new Error("预设图片格式无效。");
            fileName = `${id}${extension}`;
            const target = node_path_1.default.join(directory, fileName);
            node_fs_1.default.mkdirSync(directory, { recursive: true });
            if (node_fs_1.default.existsSync(target)) {
                if (!node_fs_1.default.readFileSync(target).equals(node_fs_1.default.readFileSync(image.filePath)))
                    throw new Error(`预设目录存在同名图片：${target}`);
            }
            else {
                node_fs_1.default.copyFileSync(image.filePath, target, node_fs_1.default.constants.COPYFILE_EXCL);
                created.push(target);
            }
        }
        return { id: image.id, name: image.name, createdAt: image.createdAt, fileName };
    });
    try {
        const library = {
            version: 1,
            stylePromptPresetGroups: settings.stylePromptPresetGroups,
            stylePromptPresets: settings.stylePromptPresets.map(preset => ({ ...preset, ...(0, style_preset_rating_1.normalizeStylePresetRatings)(preset), previewImages: storeImages(preset.previewImages, preset.id) })),
            positivePromptPresets: settings.positivePromptPresets.map(preset => ({ ...preset,
                ...(preset.charCaptions !== undefined ? { charCaptions: (0, positive_prompt_presets_1.normalizePositivePromptPresetCharCaptions)(preset.charCaptions) } : {}),
                previewImages: storeImages(preset.previewImages, `positive-prompt-${preset.id}`) })),
        };
        const raw = JSON.stringify(library, null, 2);
        const data = parseLibrary(raw, root);
        if (!node_fs_1.default.existsSync(file) || node_fs_1.default.readFileSync(file, "utf8") !== raw) {
            snapshots = [file, `${file}.bak`, `${file}.bak2`].map(file => ({ file, bytes: node_fs_1.default.existsSync(file) ? node_fs_1.default.readFileSync(file) : undefined }));
            node_fs_1.default.mkdirSync(root, { recursive: true });
            (0, atomic_json_file_1.rotateBackupsSync)(file);
            (0, atomic_json_file_1.atomicWriteFileSync)(file, raw);
        }
        return { settings: { ...settings, ...data }, rollback };
    }
    catch (error) {
        rollback();
        throw error;
    }
}
//# sourceMappingURL=preset-library.js.map