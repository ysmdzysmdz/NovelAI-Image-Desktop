import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ root: "", dialog: vi.fn(), open: vi.fn(), trash: vi.fn() }));
vi.mock("electron", () => ({
  app: { isPackaged: false, getVersion: () => "test", getPath: (name: string) =>
    name === "exe" ? path.join(env.root, "installed", "app.exe") : env.root },
  safeStorage: {}, dialog: { showOpenDialog: env.dialog }, shell: { openPath: env.open, trashItem: env.trash },
}));

beforeEach(() => {
  vi.resetModules();
  env.root = fs.mkdtempSync(path.join(os.tmpdir(), "nai-preset-directory-"));
  env.dialog.mockReset(); env.open.mockReset(); env.trash.mockReset();
  env.open.mockResolvedValue("");
  env.trash.mockImplementation(async (file: string) => fs.renameSync(file, `${file}.recycled`));
});
afterEach(() => {
  vi.restoreAllMocks();
  const root = path.resolve(env.root);
  if (path.dirname(root) !== path.resolve(os.tmpdir()) || !path.basename(root).startsWith("nai-preset-directory-")) throw new Error("Unexpected test directory");
  fs.rmSync(root, { recursive: true, force: true });
  vi.resetModules();
});

async function fixture() {
  const store = await import("./store");
  const previews = await import("./style-preset-images");
  const source = path.join(env.root, "original.png");
  fs.writeFileSync(source, "preview bytes");
  const styleImages = previews.copyStylePromptPreviewImages([source], "style", 3);
  const promptImages = previews.copyStylePromptPreviewImages([source], "positive-prompt-scene", 3);
  store.setSetting("stylePromptPresets", [{ id: "style", name: "Style", prompt: "artist", group: "Default", createdAt: new Date(0).toISOString(), previewImages: styleImages }]);
  store.setSetting("positivePromptPresets", [{ id: "scene", name: "Scene", prompt: "landscape", createdAt: new Date(0).toISOString(), previewImages: promptImages }]);
  return { store, previews, styleImages, promptImages, target: path.join(env.root, "custom-previews") };
}

it("stores gallery links and rows independently, copies to a new folder and remembers it after restart", async () => {
  const f = await fixture();
  const gallery = await import("./preset-gallery-storage");
  const originalRoot = f.store.getSetting("presetGalleryDir");
  expect(originalRoot).toBe(path.join(env.root, "style-preset-gallery"));
  gallery.savePresetGalleryLink(originalRoot, "style", "https://example.com/artist");
  const row = gallery.addPresetGalleryRow(originalRoot, "style").rows[0].id;
  gallery.copyPresetGalleryImages(originalRoot, "style", row, [f.styleImages[0].filePath]);
  const target = path.join(env.root, "examples");
  f.store.setSetting("presetGalleryDir", target, { copyExisting: true });
  expect(gallery.readPresetGallery(target, "style").rows[0].images).toHaveLength(1);
  expect(gallery.readPresetGallery(target, "style").link).toBe("https://example.com/artist");
  expect(gallery.readPresetGallery(originalRoot, "style").rows[0].images).toHaveLength(1);
  expect(f.store.getSetting("presetImageDir")).not.toBe(target);
  expect(f.store.getSetting("stylePromptPresets")[0].previewImages).toEqual(f.styleImages);
  vi.resetModules();
  const restarted = await import("./store");
  expect(restarted.getSetting("presetGalleryDir")).toBe(target);
  const empty = path.join(env.root, "empty-examples");
  restarted.setSetting("presetGalleryDir", empty, { copyExisting: false });
  expect(gallery.readPresetGallery(empty, "style").rows).toEqual([]);
  expect(restarted.getSetting("stylePromptPresets")).toHaveLength(1);
});

it("keeps the gallery and existing reference folders separate in either settings direction", async () => {
  const f = await fixture();
  const galleryRoot = f.store.getSetting("presetGalleryDir");
  const previewRoot = f.store.getSetting("presetImageDir");
  for (const target of [previewRoot, path.join(previewRoot, "examples"), env.root])
    expect(() => f.store.setSetting("presetGalleryDir", target)).toThrow("独立文件夹");
  expect(() => f.store.setSetting("presetImageDir", galleryRoot)).toThrow("独立文件夹");
  expect(() => f.store.setSetting("presetGalleryDir", "")).toThrow();
});

it("defaults old stores to the existing folder and loads legacy images", async () => {
  const root = path.join(env.root, "style-prompt-previews");
  fs.mkdirSync(path.join(root, "style"), { recursive: true });
  fs.writeFileSync(path.join(root, "style", "legacy.png"), "legacy bytes");
  fs.writeFileSync(path.join(env.root, "novelai-image-desktop.json"), JSON.stringify({ settings: { presetImageDir: "" } }));
  const { getSettings } = await import("./store");
  const { reconcileStylePromptPreviewImages } = await import("./style-preset-images");
  expect(getSettings().presetImageDir).toBe(root);
  expect(reconcileStylePromptPreviewImages("style")[0].id).toBe("legacy");
});

it("copies both namespaces, repairs library paths without manifests, and persists after restart", async () => {
  const f = await fixture();
  fs.writeFileSync(path.join(path.dirname(f.styleImages[0].filePath), "orphan.jpg"), "orphan bytes");
  fs.mkdirSync(path.join(f.store.getSettings().presetImageDir, "personal"));
  fs.writeFileSync(path.join(f.store.getSettings().presetImageDir, "personal", "unrelated.png"), "user image");
  expect(f.store.setSetting("presetImageDir", ` ${f.target} `)).toBe(f.target);
  const settings = f.store.getSettings();
  const style = settings.stylePromptPresets[0].previewImages![0];
  const prompt = settings.positivePromptPresets[0].previewImages![0];
  expect(style.filePath).toBe(path.join(f.target, "style", `${f.styleImages[0].id}.png`));
  expect(prompt.filePath).toBe(path.join(f.target, "positive-prompt-scene", `${f.promptImages[0].id}.png`));
  expect(fs.readFileSync(style.filePath, "utf8")).toBe("preview bytes");
  expect(fs.readFileSync(f.styleImages[0].filePath, "utf8")).toBe("preview bytes");
  expect(fs.existsSync(path.join(f.target, "style", "orphan.jpg"))).toBe(true);
  expect(fs.existsSync(path.join(f.target, "personal"))).toBe(false);
  expect(fs.existsSync(path.join(f.target, "style", "manifest.json"))).toBe(false);
  expect(JSON.parse(fs.readFileSync(path.join(f.target, "presets.json"), "utf8")).stylePromptPresets[0].previewImages[0])
    .toMatchObject({ name: "original.png", fileName: path.basename(style.filePath) });
  vi.resetModules();
  const restarted = await import("./store");
  const previews = await import("./style-preset-images");
  expect(restarted.getSettings().presetImageDir).toBe(f.target);
  expect(previews.reconcileStylePromptPreviewImages("style").map(image => image.name)).toContain("original.png");
});

it("imports and deletes from the selected root, opens it, and restores the default", async () => {
  const f = await fixture();
  env.dialog.mockResolvedValue({ canceled: false, filePaths: [f.target] });
  expect(await f.previews.selectPresetImageDir()).toBe(f.target);
  await f.previews.openPresetImageDir();
  expect(env.open).toHaveBeenCalledWith(f.target);
  const [image] = f.previews.copyStylePromptPreviewImages([f.styleImages[0].filePath], "style", 2);
  expect(path.dirname(image.filePath)).toBe(path.join(f.target, "style"));
  await f.previews.deleteStylePromptPresetImage("style", image.id);
  expect(env.trash).toHaveBeenCalledWith(image.filePath);
  const defaultRoot = path.join(env.root, "style-prompt-previews");
  expect(f.previews.resetPresetImageDir()).toBe(defaultRoot);
  expect(f.store.getSettings().stylePromptPresets[0].previewImages![0].filePath).toBe(f.styleImages[0].filePath);
});

it("creates the default folder when opening it before any images are imported", async () => {
  const previews = await import("./style-preset-images");
  await previews.openPresetImageDir();
  expect(fs.statSync(path.join(env.root, "style-prompt-previews")).isDirectory()).toBe(true);
});

it("does not resurrect deleted images when returning to a previous folder", async () => {
  const f = await fixture();
  f.store.setSetting("presetImageDir", f.target);
  await f.previews.deleteStylePromptPresetImage("style", f.styleImages[0].id);
  f.store.setSetting("stylePromptPresets", f.store.getSettings().stylePromptPresets.map(preset => ({ ...preset, previewImages: [] })));
  f.previews.resetPresetImageDir();
  expect(f.previews.reconcileStylePromptPreviewImages("style")).toEqual([]);
  const directory = path.dirname(f.styleImages[0].filePath);
  const backup = fs.readdirSync(directory).find(name => name.startsWith(`${path.basename(f.styleImages[0].filePath)}.previous-`));
  expect(backup).toBeDefined();
  expect(fs.readFileSync(path.join(directory, backup!), "utf8")).toBe("preview bytes");
});

it("keeps the setting and files when the folder picker is canceled", async () => {
  const f = await fixture();
  const before = f.store.getSettings().presetImageDir;
  env.dialog.mockResolvedValue({ canceled: true, filePaths: [] });
  expect(await f.previews.selectPresetImageDir()).toBeNull();
  expect(f.store.getSettings().presetImageDir).toBe(before);
});

it("rejects blank, relative, overlapping, inaccessible and installation folders", async () => {
  const f = await fixture();
  const before = f.store.getSettings().presetImageDir;
  const blocked = path.join(env.root, "file.png");
  fs.writeFileSync(blocked, "file");
  for (const target of ["", "relative", env.root, path.join(before, "nested"), blocked, path.join(env.root, "installed", "previews")]) {
    expect(() => f.store.setSetting("presetImageDir", target)).toThrow();
    expect(f.store.getSettings().presetImageDir).toBe(before);
  }
});

it("does not overwrite different images with the same name", async () => {
  const f = await fixture();
  const occupied = path.join(f.target, "style", path.basename(f.styleImages[0].filePath));
  fs.mkdirSync(path.dirname(occupied), { recursive: true });
  fs.writeFileSync(occupied, "other bytes");
  expect(() => f.store.setSetting("presetImageDir", f.target)).toThrow("同名图片");
  expect(fs.readFileSync(occupied, "utf8")).toBe("other bytes");
  expect(f.store.getSettings().presetImageDir).toBe(path.join(env.root, "style-prompt-previews"));
});

it("switches to an empty library without copying, and keeps original presets and images", async () => {
  const f = await fixture();
  const originalLibrary = fs.readFileSync(path.join(f.store.getSettings().presetImageDir, "presets.json"));
  f.previews.setPresetImageDir(f.target, false);
  const settings = f.store.getSettings();
  expect(settings.presetImageDir).toBe(f.target);
  expect(settings.stylePromptPresets).toEqual([]);
  expect(settings.positivePromptPresets).toEqual([]);
  expect(fs.readdirSync(f.target)).toEqual(["presets.json"]);
  expect(fs.readFileSync(path.join(path.dirname(path.dirname(f.styleImages[0].filePath)), "presets.json"))).toEqual(originalLibrary);
  expect(fs.existsSync(path.join(path.dirname(f.styleImages[0].filePath), "manifest.json"))).toBe(false);
  expect(fs.readFileSync(f.styleImages[0].filePath, "utf8")).toBe("preview bytes");
  expect(fs.readFileSync(f.promptImages[0].filePath, "utf8")).toBe("preview bytes");
  vi.resetModules();
  const store = await import("./store");
  expect(store.getSettings().presetImageDir).toBe(f.target);
  expect(store.getSettings().stylePromptPresets).toEqual([]);
});

it("uses destination previews without copying or overwriting either folder", async () => {
  const f = await fixture();
  const directory = path.join(f.target, "style");
  fs.mkdirSync(directory, { recursive: true });
  const filePath = path.join(directory, `${f.styleImages[0].id}.png`);
  fs.writeFileSync(filePath, "destination bytes");
  const manifest = path.join(directory, "manifest.json");
  fs.writeFileSync(manifest, JSON.stringify({ version: 1, images: [{ ...f.styleImages[0], name: "Destination preview", filePath }] }));
  const before = fs.readFileSync(manifest);
  const library = JSON.parse(fs.readFileSync(path.join(f.store.getSettings().presetImageDir, "presets.json"), "utf8"));
  library.stylePromptPresets[0].name = "Destination style";
  library.stylePromptPresets[0].prompt = "destination prompt";
  library.stylePromptPresets[0].previewImages[0].name = "Destination preview";
  const targetLibrary = path.join(f.target, "presets.json");
  fs.writeFileSync(targetLibrary, JSON.stringify(library, null, 2));
  env.dialog.mockResolvedValue({ canceled: false, filePaths: [f.target] });
  expect(await f.previews.selectPresetImageDir(false)).toBe(f.target);
  expect(f.store.getSettings().stylePromptPresets[0].previewImages![0]).toMatchObject({ filePath, name: "Destination preview" });
  expect(f.store.getSettings().stylePromptPresets[0]).toMatchObject({ name: "Destination style", prompt: "destination prompt" });
  expect(fs.readFileSync(filePath, "utf8")).toBe("destination bytes");
  expect(fs.readFileSync(f.styleImages[0].filePath, "utf8")).toBe("preview bytes");
  expect(fs.readFileSync(manifest)).toEqual(before);
  expect(f.previews.resetPresetImageDir(false)).toBe(path.join(env.root, "style-prompt-previews"));
  expect(f.store.getSettings().stylePromptPresets[0].previewImages![0].filePath).toBe(f.styleImages[0].filePath);
  expect(fs.readFileSync(filePath, "utf8")).toBe("destination bytes");
});

it("requires an explicit boolean for the directory-change API", async () => {
  const f = await fixture();
  expect(() => f.previews.setPresetImageDir(f.target, "false" as never)).toThrow("是否复制");
  expect(f.store.getSettings().presetImageDir).toBe(path.join(env.root, "style-prompt-previews"));
});

it("rolls back target files and ignores legacy manifests when committing the settings fails", async () => {
  const f = await fixture();
  const { relocatePresetImageDirectory } = await import("./preset-image-directory");
  const manifest = path.join(f.target, "style", "manifest.json");
  fs.mkdirSync(path.dirname(manifest), { recursive: true });
  fs.writeFileSync(manifest, '{"version":1,"images":[]}');
  const before = fs.readFileSync(manifest, "utf8");
  expect(() => relocatePresetImageDirectory(f.store.getSettings(), f.target, () => { throw new Error("Disk full"); })).toThrow("Disk full");
  expect(fs.readFileSync(manifest, "utf8")).toBe(before);
  expect(fs.existsSync(path.join(f.target, "style", path.basename(f.styleImages[0].filePath)))).toBe(false);
  expect(fs.existsSync(f.styleImages[0].filePath)).toBe(true);
  expect(f.store.getSettings().presetImageDir).toBe(path.join(env.root, "style-prompt-previews"));
});
