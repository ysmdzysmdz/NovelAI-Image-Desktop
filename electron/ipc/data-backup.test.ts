import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ root: "", openDialog: vi.fn() }));
vi.mock("electron", () => ({
  app: {
    isPackaged: false,
    getPath: (name: string) => name === "exe" ? path.join(env.root, "installed", "app.exe") : env.root,
    getVersion: () => "test",
  },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value),
    decryptString: (value: Buffer) => value.toString(),
  }, dialog: { showOpenDialog: env.openDialog }, shell: {},
}));

beforeEach(() => {
  vi.resetModules();
  env.openDialog.mockReset();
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

it("restores previews into the selected folder, preserves its setting and unrelated files", async () => {
  const store = await import("./store");
  const previews = await import("./style-preset-images");
  const backup = await import("./data-backup");
  const source = path.join(env.root, "incoming.png");
  fs.writeFileSync(source, "incoming preview bytes");
  const images = previews.copyStylePromptPreviewImages([source], "style", 3);
  store.setSetting("stylePromptPresets", [{ id: "style", name: "Style", group: "Default", prompt: "artist", createdAt: new Date(0).toISOString(), previewImages: images }]);
  const exported = await backup.exportDataBackup({ destination: "internal", categories: ["configuration", "promptPresets"] });
  expect(exported.ok, exported.message).toBe(true);
  const target = path.join(env.root, "custom-previews");
  store.setSetting("presetImageDir", target);
  fs.mkdirSync(path.join(target, "personal"));
  const personal = path.join(target, "personal", "photo.png");
  fs.writeFileSync(personal, "personal image");
  const sentinel = path.join(target, "style", "notes.txt");
  fs.writeFileSync(sentinel, "personal notes");
  fs.writeFileSync(path.join(target, "style", "old.png"), "old preview");
  const imported = await backup.importDataBackup({ path: exported.path!, categories: ["configuration", "promptPresets"], mode: "overwrite", confirmConfigurationOverwrite: true });
  expect(imported.ok, imported.message).toBe(true);
  const settings = store.getSettings();
  expect(settings.presetImageDir).toBe(target);
  const restored = settings.stylePromptPresets[0].previewImages!;
  expect(restored).toHaveLength(1);
  expect(path.dirname(restored[0].filePath)).toBe(path.join(target, "style"));
  expect(fs.readFileSync(restored[0].filePath, "utf8")).toBe("incoming preview bytes");
  expect(fs.existsSync(path.join(target, "style", "old.png"))).toBe(false);
  expect(fs.readFileSync(personal, "utf8")).toBe("personal image");
  expect(fs.readFileSync(sentinel, "utf8")).toBe("personal notes");
  expect(fs.existsSync(images[0].filePath)).toBe(true);
});

it("round-trips configuration retention, protects its current value, and supports old archives", async () => {
  const backup = await import("./data-backup");
  const exported = await backup.exportDataBackup({
    destination: "internal", categories: ["configuration"],
    configurationPreferences: { aitagCacheRetentionDays: 0 },
  });
  expect(exported.ok, exported.message).toBe(true);
  const zip = await JSZip.loadAsync(fs.readFileSync(exported.path!));
  expect(JSON.parse(await zip.file("data/configuration-preferences.json")!.async("string")))
    .toEqual({ aitagCacheRetentionDays: 0 });
  const request = {
    path: exported.path!, categories: ["configuration"] as const,
    confirmConfigurationOverwrite: true,
    currentConfigurationPreferences: { aitagCacheRetentionDays: 90 },
  };
  const imported = await backup.importDataBackup({ ...request, categories: [...request.categories] });
  expect(imported.ok, imported.message).toBe(true);
  expect(imported.configurationPreferences).toEqual({ aitagCacheRetentionDays: 0 });
  const rescue = await JSZip.loadAsync(fs.readFileSync(imported.rescueBackupPath!));
  expect(JSON.parse(await rescue.file("data/configuration-preferences.json")!.async("string")))
    .toEqual({ aitagCacheRetentionDays: 90 });
  const unselected = await backup.importDataBackup({ ...request, categories: ["workspaceData"] });
  expect(unselected.ok, unselected.message).toBe(true);
  expect(unselected.configurationPreferences).toBeUndefined();
  zip.remove("data/configuration-preferences.json");
  const legacyPath = path.join(env.root, "legacy-retention.naisbackup");
  fs.writeFileSync(legacyPath, await zip.generateAsync({ type: "nodebuffer" }));
  const legacy = await backup.importDataBackup({ ...request, path: legacyPath, categories: ["configuration"], mode: "overwrite" });
  expect(legacy.ok, legacy.message).toBe(true);
  expect(legacy.configurationPreferences).toEqual({});
});

it("overwrites preset metadata, groups and previews while preserving unselected categories and a rescue archive", async () => {
  const store = await import("./store");
  const backup = await import("./data-backup");
  const references = await import("./reference-presets");
  const previews = await import("./style-preset-images");
  const imageBytes = Buffer.from("incoming reference image");
  const source = path.join(env.root, "source-references");
  const target = path.join(env.root, "target-references");
  await store.setReferencePresetDir(source, false);
  await references.saveReferencePreset({ name: "Reference", group: "Incoming", kind: "vibe", base64: imageBytes.toString("base64"), strength: 0.4 }, source);
  await references.createReferencePresetGroup("Empty incoming group", source);
  const incomingPreview = path.join(env.root, "incoming.png");
  fs.writeFileSync(incomingPreview, "incoming preview");
  const positive = { id: "scene", name: "Scene", group: "Scenes", prompt: "incoming prompt", negativePrompt: "blur", stylePrompt: "", createdAt: new Date(0).toISOString(), previewImages: [{ id: "incoming", name: "Incoming", filePath: incomingPreview, fileUrl: "", createdAt: new Date(0).toISOString() }] };
  store.setSetting("positivePromptPresets", [positive]);
  store.setSetting("positivePromptPresetGroups", ["Scenes", "Default", "Empty"]);
  store.setSetting("stylePromptPresetGroups", ["Default", "Incoming"]);
  const incoming = await backup.exportDataBackup({ destination: "internal", categories: ["referencePresets", "promptPresets"] });
  expect(incoming.ok, incoming.message).toBe(true);
  // Same content with different metadata must not keep the old reference.
  await store.setReferencePresetDir(target, false);
  const personal = path.join(target, "personal.png");
  fs.writeFileSync(personal, "personal image");
  await references.saveReferencePreset({ name: "Old reference", group: "Old group", kind: "precise", base64: imageBytes.toString("base64"), strength: 0.9 }, target);
  // Use the actual storage namespace rather than relying on its prefix.
  const { positivePromptPresetStorageId } = await import("../../src/features/presets/positive-prompt-presets");
  const previewDirectory = previews.stylePromptPreviewDirectory(positivePromptPresetStorageId("scene"), env.root);
  fs.mkdirSync(previewDirectory, { recursive: true });
  for (let index = 0; index < 3; index++) fs.writeFileSync(path.join(previewDirectory, `old-${index}.png`), `old preview ${index}`);
  store.setSetting("positivePromptPresets", [{ ...positive, prompt: "old prompt", previewImages: previews.reconcileStylePromptPreviewImages(positivePromptPresetStorageId("scene"), [], env.root) }]);
  store.setSetting("positivePromptPresetGroups", ["Default", "Old group"]);
  store.setSetting("stylePromptPresetGroups", ["Default", "Old group"]);
  store.setSetting("fontFamily", "Keep font");
  store.setSetting("tagServerUrl", "https://keep.example/tags");
  const result = await backup.importDataBackup({ path: incoming.path!, categories: ["referencePresets", "promptPresets"], mode: "overwrite", confirmConfigurationOverwrite: false });
  expect(result.ok, result.message).toBe(true);
  expect(result.renamed).toBe(0);
  expect(result.message).toContain("覆盖导入完成");
  const library = await references.listReferencePresets(target);
  expect(library.groups).toEqual(["Incoming", "Empty incoming group"]);
  expect(library.presets).toHaveLength(1);
  expect(library.presets[0]).toMatchObject({ name: "Reference", group: "Incoming", kind: "vibe", strength: 0.4 });
  expect(path.dirname(library.presets[0].filePath)).toBe(target);
  expect(fs.readFileSync(personal, "utf8")).toBe("personal image");
  const settings = store.getSettings();
  expect(settings.referencePresetDir).toBe(target);
  expect(settings.stylePromptPresetGroups).toEqual(["Default", "Incoming"]);
  expect(settings.positivePromptPresetGroups).toEqual(["Scenes", "Default", "Empty"]);
  expect(settings.positivePromptPresets).toHaveLength(1);
  expect(settings.positivePromptPresets[0]).toMatchObject({ id: "scene", name: "Scene", group: "Scenes", prompt: "incoming prompt" });
  expect(settings.positivePromptPresets[0].previewImages).toHaveLength(1);
  expect(fs.readFileSync(settings.positivePromptPresets[0].previewImages![0].filePath, "utf8")).toBe("incoming preview");
  expect(fs.existsSync(path.join(previewDirectory, "old-0.png"))).toBe(false);
  expect(settings).toMatchObject({ fontFamily: "Keep font", tagServerUrl: "https://keep.example/tags" });
  const rescue = await JSZip.loadAsync(fs.readFileSync(result.rescueBackupPath!));
  expect(JSON.parse(await rescue.file("data/prompt-presets.json")!.async("string")).positivePromptPresets[0].prompt).toBe("old prompt");
  expect(JSON.parse(await rescue.file("data/reference-presets.json")!.async("string")).presets[0].name).toBe("Old reference");
});

it("uses empty selected categories from the backup to clear old presets and credentials", async () => {
  const store = await import("./store");
  const backup = await import("./data-backup");
  const references = await import("./reference-presets");
  store.setSetting("stylePromptPresets", []);
  store.setSetting("stylePromptPresetGroups", ["Default"]);
  const incoming = await backup.exportDataBackup({ destination: "internal", categories: ["referencePresets", "promptPresets", "apiCredentials", "workspaceData"] });
  const next = store.readStore();
  next.token = "current token";
  next.account = { tierName: "Current", anlasBalance: 100 };
  store.writeStore(next);
  store.setSetting("positivePromptPresets", [{ id: "old", name: "Old", prompt: "old", createdAt: new Date(0).toISOString() }]);
  await references.saveReferencePreset({ name: "Old", group: "Old", base64: Buffer.from("old image").toString("base64") });
  const result = await backup.importDataBackup({ path: incoming.path!, categories: ["referencePresets", "promptPresets", "apiCredentials", "workspaceData"], mode: "overwrite", confirmConfigurationOverwrite: true });
  expect(result.ok, result.message).toBe(true);
  expect(store.getSettings().positivePromptPresets).toEqual([]);
  expect((await references.listReferencePresets())).toEqual({ groups: [], presets: [] });
  expect(store.readStore().token).toBe("");
  expect(store.readStore().account).toBeUndefined();
  expect(result.workspaceData).toEqual({});
});

it("refuses missing categories and corrupt assets before removing old preset files", async () => {
  const backup = await import("./data-backup");
  const references = await import("./reference-presets");
  await references.saveReferencePreset({ name: "Keep", base64: Buffer.from("keep image").toString("base64") });
  const incoming = await backup.exportDataBackup({ destination: "internal", categories: ["referencePresets"] });
  const before = await references.listReferencePresets();
  const missing = await backup.importDataBackup({ path: incoming.path!, categories: ["referencePresets", "promptPresets"], mode: "overwrite", confirmConfigurationOverwrite: false });
  expect(missing.ok).toBe(false);
  expect(await references.listReferencePresets()).toEqual(before);
  const zip = await JSZip.loadAsync(fs.readFileSync(incoming.path!));
  const payload = JSON.parse(await zip.file("data/reference-presets.json")!.async("string"));
  zip.file(payload.presets[0].asset.asset, "corrupted");
  const corruptPath = path.join(env.root, "corrupt.naisbackup");
  fs.writeFileSync(corruptPath, await zip.generateAsync({ type: "nodebuffer" }));
  const corrupt = await backup.importDataBackup({ path: corruptPath, categories: ["referencePresets"], mode: "overwrite", confirmConfigurationOverwrite: false });
  expect(corrupt.ok).toBe(false);
  expect(await references.listReferencePresets()).toEqual(before);
  expect(fs.readFileSync(before.presets[0].filePath, "utf8")).toBe("keep image");
});

it("retires service switches, migrates SSE and preserves connection settings in backups", async () => {
  const file = path.join(env.root, "novelai-image-desktop.json");
  fs.writeFileSync(file, JSON.stringify({ settings: {
    tagServerEnabled: false, mcpForAutocomplete: false, tagServerType: "sse",
    tagServerUrl: "https://tags.example/mcp",
  } }));
  const store = await import("./store");
  expect(store.getSettings()).not.toHaveProperty("tagServerEnabled");
  expect(store.getSettings()).not.toHaveProperty("mcpForAutocomplete");
  expect(store.getSettings().tagServerType).toBe("http");
  expect(() => store.setSetting("tagServerEnabled" as never, true as never)).toThrow("Unknown setting");
  const backup = await import("./data-backup");
  const exported = await backup.exportDataBackup({ destination: "internal", categories: ["apiCredentials"] });
  expect(exported.ok, exported.message).toBe(true);
  const zip = await JSZip.loadAsync(fs.readFileSync(exported.path!));
  const credentials = JSON.parse(await zip.file("data/api-credentials.json")!.async("string"));
  expect(credentials.settings).not.toHaveProperty("tagServerEnabled");
  expect(credentials.settings).not.toHaveProperty("mcpForAutocomplete");
  expect(credentials.settings).toMatchObject({ tagServerType: "http", tagServerUrl: "https://tags.example/mcp" });
  store.setSetting("tagServerUrl", "");
  const imported = await backup.importDataBackup({
    path: exported.path!, categories: ["apiCredentials"], confirmConfigurationOverwrite: true,
  });
  expect(imported.ok, imported.message).toBe(true);
  expect(store.getSettings()).toMatchObject({ tagServerType: "http", tagServerUrl: "https://tags.example/mcp" });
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
  expect(JSON.parse(await rescue.file("data/workspace.json")!.async("string"))).toEqual({});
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
    mode: "overwrite",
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

const retiredWorkspace = {
  "langbai.artist-lab.random.favorites.v1": '[{"id":"random-favorite"}]',
  "langbai.artist-lab.v5-repair.favorites.v1": '[{"id":"repair-favorite"}]',
  "langbai.artist-lab.artist-string-draw.favorites.v1": '[{"id":"draw-favorite"}]',
  "langbai.artist-lab.random.v6": '{"favorites":[{"id":"embedded-favorite"}]}',
  "langbai.artist-lab.random.v2": '{"results":[{"id":"old-favorite","liked":true}]}',
};

it("omits retired artist libraries, their images, and workspace mirrors from complete exports", async () => {
  const imagePath = path.join(env.root, "favorite.png");
  fs.writeFileSync(imagePath, "favorite image payload");
  const library = JSON.stringify({
    version: 1,
    collections: { random: [{ id: "favorite", image: { filePath: imagePath } }], "v5-repair": [], "artist-string-draw": [] },
  });
  fs.writeFileSync(path.join(env.root, "artist-favorites.v1.json"), library);
  fs.writeFileSync(path.join(env.root, "artist-favorites.v1.json.bak"), library);
  const backup = await import("./data-backup");
  const exported = await backup.exportDataBackup({
    destination: "internal",
    categories: [...backup.DATA_BACKUP_CATEGORIES, "artistLibrary"] as never,
    workspaceData: { ...retiredWorkspace, "langbai.ws.left": "300", "langbai.novelai.tag-comic-project.v2": '{"schemaVersion":2,"id":"comic","title":"Comic","panels":[]}' },
  });
  expect(exported.ok, exported.message).toBe(true);
  expect(backup.DATA_BACKUP_CATEGORIES).toHaveLength(5);
  const zip = await JSZip.loadAsync(fs.readFileSync(exported.path!));
  expect(zip.file("data/artist-library.json")).toBeNull();
  expect(Object.keys(zip.files).filter((name) => name.startsWith("assets/"))).toEqual([]);
  const workspace = JSON.parse(await zip.file("data/workspace.json")!.async("string"));
  expect(Object.keys(workspace)).toEqual(["langbai.novelai.tag-comic-project.v2"]);
  expect(JSON.parse(workspace["langbai.novelai.tag-comic-project.v2"])).toMatchObject({ id: "comic", title: "Comic", panels: [] });
  const manifest = JSON.parse(await zip.file("manifest.json")!.async("string"));
  expect(manifest.categories.map((item: { category: string }) => item.category)).toEqual(backup.DATA_BACKUP_CATEGORIES);
});

it("ignores legacy artist categories and mirrors during inspection, import, and the pre-import safety backup", async () => {
  const backup = await import("./data-backup");
  const exported = await backup.exportDataBackup({ destination: "internal", categories: ["workspaceData"] });
  expect(exported.ok, exported.message).toBe(true);
  const zip = await JSZip.loadAsync(fs.readFileSync(exported.path!));
  const manifest = JSON.parse(await zip.file("manifest.json")!.async("string"));
  manifest.categories.push({ category: "artistLibrary", items: 3, bytes: 0 });
  zip.file("manifest.json", JSON.stringify(manifest));
  // Removed payloads must not even be parsed or their assets restored.
  zip.file("data/artist-library.json", "unreadable retired artist payload");
  zip.file("data/workspace.json", JSON.stringify({ ...retiredWorkspace, "langbai.current": '[{"id":"incoming"}]' }));
  zip.file(`assets/${"a".repeat(64)}.png`, "retired image");
  const archivePath = path.join(env.root, "legacy-artists.naisbackup");
  fs.writeFileSync(archivePath, await zip.generateAsync({ type: "nodebuffer" }));
  env.openDialog.mockResolvedValue({ canceled: false, filePaths: [archivePath] });
  const inspected = await backup.inspectDataBackup();
  expect(inspected.ok, inspected.message).toBe(true);
  expect(inspected.categories.map((item) => item.category)).toEqual(["workspaceData"]);
  const imported = await backup.importDataBackup({
    path: archivePath,
    categories: ["workspaceData", "artistLibrary"] as never,
    confirmConfigurationOverwrite: false,
    currentWorkspaceData: { ...retiredWorkspace, "langbai.current": '[{"id":"current"}]' },
  });
  expect(imported.ok, imported.message).toBe(true);
  expect(imported.workspaceData).toEqual({});
  expect(fs.existsSync(path.join(env.root, "artist-favorites.v1.json"))).toBe(false);
  expect(fs.existsSync(path.join(env.root, "artist-favorites.v1.json.bak"))).toBe(false);
  const rescue = await JSZip.loadAsync(fs.readFileSync(imported.rescueBackupPath!));
  expect(rescue.file("data/artist-library.json")).toBeNull();
  expect(JSON.parse(await rescue.file("data/workspace.json")!.async("string"))).toEqual({});
  expect(Object.keys(rescue.files).filter((name) => name.startsWith("assets/"))).toEqual([]);
  expect(fs.readdirSync(env.root).some((name) => name.endsWith(".png"))).toBe(false);
});

it("rejects exports requesting only the retired artist category", async () => {
  const backup = await import("./data-backup");
  const exported = await backup.exportDataBackup({ destination: "internal", categories: ["artistLibrary"] as never });
  expect(exported.ok).toBe(false);
  expect(exported.path).toBeUndefined();
  expect(fs.existsSync(path.join(env.root, "backups"))).toBe(false);
});

it("encrypts separate external keys on disk and restores named sources after reload", async () => {
  const store = await import("./store");
  const sources = ["a", "b"].map(id => ({id,name:`Source ${id}`,type:"http" as const,url:`https://${id}.example`,apiKey:`secret-${id}`,command:"",args:"",tool:"search_tags",proxyEnabled:id==="a",autocomplete:true,capsules:false}));
  store.setSetting("externalPromptSources",sources);
  const disk = JSON.parse(fs.readFileSync(path.join(env.root,"novelai-image-desktop.json"),"utf8"));
  expect(disk.settings.externalPromptSources.map((source: {apiKey:string})=>source.apiKey)).toEqual([expect.stringMatching(/^enc:v1:/),expect.stringMatching(/^enc:v1:/)]);
  vi.resetModules();
  const reopened = await import("./store");
  expect(reopened.getSettings().externalPromptSources).toEqual(sources);
  const backup = await import("./data-backup");
  const exported = await backup.exportDataBackup({destination:"internal",categories:["configuration"]});
  expect(exported.ok,exported.message).toBe(true);
  const zip=await JSZip.loadAsync(fs.readFileSync(exported.path!));
  expect(await zip.file("data/configuration.json")!.async("string")).not.toContain("secret-a");
});
