import {
  COMIC_PROJECT_BACKUP_FLUSH_EVENT,
  COMIC_PROJECT_RESTORED_EVENT,
  COMIC_PROJECT_STORAGE_KEY,
} from "../../shared/backup-workspace";
import type { DataBackupImportMode } from "../../shared/types";

export function collectPortableWorkspaceData(): Record<string, string> {
  // Flush the editor's debounced persistence before manual or safety backups.
  window.dispatchEvent(new Event(COMIC_PROJECT_BACKUP_FLUSH_EVENT));
  const value = localStorage.getItem(COMIC_PROJECT_STORAGE_KEY);
  return value === null ? {} : { [COMIC_PROJECT_STORAGE_KEY]: value };
}

/** Restore one complete comic, without unioning unrelated projects or keeping
 * old scalar fields over the selected snapshot. A safety backup precedes this. */
export function restorePortableWorkspaceData(incoming: Record<string, string>, mode: DataBackupImportMode = "merge") {
  const value = incoming[COMIC_PROJECT_STORAGE_KEY];
  if (typeof value !== "string") {
    if (mode === "overwrite" && localStorage.getItem(COMIC_PROJECT_STORAGE_KEY) !== null) {
      localStorage.removeItem(COMIC_PROJECT_STORAGE_KEY);
      window.dispatchEvent(new Event(COMIC_PROJECT_RESTORED_EVENT));
      return { imported: 1, skipped: 0 };
    }
    return { imported: 0, skipped: 0 };
  }
  const project = JSON.parse(value);
  if (!project || project.schemaVersion !== 2 || !Array.isArray(project.panels)) {
    throw new Error("备份中的漫画项目无效。");
  }
  if (localStorage.getItem(COMIC_PROJECT_STORAGE_KEY) === value) {
    return { imported: 0, skipped: 1 };
  }
  localStorage.setItem(COMIC_PROJECT_STORAGE_KEY, value);
  window.dispatchEvent(new Event(COMIC_PROJECT_RESTORED_EVENT));
  return { imported: 1, skipped: 0 };
}
