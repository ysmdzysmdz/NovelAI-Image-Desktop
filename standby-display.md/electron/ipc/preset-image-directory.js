"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.presetImageStorageId = void 0;
exports.defaultPresetImageDirectory = defaultPresetImageDirectory;
exports.isPresetImageFolder = isPresetImageFolder;
exports.relocatePresetImageDirectory = relocatePresetImageDirectory;
const electron_1 = require("electron");
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const node_crypto_1 = require("node:crypto");
const local_media_protocol_1 = require("./local-media-protocol");
const update_output_protection_1 = require("./update-output-protection");
const preset_library_1 = require("./preset-library");
var preset_library_2 = require("./preset-library");
Object.defineProperty(exports, "presetImageStorageId", { enumerable: true, get: function () { return preset_library_2.presetImageStorageId; } });
function defaultPresetImageDirectory(userDataRoot = electron_1.app.getPath("userData")) {
    return node_path_1.default.join(userDataRoot, "style-prompt-previews");
}
/** Recognize app-owned subfolders without treating unrelated user folders as presets. */
function isPresetImageFolder(name, settings) {
    if (!/^[a-zA-Z0-9_-]+$/.test(name))
        return false;
    if (settings.stylePromptPresets.some(preset => (0, preset_library_1.presetImageStorageId)(preset.id) === name)
        || settings.positivePromptPresets.some(preset => (0, preset_library_1.presetImageStorageId)(`positive-prompt-${preset.id}`) === name))
        return true;
    return /^(positive-prompt-)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(name);
}
function contains(root, target) {
    const relative = node_path_1.default.relative(root, target);
    return relative === "" || (!relative.startsWith(`..${node_path_1.default.sep}`) && relative !== ".." && !node_path_1.default.isAbsolute(relative));
}
/** Copy before committing the setting; originals remain available for recovery. */
function relocatePresetImageDirectory(settings, target, commit, copyExisting = true) {
    const source = settings.presetImageDir;
    const sourceRoot = (0, update_output_protection_1.canonicalDataPath)(source);
    const targetRoot = (0, update_output_protection_1.canonicalDataPath)(target);
    if (sourceRoot === targetRoot) {
        const next = { ...settings, presetImageDir: target };
        commit(next);
        return next;
    }
    if (contains(sourceRoot, targetRoot) || contains(targetRoot, sourceRoot)) {
        throw new Error("预设图片目录不能与当前目录互相包含，请选择独立的文件夹。");
    }
    if (!copyExisting) {
        node_fs_1.default.mkdirSync(target, { recursive: true });
        const probe = node_path_1.default.join(target, `.write-test-${(0, node_crypto_1.randomUUID)()}`);
        node_fs_1.default.writeFileSync(probe, "", { flag: "wx" });
        node_fs_1.default.unlinkSync(probe);
        const next = { ...settings, presetImageDir: target, ...((0, preset_library_1.readPresetLibrary)(target) ?? (0, preset_library_1.emptyPresetLibrary)()) };
        commit(next);
        return next;
    }
    const copies = [];
    const previousCopies = [];
    const remap = (image, directory) => {
        const filePath = node_path_1.default.join(directory, node_path_1.default.basename(image.filePath));
        return { ...image, filePath, fileUrl: (0, local_media_protocol_1.toLocalMediaUrl)(filePath) };
    };
    if (node_fs_1.default.existsSync(source)) {
        for (const entry of node_fs_1.default.readdirSync(source, { withFileTypes: true })) {
            if (!isPresetImageFolder(entry.name, settings))
                continue;
            if (entry.isSymbolicLink())
                throw new Error("预设图片目录中存在链接，请选择普通文件夹。");
            if (!entry.isDirectory())
                continue;
            const from = node_path_1.default.join(source, entry.name);
            const to = node_path_1.default.join(target, entry.name);
            if (node_fs_1.default.existsSync(to) && (!node_fs_1.default.lstatSync(to).isDirectory() || node_fs_1.default.lstatSync(to).isSymbolicLink())) {
                throw new Error(`目标位置存在同名文件或链接：${to}`);
            }
            const sourceFiles = node_fs_1.default.readdirSync(from, { withFileTypes: true });
            const sourceNames = new Set(sourceFiles.map(file => file.name.toLowerCase()));
            if (node_fs_1.default.existsSync(to)) {
                for (const file of node_fs_1.default.readdirSync(to, { withFileTypes: true })) {
                    if (!file.isFile() || !/\.(png|jpe?g|webp)$/i.test(file.name) || sourceNames.has(file.name.toLowerCase()))
                        continue;
                    // Returning to a previous root must not resurrect deleted previews.
                    // Keep its stale copies under names that reconciliation ignores.
                    const filePath = node_path_1.default.join(to, file.name);
                    previousCopies.push({ file: filePath, backup: `${filePath}.previous-${(0, node_crypto_1.randomUUID)()}` });
                }
            }
            for (const file of sourceFiles) {
                if (!/\.(png|jpe?g|webp)$/i.test(file.name))
                    continue;
                if (!file.isFile())
                    throw new Error(`预设图片不是普通文件：${file.name}`);
                const sourceFile = node_path_1.default.join(from, file.name);
                const targetFile = node_path_1.default.join(to, file.name);
                if (node_fs_1.default.existsSync(targetFile)) {
                    if (!node_fs_1.default.lstatSync(targetFile).isFile() || node_fs_1.default.lstatSync(targetFile).isSymbolicLink()
                        || !node_fs_1.default.readFileSync(sourceFile).equals(node_fs_1.default.readFileSync(targetFile))) {
                        throw new Error(`目标目录有不同内容的同名图片，请选择其他目录：${file.name}`);
                    }
                }
                else
                    copies.push({ source: sourceFile, target: targetFile });
            }
        }
    }
    const next = {
        ...settings, presetImageDir: target,
        stylePromptPresets: settings.stylePromptPresets.map(preset => ({ ...preset,
            previewImages: preset.previewImages?.map(image => remap(image, node_path_1.default.join(target, (0, preset_library_1.presetImageStorageId)(preset.id)))),
        })),
        positivePromptPresets: settings.positivePromptPresets.map(preset => ({ ...preset,
            previewImages: preset.previewImages?.map(image => remap(image, node_path_1.default.join(target, (0, preset_library_1.presetImageStorageId)(`positive-prompt-${preset.id}`)))),
        })),
    };
    const created = [];
    const displaced = [];
    node_fs_1.default.mkdirSync(target, { recursive: true });
    const probe = node_path_1.default.join(target, `.write-test-${(0, node_crypto_1.randomUUID)()}`);
    node_fs_1.default.writeFileSync(probe, "", { flag: "wx" });
    node_fs_1.default.unlinkSync(probe);
    try {
        for (const previous of previousCopies) {
            node_fs_1.default.renameSync(previous.file, previous.backup);
            displaced.push(previous);
        }
        for (const copy of copies) {
            node_fs_1.default.mkdirSync(node_path_1.default.dirname(copy.target), { recursive: true });
            node_fs_1.default.copyFileSync(copy.source, copy.target, node_fs_1.default.constants.COPYFILE_EXCL);
            created.push(copy.target);
        }
        commit(next);
        return next;
    }
    catch (error) {
        for (const file of created.reverse()) {
            try {
                node_fs_1.default.unlinkSync(file);
            }
            catch { /* Original remains at source. */ }
        }
        for (const previous of displaced.reverse()) {
            try {
                node_fs_1.default.renameSync(previous.backup, previous.file);
            }
            catch { /* Backup remains recoverable. */ }
        }
        throw error;
    }
}
//# sourceMappingURL=preset-image-directory.js.map