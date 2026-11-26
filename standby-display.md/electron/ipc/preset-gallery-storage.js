"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.presetGalleryDirectory = void 0;
exports.readPresetGallery = readPresetGallery;
exports.savePresetGalleryLink = savePresetGalleryLink;
exports.addPresetGalleryRow = addPresetGalleryRow;
exports.savePresetGalleryRowName = savePresetGalleryRowName;
exports.movePresetGalleryRow = movePresetGalleryRow;
exports.reorderPresetGalleryImages = reorderPresetGalleryImages;
exports.copyPresetGalleryImages = copyPresetGalleryImages;
exports.removePresetGalleryItem = removePresetGalleryItem;
exports.relocatePresetGallery = relocatePresetGallery;
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const node_crypto_1 = require("node:crypto");
const preset_gallery_1 = require("../../src/shared/preset-gallery");
const atomic_json_file_1 = require("./atomic-json-file");
const update_output_protection_1 = require("./update-output-protection");
const local_media_protocol_1 = require("./local-media-protocol");
const extensions = new Set([".png", ".jpg", ".jpeg", ".webp"]);
function safeId(id) {
    if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,120}$/.test(id))
        throw new Error("Invalid gallery id");
    return id;
}
const presetGalleryDirectory = (root, presetId) => node_path_1.default.join(root, safeId(presetId));
exports.presetGalleryDirectory = presetGalleryDirectory;
function readStored(root, presetId) {
    const file = node_path_1.default.join((0, exports.presetGalleryDirectory)(root, presetId), "gallery.json");
    const parsed = (0, atomic_json_file_1.readWithBackupRecoverySync)(file, value => {
        const data = JSON.parse(value);
        if (!data || data.version !== 1 || !Array.isArray(data.rows))
            throw new Error("Invalid gallery");
        if (data.link !== undefined)
            (0, preset_gallery_1.validatePresetGalleryLink)(data.link);
        const rows = new Set();
        for (const row of data.rows) {
            safeId(row.id);
            if (row.name !== undefined && typeof row.name !== "string")
                throw new Error("Invalid gallery row name");
            if (rows.has(row.id) || !Array.isArray(row.images) || row.images.length > 3)
                throw new Error("Invalid gallery row");
            rows.add(row.id);
            const ids = new Set();
            for (const image of row.images) {
                safeId(image.id);
                if (ids.has(image.id) || typeof image.fileName !== "string" || image.fileName !== node_path_1.default.basename(image.fileName)
                    || !extensions.has(node_path_1.default.extname(image.fileName).toLowerCase()))
                    throw new Error("Invalid gallery image");
                ids.add(image.id);
            }
        }
        return data;
    }, value => JSON.stringify(value, null, 2));
    if (parsed)
        return parsed.value;
    if ([file, `${file}.bak`, `${file}.bak2`].some(item => node_fs_1.default.existsSync(item)))
        throw new Error(`作品图库读取失败，请检查或恢复备份：${file}`);
    return { version: 1, rows: [] };
}
function saveStored(root, presetId, data) {
    const directory = (0, exports.presetGalleryDirectory)(root, presetId);
    node_fs_1.default.mkdirSync(directory, { recursive: true });
    const file = node_path_1.default.join(directory, "gallery.json");
    (0, atomic_json_file_1.rotateBackupsSync)(file);
    (0, atomic_json_file_1.atomicWriteFileSync)(file, JSON.stringify(data, null, 2));
}
function readPresetGallery(root, presetId) {
    const data = readStored(root, presetId);
    return { link: data.link, linkIsDefault: data.linkIsDefault, rows: data.rows.map(row => ({ id: row.id, name: row.name ?? "", images: row.images.flatMap(image => {
                const filePath = node_path_1.default.join((0, exports.presetGalleryDirectory)(root, presetId), row.id, image.fileName);
                if (!node_fs_1.default.existsSync(filePath))
                    return [];
                const { fileName: _fileName, ...metadata } = image;
                return [{ ...metadata, filePath, fileUrl: (0, local_media_protocol_1.toLocalMediaUrl)(filePath) }];
            }) })) };
}
function savePresetGalleryLink(root, presetId, link, automatic = false) {
    const data = readStored(root, presetId);
    data.link = (0, preset_gallery_1.validatePresetGalleryLink)(link);
    data.linkIsDefault = automatic;
    saveStored(root, presetId, data);
    return readPresetGallery(root, presetId);
}
function addPresetGalleryRow(root, presetId) {
    const data = readStored(root, presetId);
    data.rows.push({ id: (0, node_crypto_1.randomUUID)(), name: "", images: [] });
    saveStored(root, presetId, data);
    return readPresetGallery(root, presetId);
}
function savePresetGalleryRowName(root, presetId, rowId, name) {
    if (typeof name !== "string")
        throw new Error("Invalid gallery row name");
    const data = readStored(root, presetId);
    const row = data.rows.find(row => row.id === safeId(rowId));
    if (!row)
        throw new Error("作品图行不存在，请重新打开卡片。");
    row.name = name.trim();
    saveStored(root, presetId, data);
    return readPresetGallery(root, presetId);
}
function movePresetGalleryRow(root, presetId, rowId, direction) {
    if (direction !== -1 && direction !== 1)
        throw new Error("Invalid gallery row direction");
    const data = readStored(root, presetId);
    const index = data.rows.findIndex(row => row.id === safeId(rowId));
    if (index < 0)
        throw new Error("作品图行不存在，请重新打开卡片。");
    const target = index + direction;
    if (target < 0 || target >= data.rows.length)
        return readPresetGallery(root, presetId);
    [data.rows[index], data.rows[target]] = [data.rows[target], data.rows[index]];
    saveStored(root, presetId, data);
    return readPresetGallery(root, presetId);
}
function reorderPresetGalleryImages(root, presetId, rowId, imageIds) {
    const data = readStored(root, presetId);
    const row = data.rows.find(row => row.id === safeId(rowId));
    if (!row)
        throw new Error("作品图行不存在，请重新打开卡片。");
    const directory = node_path_1.default.join((0, exports.presetGalleryDirectory)(root, presetId), row.id);
    const images = row.images.filter(image => node_fs_1.default.existsSync(node_path_1.default.join(directory, image.fileName)));
    if (!Array.isArray(imageIds) || imageIds.length !== images.length || new Set(imageIds).size !== images.length
        || imageIds.some(id => typeof id !== "string" || !images.some(image => image.id === id))) {
        throw new Error("Invalid gallery image order");
    }
    if (row.images.length === imageIds.length && row.images.every((image, index) => image.id === imageIds[index])) {
        return readPresetGallery(root, presetId);
    }
    row.images = imageIds.map(id => images.find(image => image.id === id));
    saveStored(root, presetId, data);
    return readPresetGallery(root, presetId);
}
function copyPresetGalleryImages(root, presetId, rowId, sources) {
    const data = readStored(root, presetId);
    const row = data.rows.find(row => row.id === safeId(rowId));
    if (!row)
        throw new Error("作品图行不存在，请重新打开卡片。");
    const directory = node_path_1.default.join((0, exports.presetGalleryDirectory)(root, presetId), row.id);
    // Files removed outside the app no longer consume a slot.
    row.images = row.images.filter(image => node_fs_1.default.existsSync(node_path_1.default.join(directory, image.fileName)));
    node_fs_1.default.mkdirSync(directory, { recursive: true });
    const created = [];
    try {
        for (const source of sources) {
            if (row.images.length >= 3)
                break;
            const extension = node_path_1.default.extname(source).toLowerCase();
            if (!extensions.has(extension) || !node_fs_1.default.statSync(source).isFile())
                continue;
            const id = (0, node_crypto_1.randomUUID)();
            const fileName = `${id}${extension}`;
            const target = node_path_1.default.join(directory, fileName);
            node_fs_1.default.copyFileSync(source, target, node_fs_1.default.constants.COPYFILE_EXCL);
            created.push(target);
            row.images.push({ id, fileName, name: node_path_1.default.basename(source), createdAt: new Date().toISOString() });
        }
        saveStored(root, presetId, data);
    }
    catch (error) {
        for (const file of created)
            node_fs_1.default.unlinkSync(file);
        throw error;
    }
    return readPresetGallery(root, presetId);
}
async function removePresetGalleryItem(root, presetId, rowId, imageId, trash) {
    const data = readStored(root, presetId);
    const row = data.rows.find(row => row.id === safeId(rowId));
    if (!row)
        return readPresetGallery(root, presetId);
    const directory = node_path_1.default.join((0, exports.presetGalleryDirectory)(root, presetId), row.id);
    if (imageId !== undefined) {
        const image = row.images.find(image => image.id === safeId(imageId));
        if (image) {
            const file = node_path_1.default.join(directory, image.fileName);
            if (node_fs_1.default.existsSync(file))
                await trash(file);
            row.images = row.images.filter(item => item.id !== imageId);
        }
    }
    else {
        if (node_fs_1.default.existsSync(directory))
            await trash(directory);
        data.rows = data.rows.filter(item => item.id !== rowId);
    }
    saveStored(root, presetId, data);
    return readPresetGallery(root, presetId);
}
function relocatePresetGallery(source, target, copy, commit) {
    const from = (0, update_output_protection_1.canonicalDataPath)(source), to = (0, update_output_protection_1.canonicalDataPath)(target);
    if (from.toLowerCase() === to.toLowerCase()) {
        commit();
        return;
    }
    const inside = (a, b) => { const rel = node_path_1.default.relative(a, b); return rel === "" || (!rel.startsWith(`..${node_path_1.default.sep}`) && rel !== ".." && !node_path_1.default.isAbsolute(rel)); };
    if (inside(from, to) || inside(to, from))
        throw new Error("作品图目录不能与当前目录互相包含。");
    node_fs_1.default.mkdirSync(target, { recursive: true });
    const probe = node_path_1.default.join(target, `.write-test-${(0, node_crypto_1.randomUUID)()}`);
    node_fs_1.default.writeFileSync(probe, "", { flag: "wx" });
    node_fs_1.default.unlinkSync(probe);
    const files = [];
    if (copy && node_fs_1.default.existsSync(source))
        for (const entry of node_fs_1.default.readdirSync(source, { withFileTypes: true })) {
            if (!entry.isDirectory() || !/^[a-zA-Z0-9_-]{1,120}$/.test(entry.name)
                || !node_fs_1.default.existsSync(node_path_1.default.join(source, entry.name, "gallery.json")))
                continue;
            const data = readStored(source, entry.name);
            const add = (relative) => {
                const sourceFile = node_path_1.default.join(source, entry.name, relative), targetFile = node_path_1.default.join(target, entry.name, relative);
                if (!node_fs_1.default.existsSync(sourceFile))
                    return;
                if (node_fs_1.default.existsSync(targetFile)) {
                    if (!node_fs_1.default.lstatSync(targetFile).isFile() || !node_fs_1.default.readFileSync(sourceFile).equals(node_fs_1.default.readFileSync(targetFile)))
                        throw new Error(`目标目录已有不同的作品图或链接，请选择空目录：${targetFile}`);
                }
                else
                    files.push({ source: sourceFile, target: targetFile });
            };
            for (const suffix of ["", ".bak", ".bak2"])
                add(`gallery.json${suffix}`);
            for (const row of data.rows)
                for (const image of row.images)
                    add(node_path_1.default.join(row.id, image.fileName));
        }
    const created = [];
    try {
        for (const file of files) {
            node_fs_1.default.mkdirSync(node_path_1.default.dirname(file.target), { recursive: true });
            node_fs_1.default.copyFileSync(file.source, file.target, node_fs_1.default.constants.COPYFILE_EXCL);
            created.push(file.target);
        }
        commit();
    }
    catch (error) {
        for (const file of created.reverse())
            node_fs_1.default.unlinkSync(file);
        throw error;
    }
}
//# sourceMappingURL=preset-gallery-storage.js.map