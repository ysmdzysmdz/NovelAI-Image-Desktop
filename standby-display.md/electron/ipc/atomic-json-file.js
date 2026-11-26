"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.atomicWriteFileSync = atomicWriteFileSync;
exports.rotateBackupsSync = rotateBackupsSync;
exports.readWithBackupRecoverySync = readWithBackupRecoverySync;
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
// Write to a temp file in the same directory, fsync it, then rename over the
// target. Rename onto an existing path is atomic on both POSIX and Windows
// (NTFS), so a crash/power-loss can never leave the live store half-written —
// readers either see the old complete file or the new complete file.
function atomicWriteFileSync(file, data) {
    const tmp = node_path_1.default.join(node_path_1.default.dirname(file), `.${node_path_1.default.basename(file)}.tmp-${process.pid}-${Date.now()}`);
    node_fs_1.default.writeFileSync(tmp, data, "utf8");
    const fd = node_fs_1.default.openSync(tmp, "r+");
    try {
        node_fs_1.default.fsyncSync(fd);
    }
    finally {
        node_fs_1.default.closeSync(fd);
    }
    node_fs_1.default.renameSync(tmp, file);
}
// Keep the last two known-good snapshots BEFORE overwriting `file`, so even a
// logically-bad write still has a recovery path beyond "reset to defaults."
// Best-effort: backup rotation must never block an actual save.
function rotateBackupsSync(file) {
    try {
        const bak1 = `${file}.bak`;
        const bak2 = `${file}.bak2`;
        // Rotation used to copy the complete JSON store twice for every history
        // mutation.  On a large library that blocked Electron's main thread long
        // enough for a single delete to feel frozen.  Renaming the previous
        // snapshot and hard-linking the current immutable file preserves the same
        // two recovery generations while reducing the common path to metadata-only
        // filesystem operations.  Filesystems without hard-link support retain the
        // old copy fallback.
        if (node_fs_1.default.existsSync(bak2))
            node_fs_1.default.unlinkSync(bak2);
        if (node_fs_1.default.existsSync(bak1))
            node_fs_1.default.renameSync(bak1, bak2);
        if (node_fs_1.default.existsSync(file)) {
            try {
                node_fs_1.default.linkSync(file, bak1);
            }
            catch {
                node_fs_1.default.copyFileSync(file, bak1);
            }
        }
    }
    catch {
        // best-effort
    }
}
// Reads `file`, parsing with `parse`. If that fails (missing, corrupt, torn
// write), tries `${file}.bak` then `${file}.bak2` in turn before giving up.
// A successful backup recovery is written back to `file` (atomically) so
// future reads/writes build on it instead of leaving it stranded as a backup.
function readWithBackupRecoverySync(file, parse, serialize) {
    for (const candidate of [file, `${file}.bak`, `${file}.bak2`]) {
        try {
            if (!node_fs_1.default.existsSync(candidate))
                continue;
            const value = parse(node_fs_1.default.readFileSync(candidate, "utf8"));
            if (candidate !== file) {
                try {
                    atomicWriteFileSync(file, serialize(value));
                }
                catch {
                    // recovered in memory even if writing the repair back out fails
                }
            }
            return { value, recoveredFrom: candidate === file ? null : candidate };
        }
        catch {
            continue;
        }
    }
    return null;
}
//# sourceMappingURL=atomic-json-file.js.map