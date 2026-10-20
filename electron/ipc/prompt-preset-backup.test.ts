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
  expect(store.getSettings().positivePromptPresets).toEqual([preset()]);
  expect(store.getSettings().stylePromptPresets).toEqual([
    expect.objectContaining({ name: "Style", prompt: "watercolor" }),
  ]);
  expect(JSON.parse(fs.readFileSync(path.join(env.root, "novelai-image-desktop.json"), "utf8")).settings)
    .not.toHaveProperty("promptTemplates");
});
