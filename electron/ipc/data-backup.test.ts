import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ root: "" }));
vi.mock("electron", () => ({
  app: {
    isPackaged: false,
    getPath: (name: string) => name === "exe" ? path.join(env.root, "installed", "app.exe") : env.root,
    getVersion: () => "test",
  },
  safeStorage: {}, dialog: {}, shell: {},
}));

beforeEach(() => {
  vi.resetModules();
  env.root = fs.mkdtempSync(path.join(os.tmpdir(), "nai-safety-backup-"));
});
afterEach(() => {
  const directory = path.resolve(env.root);
  if (path.dirname(directory) !== path.resolve(os.tmpdir()) || !path.basename(directory).startsWith("nai-safety-backup-")) {
    throw new Error("Unexpected test directory.");
  }
  fs.rmSync(directory, { recursive: true, force: true });
  vi.resetModules();
});

const legacySettings = {
  autoBackupEnabled: false, autoBackupIntervalHours: 28, autoBackupRetentionCount: 7,
  autoBackupIncludeImages: false, autoBackupAssetPolicyVersion: 1,
};

it("defaults legacy tag autocomplete on and round-trips independent service consumers in credential backups", async () => {
  const file = path.join(env.root, "novelai-image-desktop.json");
  fs.writeFileSync(file, JSON.stringify({ settings: { tagServerEnabled: true, mcpForCapsule: false } }));
  let store = await import("./store");
  expect(store.getSettings()).toMatchObject({ tagServerEnabled: true, mcpForAutocomplete: true, mcpForCapsule: false });
  store.setSetting("mcpForAutocomplete", false);
  vi.resetModules();
  store = await import("./store");
  expect(store.getSettings().mcpForAutocomplete).toBe(false);
  const backup = await import("./data-backup");
  const exported = await backup.exportDataBackup({ destination: "internal", categories: ["apiCredentials"] });
  expect(exported.ok, exported.message).toBe(true);
  const zip = await JSZip.loadAsync(fs.readFileSync(exported.path!));
  const credentials = JSON.parse(await zip.file("data/api-credentials.json")!.async("string"));
  expect(credentials.settings).toMatchObject({ tagServerEnabled: true, mcpForAutocomplete: false, mcpForCapsule: false });
  store.setSetting("mcpForAutocomplete", true);
  store.setSetting("mcpForCapsule", true);
  const imported = await backup.importDataBackup({
    path: exported.path!, categories: ["apiCredentials"], confirmConfigurationOverwrite: true,
  });
  expect(imported.ok, imported.message).toBe(true);
  expect(store.getSettings()).toMatchObject({ tagServerEnabled: true, mcpForAutocomplete: false, mcpForCapsule: false });
});

it("removes automatic backup settings from old stores and configuration imports", async () => {
  const file = path.join(env.root, "novelai-image-desktop.json");
  fs.writeFileSync(file, JSON.stringify({ settings: { ...legacySettings, fontFamily: "Saved font" } }));
  const store = await import("./store");
  for (const key of Object.keys(legacySettings)) {
    expect(store.getSettings()).not.toHaveProperty(key);
    expect(() => store.setSetting(key as never, true as never)).toThrow("Unknown setting");
  }
  const backup = await import("./data-backup");
  const exported = await backup.exportDataBackup({ destination: "internal", categories: ["configuration"] });
  expect(exported.ok, exported.message).toBe(true);
  const zip = await JSZip.loadAsync(fs.readFileSync(exported.path!));
  const configuration = JSON.parse(await zip.file("data/configuration.json")!.async("string"));
  for (const key of Object.keys(legacySettings)) expect(configuration).not.toHaveProperty(key);
  zip.file("data/configuration.json", JSON.stringify({ ...configuration, ...legacySettings, autoBackupEnabled: true }));
  const legacyArchive = path.join(env.root, "legacy.naisbackup");
  fs.writeFileSync(legacyArchive, await zip.generateAsync({ type: "nodebuffer" }));
  store.setSetting("fontFamily", "Current font");
  const imported = await backup.importDataBackup({
    path: legacyArchive, categories: ["configuration"], confirmConfigurationOverwrite: true,
  });
  expect(imported.ok, imported.message).toBe(true);
  expect(imported.rescueBackupPath).toBeTruthy();
  expect(store.getSettings().fontFamily).toBe("Saved font");
  const persisted = JSON.parse(fs.readFileSync(file, "utf8")).settings;
  for (const key of Object.keys(legacySettings)) {
    expect(store.getSettings()).not.toHaveProperty(key);
    expect(persisted).not.toHaveProperty(key);
  }
});

it("always commits a complete safety archive of current data before a partial import", async () => {
  fs.writeFileSync(path.join(env.root, "novelai-image-desktop.json"), JSON.stringify({ settings: legacySettings }));
  const store = await import("./store");
  const backup = await import("./data-backup");
  store.setSetting("fontFamily", "Incoming font");
  const incoming = await backup.exportDataBackup({ destination: "internal", categories: ["configuration"] });
  expect(incoming.ok, incoming.message).toBe(true);
  store.setSetting("fontFamily", "Current font");
  store.setSetting("tagServerUrl", "https://current.example/tags");
  const imagePath = path.join(env.root, "preview.png");
  const imageBytes = Buffer.from("preview image payload");
  fs.writeFileSync(imagePath, imageBytes);
  store.setSetting("positivePromptPresets", [{
    id: "current", name: "Current preset", prompt: "blue coat", negativePrompt: "blur", stylePrompt: "",
    createdAt: new Date(0).toISOString(),
    previewImages: [{ id: "image", name: "preview.png", filePath: imagePath, fileUrl: "", createdAt: new Date(0).toISOString() }],
  }]);
  const imported = await backup.importDataBackup({
    path: incoming.path!, categories: ["configuration"], confirmConfigurationOverwrite: true,
    currentWorkspaceData: { "langbai.current": "saved workspace", unrelated: "excluded" },
  });
  expect(imported.ok, imported.message).toBe(true);
  expect(path.basename(imported.rescueBackupPath!)).toMatch(/^before-import-.*\.naisbackup$/);
  const rescue = await JSZip.loadAsync(fs.readFileSync(imported.rescueBackupPath!));
  const manifest = JSON.parse(await rescue.file("manifest.json")!.async("string"));
  expect(manifest.categories.map((item: { category: string }) => item.category)).toEqual(backup.DATA_BACKUP_CATEGORIES);
  expect(JSON.parse(await rescue.file("data/configuration.json")!.async("string")).fontFamily).toBe("Current font");
  expect(JSON.parse(await rescue.file("data/api-credentials.json")!.async("string")).settings.tagServerUrl).toBe("https://current.example/tags");
  expect(JSON.parse(await rescue.file("data/workspace.json")!.async("string"))).toEqual({ "langbai.current": "saved workspace" });
  const presets = JSON.parse(await rescue.file("data/prompt-presets.json")!.async("string"));
  const preview = presets.positivePromptPresets[0].previewImages[0].asset;
  expect(await rescue.file(preview.asset)!.async("nodebuffer")).toEqual(imageBytes);
  expect(store.getSettings().fontFamily).toBe("Incoming font");
  const status = await backup.getDataBackupStatus();
  expect(status.backupCount).toBe(1);
  expect(status.latestPath).toBe(imported.rescueBackupPath);
});

it("stops import without changing current data when the mandatory safety backup cannot be saved", async () => {
  const store = await import("./store");
  const backup = await import("./data-backup");
  store.setSetting("fontFamily", "Incoming font");
  const incoming = await backup.exportDataBackup({ destination: "internal", categories: ["configuration"] });
  expect(incoming.ok, incoming.message).toBe(true);
  store.setSetting("fontFamily", "Current font");
  const blockedDirectory = path.join(env.root, "not-a-directory");
  fs.writeFileSync(blockedDirectory, "keep this file");
  store.setSetting("backupDir", blockedDirectory);
  const file = path.join(env.root, "novelai-image-desktop.json");
  const before = fs.readFileSync(file);
  const imported = await backup.importDataBackup({
    path: incoming.path!, categories: ["configuration"], confirmConfigurationOverwrite: true,
  });
  expect(imported.ok).toBe(false);
  expect(imported.message).toContain("导入前安全备份失败，已停止导入");
  expect(imported.imported).toBe(0);
  expect(imported.rescueBackupPath).toBeUndefined();
  expect(store.getSettings().fontFamily).toBe("Current font");
  expect(fs.readFileSync(file)).toEqual(before);
  expect(fs.readFileSync(blockedDirectory, "utf8")).toBe("keep this file");
});

it("reports only safety backups and preserves manual and legacy automatic archives", async () => {
  const backup = await import("./data-backup");
  const directory = path.join(env.root, "backups");
  const empty = await backup.getDataBackupStatus();
  expect(empty).toMatchObject({ directory, backupCount: 0, totalBytes: 0 });
  expect(fs.existsSync(directory)).toBe(false);
  fs.mkdirSync(directory);
  const names = ["before-import-old.naisbackup", "before-import-new.naisbackup", "auto-legacy.naisbackup", "manual-old.naisbackup", "before-import-incomplete.tmp"];
  for (let index = 0; index < names.length; index += 1) {
    const file = path.join(directory, names[index]);
    fs.writeFileSync(file, names[index]);
    const date = new Date(Date.UTC(2026, 9, 1, index));
    fs.utimesSync(file, date, date);
  }
  const status = await backup.getDataBackupStatus();
  expect(status).toMatchObject({
    directory, backupCount: 2, latestPath: path.join(directory, names[1]),
    latestCreatedAt: new Date(Date.UTC(2026, 9, 1, 1)).toISOString(),
    totalBytes: Buffer.byteLength(names[0]) + Buffer.byteLength(names[1]),
  });
  expect(fs.readdirSync(directory).sort()).toEqual([...names].sort());
  expect(status).not.toHaveProperty("automaticEnabled");
  expect(status).not.toHaveProperty("due");
});

it("rejects the removed automatic export destination without creating any archive", async () => {
  const backup = await import("./data-backup");
  const result = await backup.exportDataBackup({ categories: ["configuration"], destination: "automatic" as never });
  expect(result.ok).toBe(false);
  expect(fs.existsSync(path.join(env.root, "backups"))).toBe(false);
});
