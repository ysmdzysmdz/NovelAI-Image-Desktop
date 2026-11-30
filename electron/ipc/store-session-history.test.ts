import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ root: "" }));
vi.mock("electron", () => ({
  app: { isPackaged: false, getPath: () => env.root, getVersion: () => "test" },
  safeStorage: {},
  dialog: {},
  shell: {},
}));
afterEach(() => {
  if (env.root) fs.rmSync(env.root, { recursive: true, force: true });
  vi.resetModules();
});

it("keeps generation history in memory but omits it from disk and ignores legacy history on restart", async () => {
  env.root = fs.mkdtempSync(path.join(os.tmpdir(), "nai-session-history-"));
  const file = path.join(env.root, "novelai-image-desktop.json");
  fs.writeFileSync(file, JSON.stringify({ history: [{ id: "legacy" }] }));
  const store = await import("./store");
  const data = store.readStore();
  expect(data.history).toEqual([]);
  data.history.push({ id: "session" } as never);
  data.settings.language = "en-US";
  store.writeStore(data);
  expect(store.readStore().history).toEqual([{ id: "session" }]);
  const disk = JSON.parse(fs.readFileSync(file, "utf8"));
  expect(disk).not.toHaveProperty("history");
  expect(disk.settings.language).toBe("en-US");
  expect(disk).not.toHaveProperty("reverseHistory");
  expect(disk).not.toHaveProperty("convertHistory");
  vi.resetModules();
  const restarted = await import("./store");
  expect(restarted.readStore().history).toEqual([]);
  expect(restarted.readStore().settings.language).toBe("en-US");
});

it("excludes the retired image category even when an older caller requests it", async () => {
  env.root = fs.mkdtempSync(path.join(os.tmpdir(), "nai-backup-history-"));
  const { exportDataBackup } = await import("./data-backup");
  const result = await exportDataBackup({
    destination: "internal",
    categories: ["configuration", "imageHistory", "textHistory"] as never,
  });
  expect(result.ok).toBe(true);
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(fs.readFileSync(result.path!));
  expect(zip.file("data/configuration.json")).not.toBeNull();
  expect(zip.file("data/image-history.json")).toBeNull();
  expect(zip.file("data/text-history.json")).toBeNull();
  const manifest = JSON.parse(await zip.file("manifest.json")!.async("string"));
  expect(manifest.categories.map((item: { category: string }) => item.category)).toEqual(["configuration"]);
});

it("removes retired templates and translation settings from stores and old backups while preserving generation presets and tag settings", async () => {
  env.root = fs.mkdtempSync(path.join(os.tmpdir(), "nai-retired-templates-"));
  const file = path.join(env.root, "novelai-image-desktop.json");
  const generationPreset = {
    id: "generation", name: "Generation", prompt: "masterpiece, detailed", negativePrompt: "lowres",
    stylePrompt: "", createdAt: new Date(0).toISOString(), previewImages: [],
  };
  const retiredSettings = {
    promptTemplates: [{ id: "retired-template", name: "Template", prefix: "quality", suffix: "", negativePrompt: "blur" }],
    translateProvider: "ai", baiduAppId: "retired-app", baiduSecret: "enc:v1:retired-secret",
    translateAiApiUrl: "https://retired.example/v1", translateAiApiKey: "enc:v1:retired-key", translateAiModel: "retired-model",
    visionApiUrl: "https://retired.example/v1", visionApiKey: "enc:v1:locked-retired-key",
    visionApiModel: "retired-model", visionSystemPrompt: "old image prompt", proxyForAi: true,
    reversePromptTemplates: { tags: "custom image analysis", natural: "", mixed: "" },
    reversePromptTemplatesV45: { tags: "old V4.5 image analysis" },
    comicAnalyzePromptTemplates: { natural: "legacy storyboard" }, comicAnalyzePromptTemplate: "custom storyboard",
    reverseConvertDshEnabled: false, reverseConvertDshMode: "strict",
    reverseConvertPromptPresets: [{ id: "custom", systemPrompt: "retired preset" }],
    reverseConvertPromptPresetId: "custom",
    reversePromptMode: "mixed", reversePromptTemplateVersion: "v4.5", mcpForReverse: true,
    convertApiUrl: "https://retired.example/v1", convertApiKey: "enc:v1:retired-key", convertApiModel: "old",
    convertSystemPrompt: "retired prompt", convertMode: "mixed", convertPromptTemplateVersion: "v4.5",
    convertPromptTemplates: { tags: "retired" }, convertPromptTemplatesV45: { tags: "retired" }, mcpForConvert: true,
  };
  fs.writeFileSync(file, JSON.stringify({
    reverseHistory: [{ id: "retired" }], convertHistory: [{ id: "retired" }],
    settings: {
      ...retiredSettings, language: "en-US", fontFamily: "Saved font",
      positivePromptPresets: [generationPreset], tagServerUrl: "https://tags.example", proxyForTranslate: false,
    },
  }));
  const store = await import("./store");
  const data = store.readStore();
  const assertActiveSettings = () => {
    expect(store.getSettings()).toMatchObject({
      language: "en-US", fontFamily: "Saved font",
      positivePromptPresets: [generationPreset], tagServerUrl: "https://tags.example", proxyForTranslate: false,
    });
    for (const key of Object.keys(retiredSettings)) expect(store.getSettings()).not.toHaveProperty(key);
    expect(store.getSettings().credentialIssues).toEqual([]);
  };
  assertActiveSettings();
  expect(data).not.toHaveProperty("reverseHistory");
  expect(data).not.toHaveProperty("convertHistory");
  for (const key of Object.keys(retiredSettings)) {
    expect(() => store.setSetting(key as never, "obsolete" as never)).toThrow("Unknown setting");
  }
  // Saving data from an older caller must not restore retired fields.
  Object.assign(data.settings, retiredSettings);
  store.writeStore(data);
  const disk = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const key of Object.keys(retiredSettings)) expect(disk.settings).not.toHaveProperty(key);
  expect(disk.settings).not.toHaveProperty("positivePromptPresets");
  expect(JSON.parse(fs.readFileSync(path.join(store.getSettings().presetImageDir, "presets.json"), "utf8")).positivePromptPresets).toEqual([{ ...generationPreset, group: "Default" }]);
  assertActiveSettings();

  const { exportDataBackup, importDataBackup } = await import("./data-backup");
  const result = await exportDataBackup({ destination: "internal", categories: ["configuration", "apiCredentials"] });
  expect(result.ok, result.message).toBe(true);
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(fs.readFileSync(result.path!));
  const configuration = JSON.parse(await zip.file("data/configuration.json")!.async("string"));
  const credentials = JSON.parse(await zip.file("data/api-credentials.json")!.async("string"));
  for (const key of Object.keys(retiredSettings)) {
    expect(configuration).not.toHaveProperty(key);
    expect(credentials.settings).not.toHaveProperty(key);
  }
  expect(credentials.settings.tagServerUrl).toBe("https://tags.example");
  // Simulate an old archive containing retired templates and translation/vision credentials.
  zip.file("data/configuration.json", JSON.stringify({ ...configuration, ...retiredSettings }));
  zip.file("data/api-credentials.json", JSON.stringify({
    ...credentials, settings: { ...credentials.settings, ...retiredSettings },
  }));
  const legacyArchive = path.join(env.root, "legacy.naisbackup");
  fs.writeFileSync(legacyArchive, await zip.generateAsync({ type: "nodebuffer" }));
  store.setSetting("fontFamily", "Changed font");
  const imported = await importDataBackup({
    path: legacyArchive, categories: ["configuration", "apiCredentials"], confirmConfigurationOverwrite: true,
  });
  expect(imported.ok, imported.message).toBe(true);
  assertActiveSettings();
  vi.resetModules();
  const restarted = await import("./store");
  expect(restarted.getSettings().positivePromptPresets).toEqual([{ ...generationPreset, group: "Default" }]);
  for (const key of Object.keys(retiredSettings)) expect(restarted.getSettings()).not.toHaveProperty(key);
});
