export const COMIC_PROJECT_STORAGE_KEY = "langbai.novelai.tag-comic-project.v2";
export const COMIC_PROJECT_BACKUP_FLUSH_EVENT = "langbai:comic-project-backup-flush";
export const COMIC_PROJECT_RESTORED_EVENT = "langbai:comic-project-restored";

/** Only the comic project belongs in this category. UI preferences and retired
 * tool state are excluded from both current and legacy archives. */
export function isPortableWorkspaceKey(key: string): boolean {
  return key === COMIC_PROJECT_STORAGE_KEY;
}

export function filterPortableWorkspaceData(data: Record<string, string> = {}) {
  return Object.fromEntries(
    Object.entries(data).filter(([key, value]) =>
      isPortableWorkspaceKey(key) && typeof value === "string"),
  );
}
