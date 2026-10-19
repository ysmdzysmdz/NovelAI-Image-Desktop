import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { DEFAULT_PARAMS, type HistoryItem } from "../../src/shared/types";

const env = vi.hoisted(() => ({ root: "", dialog: vi.fn(), open: vi.fn() }));
vi.mock("electron", () => ({
  app: { isPackaged: false, getVersion: () => "test", getPath: (name: string) => name === "exe"
    ? path.join(env.root, "installed", "app.exe") : name === "pictures" ? path.join(env.root, "Pictures") : env.root },
  safeStorage: {}, dialog: { showOpenDialog: env.dialog }, shell: { openPath: env.open },
}));

beforeEach(() => {
  vi.resetModules();
  env.root = fs.mkdtempSync(path.join(os.tmpdir(), "nai-wallpaper-"));
  env.dialog.mockReset(); env.open.mockReset(); env.open.mockResolvedValue("");
});
afterEach(() => {
  if (path.dirname(path.resolve(env.root)) !== path.resolve(os.tmpdir()) || !path.basename(env.root).startsWith("nai-wallpaper-")) throw new Error("Unexpected test folder");
  fs.rmSync(env.root, { recursive: true, force: true });
});

async function fixture() {
  const store = await import("./store");
  const wallpaper = await import("./wallpaper");
  const file = path.join(env.root, "source.png");
  fs.writeFileSync(file, "original image and metadata");
  const item: HistoryItem = { id: "image", filePath: file, fileUrl: "", date: "2026-10-18", createdAt: new Date(0).toISOString(), params: DEFAULT_PARAMS, actualSeed: 1, model: DEFAULT_PARAMS.model, width: 100, height: 100 };
  store.addHistory([item]);
  return { store, wallpaper, file };
}

it("copies original bytes to the default wallpaper folder and preserves the source", async () => {
  const { store, wallpaper, file } = await fixture();
  const result = await wallpaper.favoriteWallpaper("image");
  expect(result).toEqual({ filePath: path.join(env.root, "Pictures", "NovelAI Wallpapers", "source.png"), alreadySaved: false });
  expect(fs.readFileSync(result.filePath)).toEqual(fs.readFileSync(file));
  expect(store.getHistory()).toHaveLength(1);
});

it("does not duplicate rapid repeated favorites, or overwrite unrelated same-name files", async () => {
  const { store, wallpaper, file } = await fixture();
  const directory = store.getSetting("wallpaperDir");
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(path.join(directory, "source.png"), "unrelated wallpaper");
  const [first, second] = await Promise.all([wallpaper.favoriteWallpaper("image"), wallpaper.favoriteWallpaper("image")]);
  expect(first.filePath).toBe(path.join(directory, "source (1).png"));
  expect(first.alreadySaved).toBe(false);
  expect(second).toEqual({ ...first, alreadySaved: true });
  expect(fs.readFileSync(path.join(directory, "source.png"), "utf8")).toBe("unrelated wallpaper");
  expect(fs.readFileSync(first.filePath)).toEqual(fs.readFileSync(file));
  expect(fs.readdirSync(directory)).toHaveLength(2);
});

it("uses the changed directory for future favorites and remembers it across restart", async () => {
  const { store, wallpaper } = await fixture();
  const first = await wallpaper.favoriteWallpaper("image");
  const custom = path.join(env.root, "my-wallpapers");
  store.setSetting("wallpaperDir", ` ${custom} `);
  expect((await wallpaper.favoriteWallpaper("image")).filePath).toBe(path.join(custom, "source.png"));
  expect(fs.existsSync(first.filePath)).toBe(true);
  vi.resetModules();
  const restarted = await import("./store");
  expect(restarted.getSetting("wallpaperDir")).toBe(custom);
  expect(() => restarted.setSetting("wallpaperDir", "")).toThrow();
  expect(() => restarted.setSetting("wallpaperDir", "relative/folder")).toThrow();
  expect(() => restarted.setSetting("wallpaperDir", path.join(env.root, "installed", "wallpapers"))).toThrow();
});

it("supports browsing, cancellation and opening the configured folder", async () => {
  const { store, wallpaper } = await fixture();
  const original = store.getSetting("wallpaperDir");
  env.dialog.mockResolvedValueOnce({ canceled: true, filePaths: [] });
  expect(await wallpaper.selectWallpaperDir()).toBeNull();
  expect(store.getSetting("wallpaperDir")).toBe(original);
  const custom = path.join(env.root, "chosen");
  env.dialog.mockResolvedValueOnce({ canceled: false, filePaths: [custom] });
  expect(await wallpaper.selectWallpaperDir()).toBe(custom);
  await wallpaper.openWallpaperDir();
  expect(env.open).toHaveBeenCalledWith(custom);
  expect(fs.statSync(custom).isDirectory()).toBe(true);
});

it("rejects stale history IDs and missing source files without reporting success", async () => {
  const { wallpaper, file } = await fixture();
  await expect(wallpaper.favoriteWallpaper("missing")).rejects.toThrow("图片不存在");
  fs.unlinkSync(file);
  await expect(wallpaper.favoriteWallpaper("image")).rejects.toThrow();
});

it("favorites preset images outside history using the shared duplicate-safe copy queue", async () => {
  const { store, wallpaper } = await fixture();
  const presetFile = path.join(env.root, "preset-reference.webp");
  fs.writeFileSync(presetFile, "original preset image with metadata");
  const [first, second] = await Promise.all([
    wallpaper.favoriteWallpaperFile(presetFile), wallpaper.favoriteWallpaperFile(presetFile),
  ]);
  expect(first.alreadySaved).toBe(false);
  expect(second).toEqual({ ...first, alreadySaved: true });
  expect(fs.readFileSync(first.filePath)).toEqual(fs.readFileSync(presetFile));
  expect(store.getHistory().map(item => item.id)).toEqual(["image"]);
  await expect(wallpaper.favoriteWallpaperFile("relative.png")).rejects.toThrow("本地图片");
});
