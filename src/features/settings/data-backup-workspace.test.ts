import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { collectPortableWorkspaceData, restorePortableWorkspaceData } from "./data-backup-workspace";
import { COMIC_PROJECT_BACKUP_FLUSH_EVENT, COMIC_PROJECT_RESTORED_EVENT, COMIC_PROJECT_STORAGE_KEY, filterPortableWorkspaceData } from "../../shared/backup-workspace";

const excluded = {
  "langbai.ws.left": "300",
  "langbai.ws.right": "420",
  "langbai.ws.rightCollapsed": "true",
  "langbai.tools.active.v1": "random",
  "langbai.aitag.compatible-params.v1": '["seed"]',
  "langbai.aitag.cache-retention-days.v1": "7",
  "langbai.online-gallery.source.v1": "danbooru",
  "langbai.online-gallery.page-size.v1": "50",
  "langbai.reference-presets.columns.v1": "3",
  "langbai.reference-presets.page-size.v1": "20",
  "langbai.reference-catalog.columns.v1": "4",
  "langbai.reference-catalog.page-size.v1": "60",
  "langbai.notice.v5-model-migration.seen": "true",
  "langbai.notice.v5-model-migration.v2": "true",
  "langbai.artist-lab.random.favorites.v1": '[{"id":"favorite"}]',
  "langbai.artist-lab.random.v6": '{"favorites":[{"id":"embedded"}]}',
  "langbai.unknown-future-key": "excluded",
};
let values: Map<string, string>;
let events: EventTarget;
const snapshot = (id: string) => JSON.stringify({ schemaVersion: 2, id, panels: [{ id: `${id}-panel` }] });
beforeEach(() => {
  values = new Map(Object.entries(excluded));
  events = new EventTarget();
  vi.stubGlobal("window", events);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
});
afterEach(() => vi.unstubAllGlobals());

it("collects only the current comic and flushes edits before collecting", () => {
  values.set(COMIC_PROJECT_STORAGE_KEY, snapshot("stale"));
  events.addEventListener(COMIC_PROJECT_BACKUP_FLUSH_EVENT, () => values.set(COMIC_PROJECT_STORAGE_KEY, snapshot("latest")));
  expect(collectPortableWorkspaceData()).toEqual({ [COMIC_PROJECT_STORAGE_KEY]: snapshot("latest") });
  expect(filterPortableWorkspaceData(Object.fromEntries(values))).toEqual({ [COMIC_PROJECT_STORAGE_KEY]: snapshot("latest") });
});

it("replaces the complete comic snapshot and notifies the open editor", () => {
  values.set(COMIC_PROJECT_STORAGE_KEY, snapshot("current"));
  const restored = vi.fn();
  events.addEventListener(COMIC_PROJECT_RESTORED_EVENT, restored);
  expect(restorePortableWorkspaceData({ [COMIC_PROJECT_STORAGE_KEY]: snapshot("incoming"), ...Object.fromEntries(Object.keys(excluded).map(key => [key, "changed"])) })).toEqual({ imported: 1, skipped: 0 });
  expect(values.get(COMIC_PROJECT_STORAGE_KEY)).toBe(snapshot("incoming"));
  for (const [key, value] of Object.entries(excluded)) expect(values.get(key)).toBe(value);
  expect(restored).toHaveBeenCalledOnce();
  expect(restorePortableWorkspaceData({ [COMIC_PROJECT_STORAGE_KEY]: snapshot("incoming") })).toEqual({ imported: 0, skipped: 1 });
  expect(restored).toHaveBeenCalledOnce();
});

it("ignores legacy preference-only data and refuses invalid comic snapshots", () => {
  expect(collectPortableWorkspaceData()).toEqual({});
  expect(restorePortableWorkspaceData(excluded)).toEqual({ imported: 0, skipped: 0 });
  expect(() => restorePortableWorkspaceData({ [COMIC_PROJECT_STORAGE_KEY]: '{"schemaVersion":1,"panels":[]}' })).toThrow("漫画项目无效");
  expect(values.has(COMIC_PROJECT_STORAGE_KEY)).toBe(false);
});

it("clears an existing comic only when overwriting with an empty workspace backup", () => {
  values.set(COMIC_PROJECT_STORAGE_KEY, snapshot("current"));
  const restored = vi.fn();
  events.addEventListener(COMIC_PROJECT_RESTORED_EVENT, restored);
  restorePortableWorkspaceData({});
  expect(values.has(COMIC_PROJECT_STORAGE_KEY)).toBe(true);
  expect(restorePortableWorkspaceData({}, "overwrite")).toEqual({ imported: 1, skipped: 0 });
  expect(values.has(COMIC_PROJECT_STORAGE_KEY)).toBe(false);
  expect(restored).toHaveBeenCalledOnce();
  for (const [key, value] of Object.entries(excluded)) expect(values.get(key)).toBe(value);
});
