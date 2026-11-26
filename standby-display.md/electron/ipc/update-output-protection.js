"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PROTECTED_DIRECTORY_KEYS = void 0;
exports.canonicalDataPath = canonicalDataPath;
exports.isInstallationDataPath = isInstallationDataPath;
exports.outputProtectionMessage = outputProtectionMessage;
exports.assertSafeDataDirectory = assertSafeDataDirectory;
exports.assertUpdateOutputProtection = assertUpdateOutputProtection;
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
exports.PROTECTED_DIRECTORY_KEYS = ['outputDir', 'localDataDir', 'wallpaperDir', 'presetImageDir', 'presetGalleryDir', 'imageToTextPromptDir', 'localGalleryDir', 'onlineGalleryDownloadDir', 'backupDir', 'logDir'];
/** Resolve existing ancestors as well, so junction aliases and not-yet-created subfolders are checked. */
function canonicalDataPath(input) {
    if (!node_path_1.default.isAbsolute(input))
        throw new Error('保存目录必须是绝对路径。');
    let ancestor = node_path_1.default.resolve(input);
    const suffix = [];
    for (;;) {
        try {
            return node_path_1.default.resolve(node_fs_1.default.realpathSync.native(ancestor), ...suffix.reverse());
        }
        catch (error) {
            if (error.code !== 'ENOENT')
                throw error;
            const parent = node_path_1.default.dirname(ancestor);
            if (parent === ancestor)
                throw error;
            suffix.push(node_path_1.default.basename(ancestor));
            ancestor = parent;
        }
    }
}
function isInstallationDataPath(directory, installDirectory) {
    const inside = (root, target) => {
        const rel = node_path_1.default.relative(root, target);
        return rel === '' || (!rel.startsWith(`..${node_path_1.default.sep}`) && rel !== '..' && !node_path_1.default.isAbsolute(rel));
    };
    // Both lexical location and physical target matter: an in-install junction itself is deleted on update.
    return inside(node_path_1.default.resolve(installDirectory), node_path_1.default.resolve(directory))
        || inside(canonicalDataPath(installDirectory), canonicalDataPath(directory));
}
function outputProtectionMessage(paths) {
    return `更新已停止：以下用户数据目录位于软件安装目录内，更新会清理该位置。请先把文件复制到安装目录以外，核对图片完整，再在设置中更改输出/下载目录后重试。安装目录下的旧 outputs / LangbaiWorkspace 也需保存到外部并移出安装目录。原文件未移动或删除。\n${[...new Set(paths)].join('\n')}`;
}
function assertSafeDataDirectory(directory, installDirectory) {
    if (directory.trim())
        canonicalDataPath(directory);
    if (directory.trim() && isInstallationDataPath(directory, installDirectory)) {
        throw new Error(`请选择软件安装目录以外的保存位置，例如系统“图片”目录；安装目录会在更新时被替换。\n${directory}`);
    }
}
function assertUpdateOutputProtection(installDirectory, data, options = {}) {
    if (!data || typeof data !== 'object')
        throw new Error('更新已停止：读取图片保存设置失败。');
    const record = data;
    const settings = record.settings;
    if (!settings || typeof settings !== 'object')
        throw new Error('更新已停止：图片保存设置格式无效。');
    const risky = [];
    for (const key of exports.PROTECTED_DIRECTORY_KEYS) {
        const value = settings[key];
        if (value != null && typeof value !== 'string')
            throw new Error('更新已停止：保存目录设置格式无效，请重新选择目录。');
        if (typeof value === 'string' && value.trim() && isInstallationDataPath(value, installDirectory))
            risky.push(value);
    }
    for (const source of Array.isArray(settings.protectedOutputPaths) ? settings.protectedOutputPaths : []) {
        if (typeof source === 'string' && node_fs_1.default.existsSync(source) && isInstallationDataPath(source, installDirectory))
            risky.push(source);
    }
    // Old output directories still containing images must not be lost just because the setting changed.
    for (const item of Array.isArray(record.history) ? record.history : []) {
        if (item && typeof item.filePath === 'string' && node_fs_1.default.existsSync(item.filePath)
            && isInstallationDataPath(item.filePath, installDirectory))
            risky.push(node_path_1.default.dirname(item.filePath));
    }
    for (const name of ['outputs', 'LangbaiWorkspace']) {
        // Only callers using the new verified-backup installer may defer this check.
        // Images/settings/history remain protected; this is not a global bypass.
        if (name === 'LangbaiWorkspace' && options.installerMigratesWorkspace)
            continue;
        const legacy = node_path_1.default.join(installDirectory, name);
        if (node_fs_1.default.existsSync(legacy) && node_fs_1.default.readdirSync(legacy).length)
            risky.push(legacy);
    }
    if (risky.length)
        throw new Error(outputProtectionMessage(risky));
}
//# sourceMappingURL=update-output-protection.js.map