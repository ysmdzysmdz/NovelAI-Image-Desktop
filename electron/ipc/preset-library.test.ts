import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ root: "" }));
vi.mock("electron", () => ({
  app: { isPackaged: false, getVersion: () => "test", getPath: (name: string) =>
    name === "exe" ? path.join(env.root, "installed", "app.exe") : env.root },
  safeStorage: {}, dialog: {}, shell: {},
}));
beforeEach(() => {
  vi.resetModules();
  env.root = fs.mkdtempSync(path.join(os.tmpdir(), "nai-preset-library-"));
});
afterEach(() => {
  vi.restoreAllMocks();
  const root = path.resolve(env.root);
  if (path.dirname(root) !== path.resolve(os.tmpdir()) || !path.basename(root).startsWith("nai-preset-library-")) throw new Error("Unexpected test directory");
  fs.rmSync(root, { recursive: true, force: true });
  vi.resetModules();
});

const style = { id: "style", name: "Style", prompt: "artist:a\nsoft lighting", group: "Custom", createdAt: new Date(0).toISOString(), previewImages: [] };
const prompt = { id: "scene", name: "Scene", prompt: "landscape\nblue sky", negativePrompt: "blur", stylePrompt: "watercolor", createdAt: new Date(0).toISOString(), previewImages: [] };
const configFile = () => path.join(env.root, "novelai-image-desktop.json");
const libraryRoot = () => path.join(env.root, "style-prompt-previews");
const libraryFile = () => path.join(libraryRoot(), "presets.json");

it("persists random artist default selections in the configuration across restarts", async () => {
  const store = await import("./store");
  store.setSetting("randomArtistDefaultGroups", ["Default", "Custom"]);
  const keyword = { text: "artist:b", position: "start" as const, weightMin: 0.3, weightMax: 0.8 };
  const keywords = [keyword, { ...keyword, text: "artist:a", position: "end" as const }];
  store.setSetting("randomArtistKeywordDefault", keywords);
  const conditions = { ratings: { rating: { comparison: "=" as const, value: 3 }, aestheticRating: { comparison: "≥" as const, value: 1 }, sunRating: { comparison: "≤" as const, value: 2 } }, keywords: [{ mode: "exclude" as const, text: "sketch" }], countMin: 2, countMax: 4, weightMin: 0.4, weightMax: 0.9 };
  store.setSetting("randomArtistGroupDefaults", { Custom: conditions });
  expect(JSON.parse(fs.readFileSync(configFile(), "utf8")).settings.randomArtistGroupDefaults).toEqual({ Custom: conditions });
  expect(JSON.parse(fs.readFileSync(configFile(), "utf8")).settings.randomArtistDefaultGroups).toEqual(["Default", "Custom"]);
  vi.resetModules();
  const restarted = await import("./store");
  expect(restarted.getSettings().randomArtistDefaultGroups).toEqual(["Default", "Custom"]);
  expect(restarted.getSettings().randomArtistKeywordDefault).toEqual(keywords);
  expect(restarted.getSettings().randomArtistGroupDefaults).toEqual({ Custom: conditions });
});
function legacyFile() {
  fs.writeFileSync(configFile(), JSON.stringify({ settings: { fontFamily: "Keep", stylePromptPresets: [style], positivePromptPresets: [prompt], stylePromptPresetGroups: ["Default", "Custom", "Empty group"] } }));
}

it("migrates metadata and empty groups on first read and removes preset fields from main configuration", async () => {
  legacyFile();
  const store = await import("./store");
  expect(store.getSettings().stylePromptPresets).toEqual([{ ...style, rating: 0, aestheticRating: 0, sunRating: 0, ratingVersion: 2 }]);
  expect(store.getSettings().positivePromptPresets).toEqual([{ ...prompt, group: "Default" }]);
  const library = JSON.parse(fs.readFileSync(libraryFile(), "utf8"));
  expect(library).toMatchObject({ version: 1, stylePromptPresets: [style], positivePromptPresets: [prompt], stylePromptPresetGroups: ["Default", "Custom", "Empty group"] });
  const config = JSON.parse(fs.readFileSync(configFile(), "utf8"));
  expect(config.settings.fontFamily).toBe("Keep");
  for (const key of ["stylePromptPresets", "positivePromptPresets", "stylePromptPresetGroups", "positivePromptPresetGroups"]) expect(config.settings).not.toHaveProperty(key);
  expect(fs.existsSync(`${configFile()}.bak`)).toBe(true);
  vi.resetModules();
  const restarted = await import("./store");
  expect(restarted.getSettings().stylePromptPresets).toEqual([{ ...style, rating: 0, aestheticRating: 0, sunRating: 0, ratingVersion: 2 }]);
  expect(restarted.getSettings().positivePromptPresets).toEqual([{ ...prompt, group: "Default" }]);
});

it("normalizes legacy ratings and retains saved scores after a restart", async () => {
  const ratings = [undefined, null, -2, 1, 2, 3, 4, 5, 2.6, 9, "4"];
  fs.writeFileSync(configFile(), JSON.stringify({ settings: {
    stylePromptPresets: ratings.map((rating, index) => ({ ...style, id: `style-${index}`, rating })),
  } }));
  const store = await import("./store");
  expect(store.getSettings().stylePromptPresets.map(preset => preset.rating)).toEqual([0, 0, 0, 1, 1, 1, 2, 3, 1, 3, 0]);
  expect(store.getSettings().stylePromptPresets.every(preset => preset.aestheticRating === 0 && preset.sunRating === 0 && preset.ratingVersion === 2)).toBe(true);
  store.setSetting("stylePromptPresets", [{ ...style, rating: 3, aestheticRating: 2, sunRating: 1, ratingVersion: 2 }]);
  expect(JSON.parse(fs.readFileSync(libraryFile(), "utf8")).stylePromptPresets[0]).toMatchObject({ rating: 3, aestheticRating: 2, sunRating: 1, ratingVersion: 2 });
  vi.resetModules();
  const restarted = await import("./store");
  expect(restarted.getSettings().stylePromptPresets[0]).toMatchObject({ rating: 3, aestheticRating: 2, sunRating: 1, ratingVersion: 2 });
  restarted.setSetting("stylePromptPresets", [{ ...restarted.getSettings().stylePromptPresets[0], rating: 0 }]);
  vi.resetModules();
  expect((await import("./store")).getSettings().stylePromptPresets[0]).toMatchObject({ rating: 0, aestheticRating: 2, sunRating: 1 });
  const cleared = await import("./store");
  cleared.setSetting("stylePromptPresets", [{ ...cleared.getSettings().stylePromptPresets[0], sunRating: 0 }]);
  vi.resetModules();
  expect((await import("./store")).getSettings().stylePromptPresets[0]).toMatchObject({ rating: 0, aestheticRating: 2, sunRating: 0 });
});

it("migrates five-star scores from a standalone library once and keeps both dimensions after unrelated saves", async () => {
  fs.mkdirSync(libraryRoot(), { recursive: true });
  fs.writeFileSync(libraryFile(), JSON.stringify({ version: 1, stylePromptPresetGroups: ["Default"],
    positivePromptPresets: [], stylePromptPresets: [1, 2, 3, 4, 5].map(rating => ({ ...style, id: `style-${rating}`, rating })) }));
  const store = await import("./store");
  expect(store.getSettings().stylePromptPresets.map(preset => preset.rating)).toEqual([1, 1, 1, 2, 3]);
  store.setSetting("fontFamily", "Saved after migration");
  vi.resetModules();
  const restarted = await import("./store");
  expect(restarted.getSettings().stylePromptPresets.map(preset => preset.rating)).toEqual([1, 1, 1, 2, 3]);
  expect(restarted.getSettings().stylePromptPresets.every(preset => preset.aestheticRating === 0 && preset.ratingVersion === 2)).toBe(true);
});

it("keeps presets without images and persists later edits only in the library", async () => {
  const store = await import("./store");
  store.setSetting("stylePromptPresets", [style]);
  store.setSetting("positivePromptPresets", [prompt]);
  store.setSetting("stylePromptPresetGroups", ["Default", "Custom", "Empty group"]);
  store.setSetting("fontFamily", "Edited font");
  expect(JSON.parse(fs.readFileSync(configFile(), "utf8")).settings).not.toHaveProperty("positivePromptPresets");
  expect(JSON.parse(fs.readFileSync(libraryFile(), "utf8")).positivePromptPresets[0]).toEqual({ ...prompt, group: "Default" });
  vi.resetModules();
  const restarted = await import("./store");
  expect(restarted.getSettings().positivePromptPresets).toEqual([{ ...prompt, group: "Default" }]);
  expect(restarted.getSettings().stylePromptPresetGroups).toContain("Empty group");
});

it("keeps reordered groups, including the default and empty groups, after a restart", async () => {
  const store = await import("./store");
  store.setSetting("stylePromptPresets", [style]);
  const groups = ["Empty group", "Custom", "Default"];
  store.setSetting("stylePromptPresetGroups", groups);
  const promptGroups = ["Scenes", "Default", "Empty"];
  store.setSetting("positivePromptPresetGroups", promptGroups);
  store.setSetting("positivePromptPresets", [{ ...prompt, group: "Scenes" }]);
  expect(JSON.parse(fs.readFileSync(libraryFile(), "utf8")).stylePromptPresetGroups).toEqual(groups);
  vi.resetModules();
  const restarted = await import("./store");
  expect(restarted.getSettings().stylePromptPresetGroups).toEqual(groups);
  expect(restarted.getSettings().positivePromptPresetGroups).toEqual(promptGroups);
  expect(restarted.getSettings().positivePromptPresets[0].group).toBe("Scenes");
  expect(restarted.getSettings().stylePromptPresets[0]).toMatchObject(style);
});

it("stores portable image names and loads a copied directory on another profile", async () => {
  const store = await import("./store");
  const previews = await import("./style-preset-images");
  const source = path.join(env.root, "original.png");
  fs.writeFileSync(source, "preview bytes");
  const images = previews.copyStylePromptPreviewImages([source], "style", 3);
  store.setSetting("stylePromptPresets", [{ ...style, previewImages: images }]);
  store.setSetting("positivePromptPresets", [prompt]);
  const raw = fs.readFileSync(libraryFile(), "utf8");
  expect(raw).not.toContain("filePath");
  expect(raw).not.toContain("fileUrl");
  expect(raw).not.toContain(env.root.replaceAll("\\", "\\\\"));
  const portable = path.join(env.root, "portable-library");
  fs.cpSync(libraryRoot(), portable, { recursive: true });
  const { readPresetLibrary } = await import("./preset-library");
  const loaded = readPresetLibrary(portable)!;
  expect(loaded.stylePromptPresets[0].prompt).toBe(style.prompt);
  const image = loaded.stylePromptPresets[0].previewImages![0];
  expect(image.filePath).toBe(path.join(portable, "style", `${images[0].id}.png`));
  expect(fs.readFileSync(image.filePath, "utf8")).toBe("preview bytes");
  store.setSetting("presetImageDir", portable, { copyExisting: false });
  expect(store.getSettings().positivePromptPresets).toEqual([{ ...prompt, group: "Default" }]);
  expect(store.getSettings().stylePromptPresets[0].previewImages![0].filePath).toBe(image.filePath);
});

it("copies legacy external image references into the preset directory", async () => {
  legacyFile();
  const external = path.join(env.root, "legacy-preview.jpg");
  fs.writeFileSync(external, "legacy bytes");
  const data = JSON.parse(fs.readFileSync(configFile(), "utf8"));
  data.settings.stylePromptPresets[0].previewImages = [{ id: "preview", name: "Legacy", filePath: external, fileUrl: "", createdAt: new Date(0).toISOString() }];
  fs.writeFileSync(configFile(), JSON.stringify(data));
  const store = await import("./store");
  const image = store.getSettings().stylePromptPresets[0].previewImages![0];
  expect(image.filePath).toBe(path.join(libraryRoot(), "style", "preview.jpg"));
  expect(fs.readFileSync(image.filePath, "utf8")).toBe("legacy bytes");
  expect(fs.readFileSync(external, "utf8")).toBe("legacy bytes");
});

it("persists imports and deletions in presets.json for both preset types without manifests", async () => {
  const store = await import("./store");
  const previews = await import("./style-preset-images");
  store.setSetting("stylePromptPresets", [style]);
  store.setSetting("positivePromptPresets", [prompt]);
  const source = path.join(env.root, "original-reference.png");
  fs.writeFileSync(source, "preview bytes");
  const [styleImage] = previews.copyStylePromptPreviewImages([source], "style", 3);
  const [promptImage] = previews.copyStylePromptPreviewImages([source], "positive-prompt-scene", 3);
  // Backend imports must survive even if the renderer never saves its response.
  vi.resetModules();
  const restarted = await import("./store");
  const restoredPreviews = await import("./style-preset-images");
  expect(restarted.getSettings().stylePromptPresets[0].previewImages).toEqual([styleImage]);
  expect(restarted.getSettings().positivePromptPresets[0].previewImages).toEqual([promptImage]);
  for (const [storageId, image] of [["style", styleImage], ["positive-prompt-scene", promptImage]] as const) {
    const directory = path.dirname(image.filePath);
    expect(fs.readdirSync(directory)).toEqual([path.basename(image.filePath)]);
    // Old files, including malformed manifests, cannot affect metadata or slots.
    const legacy = path.join(directory, "manifest.json");
    fs.writeFileSync(legacy, "{broken legacy manifest");
    expect(restoredPreviews.reconcileStylePromptPreviewImages(storageId)).toEqual([image]);
    expect(fs.readFileSync(legacy, "utf8")).toBe("{broken legacy manifest");
    fs.unlinkSync(legacy);
  }
  const { shell } = await import("electron");
  shell.trashItem = vi.fn(async file => fs.renameSync(file, `${file}.recycled`));
  await restoredPreviews.deleteStylePromptPresetImage("style", styleImage.id);
  await restoredPreviews.deleteStylePromptPresetImage("positive-prompt-scene", promptImage.id);
  vi.resetModules();
  const deleted = await import("./store");
  expect(deleted.getSettings().stylePromptPresets[0].previewImages).toEqual([]);
  expect(deleted.getSettings().positivePromptPresets[0].previewImages).toEqual([]);
  expect(fs.readFileSync(source, "utf8")).toBe("preview bytes");
  expect(fs.existsSync(path.join(path.dirname(styleImage.filePath), "manifest.json"))).toBe(false);
  expect(fs.existsSync(path.join(path.dirname(promptImage.filePath), "manifest.json"))).toBe(false);
});

it("rolls back imported copies when saving the preset library fails", async () => {
  const store = await import("./store");
  const previews = await import("./style-preset-images");
  store.setSetting("stylePromptPresets", [style]);
  const before = fs.readFileSync(libraryFile());
  const source = path.join(env.root, "reference.png");
  fs.writeFileSync(source, "original bytes");
  const rename = fs.renameSync.bind(fs);
  vi.spyOn(fs, "renameSync").mockImplementation((from, to) => {
    if (String(to) === libraryFile()) throw new Error("Library write failed");
    return rename(from, to);
  });
  expect(() => previews.copyStylePromptPreviewImages([source], "style", 3)).toThrow("Library write failed");
  expect(fs.readdirSync(path.join(libraryRoot(), "style"))).toEqual([]);
  expect(store.getSettings().stylePromptPresets[0].previewImages).toEqual([]);
  expect(fs.readFileSync(libraryFile())).toEqual(before);
  expect(fs.readFileSync(source, "utf8")).toBe("original bytes");
});

it("uses the existing library instead of reviving stale presets from a configuration backup", async () => {
  legacyFile();
  const store = await import("./store");
  store.getSettings();
  store.setSetting("positivePromptPresets", []);
  fs.writeFileSync(configFile(), "{broken");
  fs.writeFileSync(`${configFile()}.bak`, JSON.stringify({ settings: { positivePromptPresets: [prompt] } }));
  vi.resetModules();
  const restarted = await import("./store");
  expect(restarted.getSettings().positivePromptPresets).toEqual([]);
  expect(JSON.parse(fs.readFileSync(configFile(), "utf8")).settings).not.toHaveProperty("positivePromptPresets");
});

it("recovers a corrupt library from its last valid snapshot", async () => {
  const store = await import("./store");
  store.setSetting("stylePromptPresets", [style]);
  store.setSetting("stylePromptPresets", [{ ...style, name: "Edited" }]);
  fs.writeFileSync(libraryFile(), "{broken");
  vi.resetModules();
  const restarted = await import("./store");
  expect(restarted.getSettings().stylePromptPresets[0].name).toBe("Style");
  expect(JSON.parse(fs.readFileSync(libraryFile(), "utf8")).stylePromptPresets[0].name).toBe("Style");
});

it("reports an unreadable library without replacing it or the application settings", async () => {
  const store = await import("./store");
  store.setSetting("stylePromptPresets", [style]);
  const config = fs.readFileSync(configFile());
  for (const file of [libraryFile(), `${libraryFile()}.bak`, `${libraryFile()}.bak2`]) fs.writeFileSync(file, "{broken");
  vi.resetModules();
  const restarted = await import("./store");
  expect(() => restarted.getSettings()).toThrow("预设库读取失败");
  expect(fs.readFileSync(configFile())).toEqual(config);
  expect(fs.readFileSync(libraryFile(), "utf8")).toBe("{broken");
});

it("keeps legacy metadata in the configuration when migration cannot save the library", async () => {
  legacyFile();
  const before = fs.readFileSync(configFile());
  const rename = fs.renameSync.bind(fs);
  vi.spyOn(fs, "renameSync").mockImplementation((from, to) => {
    if (String(to) === libraryFile()) throw new Error("Library write failed");
    return rename(from, to);
  });
  const store = await import("./store");
  expect(() => store.getSettings()).toThrow("Library write failed");
  expect(fs.readFileSync(configFile())).toEqual(before);
  expect(fs.existsSync(libraryFile())).toBe(false);
});

it("rolls back the library and runtime state when saving the configuration fails", async () => {
  const store = await import("./store");
  store.setSetting("stylePromptPresets", [style]);
  const before = fs.readFileSync(libraryFile());
  const rename = fs.renameSync.bind(fs);
  vi.spyOn(fs, "renameSync").mockImplementation((from, to) => {
    if (String(to) === configFile()) throw new Error("Config write failed");
    return rename(from, to);
  });
  expect(() => store.setSetting("stylePromptPresets", [{ ...style, name: "Unsaved" }])).toThrow("Config write failed");
  expect(fs.readFileSync(libraryFile())).toEqual(before);
  expect(store.getSettings().stylePromptPresets[0].name).toBe("Style");
});

it("loads the independent library when application settings must be rebuilt", async () => {
  const store = await import("./store");
  store.setSetting("positivePromptPresets", [prompt]);
  for (const file of [configFile(), `${configFile()}.bak`, `${configFile()}.bak2`]) if (fs.existsSync(file)) fs.unlinkSync(file);
  vi.resetModules();
  const restarted = await import("./store");
  expect(restarted.getSettings().positivePromptPresets).toEqual([{ ...prompt, group: "Default" }]);
});
