import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { PositivePromptPreset } from "../../src/shared/types";

const env = vi.hoisted(() => ({ root: "" }));
vi.mock("electron", () => ({
  app: { isPackaged: false, getPath: () => env.root, getVersion: () => "test" },
  safeStorage: {}, dialog: {}, shell: {},
}));

beforeEach(() => {
  vi.resetModules();
  env.root = fs.mkdtempSync(path.join(os.tmpdir(), "nai-prompt-preset-backup-"));
});
afterEach(() => {
  fs.rmSync(env.root, { recursive: true, force: true });
  vi.resetModules();
});

const preset = (overrides: Partial<PositivePromptPreset> = {}): PositivePromptPreset => ({
  id: "scene", name: "Scene", prompt: "blue coat", negativePrompt: "blur",
  stylePrompt: "artist:a, soft light", createdAt: "2026-09-30T00:00:00.000Z", previewImages: [],
  ...overrides,
});
async function exported() {
  const backup = await import("./data-backup");
  const result = await backup.exportDataBackup({ categories: ["promptPresets"], destination: "internal" });
  expect(result.ok).toBe(true);
  return { backup, result, zip: await JSZip.loadAsync(fs.readFileSync(result.path!)) };
}
async function restore(file: string) {
  const { importDataBackup } = await import("./data-backup");
  const result = await importDataBackup({ path: file, categories: ["promptPresets"], confirmConfigurationOverwrite: false });
  expect(result.ok, result.message).toBe(true);
  return result;
}

it("keeps name-only copies and their insertion order across restart", async () => {
  const store = await import("./store");
  const copy = preset({ id: "copy", prompt: "", negativePrompt: "", stylePrompt: "" });
  store.setSetting("positivePromptPresets", [preset(), copy, preset({ id: "next", name: "Next" })]);
  vi.resetModules();
  const restarted = await import("./store");
  expect(restarted.getSettings().positivePromptPresets.map(item => item.id)).toEqual(["scene", "copy", "next"]);
  expect(restarted.getSettings().positivePromptPresets[1]).toMatchObject(copy);
});

it("restores name-only copies from a backup", async () => {
  const store = await import("./store");
  const copy = preset({ id: "copy", prompt: "", negativePrompt: "", stylePrompt: "" });
  store.setSetting("positivePromptPresets", [copy]);
  const { result } = await exported();
  store.setSetting("positivePromptPresets", []);
  await restore(result.path!);
  expect(store.getSettings().positivePromptPresets).toHaveLength(1);
  expect(store.getSettings().positivePromptPresets[0]).toMatchObject(copy);
});

it("normalizes old/invalid styles to empty, retains style-only presets, and persists edits across restart", async () => {
  fs.writeFileSync(path.join(env.root, "novelai-image-desktop.json"), JSON.stringify({ settings: {
    positivePromptPresets: [preset({ stylePrompt: undefined }), preset({ id: "style-only", prompt: "", negativePrompt: "" }),
      { ...preset({ id: "invalid" }), stylePrompt: 123 }],
  } }));
  const store = await import("./store");
  expect(store.getSettings().positivePromptPresets.map(item => item.stylePrompt)).toEqual(["", "artist:a, soft light", ""]);
  store.setSetting("positivePromptPresets", [preset({ stylePrompt: "artist:b" })]);
  vi.resetModules();
  const restarted = await import("./store");
  expect(restarted.getSettings().positivePromptPresets[0].stylePrompt).toBe("artist:b");
});

it("retains character-only presets, repairs invalid character data, and preserves legacy absence across restart", async () => {
  const characters = [
    { prompt: "  1girl, blue hair\n", negativePrompt: " red hair ", useCoords: true, x: 0, y: 1 },
    { prompt: "1boy", negativePrompt: "", useCoords: false, x: 0.75, y: 0.25 },
  ];
  fs.writeFileSync(path.join(env.root, "novelai-image-desktop.json"), JSON.stringify({ settings: {
    positivePromptPresets: [
      preset(),
      preset({ id: "characters", prompt: "", negativePrompt: "", stylePrompt: "", charCaptions: characters }),
      { ...preset({ id: "invalid" }), charCaptions: [null, { prompt: "keep me", negativePrompt: 42, useCoords: "yes", x: -2, y: 9 }] },
      preset({ id: "empty", charCaptions: [] }),
    ],
  } }));
  const store = await import("./store");
  const presets = store.getSettings().positivePromptPresets;
  expect(presets).toHaveLength(4);
  expect(presets[0]).not.toHaveProperty("charCaptions");
  expect(presets[1].charCaptions).toEqual(characters);
  expect(presets[2].charCaptions).toEqual([
    { prompt: "keep me", negativePrompt: "", useCoords: false, x: 0, y: 1 },
  ]);
  expect(presets[3].charCaptions).toEqual([]);
  store.setSetting("positivePromptPresets", presets.map(item => item.id === "characters"
    ? { ...item, charCaptions: [...characters].reverse() } : item));
  const storedLibrary = JSON.parse(fs.readFileSync(path.join(store.getSettings().presetImageDir, "presets.json"), "utf8"));
  expect(storedLibrary.positivePromptPresets[1].charCaptions).toEqual([...characters].reverse());
  vi.resetModules();
  const restarted = await import("./store");
  expect(restarted.getSettings().positivePromptPresets[1].charCaptions).toEqual([...characters].reverse());
  expect(restarted.getSettings().positivePromptPresets[0]).not.toHaveProperty("charCaptions");
});

it("round-trips character prompts, coordinates, order and character-only presets through backup archives", async () => {
  const store = await import("./store");
  const charCaptions = [
    { prompt: "1girl, blue hair\n", negativePrompt: " red hair ", useCoords: true, x: 0, y: 1 },
    { prompt: "1boy", negativePrompt: "blur", useCoords: true, x: 1, y: 0 },
  ];
  store.setSetting("positivePromptPresets", [
    preset({ charCaptions }),
    preset({ id: "characters-only", name: "Characters", prompt: "", negativePrompt: "", stylePrompt: "", charCaptions }),
    preset({ id: "negative-only", name: "Character negative", prompt: "", negativePrompt: "", stylePrompt: "",
      charCaptions: [{ prompt: "", negativePrompt: "extra arms", useCoords: false, x: 0.5, y: 0.5 }] }),
    preset({ id: "legacy", name: "Legacy" }),
  ]);
  const { result, zip } = await exported();
  const payload = JSON.parse(await zip.file("data/prompt-presets.json")!.async("string"));
  expect(payload.positivePromptPresets[0].charCaptions).toEqual(charCaptions);
  expect(payload.positivePromptPresets[3]).not.toHaveProperty("charCaptions");
  store.setSetting("positivePromptPresets", []);
  await restore(result.path!);
  const restored = store.getSettings().positivePromptPresets;
  expect(restored).toHaveLength(4);
  expect(restored[0]).toMatchObject({ prompt: "blue coat", negativePrompt: "blur", stylePrompt: "artist:a, soft light", charCaptions });
  expect(restored[1]).toMatchObject({ prompt: "", negativePrompt: "", stylePrompt: "", charCaptions });
  expect(restored[2].charCaptions?.[0].negativePrompt).toBe("extra arms");
  expect(restored[3]).not.toHaveProperty("charCaptions");
});

it("keeps distinct character prompt variants during merge and deduplicates repeated imports", async () => {
  const store = await import("./store");
  const first = { prompt: "1girl", negativePrompt: "red hair", useCoords: true, x: 0, y: 1 };
  const second = { prompt: "1boy", negativePrompt: "blur", useCoords: true, x: 1, y: 0 };
  store.setSetting("positivePromptPresets", [preset({ charCaptions: [first, second] })]);
  const { result } = await exported();
  store.setSetting("positivePromptPresets", [
    preset({ charCaptions: [second, first] }),
    preset({ id: "negative", name: "Scene (1)", charCaptions: [{ ...first, negativePrompt: "blue hair" }, second] }),
    preset({ id: "position", name: "Scene (2)", charCaptions: [{ ...first, x: 0.5 }, second] }),
  ]);
  await restore(result.path!);
  expect(store.getSettings().positivePromptPresets).toHaveLength(4);
  expect(store.getSettings().positivePromptPresets[3].charCaptions).toEqual([first, second]);
  await restore(result.path!);
  expect(store.getSettings().positivePromptPresets).toHaveLength(4);

  store.setSetting("positivePromptPresets", [preset()]);
  const legacy = await exported();
  store.setSetting("positivePromptPresets", [preset({ charCaptions: [] })]);
  await restore(legacy.result.path!);
  expect(store.getSettings().positivePromptPresets).toHaveLength(2);
  expect(store.getSettings().positivePromptPresets[0].charCaptions).toEqual([]);
  expect(store.getSettings().positivePromptPresets[1]).not.toHaveProperty("charCaptions");
  await restore(legacy.result.path!);
  expect(store.getSettings().positivePromptPresets).toHaveLength(2);
});

it("round-trips all three prompts and reference images through the actual backup archive", async () => {
  const store = await import("./store");
  const imagePath = path.join(env.root, "reference.png");
  const imageBytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jfFcAAAAASUVORK5CYII=", "base64");
  fs.writeFileSync(imagePath, imageBytes);
  store.setSetting("positivePromptPresets", [preset({ previewImages: [{ id: "reference", name: "Reference", filePath: imagePath, fileUrl: "", createdAt: "2026-09-30T00:00:00.000Z" }] }), preset({ id: "style-only", name: "Style", prompt: "", negativePrompt: "" })]);
  const { result, zip } = await exported();
  const payload = JSON.parse(await zip.file("data/prompt-presets.json")!.async("string"));
  expect(payload.positivePromptPresets[0].stylePrompt).toBe("artist:a, soft light");
  expect(payload.positivePromptPresets[0].previewImages[0].asset).toBeTruthy();
  store.setSetting("positivePromptPresets", []);
  await restore(result.path!);
  const restored = store.getSettings().positivePromptPresets;
  expect(restored).toHaveLength(2);
  expect(restored[0]).toMatchObject({ prompt: "blue coat", negativePrompt: "blur", stylePrompt: "artist:a, soft light" });
  expect(fs.readFileSync(restored[0].previewImages![0].filePath)).toEqual(imageBytes);
  expect(restored[1]).toMatchObject({ prompt: "", negativePrompt: "", stylePrompt: "artist:a, soft light" });
});

it("round-trips all three rating dimensions and migrates legacy backup scores once", async () => {
  const store = await import("./store");
  const base = { name: "Rated style", prompt: "watercolor", group: "Default", createdAt: "2026-09-30T00:00:00.000Z", previewImages: [] };
  store.setSetting("stylePromptPresets", [
    { ...base, id: "rated", rating: 3, aestheticRating: 2, sunRating: 1, ratingVersion: 2 },
    { ...base, id: "legacy", name: "Legacy style" },
  ]);
  const { zip } = await exported();
  const payload = JSON.parse(await zip.file("data/prompt-presets.json")!.async("string"));
  expect(payload.stylePromptPresets[0]).toMatchObject({ rating: 3, aestheticRating: 2, sunRating: 1, ratingVersion: 2 });
  for (const key of ["rating", "aestheticRating", "sunRating", "ratingVersion"]) delete payload.stylePromptPresets[1][key];
  for (const rating of [1, 2, 3, 4, 5]) payload.stylePromptPresets.push({ ...base, id: `old-${rating}`, name: `Old ${rating}`, prompt: `old style ${rating}`, rating });
  zip.file("data/prompt-presets.json", JSON.stringify(payload));
  const file = path.join(env.root, "ratings.naisbackup");
  fs.writeFileSync(file, await zip.generateAsync({ type: "nodebuffer" }));
  store.setSetting("stylePromptPresets", []);
  await restore(file);
  expect(store.getSettings().stylePromptPresets.map(preset => preset.rating)).toEqual([3, 0, 1, 1, 1, 2, 3]);
  expect(store.getSettings().stylePromptPresets.map(preset => preset.aestheticRating)).toEqual([2, 0, 0, 0, 0, 0, 0]);
  expect(store.getSettings().stylePromptPresets.map(preset => preset.sunRating)).toEqual([1, 0, 0, 0, 0, 0, 0]);
  const { result } = await exported();
  store.setSetting("stylePromptPresets", []);
  await restore(result.path!);
  expect(store.getSettings().stylePromptPresets.map(preset => preset.rating)).toEqual([3, 0, 1, 1, 1, 2, 3]);
  expect(store.getSettings().stylePromptPresets[0].aestheticRating).toBe(2);
  expect(store.getSettings().stylePromptPresets[0].sunRating).toBe(1);
});

it("preserves same-name/id presets with different styles and does not duplicate a repeat import", async () => {
  const store = await import("./store");
  store.setSetting("positivePromptPresets", [preset()]);
  const { result } = await exported();
  store.setSetting("positivePromptPresets", [preset({ stylePrompt: "artist:b" })]);
  await restore(result.path!);
  const restored = store.getSettings().positivePromptPresets;
  expect(restored.map(item => item.stylePrompt)).toEqual(["artist:b", "artist:a, soft light"]);
  expect(new Set(restored.map(item => item.id)).size).toBe(2);
  expect(new Set(restored.map(item => item.name)).size).toBe(2);
  await restore(result.path!);
  expect(store.getSettings().positivePromptPresets).toHaveLength(2);
});

it("restores legacy archives with no style field as empty style prompts", async () => {
  const store = await import("./store");
  store.setSetting("positivePromptPresets", [preset()]);
  const { zip } = await exported();
  const payload = JSON.parse(await zip.file("data/prompt-presets.json")!.async("string"));
  delete payload.positivePromptPresets[0].stylePrompt;
  zip.file("data/prompt-presets.json", JSON.stringify(payload));
  const legacyPath = path.join(env.root, "legacy.naisbackup");
  fs.writeFileSync(legacyPath, await zip.generateAsync({ type: "nodebuffer" }));
  store.setSetting("positivePromptPresets", []);
  await restore(legacyPath);
  expect(store.getSettings().positivePromptPresets[0].stylePrompt).toBe("");
});

it("omits retired templates from exports and ignores legacy template payloads while restoring active presets", async () => {
  const store = await import("./store");
  store.setSetting("positivePromptPresets", [preset()]);
  store.setSetting("stylePromptPresets", [{
    id: "style", name: "Style", prompt: "watercolor", group: "Default",
    createdAt: "2026-09-30T00:00:00.000Z", previewImages: [],
  }]);
  const { result, zip } = await exported();
  const payload = JSON.parse(await zip.file("data/prompt-presets.json")!.async("string"));
  expect(payload).not.toHaveProperty("promptTemplates");
  expect(result.categories).toEqual([expect.objectContaining({ category: "promptPresets", items: 2 })]);

  // Older archives may still carry this field, including entries that would
  // fail the old importer. It must have no effect on supported presets.
  payload.promptTemplates = [
    { id: "retired", name: "Template", prefix: "quality", suffix: "detail", negativePrompt: "blur" },
    null,
  ];
  zip.file("data/prompt-presets.json", JSON.stringify(payload));
  const legacyPath = path.join(env.root, "legacy-templates.naisbackup");
  fs.writeFileSync(legacyPath, await zip.generateAsync({ type: "nodebuffer" }));
  store.setSetting("positivePromptPresets", []);
  store.setSetting("stylePromptPresets", []);
  const restored = await restore(legacyPath);
  expect(restored.imported).toBe(2);
  expect(store.getSettings()).not.toHaveProperty("promptTemplates");
  expect(store.getSettings().positivePromptPresets).toEqual([{ ...preset(), group: "Default" }]);
  expect(store.getSettings().stylePromptPresets).toEqual([
    expect.objectContaining({ name: "Style", prompt: "watercolor" }),
  ]);
  expect(JSON.parse(fs.readFileSync(path.join(env.root, "novelai-image-desktop.json"), "utf8")).settings)
    .not.toHaveProperty("promptTemplates");
});
