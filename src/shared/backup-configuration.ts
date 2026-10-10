export const AITAG_CACHE_RETENTION_STORAGE_KEY = "langbai.aitag.cache-retention-days.v1";
export const CONFIGURATION_PREFERENCES_RESTORED_EVENT = "langbai:configuration-preferences-restored";

export interface BackupConfigurationPreferences {
  aitagCacheRetentionDays?: number;
}

/** Only settings-page preferences belong here; workspace layout is excluded. */
export function filterConfigurationPreferences(value: unknown): BackupConfigurationPreferences {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const days = (value as BackupConfigurationPreferences).aitagCacheRetentionDays;
  return typeof days === "number" && [0, 1, 7, 30, 90, 180].includes(days)
    ? { aitagCacheRetentionDays: days }
    : {};
}
