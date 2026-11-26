"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.LEGACY_USER_DATA_DIRS = exports.STORE_FILE_NAME = exports.STABLE_USER_DATA_DIR = void 0;
exports.migrateLegacyUserDataStore = migrateLegacyUserDataStore;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
exports.STABLE_USER_DATA_DIR = "novelai-image-desktop";
exports.STORE_FILE_NAME = "novelai-image-desktop.json";
exports.LEGACY_USER_DATA_DIRS = [
    "Langbai NovelAI Studio",
    "langbai-novelai-studio",
    "NovelAI Studio",
];
function readJsonRecord(file) {
    try {
        const value = JSON.parse(fs_1.default.readFileSync(file, "utf8"));
        return value && typeof value === "object" && !Array.isArray(value)
            ? value
            : null;
    }
    catch {
        return null;
    }
}
function hasToken(value) {
    return typeof value?.token === "string" && value.token.length > 0;
}
function newestLegacyStore(appData, legacyDirs, storeFile) {
    let best = null;
    for (const dir of legacyDirs) {
        const file = path_1.default.join(appData, dir, storeFile);
        const data = readJsonRecord(file);
        if (!hasToken(data))
            continue;
        try {
            const mtime = fs_1.default.statSync(file).mtimeMs;
            if (!best || mtime > best.mtime)
                best = { file, mtime, data };
        }
        catch {
            // A disappearing or unreadable legacy file is not a migration source.
        }
    }
    return best;
}
function atomicWriteJson(file, value) {
    const temporary = path_1.default.join(path_1.default.dirname(file), `.${path_1.default.basename(file)}.migration-${process.pid}-${Date.now()}.tmp`);
    try {
        fs_1.default.writeFileSync(temporary, JSON.stringify(value), "utf8");
        const descriptor = fs_1.default.openSync(temporary, "r+");
        try {
            fs_1.default.fsyncSync(descriptor);
        }
        finally {
            fs_1.default.closeSync(descriptor);
        }
        fs_1.default.renameSync(temporary, file);
    }
    finally {
        try {
            if (fs_1.default.existsSync(temporary))
                fs_1.default.rmSync(temporary, { force: true });
        }
        catch {
            // A stale temp file is safer than touching the live store after failure.
        }
    }
}
/**
 * Migrates only when doing so cannot erase a usable stable store.
 *
 * Older code copied an entire legacy JSON file whenever the stable target did
 * not contain a token. A perfectly healthy token-less target could therefore
 * lose newer settings, history, groups, and templates. The safe policy is:
 *
 * - missing target: copy the newest valid legacy store;
 * - valid target without a token: merge only the missing token/account after
 *   taking a non-overwriting backup;
 * - corrupt/unreadable target: preserve it for the normal backup-recovery path.
 */
function migrateLegacyUserDataStore({ appData, stableDir = path_1.default.join(appData, exports.STABLE_USER_DATA_DIR), legacyDirs = exports.LEGACY_USER_DATA_DIRS, storeFile = exports.STORE_FILE_NAME, }) {
    fs_1.default.mkdirSync(stableDir, { recursive: true });
    const target = path_1.default.join(stableDir, storeFile);
    const targetExists = fs_1.default.existsSync(target);
    const targetData = targetExists ? readJsonRecord(target) : null;
    if (targetExists && !targetData)
        return "target-invalid-preserved";
    if (hasToken(targetData))
        return "target-already-has-token";
    const legacy = newestLegacyStore(appData, legacyDirs, storeFile);
    if (!legacy)
        return "target-preserved-no-legacy-token";
    if (!targetExists) {
        fs_1.default.copyFileSync(legacy.file, target, fs_1.default.constants.COPYFILE_EXCL);
        return "legacy-store-copied";
    }
    const backupBase = `${target}.pre-legacy-token-merge.bak`;
    let backup = backupBase;
    for (let index = 1; fs_1.default.existsSync(backup); index += 1) {
        backup = `${backupBase}.${index}`;
    }
    try {
        fs_1.default.copyFileSync(target, backup, fs_1.default.constants.COPYFILE_EXCL);
    }
    catch {
        return "backup-failed-preserved";
    }
    const merged = { ...targetData, token: legacy.data.token };
    if (merged.account === undefined && legacy.data.account !== undefined) {
        merged.account = legacy.data.account;
    }
    atomicWriteJson(target, merged);
    return "legacy-token-merged";
}
//# sourceMappingURL=user-data-migration.js.map