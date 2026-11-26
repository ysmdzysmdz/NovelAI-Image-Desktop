"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.COMIC_PROJECT_RESTORED_EVENT = exports.COMIC_PROJECT_BACKUP_FLUSH_EVENT = exports.COMIC_PROJECT_STORAGE_KEY = void 0;
exports.isPortableWorkspaceKey = isPortableWorkspaceKey;
exports.filterPortableWorkspaceData = filterPortableWorkspaceData;
exports.COMIC_PROJECT_STORAGE_KEY = "langbai.novelai.tag-comic-project.v2";
exports.COMIC_PROJECT_BACKUP_FLUSH_EVENT = "langbai:comic-project-backup-flush";
exports.COMIC_PROJECT_RESTORED_EVENT = "langbai:comic-project-restored";
/** Only the comic project belongs in this category. UI preferences and retired
 * tool state are excluded from both current and legacy archives. */
function isPortableWorkspaceKey(key) {
    return key === exports.COMIC_PROJECT_STORAGE_KEY;
}
function filterPortableWorkspaceData(data = {}) {
    return Object.fromEntries(Object.entries(data).filter(([key, value]) => isPortableWorkspaceKey(key) && typeof value === "string"));
}
//# sourceMappingURL=backup-workspace.js.map