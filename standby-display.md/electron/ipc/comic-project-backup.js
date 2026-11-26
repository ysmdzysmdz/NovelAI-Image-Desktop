"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.packComicWorkspace = packComicWorkspace;
exports.resolveComicProjectMedia = resolveComicProjectMedia;
exports.restoreComicWorkspace = restoreComicWorkspace;
const node_crypto_1 = __importStar(require("node:crypto"));
const promises_1 = __importDefault(require("node:fs/promises"));
const node_path_1 = __importDefault(require("node:path"));
const types_1 = require("../../src/shared/types");
const backup_workspace_1 = require("../../src/shared/backup-workspace");
const tag_comic_1 = require("../../src/features/comic/tag-comic");
const local_media_protocol_1 = require("./local-media-protocol");
async function packComicWorkspace(workspace, addAsset) {
    const value = workspace?.[backup_workspace_1.COMIC_PROJECT_STORAGE_KEY];
    if (typeof value !== "string")
        return { data: {}, items: 0, bytes: 0, missing: 0 };
    const project = (0, tag_comic_1.normalizeTagComicProject)(JSON.parse(value), types_1.DEFAULT_PARAMS, { trustOutputs: true });
    const { historyGroupId: _group, preciseReferences: _references, panels: _panels, ...settings } = project;
    const portable = { ...settings, preciseReferences: [], panels: [] };
    const images = new Map();
    let missing = 0;
    const collectAsset = async (filePath) => {
        const asset = await addAsset(filePath);
        if (asset)
            images.set(asset.sha256, asset.bytes);
        else
            missing += 1;
        return asset;
    };
    for (const reference of project.preciseReferences) {
        const { filePath, fileUrl: _url, ...metadata } = reference;
        portable.preciseReferences.push({ ...metadata, asset: await collectAsset(filePath) });
    }
    for (const panel of project.panels) {
        const { candidates, ...metadata } = panel;
        const portableCandidates = [];
        for (const candidate of candidates) {
            const { outputPath, outputUrl: _url, historyItemId: _history, ...details } = candidate;
            portableCandidates.push({ ...details, asset: await collectAsset(outputPath) });
        }
        portable.panels.push({ ...metadata, candidates: portableCandidates });
    }
    return {
        data: { [backup_workspace_1.COMIC_PROJECT_STORAGE_KEY]: JSON.stringify(portable) },
        items: 1,
        bytes: [...images.values()].reduce((sum, size) => sum + size, 0),
        missing,
    };
}
function digest(bytes) {
    return node_crypto_1.default.createHash("sha256").update(bytes).digest("hex");
}
function imageExtension(asset) {
    const extension = node_path_1.default.extname(asset.originalName).toLowerCase();
    return [".png", ".jpg", ".jpeg", ".webp"].includes(extension) ? extension : ".png";
}
/** Reopen restored media after a main-process restart. Only files in this
 * comic's owned directories may be registered through a renderer request. */
async function resolveComicProjectMedia(raw, userDataRoot, outputDir) {
    const project = (0, tag_comic_1.normalizeTagComicProject)(raw, types_1.DEFAULT_PARAMS, { trustOutputs: true });
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(project.id))
        throw new Error("Invalid comic project id");
    const urls = {};
    const register = async (filePath, root) => {
        if (![".png", ".jpg", ".jpeg", ".webp"].includes(node_path_1.default.extname(filePath).toLowerCase()))
            return;
        try {
            const [realFile, realRoot, stat] = await Promise.all([promises_1.default.realpath(filePath), promises_1.default.realpath(root), promises_1.default.stat(filePath)]);
            if (!stat.isFile() || node_path_1.default.dirname(realFile).toLowerCase() !== realRoot.toLowerCase())
                return;
            // A new URL also retries any image request made before registration.
            urls[filePath] = `${(0, local_media_protocol_1.toLocalMediaUrl)(realFile)}?session=${process.pid}`;
        }
        catch { /* Missing files remain visible as unavailable in the editor. */ }
    };
    const referenceRoot = node_path_1.default.join(userDataRoot, "comic-projects", project.id, "references");
    const imageRoot = node_path_1.default.join(outputDir, "comic-projects", project.id, "images");
    for (const reference of project.preciseReferences)
        await register(reference.filePath, referenceRoot);
    for (const panel of project.panels) {
        for (const candidate of panel.candidates)
            await register(candidate.outputPath, imageRoot);
    }
    return urls;
}
async function writeImage(directory, requestedId, extension, bytes, reference) {
    await promises_1.default.mkdir(directory, { recursive: true });
    let id = requestedId;
    let suffix = 0;
    while (true) {
        const filePath = node_path_1.default.join(directory, `${id}${extension}`);
        try {
            const current = await promises_1.default.readFile(filePath);
            if (digest(current) === digest(bytes))
                return { id, filePath, reused: true, renamed: suffix > 0 };
        }
        catch { /* The exclusive write below decides whether the path is free. */ }
        try {
            await promises_1.default.writeFile(filePath, bytes, { flag: "wx" });
            return { id, filePath, reused: false, renamed: suffix > 0 };
        }
        catch (error) {
            if (error.code !== "EEXIST")
                throw error;
            suffix += 1;
            if (reference) {
                // Stable alternate UUIDs make repeated restores reuse the same file
                // even when the original reference ID already has different content.
                const hash = digest(Buffer.from(`${requestedId}:${digest(bytes)}:${suffix}`));
                id = `${hash.slice(0, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}-${hash.slice(16, 20)}-${hash.slice(20, 32)}`;
            }
            else
                id = `${requestedId} (${suffix})`;
        }
    }
}
/** Legacy snapshots contain device paths but no image bytes. Do not read those
 * paths on the receiving device; restore only resources inside the archive. */
async function restoreComicWorkspace(workspace, readAsset, userDataRoot, outputDir) {
    const value = workspace[backup_workspace_1.COMIC_PROJECT_STORAGE_KEY];
    if (typeof value !== "string")
        return { data: {}, imported: 0, skipped: 0, renamed: 0 };
    const raw = JSON.parse(value);
    if (!raw || raw.schemaVersion !== 2 || !Array.isArray(raw.panels))
        throw new Error("备份中的漫画项目无效。");
    // Placeholder URLs let the existing normalizer validate metadata without
    // trusting any source-device paths from a new or legacy snapshot.
    const project = (0, tag_comic_1.normalizeTagComicProject)({
        ...raw,
        historyGroupId: undefined,
        preciseReferences: (raw.preciseReferences ?? []).map((reference) => ({ ...reference, filePath: "pending", fileUrl: "pending" })),
        panels: raw.panels.map((panel) => ({
            ...panel,
            candidates: (panel.candidates ?? []).map((candidate) => ({ ...candidate, outputPath: "pending", outputUrl: "pending", historyItemId: "" })),
        })),
    }, types_1.DEFAULT_PARAMS, { trustOutputs: true });
    if (typeof project.id !== "string" || !/^[a-zA-Z0-9_-]{1,100}$/.test(project.id))
        project.id = (0, node_crypto_1.randomUUID)();
    const references = new Map((raw.preciseReferences ?? []).map((reference) => [reference.id, reference]));
    const panels = new Map(raw.panels.map((panel) => [panel.id, panel]));
    const assets = new Map();
    // Validate every supplied resource before writing the first image.
    for (const asset of [
        ...(raw.preciseReferences ?? []).map((reference) => reference.asset),
        ...raw.panels.flatMap((panel) => (panel.candidates ?? []).map((candidate) => candidate.asset)),
    ]) {
        if (asset === undefined)
            continue;
        const result = await readAsset(asset);
        if (!result)
            throw new Error("备份中的漫画图片资源无效或缺失。");
        assets.set(result.reference.sha256, result);
    }
    const restoredReferences = [];
    const referenceIds = new Map();
    let imported = 0;
    let skipped = 0;
    let renamed = 0;
    const countImage = (written) => {
        if (written.reused)
            skipped += 1;
        else
            imported += 1;
        if (written.renamed)
            renamed += 1;
    };
    const referenceDirectory = node_path_1.default.join(userDataRoot, "comic-projects", project.id, "references");
    for (const reference of project.preciseReferences) {
        const asset = references.get(reference.id)?.asset;
        const resource = asset ? assets.get(asset.sha256) : undefined;
        if (!resource) {
            skipped += 1;
            continue;
        }
        const id = /^[a-f0-9-]{20,}$/i.test(reference.id) ? reference.id : (0, node_crypto_1.randomUUID)();
        const written = await writeImage(referenceDirectory, id, imageExtension(resource.reference), resource.bytes, true);
        countImage(written);
        referenceIds.set(reference.id, written.id);
        restoredReferences.push({ ...reference, id: written.id, filePath: written.filePath, fileUrl: (0, local_media_protocol_1.toLocalMediaUrl)(written.filePath) });
    }
    project.preciseReferences = restoredReferences;
    const imageDirectory = node_path_1.default.join(outputDir, "comic-projects", project.id, "images");
    const restoredImages = new Map();
    for (const panel of project.panels) {
        panel.preciseReferences = panel.preciseReferences.flatMap((selection) => {
            const id = referenceIds.get(selection.referenceId);
            return id ? [{ ...selection, referenceId: id }] : [];
        });
        const incoming = new Map((panels.get(panel.id)?.candidates ?? []).map((candidate) => [candidate.id, candidate]));
        const candidates = [];
        for (const candidate of panel.candidates) {
            const asset = incoming.get(candidate.id)?.asset;
            const resource = asset ? assets.get(asset.sha256) : undefined;
            if (!resource) {
                skipped += 1;
                continue;
            }
            let filePath = restoredImages.get(resource.reference.sha256);
            if (!filePath) {
                const written = await writeImage(imageDirectory, resource.reference.sha256, imageExtension(resource.reference), resource.bytes, false);
                countImage(written);
                filePath = written.filePath;
                restoredImages.set(resource.reference.sha256, filePath);
            }
            candidates.push({ ...candidate, outputPath: filePath, outputUrl: (0, local_media_protocol_1.toLocalMediaUrl)(filePath), historyItemId: "" });
        }
        panel.candidates = candidates;
        panel.selectedCandidateId = candidates.some((candidate) => candidate.id === panel.selectedCandidateId)
            ? panel.selectedCandidateId : candidates[0]?.id;
        panel.status = candidates.length ? "done" : panel.status === "failed" ? "failed" : "ready";
    }
    return { data: { [backup_workspace_1.COMIC_PROJECT_STORAGE_KEY]: JSON.stringify(project) }, imported, skipped, renamed };
}
//# sourceMappingURL=comic-project-backup.js.map