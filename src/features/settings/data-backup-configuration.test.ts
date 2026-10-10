import { afterEach, expect, it, vi } from "vitest";
import { collectConfigurationPreferences, restoreConfigurationPreferences } from "./data-backup-configuration";
import { AITAG_CACHE_RETENTION_STORAGE_KEY, CONFIGURATION_PREFERENCES_RESTORED_EVENT } from "../../shared/backup-configuration";

afterEach(() => vi.unstubAllGlobals());

it("backs up only cache retention and restores it with a notification", () => {
  const values = new Map([[AITAG_CACHE_RETENTION_STORAGE_KEY, "7"], ["langbai.ws.left", "300"]]);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
  const events = new EventTarget();
  vi.stubGlobal("window", events);
  const restored = vi.fn();
  events.addEventListener(CONFIGURATION_PREFERENCES_RESTORED_EVENT, restored);
  expect(collectConfigurationPreferences()).toEqual({ aitagCacheRetentionDays: 7 });
  restoreConfigurationPreferences({ aitagCacheRetentionDays: 0, "langbai.ws.left": "900" });
  expect(values.get(AITAG_CACHE_RETENTION_STORAGE_KEY)).toBe("0");
  expect(values.get("langbai.ws.left")).toBe("300");
  expect(restored).toHaveBeenCalledOnce();
  restoreConfigurationPreferences(undefined);
  restoreConfigurationPreferences({ aitagCacheRetentionDays: -1 });
  restoreConfigurationPreferences({ aitagCacheRetentionDays: "90" });
  expect(values.get(AITAG_CACHE_RETENTION_STORAGE_KEY)).toBe("0");
  expect(restored).toHaveBeenCalledOnce();
});

it("exports the effective default when retention has never been configured", () => {
  vi.stubGlobal("localStorage", { getItem: () => null });
  expect(collectConfigurationPreferences()).toEqual({ aitagCacheRetentionDays: 30 });
});
