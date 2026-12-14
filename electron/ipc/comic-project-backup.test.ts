import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import JSZip from "jszip";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createTagComicPanel, createTagComicProject } from "../../src/features/comic/tag-comic";
import { COMIC_PROJECT_STORAGE_KEY as KEY } from "../../src/shared/backup-workspace";
import type { TagComicProject } from "../../src/shared/types";

const env = vi.hoisted(() => ({ root: "" }));
vi.mock("electron", () => ({
  app: { isPackaged: false, getPath: (name: string) => name === "exe" ? path.join(env.root, "installed", "app.exe") : env.root, getVersion: () => "test" },
  safeStorage: {}, dialog: {}, shell: {},
}));
let base: string;
beforeEach(() => {
  vi.resetModules();
  base = fs.mkdtempSync(path.join(os.tmpdir(), "nai-comic-backup-"));
  env.root = path.join(base, "source");
  fs.mkdirSync(env.root);
});
afterEach(() => {
  const resolved = path.resolve(base);
  if (path.dirname(resolved) !== path.resolve(os.tmpdir()) || !path.basename(resolved).startsWith("nai-comic-backup-")) throw new Error("Unexpected test directory");
  fs.rmSync(resolved, { recursive: true, force: true });
  vi.resetModules();
});

function fixture() {
  const project = createTagComicProject();
  project.id = "comic-project";
  project.title = "My comic";
  project.historyGroupId = "source-machine-group";
  project.globalStylePrompt = "watercolor";
  project.globalNegativePrompt = "blurry";
  project.globalParams.seed = 42;
  project.sizeMode = "perPanel";
  project.initialGenerationCount = 3;
  const panel = createTagComicPanel("girl, ocean", 1, "Opening");
  panel.id = "panel-one";
  panel.imageSize = { width: 832, height: 1216 };
  panel.paramsOverride = { enabled: true, params: { seed: 73, steps: 28 } };
  const referenceId = "f23b2767-e67a-4adc-995a-4f7fd4c6fd1d";
  const referencePath = path.join(env.root, "reference.webp");
  const firstPath = path.join(env.root, "candidate-one.png");
  const secondPath = path.join(env.root, "candidate-two.png");
  fs.writeFileSync(referencePath, "reference pixels");
  fs.writeFileSync(firstPath, "first candidate pixels");
  fs.writeFileSync(secondPath, "second candidate pixels");
  project.preciseReferences = [{ id: referenceId, name: "Character", filePath: referencePath, fileUrl: "source-reference", type: "character&style", strength: 0.7, fidelity: 0.8, informationExtracted: 0.6, scope: "include", scopePanelIds: [panel.id] }];
  panel.preciseReferences = [{ referenceId, enabled: true, type: "style", strength: 0.5, fidelity: 0.4, informationExtracted: 0.3 }];
  panel.candidates = [firstPath, secondPath, firstPath].map((filePath, index) => ({ id: `candidate-${index}`, historyItemId: `old-history-${index}`, outputPath: filePath, outputUrl: `source-candidate-${index}`, createdAt: `2026-10-0${index + 1}T00:00:00.000Z`, actualAnlas: 10 + index }));
  panel.selectedCandidateId = "candidate-1";
  panel.status = "done";
  project.panels = [panel, { ...createTagComicPanel("sunset", 2), id: "panel-two" }];
  return project;
}

async function exported(project: TagComicProject) {
  const backup = await import("./data-backup");
  const result = await backup.exportDataBackup({ destination: "internal", categories: ["workspaceData"], workspaceData: { [KEY]: JSON.stringify(project), "langbai.ws.left": "900", "langbai.online-gallery.source.v1": "pixiv" } });
  expect(result.ok, result.message).toBe(true);
  const bytes = fs.readFileSync(result.path!);
  return { result, bytes, zip: await JSZip.loadAsync(bytes) };
}
async function target(bytes: Buffer) {
  env.root = path.join(base, "target");
  fs.mkdirSync(env.root);
  vi.resetModules();
  const store = await import("./store");
  store.setSetting("outputDir", path.join(env.root, "my-output"));
  const archive = path.join(env.root, "incoming.naisbackup");
  fs.writeFileSync(archive, bytes);
  const backup = await import("./data-backup");
  return { archive, backup, store };
}
function restored(result: { workspaceData?: Record<string, string> }) {
  expect(Object.keys(result.workspaceData ?? {})).toEqual([KEY]);
  return JSON.parse(result.workspaceData![KEY]) as TagComicProject;
}

it("packages the comic, references and every candidate, removes device paths, and deduplicates bytes", async () => {
  const project = fixture();
  const { result, zip } = await exported(project);
  const workspace = JSON.parse(await zip.file("data/workspace.json")!.async("string"));
  expect(Object.keys(workspace)).toEqual([KEY]);
  const comic = JSON.parse(workspace[KEY]);
  expect(comic).not.toHaveProperty("historyGroupId");
  expect(comic.preciseReferences[0]).not.toHaveProperty("filePath");
  expect(comic.preciseReferences[0]).not.toHaveProperty("fileUrl");
  expect(comic.panels[0].candidates).toHaveLength(3);
  expect(comic.panels[0].candidates[0]).not.toHaveProperty("outputPath");
  expect(comic.panels[0].candidates[0]).not.toHaveProperty("historyItemId");
  expect(comic.panels[0].candidates[0].asset).toEqual(comic.panels[0].candidates[2].asset);
  const assets = Object.values(zip.files).filter(file => !file.dir && file.name.startsWith("assets/"));
  expect(assets).toHaveLength(3);
  const assetBytes = await Promise.all(assets.map(file => file.async("nodebuffer")));
  expect(result.categories).toEqual([{ category: "workspaceData", items: 1, bytes: assetBytes.reduce((sum, bytes) => sum + bytes.length, 0) }]);
  expect(workspace[KEY]).not.toContain(env.root.replaceAll("\\", "\\\\"));
});

it("restores on another device after source images are removed, preserving parameters and selections", async () => {
  const project = fixture();
  const { bytes } = await exported(project);
  for (const file of [project.preciseReferences[0].filePath, ...new Set(project.panels[0].candidates.map(candidate => candidate.outputPath))]) fs.unlinkSync(file);
  const { archive, backup, store } = await target(bytes);
  const previous = { ...createTagComicProject(), title: "Previous comic", panels: [createTagComicPanel("old panel")] };
  const imported = await backup.importDataBackup({ path: archive, categories: ["workspaceData"], confirmConfigurationOverwrite: false, currentWorkspaceData: { [KEY]: JSON.stringify(previous), "langbai.ws.left": "300" } });
  expect(imported.ok, imported.message).toBe(true);
  const comic = restored(imported);
  expect(comic).toMatchObject({ id: project.id, title: project.title, sizeMode: "perPanel", initialGenerationCount: 3, globalParams: { seed: 42 }, globalStylePrompt: "watercolor", globalNegativePrompt: "blurry" });
  expect(comic.historyGroupId).toBeUndefined();
  expect(comic.panels[0]).toMatchObject({ id: "panel-one", imageSize: { width: 832, height: 1216 }, paramsOverride: project.panels[0].paramsOverride, selectedCandidateId: "candidate-1", preciseReferences: project.panels[0].preciseReferences });
  expect(fs.readFileSync(comic.preciseReferences[0].filePath, "utf8")).toBe("reference pixels");
  expect(path.dirname(comic.preciseReferences[0].filePath)).toBe(path.join(env.root, "comic-projects", project.id, "references"));
  for (const [index, candidate] of comic.panels[0].candidates.entries()) {
    expect(candidate.historyItemId).toBe("");
    expect(candidate.outputPath.startsWith(store.getSettings().outputDir)).toBe(true);
    expect(candidate.outputUrl).toMatch(/^nai-local:\/\//);
    expect(fs.readFileSync(candidate.outputPath, "utf8")).toBe(index === 1 ? "second candidate pixels" : "first candidate pixels");
    expect(candidate.actualAnlas).toBe(10 + index);
  }
  const rescue = await JSZip.loadAsync(fs.readFileSync(imported.rescueBackupPath!));
  const safety = JSON.parse(await rescue.file("data/workspace.json")!.async("string"));
  expect(Object.keys(safety)).toEqual([KEY]);
  expect(JSON.parse(safety[KEY]).title).toBe("Previous comic");
  const again = await backup.importDataBackup({ path: archive, categories: ["workspaceData"], confirmConfigurationOverwrite: false, currentWorkspaceData: imported.workspaceData });
  expect(again.ok, again.message).toBe(true);
  expect(restored(again)).toEqual(comic);
  expect(again.imported).toBe(1);
  expect(again.skipped).toBe(3);
  // A fresh main process must reopen local media without relying on history.
  vi.resetModules();
  const { resolveComicProjectMedia } = await import("./comic-project-backup");
  const { localMediaUrlToPath } = await import("./local-media-protocol");
  expect(localMediaUrlToPath(comic.panels[0].candidates[0].outputUrl)).toBeNull();
  const outside = path.join(env.root, "private.png");
  fs.writeFileSync(outside, "unrelated image");
  const probe = structuredClone(comic);
  probe.panels[0].candidates.push({ ...probe.panels[0].candidates[0], id: "outside", outputPath: outside });
  const urls = await resolveComicProjectMedia(probe, env.root, store.getSettings().outputDir);
  expect(urls[outside]).toBeUndefined();
  for (const filePath of [comic.preciseReferences[0].filePath, ...comic.panels[0].candidates.map(candidate => candidate.outputPath)]) {
    expect(localMediaUrlToPath(urls[filePath])).toBe(fs.realpathSync.native(filePath));
  }
});

it("preserves colliding local images, rewrites reference selections, and reuses alternate names on repeated imports", async () => {
  const project = fixture();
  const { bytes } = await exported(project);
  const { archive, backup } = await target(bytes);
  const refDir = path.join(env.root, "comic-projects", project.id, "references");
  const imageDir = path.join(env.root, "my-output", "comic-projects", project.id, "images");
  fs.mkdirSync(refDir, { recursive: true });
  fs.mkdirSync(imageDir, { recursive: true });
  const existingRef = path.join(refDir, `${project.preciseReferences[0].id}.webp`);
  const hash = crypto.createHash("sha256").update("first candidate pixels").digest("hex");
  const existingImage = path.join(imageDir, `${hash}.png`);
  fs.writeFileSync(existingRef, "keep original reference");
  fs.writeFileSync(existingImage, "keep original candidate");
  const request = { path: archive, categories: ["workspaceData"] as const, confirmConfigurationOverwrite: false };
  const imported = await backup.importDataBackup({ ...request, categories: [...request.categories] });
  expect(imported.ok, imported.message).toBe(true);
  const comic = restored(imported);
  expect(imported.renamed).toBe(2);
  expect(comic.preciseReferences[0].id).not.toBe(project.preciseReferences[0].id);
  expect(comic.panels[0].preciseReferences[0].referenceId).toBe(comic.preciseReferences[0].id);
  expect(path.basename(comic.panels[0].candidates[0].outputPath)).toBe(`${hash} (1).png`);
  expect(fs.readFileSync(existingRef, "utf8")).toBe("keep original reference");
  expect(fs.readFileSync(existingImage, "utf8")).toBe("keep original candidate");
  const again = await backup.importDataBackup({ ...request, categories: [...request.categories] });
  expect(again.ok, again.message).toBe(true);
  expect(restored(again)).toEqual(comic);
  expect(fs.readdirSync(refDir)).toHaveLength(2);
  expect(fs.readdirSync(imageDir)).toHaveLength(3);
});

it.each(["missing", "corrupt"])("rejects a %s archived image before writing any comic images or replacing the snapshot", async failure => {
  const project = fixture();
  const { zip } = await exported(project);
  const workspace = JSON.parse(await zip.file("data/workspace.json")!.async("string"));
  const asset = JSON.parse(workspace[KEY]).panels[0].candidates[1].asset;
  if (failure === "missing") zip.remove(asset.asset);
  else zip.file(asset.asset, "tampered pixels");
  const { archive, backup, store } = await target(await zip.generateAsync({ type: "nodebuffer" }));
  store.setSetting("fontFamily", "Preserve settings");
  const storePath = path.join(env.root, "novelai-image-desktop.json");
  const before = fs.readFileSync(storePath);
  const imported = await backup.importDataBackup({ path: archive, categories: ["workspaceData"], confirmConfigurationOverwrite: false });
  expect(imported.ok).toBe(false);
  expect(imported.workspaceData).toBeUndefined();
  expect(imported.message).toContain(failure === "missing" ? "漫画图片资源无效或缺失" : "资源校验失败");
  expect(fs.existsSync(imported.rescueBackupPath!)).toBe(true);
  expect(fs.existsSync(path.join(env.root, "comic-projects"))).toBe(false);
  expect(fs.existsSync(path.join(env.root, "my-output", "comic-projects"))).toBe(false);
  expect(fs.readFileSync(storePath)).toEqual(before);
});

it("restores legacy project text while ignoring source-device paths and every preference", async () => {
  const project = fixture();
  const { zip } = await exported(project);
  zip.file("data/workspace.json", JSON.stringify({ [KEY]: JSON.stringify(project), "langbai.ws.left": "900", "langbai.aitag.compatible-params.v1": '["seed"]', "langbai.notice.v5-model-migration.seen": "true" }));
  const { archive, backup } = await target(await zip.generateAsync({ type: "nodebuffer" }));
  const imported = await backup.importDataBackup({ path: archive, categories: ["workspaceData"], confirmConfigurationOverwrite: false });
  expect(imported.ok, imported.message).toBe(true);
  const comic = restored(imported);
  expect(comic.title).toBe("My comic");
  expect(comic.panels.map(panel => panel.prompt)).toEqual(project.panels.map(panel => panel.prompt));
  expect(comic.preciseReferences).toEqual([]);
  expect(comic.panels[0].candidates).toEqual([]);
  expect(comic.panels[0].preciseReferences).toEqual([]);
  expect(comic.panels[0].status).toBe("ready");
  expect(fs.existsSync(path.join(env.root, "comic-projects"))).toBe(false);
});

it("reports unavailable image files while still archiving the comic prompts and settings", async () => {
  const project = fixture();
  fs.unlinkSync(project.preciseReferences[0].filePath);
  const { result, zip } = await exported(project);
  expect(result.message).toContain("1 张漫画图片无法读取");
  const workspace = JSON.parse(await zip.file("data/workspace.json")!.async("string"));
  const comic = JSON.parse(workspace[KEY]);
  expect(comic.preciseReferences[0]).not.toHaveProperty("asset");
  expect(comic.panels[0].prompt).toBe("girl, ocean");
  expect(comic.globalParams.seed).toBe(42);
});
