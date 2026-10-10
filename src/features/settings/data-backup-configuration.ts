import {
  AITAG_CACHE_RETENTION_STORAGE_KEY,
  CONFIGURATION_PREFERENCES_RESTORED_EVENT,
  filterConfigurationPreferences,
} from "../../shared/backup-configuration";

export function collectConfigurationPreferences() {
  const days = Number(localStorage.getItem(AITAG_CACHE_RETENTION_STORAGE_KEY) ?? "30");
  return filterConfigurationPreferences({ aitagCacheRetentionDays: days });
}

export function restoreConfigurationPreferences(value: unknown) {
  const preferences = filterConfigurationPreferences(value);
  if (preferences.aitagCacheRetentionDays === undefined) return;
  localStorage.setItem(AITAG_CACHE_RETENTION_STORAGE_KEY, String(preferences.aitagCacheRetentionDays));
  window.dispatchEvent(new Event(CONFIGURATION_PREFERENCES_RESTORED_EVENT));
}
