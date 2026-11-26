"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.renameGroup = renameGroup;
exports.removeGroup = removeGroup;
exports.exportGroup = exportGroup;
exports.filterExportableFiles = filterExportableFiles;
exports.exportFiles = exportFiles;
exports.listHistory = listHistory;
exports.listHistoryDates = listHistoryDates;
exports.listHistoryGroups = listHistoryGroups;
exports.createGroup = createGroup;
exports.assignHistoryGroup = assignHistoryGroup;
exports.renameHistoryItem = renameHistoryItem;
exports.deleteHistoryItem = deleteHistoryItem;
exports.openTarget = openTarget;
exports.selectOutputDir = selectOutputDir;
const electron_1 = require("electron");
const standby_dialog_1 = require("./standby-dialog");
const promises_1 = __importDefault(require("fs/promises"));
const path_1 = __importDefault(require("path"));
const jszip_1 = __importDefault(require("jszip"));
const output_images_1 = require("./output-images");
const local_media_protocol_1 = require("./local-media-protocol");
const store_1 = require("./store");
/** Sanitize a string for safe use inside a filename. */
function safeName(value) {
    return (value || "").replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, "_").slice(0, 80);
}
/** True only when `child` resolves to a path inside `parent` (blocks `..` traversal and absolute paths pointing elsewhere). */
function isInsideDir(child, parent) {
    const rel = path_1.default.relative(path_1.default.resolve(parent), path_1.default.resolve(child));
    return rel.length > 0 && !rel.startsWith("..") && !path_1.default.isAbsolute(rel);
}
/** Render a filename from the user template + a history item. */
function formatImageName(template, item, seq) {
    const created = new Date(item.createdAt);
    const pad = (n) => String(n).padStart(2, "0");
    const time = `${pad(created.getHours())}${pad(created.getMinutes())}${pad(created.getSeconds())}`;
    const tokens = {
        date: item.date,
        time,
        seq: String(seq + 1).padStart(3, "0"),
        seed: String(item.actualSeed ?? 0),
        model: safeName(item.model),
    };
    let name = (template && template.trim()) || "{date}_{seq}_{model}";
    name = name.replace(/\{(\w+)\}/g, (_m, key) => tokens[key] ?? "");
    name = safeName(name);
    return name || `image_${seq + 1}`;
}
function renameGroup(id, name) {
    return (0, store_1.renameHistoryGroup)(id, name);
}
function removeGroup(id) {
    return (0, store_1.deleteHistoryGroup)(id);
}
/** Bundle all images in a group into a ZIP at a user-chosen location. */
async function exportGroup(groupId) {
    // Pack in ascending file-name order (1, 2, 10…) — history is stored newest-first,
    // which would otherwise zip the images in descending order.
    const items = [...(0, store_1.getHistory)(undefined, groupId || undefined)].sort((a, b) => path_1.default.basename(a.filePath).localeCompare(path_1.default.basename(b.filePath), "zh-CN", { numeric: true }));
    if (items.length === 0)
        return { ok: false, message: "该分组没有可导出的图片。" };
    const groups = (0, store_1.getHistoryGroups)();
    const groupName = groupId === "__ungrouped"
        ? "未分组"
        : groups.find((g) => g.id === groupId)?.name ?? "全部";
    const result = await standby_dialog_1.standbyDialog.showSaveDialog({
        title: "导出分组为 ZIP",
        defaultPath: `${safeName(groupName)}.zip`,
        filters: [{ name: "ZIP 压缩包", extensions: ["zip"] }],
    });
    if (result.canceled || !result.filePath)
        return { ok: false, cancelled: true, message: "已取消导出。" };
    const template = (0, store_1.getSetting)("imageNameTemplate");
    const zip = new jszip_1.default();
    const used = new Set();
    let added = 0;
    for (let i = 0; i < items.length; i++) {
        try {
            const buf = await promises_1.default.readFile(items[i].filePath);
            const ext = path_1.default.extname(items[i].filePath) || ".png";
            let base = formatImageName(template, items[i], i);
            let name = `${base}${ext}`;
            let dup = 1;
            while (used.has(name))
                name = `${base}_${dup++}${ext}`;
            used.add(name);
            zip.file(name, buf);
            added++;
        }
        catch {
            // Skip images whose file was deleted/moved.
        }
    }
    if (added === 0)
        return { ok: false, message: "分组内的图片文件已不存在。" };
    const content = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    await promises_1.default.writeFile(result.filePath, content);
    return { ok: true, count: added, failed: items.length - added, message: `已导出 ${added} 张图片。`, path: result.filePath };
}
/** Bundle an explicit ordered list of files into a ZIP. Used by batch img2img so
 * the export contains exactly the current run's final outputs, independent of
 * history groups with the same name or stale history state. */
// SECURITY: filePath comes from renderer state that can originate in an
// imported project JSON (batch/comic), which is untrusted input — a crafted
// resultPath could otherwise point anywhere on disk and get read into the
// exported ZIP. Only ever read files inside the app's own output directory.
function filterExportableFiles(files, outputDir) {
    if (!Array.isArray(files))
        return [];
    return files.filter((file) => file &&
        typeof file.filePath === "string" &&
        file.filePath.trim() &&
        outputDir &&
        isInsideDir(file.filePath, outputDir));
}
async function exportFiles(files, defaultName = "images") {
    const outputDir = (0, store_1.getSetting)("outputDir");
    const requested = filterExportableFiles(files, outputDir);
    if (requested.length === 0)
        return { ok: false, message: "没有可打包的图片。" };
    const result = await standby_dialog_1.standbyDialog.showSaveDialog({
        title: "导出图片为 ZIP",
        defaultPath: `${safeName(defaultName || "images")}.zip`,
        filters: [{ name: "ZIP 压缩包", extensions: ["zip"] }],
    });
    if (result.canceled || !result.filePath)
        return { ok: false, cancelled: true, message: "已取消导出。" };
    const zip = new jszip_1.default();
    const used = new Set();
    let added = 0;
    for (let i = 0; i < requested.length; i++) {
        const source = requested[i];
        try {
            const filePath = source.filePath.trim();
            const buf = await promises_1.default.readFile(filePath);
            const ext = path_1.default.extname(filePath) || ".png";
            const rawName = source.name?.trim() || path_1.default.basename(filePath, ext) || `image_${i + 1}`;
            const rawNameExt = path_1.default.extname(rawName);
            const baseInput = rawNameExt ? rawName.slice(0, -rawNameExt.length) : rawName;
            const seq = String(i + 1).padStart(3, "0");
            let base = safeName(baseInput);
            if (!base)
                base = `image_${seq}`;
            if (!/^\d{3}[_-]/.test(base))
                base = `${seq}_${base}`;
            let name = `${base}${ext}`;
            let dup = 1;
            while (used.has(name))
                name = `${base}_${dup++}${ext}`;
            used.add(name);
            zip.file(name, buf);
            added++;
        }
        catch {
            // Skip files that were deleted or moved after generation.
        }
    }
    if (added === 0)
        return { ok: false, message: "要打包的图片文件已不存在。" };
    const content = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    await promises_1.default.writeFile(result.filePath, content);
    return { ok: true, count: added, failed: requested.length - added, message: `已导出 ${added} 张图片。`, path: result.filePath };
}
async function listHistory(date, groupId) {
    const known = (0, store_1.getHistory)();
    const images = await (0, output_images_1.scanOutputImages)((0, store_1.getSetting)("outputDir"), known);
    const ids = new Set(known.map(item => item.id));
    const discovered = images.filter(item => !ids.has(item.id));
    if (discovered.length)
        (0, store_1.addHistory)(discovered);
    return images.filter(item => (!date || item.date === date) && (!groupId || (groupId === "__ungrouped" ? !item.groupId : item.groupId === groupId)));
}
function listHistoryDates() {
    return (0, store_1.getHistoryDates)();
}
function listHistoryGroups() {
    return (0, store_1.getHistoryGroups)();
}
function createGroup(name) {
    return (0, store_1.createHistoryGroup)(name);
}
function assignHistoryGroup(id, groupId) {
    return (0, store_1.setHistoryGroup)(id, groupId);
}
/**
 * Rename a saved image from the history panel: rename the file on disk (keeping
 * its extension, in the same folder, avoiding collisions) and update the index.
 */
async function renameHistoryItem(id, rawName) {
    const items = (0, store_1.getHistory)();
    const item = items.find((it) => it.id === id);
    if (!item)
        return { ok: false, message: "找不到该图片记录。" };
    const cleaned = safeName(rawName);
    if (!cleaned)
        return { ok: false, message: "文件名不能为空。" };
    const dir = path_1.default.dirname(item.filePath);
    const ext = path_1.default.extname(item.filePath) || ".png";
    let target = path_1.default.join(dir, `${cleaned}${ext}`);
    if (path_1.default.resolve(target) === path_1.default.resolve(item.filePath)) {
        return { ok: true, item }; // unchanged
    }
    // Avoid clobbering an existing file.
    let n = 1;
    while (true) {
        try {
            await promises_1.default.access(target);
            target = path_1.default.join(dir, `${cleaned}-${n++}${ext}`);
        }
        catch {
            break;
        }
    }
    try {
        await promises_1.default.rename(item.filePath, target);
    }
    catch (e) {
        return { ok: false, message: `重命名失败：${e?.message ?? "未知错误"}` };
    }
    const updated = (0, store_1.updateHistoryItem)(id, { filePath: target, fileUrl: (0, local_media_protocol_1.toLocalMediaUrl)(target) });
    return { ok: true, item: updated ?? { ...item, filePath: target, fileUrl: (0, local_media_protocol_1.toLocalMediaUrl)(target) } };
}
async function deleteHistoryItem(id) {
    const item = (0, store_1.getHistory)().find(item => item.id === id);
    if (!item)
        throw new Error("找不到该图片记录。");
    const outputDir = (0, store_1.getSetting)("outputDir");
    if (!outputDir || !isInsideDir(item.filePath, outputDir)) {
        throw new Error("只能删除当前输出目录中的图片。");
    }
    // Remove the record only after Windows successfully moves the file to trash.
    // Never fall back to permanent deletion when the recycle bin is unavailable.
    await electron_1.shell.trashItem(item.filePath);
    (0, store_1.removeHistory)(id);
    return { ok: true };
}
async function openTarget(targetPath) {
    if (!targetPath)
        return { ok: false };
    try {
        const stat = await promises_1.default.stat(targetPath);
        if (stat.isDirectory()) {
            await electron_1.shell.openPath(targetPath);
        }
        else {
            electron_1.shell.showItemInFolder(targetPath);
        }
        return { ok: true };
    }
    catch {
        const fallback = path_1.default.dirname(targetPath);
        await electron_1.shell.openPath(fallback);
        return { ok: true };
    }
}
async function selectOutputDir() {
    const result = await standby_dialog_1.standbyDialog.showOpenDialog({
        title: "选择图片保存目录",
        properties: ["openDirectory", "createDirectory"],
        defaultPath: (0, store_1.getSetting)("outputDir"),
    });
    if (result.canceled || result.filePaths.length === 0)
        return null;
    const selected = result.filePaths[0];
    (0, store_1.setSetting)("outputDir", selected);
    return selected;
}
//# sourceMappingURL=storage.js.map