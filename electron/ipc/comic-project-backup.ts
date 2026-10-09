import crypto, { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { DEFAULT_PARAMS, type TagComicProject } from "../../src/shared/types";
import { COMIC_PROJECT_STORAGE_KEY } from "../../src/shared/backup-workspace";
import { normalizeTagComicProject } from "../../src/features/comic/tag-comic";
import { toLocalMediaUrl } from "./local-media-protocol";
import type { AssetReference } from "./data-backup";

type ComicReference = TagComicProject["preciseReferences"][number];
type ComicCandidate = TagComicProject["panels"][number]["candidates"][number];
type PortableReference = Omit<ComicReference, "filePath" | "fileUrl"> & { asset?: AssetReference };
type PortableCandidate = Omit<ComicCandidate, "outputPath" | "outputUrl" | "historyItemId"> & { asset?: AssetReference };
type PortableProject = Omit<TagComicProject, "historyGroupId" | "preciseReferences" | "panels"> & {
  preciseReferences: PortableReference[];
  panels: Array<Omit<TagComicProject["panels"][number], "candidates"> & { candidates: PortableCandidate[] }>;
};

export async function packComicWorkspace(
  workspace: Record<string, string> | undefined,
  addAsset: (filePath: string) => Promise<AssetReference | undefined>,
): Promise<{ data: Record<string, string>; items: number; bytes: number; missing: number }> {
  const value = workspace?.[COMIC_PROJECT_STORAGE_KEY];
  if (typeof value !== "string") return { data: {}, items: 0, bytes: 0, missing: 0 };
  const project = normalizeTagComicProject(JSON.parse(value), DEFAULT_PARAMS, { trustOutputs: true });
  const { historyGroupId: _group, preciseReferences: _references, panels: _panels, ...settings } = project;
  const portable: PortableProject = { ...settings, preciseReferences: [], panels: [] };
  const images = new Map<string, number>();
  let missing = 0;
  const collectAsset = async (filePath: string) => {
    const asset = await addAsset(filePath);
    if (asset) images.set(asset.sha256, asset.bytes);
    else missing += 1;
    return asset;
  };
  for (const reference of project.preciseReferences) {
    const { filePath, fileUrl: _url, ...metadata } = reference;
    portable.preciseReferences.push({ ...metadata, asset: await collectAsset(filePath) });
  }
  for (const panel of project.panels) {
    const { candidates, ...metadata } = panel;
    const portableCandidates: PortableCandidate[] = [];
    for (const candidate of candidates) {
      const { outputPath, outputUrl: _url, historyItemId: _history, ...details } = candidate;
      portableCandidates.push({ ...details, asset: await collectAsset(outputPath) });
    }
    portable.panels.push({ ...metadata, candidates: portableCandidates });
  }
  return {
    data: { [COMIC_PROJECT_STORAGE_KEY]: JSON.stringify(portable) },
    items: 1,
    bytes: [...images.values()].reduce((sum, size) => sum + size, 0),
    missing,
  };
}

function digest(bytes: Uint8Array) {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

function imageExtension(asset: AssetReference) {
  const extension = path.extname(asset.originalName).toLowerCase();
  return [".png", ".jpg", ".jpeg", ".webp"].includes(extension) ? extension : ".png";
}

/** Reopen restored media after a main-process restart. Only files in this
 * comic's owned directories may be registered through a renderer request. */
export async function resolveComicProjectMedia(raw: unknown, userDataRoot: string, outputDir: string): Promise<Record<string, string>> {
  const project = normalizeTagComicProject(raw, DEFAULT_PARAMS, { trustOutputs: true });
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(project.id)) throw new Error("Invalid comic project id");
  const urls: Record<string, string> = {};
  const register = async (filePath: string, root: string) => {
    if (![".png", ".jpg", ".jpeg", ".webp"].includes(path.extname(filePath).toLowerCase())) return;
    try {
      const [realFile, realRoot, stat] = await Promise.all([fs.realpath(filePath), fs.realpath(root), fs.stat(filePath)]);
      if (!stat.isFile() || path.dirname(realFile).toLowerCase() !== realRoot.toLowerCase()) return;
      // A new URL also retries any image request made before registration.
      urls[filePath] = `${toLocalMediaUrl(realFile)}?session=${process.pid}`;
    } catch { /* Missing files remain visible as unavailable in the editor. */ }
  };
  const referenceRoot = path.join(userDataRoot, "comic-projects", project.id, "references");
  const imageRoot = path.join(outputDir, "comic-projects", project.id, "images");
  for (const reference of project.preciseReferences) await register(reference.filePath, referenceRoot);
  for (const panel of project.panels) {
    for (const candidate of panel.candidates) await register(candidate.outputPath, imageRoot);
  }
  return urls;
}

async function writeImage(directory: string, requestedId: string, extension: string, bytes: Buffer, reference: boolean) {
  await fs.mkdir(directory, { recursive: true });
  let id = requestedId;
  let suffix = 0;
  while (true) {
    const filePath = path.join(directory, `${id}${extension}`);
    try {
      const current = await fs.readFile(filePath);
      if (digest(current) === digest(bytes)) return { id, filePath, reused: true, renamed: suffix > 0 };
    } catch { /* The exclusive write below decides whether the path is free. */ }
    try {
      await fs.writeFile(filePath, bytes, { flag: "wx" });
      return { id, filePath, reused: false, renamed: suffix > 0 };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      suffix += 1;
      if (reference) {
        // Stable alternate UUIDs make repeated restores reuse the same file
        // even when the original reference ID already has different content.
        const hash = digest(Buffer.from(`${requestedId}:${digest(bytes)}:${suffix}`));
        id = `${hash.slice(0, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}-${hash.slice(16, 20)}-${hash.slice(20, 32)}`;
      } else id = `${requestedId} (${suffix})`;
    }
  }
}

/** Legacy snapshots contain device paths but no image bytes. Do not read those
 * paths on the receiving device; restore only resources inside the archive. */
export async function restoreComicWorkspace(
  workspace: Record<string, string>,
  readAsset: (value: unknown) => Promise<{ bytes: Buffer; reference: AssetReference } | null>,
  userDataRoot: string,
  outputDir: string,
): Promise<{ data: Record<string, string>; imported: number; skipped: number; renamed: number }> {
  const value = workspace[COMIC_PROJECT_STORAGE_KEY];
  if (typeof value !== "string") return { data: {}, imported: 0, skipped: 0, renamed: 0 };
  const raw = JSON.parse(value) as PortableProject;
  if (!raw || raw.schemaVersion !== 2 || !Array.isArray(raw.panels)) throw new Error("备份中的漫画项目无效。");
  // Placeholder URLs let the existing normalizer validate metadata without
  // trusting any source-device paths from a new or legacy snapshot.
  const project = normalizeTagComicProject({
    ...raw,
    historyGroupId: undefined,
    preciseReferences: (raw.preciseReferences ?? []).map((reference) => ({ ...reference, filePath: "pending", fileUrl: "pending" })),
    panels: raw.panels.map((panel) => ({
      ...panel,
      candidates: (panel.candidates ?? []).map((candidate) => ({ ...candidate, outputPath: "pending", outputUrl: "pending", historyItemId: "" })),
    })),
  }, DEFAULT_PARAMS, { trustOutputs: true });
  if (typeof project.id !== "string" || !/^[a-zA-Z0-9_-]{1,100}$/.test(project.id)) project.id = randomUUID();
  const references = new Map((raw.preciseReferences ?? []).map((reference) => [reference.id, reference]));
  const panels = new Map(raw.panels.map((panel) => [panel.id, panel]));
  const assets = new Map<string, { bytes: Buffer; reference: AssetReference }>();
  // Validate every supplied resource before writing the first image.
  for (const asset of [
    ...(raw.preciseReferences ?? []).map((reference) => reference.asset),
    ...raw.panels.flatMap((panel) => (panel.candidates ?? []).map((candidate) => candidate.asset)),
  ]) {
    if (asset === undefined) continue;
    const result = await readAsset(asset);
    if (!result) throw new Error("备份中的漫画图片资源无效或缺失。");
    assets.set(result.reference.sha256, result);
  }
  const restoredReferences: ComicReference[] = [];
  const referenceIds = new Map<string, string>();
  let imported = 0;
  let skipped = 0;
  let renamed = 0;
  const countImage = (written: { reused: boolean; renamed: boolean }) => {
    if (written.reused) skipped += 1;
    else imported += 1;
    if (written.renamed) renamed += 1;
  };
  const referenceDirectory = path.join(userDataRoot, "comic-projects", project.id, "references");
  for (const reference of project.preciseReferences) {
    const asset = references.get(reference.id)?.asset;
    const resource = asset ? assets.get(asset.sha256) : undefined;
    if (!resource) { skipped += 1; continue; }
    const id = /^[a-f0-9-]{20,}$/i.test(reference.id) ? reference.id : randomUUID();
    const written = await writeImage(referenceDirectory, id, imageExtension(resource.reference), resource.bytes, true);
    countImage(written);
    referenceIds.set(reference.id, written.id);
    restoredReferences.push({ ...reference, id: written.id, filePath: written.filePath, fileUrl: toLocalMediaUrl(written.filePath) });
  }
  project.preciseReferences = restoredReferences;
  const imageDirectory = path.join(outputDir, "comic-projects", project.id, "images");
  const restoredImages = new Map<string, string>();
  for (const panel of project.panels) {
    panel.preciseReferences = panel.preciseReferences.flatMap((selection) => {
      const id = referenceIds.get(selection.referenceId);
      return id ? [{ ...selection, referenceId: id }] : [];
    });
    const incoming = new Map((panels.get(panel.id)?.candidates ?? []).map((candidate) => [candidate.id, candidate]));
    const candidates: ComicCandidate[] = [];
    for (const candidate of panel.candidates) {
      const asset = incoming.get(candidate.id)?.asset;
      const resource = asset ? assets.get(asset.sha256) : undefined;
      if (!resource) { skipped += 1; continue; }
      let filePath = restoredImages.get(resource.reference.sha256);
      if (!filePath) {
        const written = await writeImage(imageDirectory, resource.reference.sha256, imageExtension(resource.reference), resource.bytes, false);
        countImage(written);
        filePath = written.filePath;
        restoredImages.set(resource.reference.sha256, filePath);
      }
      candidates.push({ ...candidate, outputPath: filePath, outputUrl: toLocalMediaUrl(filePath), historyItemId: "" });
    }
    panel.candidates = candidates;
    panel.selectedCandidateId = candidates.some((candidate) => candidate.id === panel.selectedCandidateId)
      ? panel.selectedCandidateId : candidates[0]?.id;
    panel.status = candidates.length ? "done" : panel.status === "failed" ? "failed" : "ready";
  }
  return { data: { [COMIC_PROJECT_STORAGE_KEY]: JSON.stringify(project) }, imported, skipped, renamed };
}
