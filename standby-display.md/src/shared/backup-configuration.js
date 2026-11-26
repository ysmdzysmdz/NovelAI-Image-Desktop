"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CONFIGURATION_PREFERENCES_RESTORED_EVENT = exports.AITAG_CACHE_RETENTION_STORAGE_KEY = void 0;
exports.filterConfigurationPreferences = filterConfigurationPreferences;
exports.AITAG_CACHE_RETENTION_STORAGE_KEY = "langbai.aitag.cache-retention-days.v1";
exports.CONFIGURATION_PREFERENCES_RESTORED_EVENT = "langbai:configuration-preferences-restored";
/** Only settings-page preferences belong here; workspace layout is excluded. */
function filterConfigurationPreferences(value) {
    if (!value || typeof value !== "object" || Array.isArray(value))
        return {};
    const days = value.aitagCacheRetentionDays;
    return typeof days === "number" && [0, 1, 7, 30, 90, 180].includes(days)
        ? { aitagCacheRetentionDays: days }
        : {};
}
//# sourceMappingURL=backup-configuration.js.map