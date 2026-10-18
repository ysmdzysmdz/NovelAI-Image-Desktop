import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, afterEach, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ root: "" }));
vi.mock("electron", () => ({
  app: { isPackaged: false, getVersion: () => "test", getPath: (name: string) => name === "exe" ? path.join(env.root, "installed", "app.exe") : env.root },
  safeStorage: {},
}));
const keys = ["outputDir", "presetImageDir", "presetGalleryDir", "onlineGalleryDownloadDir", "wallpaperDir"] as const;
type DirectoryKey = typeof keys[number];

beforeEach(() => {
  vi.resetModules();
  env.root = fs.mkdtempSync(path.join(os.tmpdir(), "nai-directory-conflicts-"));
});
afterEach(() => {
  if (path.dirname(path.resolve(env.root)) !== path.resolve(os.tmpdir()) || !path.basename(env.root).startsWith("nai-directory-conflicts-")) throw new Error("Unexpected test directory");
  fs.rmSync(env.root, { recursive: true, force: true });
});
async function fixture() {
  const store = await import("./store");
  for (const key of keys) {
    const directory = path.join(env.root, key);
    fs.mkdirSync(directory, { recursive: true });
    store.setSetting(key, directory, { copyExisting: false });
  }
  return store;
}

const pairs = keys.flatMap(key => keys.filter(other => other !== key).map(other => [key, other] as [DirectoryKey, DirectoryKey]));
it.each(pairs)("rejects changing %s to %s without committing settings or migrating files", async (key, other) => {
  const store = await fixture();
  const before = store.getSettings();
  const target = before[other];
  const files = fs.readdirSync(target);
  expect(() => store.setSetting(key, target, { copyExisting: true })).toThrow("同一个目录");
  expect(store.getSettings()).toEqual(before);
  expect(fs.readdirSync(target)).toEqual(files);
});

it("recognizes trailing slashes, dot segments, whitespace and case variants", async () => {
  const store = await fixture();
  const target = store.getSetting("outputDir");
  for (const variant of [` ${target} `, `${target}${path.sep}`, path.join(target, "child", ".."), target.toUpperCase()]) {
    expect(() => store.setSetting("wallpaperDir", variant)).toThrow("输出目录");
  }
});

it("recognizes junction aliases, including aliases in parent directories", async () => {
  const store = await fixture();
  const alias = path.join(env.root, "output-alias");
  fs.symlinkSync(store.getSetting("outputDir"), alias, "junction");
  expect(() => store.setSetting("wallpaperDir", alias)).toThrow("输出目录");
  const aliasParent = path.join(env.root, "parent-alias");
  fs.symlinkSync(env.root, aliasParent, "junction");
  expect(() => store.setSetting("wallpaperDir", path.join(aliasParent, "outputDir"))).toThrow("输出目录");
});

it("allows re-saving the same setting, distinct folders and an unset download folder", async () => {
  const store = await fixture();
  const original = store.getSetting("wallpaperDir");
  expect(store.setSetting("wallpaperDir", original)).toBe(original);
  expect(store.setSetting("onlineGalleryDownloadDir", "")).toBe("");
  const separate = path.join(env.root, "new-wallpapers");
  expect(store.setSetting("wallpaperDir", separate)).toBe(separate);
  // Only exact directory reuse is prohibited for these two storage types.
  const nested = path.join(store.getSetting("outputDir"), "wallpapers");
  expect(store.setSetting("wallpaperDir", nested)).toBe(nested);
});
