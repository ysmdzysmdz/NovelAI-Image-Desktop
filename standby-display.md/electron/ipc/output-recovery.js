"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.copyRecoveryTree = copyRecoveryTree;
exports.migrateInstalledOutputData = migrateInstalledOutputData;
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const node_crypto_1 = __importDefault(require("node:crypto"));
const local_media_protocol_1 = require("./local-media-protocol");
const update_output_protection_1 = require("./update-output-protection");
function within(root, value) {
    const rel = node_path_1.default.relative(root, value);
    return rel === '' || (rel !== '..' && !rel.startsWith(`..${node_path_1.default.sep}`) && !node_path_1.default.isAbsolute(rel));
}
function digest(file) {
    const hash = node_crypto_1.default.createHash('sha256');
    const fd = node_fs_1.default.openSync(file, 'r');
    try {
        const buffer = Buffer.alloc(1024 * 1024);
        let length;
        while ((length = node_fs_1.default.readSync(fd, buffer, 0, buffer.length, null)))
            hash.update(buffer.subarray(0, length));
        return hash.digest('hex');
    }
    finally {
        node_fs_1.default.closeSync(fd);
    }
}
/** Verify every file, preserve collisions and never follow directory links or delete sources. */
function copyRecoveryTree(source, destination, mapped = new Map()) {
    if (node_fs_1.default.lstatSync(source).isSymbolicLink())
        throw new Error('恢复目录含链接，请先复制到独立目录。');
    node_fs_1.default.mkdirSync(destination, { recursive: true });
    if (node_fs_1.default.lstatSync(destination).isSymbolicLink())
        throw new Error('恢复位置含链接，请更换位置。');
    let count = 0;
    for (const entry of node_fs_1.default.readdirSync(source, { withFileTypes: true })) {
        const from = node_path_1.default.join(source, entry.name);
        let to = node_path_1.default.join(destination, entry.name);
        if (entry.isSymbolicLink())
            throw new Error('恢复目录含链接，请先复制到独立目录。');
        if (entry.isDirectory()) {
            count += copyRecoveryTree(from, to, mapped);
            continue;
        }
        if (!entry.isFile())
            throw new Error('恢复目录包含非普通文件。');
        const hash = digest(from);
        if (node_fs_1.default.existsSync(to) && (node_fs_1.default.lstatSync(to).isSymbolicLink() || !node_fs_1.default.statSync(to).isFile() || digest(to) !== hash)) {
            const ext = node_path_1.default.extname(to);
            to = node_path_1.default.join(destination, `${node_path_1.default.basename(to, ext)}.recovered-${hash}${ext}`);
        }
        if (node_fs_1.default.existsSync(to)) {
            if (node_fs_1.default.lstatSync(to).isSymbolicLink() || !node_fs_1.default.statSync(to).isFile() || digest(to) !== hash)
                throw new Error('恢复文件名冲突，原文件已保留。');
        }
        else
            node_fs_1.default.copyFileSync(from, to, node_fs_1.default.constants.COPYFILE_EXCL);
        if (digest(to) !== hash || digest(from) !== hash)
            throw new Error('恢复校验失败，原位置继续保留。');
        mapped.set(node_path_1.default.resolve(from), to);
        count++;
    }
    return count;
}
function migrateInstalledOutputData(data, oldRoot, newRoot, backupRoot, installRoot) {
    const unchanged = { data, changed: false, copied: false };
    const configured = data.settings.outputDir;
    if (typeof configured !== 'string' || !configured.trim() || !node_path_1.default.isAbsolute(configured))
        return unchanged;
    let source = oldRoot;
    let target = newRoot;
    const legacy = within(oldRoot, configured);
    if (!legacy && (!installRoot || !(0, update_output_protection_1.isInstallationDataPath)(configured, installRoot)))
        return unchanged;
    if (!legacy) {
        source = configured;
        target = node_path_1.default.join(newRoot, 'Recovered', node_path_1.default.basename(configured));
    }
    const sources = [source, ...(legacy && backupRoot ? [backupRoot] : [])].filter(p => node_fs_1.default.existsSync(p));
    const mapped = new Map();
    let copiedFiles = 0;
    try {
        if (installRoot && node_path_1.default.resolve(configured).toLowerCase() === node_path_1.default.resolve(installRoot).toLowerCase())
            throw new Error('输出目录是安装目录本身，请把图片单独复制到外部文件夹后重新选择输出目录。');
        if (installRoot && (0, update_output_protection_1.isInstallationDataPath)(target, installRoot))
            throw new Error('恢复目标仍在安装目录内，请更换系统图片位置。');
        if (within(source, target) || within(target, source) || within((0, update_output_protection_1.canonicalDataPath)(source), (0, update_output_protection_1.canonicalDataPath)(target)) || within((0, update_output_protection_1.canonicalDataPath)(target), (0, update_output_protection_1.canonicalDataPath)(source)))
            throw new Error('恢复位置与原位置重叠。');
        if (!sources.length)
            throw new Error('原目录和更新备份均未找到；请检查其他备份，不会把空目录当作已恢复。');
        // A rescued outputs subtree keeps its configured relative location.
        for (const from of sources)
            copiedFiles += copyRecoveryTree(from, target, mapped);
        const nextDir = legacy ? node_path_1.default.join(target, node_path_1.default.relative(oldRoot, configured)) : target;
        node_fs_1.default.mkdirSync(nextDir, { recursive: true });
        const history = data.history.map(item => {
            if (!item.filePath || !within(source, item.filePath))
                return item;
            const relative = node_path_1.default.relative(source, item.filePath);
            const nextPath = mapped.get(node_path_1.default.resolve(item.filePath))
                ?? (legacy && backupRoot ? mapped.get(node_path_1.default.resolve(backupRoot, relative)) : undefined);
            return nextPath ? { ...item, filePath: nextPath, fileUrl: (0, local_media_protocol_1.toLocalMediaUrl)(nextPath) } : item;
        });
        return { data: { ...data, history, settings: { ...data.settings, outputDir: nextDir,
                    protectedOutputPaths: [...new Set([...(data.settings.protectedOutputPaths ?? []), source])],
                    outputMigrationNotice: { id: node_crypto_1.default.randomUUID(), status: 'recovered', sourcePaths: sources, targetPath: nextDir, copiedFiles } } }, changed: true, copied: copiedFiles > 0 };
    }
    catch (error) {
        return { data: { ...data, settings: { ...data.settings,
                    outputMigrationNotice: { id: node_crypto_1.default.randomUUID(), status: 'failed', sourcePaths: sources.length ? sources : [source], targetPath: target, copiedFiles,
                        error: error instanceof Error ? error.message : String(error) } } }, changed: true, copied: false };
    }
}
//# sourceMappingURL=output-recovery.js.map