import fs from "node:fs";
import path from "node:path";

// Write to a temp file in the same directory, fsync it, then rename over the
// target. Rename onto an existing path is atomic on both POSIX and Windows
// (NTFS), so a crash/power-loss can never leave the live store half-written —
// readers either see the old complete file or the new complete file.
export function atomicWriteFileSync(file: string, data: string) {
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.tmp-${process.pid}-${Date.now()}`);
  fs.writeFileSync(tmp, data, "utf8");
  const fd = fs.openSync(tmp, "r+");
  try {
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, file);
}

// Keep the last two known-good snapshots BEFORE overwriting `file`, so even a
// logically-bad write still has a recovery path beyond "reset to defaults."
// Best-effort: backup rotation must never block an actual save.
export function rotateBackupsSync(file: string) {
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
    if (fs.existsSync(bak2)) fs.unlinkSync(bak2);
    if (fs.existsSync(bak1)) fs.renameSync(bak1, bak2);
    if (fs.existsSync(file)) {
      try {
        fs.linkSync(file, bak1);
      } catch {
        fs.copyFileSync(file, bak1);
      }
    }
  } catch {
    // best-effort
  }
}

// Reads `file`, parsing with `parse`. If that fails (missing, corrupt, torn
// write), tries `${file}.bak` then `${file}.bak2` in turn before giving up.
// A successful backup recovery is written back to `file` (atomically) so
// future reads/writes build on it instead of leaving it stranded as a backup.
export function readWithBackupRecoverySync<T>(
  file: string,
  parse: (raw: string) => T,
  serialize: (value: T) => string,
): { value: T; recoveredFrom: string | null } | null {
  for (const candidate of [file, `${file}.bak`, `${file}.bak2`]) {
    try {
      if (!fs.existsSync(candidate)) continue;
      const value = parse(fs.readFileSync(candidate, "utf8"));
      if (candidate !== file) {
        try {
          atomicWriteFileSync(file, serialize(value));
        } catch {
          // recovered in memory even if writing the repair back out fails
        }
      }
      return { value, recoveredFrom: candidate === file ? null : candidate };
    } catch {
      continue;
    }
  }
  return null;
}

