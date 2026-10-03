import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ root: "" }));
vi.mock("electron", () => ({
  app: {
    isPackaged: false,
    getPath: (name: string) => name === "exe"
      ? path.join(env.root, "installed", "app.exe")
      : name === "pictures" ? path.join(env.root, "Pictures") : env.root,
    getVersion: () => "test",
  },
  safeStorage: {}, dialog: {}, shell: {},
}));

beforeEach(() => {
  vi.resetModules();
  env.root = fs.mkdtempSync(path.join(os.tmpdir(), "nai-retired-settings-"));
});
afterEach(() => {
  const directory = path.resolve(env.root);
  if (path.dirname(directory) !== path.resolve(os.tmpdir()) || !path.basename(directory).startsWith("nai-retired-settings-")) {
    throw new Error("Unexpected test directory.");
  }
  fs.rmSync(directory, { recursive: true, force: true });
  vi.resetModules();
});

it("drops retired model, image-analysis, and template settings while retaining active presets and recovery data", async () => {
  const file = path.join(env.root, "novelai-image-desktop.json");
  const recovery = { id: "recovery", status: "recovered", sourcePaths: ["keep"], targetPath: "outside", copiedFiles: 1 };
  fs.writeFileSync(file, JSON.stringify({ settings: {
    agentApiBaseUrl: "https://retired.invalid/v1", agentApiKey: "enc:v1:retired", agentContextWindow: 32768,
    visionApiModel: "custom-vision", reverseConvertPromptPresets: [], language: "en-US",
    promptTemplates: [{ id: "generation", name: "Keep", prefix: "quality", suffix: "", negativePrompt: "lowres" }],
    positivePromptPresets: [{ id: "generation", name: "Keep", prompt: "quality" }],
    outputMigrationNotice: recovery, protectedOutputPaths: ["keep"],
  } }));
  const store = await import("./store");
  expect(store.getSettings()).toMatchObject({
    language: "en-US",
    positivePromptPresets: [{ id: "generation", name: "Keep", prompt: "quality" }],
    outputMigrationNotice: recovery, protectedOutputPaths: ["keep"],
  });
  expect(Object.keys(store.getSettings()).filter(key => key.startsWith("agent"))).toEqual([]);
  expect(store.getSettings().credentialIssues).toEqual([]);
  expect(store.getSettings()).not.toHaveProperty("visionApiModel");
  expect(store.getSettings()).not.toHaveProperty("reverseConvertPromptPresets");
  expect(store.getSettings()).not.toHaveProperty("promptTemplates");
  expect(() => store.setSetting("agentApiKey" as never, "obsolete" as never)).toThrow("Unknown setting");
  expect(() => store.setSetting("promptTemplates" as never, [] as never)).toThrow("Unknown setting");
  store.setSetting("fontFamily", "Shared font");
  const persisted = JSON.parse(fs.readFileSync(file, "utf8")).settings;
  expect(persisted).not.toHaveProperty("agentApiKey");
  expect(persisted).not.toHaveProperty("promptTemplates");
  expect(persisted).toMatchObject({ outputMigrationNotice: recovery, protectedOutputPaths: ["keep"] });
  store.setSetting("outputMigrationNotice", null);
  expect(store.getSettings().outputMigrationNotice).toBeNull();
});

it("omits the retired backup category and ignores it when importing an older archive", async () => {
  const store = await import("./store");
  const backup = await import("./data-backup");
  const legacyFile = path.join(env.root, "LangbaiWorkspace", "agent-workspace.json");
  fs.mkdirSync(path.dirname(legacyFile), { recursive: true });
  fs.writeFileSync(legacyFile, "legacy data to preserve");
  store.setSetting("fontFamily", "Imported shared font");
  const exported = await backup.exportDataBackup({
    destination: "internal", categories: ["configuration", "agentWorkspace"] as never,
  });
  expect(exported.ok, exported.message).toBe(true);
  const zip = await JSZip.loadAsync(fs.readFileSync(exported.path!));
  expect(zip.file("data/agent-workspace.json")).toBeNull();
  const manifest = JSON.parse(await zip.file("manifest.json")!.async("string"));
  expect(manifest.categories.map((item: { category: string }) => item.category)).toEqual(["configuration"]);

  // Simulate an older archive containing both valid shared configuration and
  // the retired chat category. Only supported configuration should be restored.
  manifest.categories.push({ category: "agentWorkspace", items: 1, bytes: 0 });
  zip.file("manifest.json", JSON.stringify(manifest));
  const configuration = JSON.parse(await zip.file("data/configuration.json")!.async("string"));
  configuration.agentApiKey = "obsolete";
  configuration.agentApiModel = "retired-model";
  zip.file("data/configuration.json", JSON.stringify(configuration));
  zip.file("data/agent-workspace.json", "invalid retired payload");
  const archivePath = path.join(env.root, "legacy.naisbackup");
  fs.writeFileSync(archivePath, await zip.generateAsync({ type: "nodebuffer" }));
  store.setSetting("fontFamily", "Current font");
  const imported = await backup.importDataBackup({
    path: archivePath, categories: ["configuration", "agentWorkspace"] as never,
    confirmConfigurationOverwrite: true,
  });
  expect(imported.ok, imported.message).toBe(true);
  expect(store.getSettings().fontFamily).toBe("Imported shared font");
  expect(Object.keys(store.getSettings()).filter(key => key.startsWith("agent"))).toEqual([]);
  expect(fs.readFileSync(legacyFile, "utf8")).toBe("legacy data to preserve");
});
