import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ trash: vi.fn() }));
vi.mock("electron", () => ({ app: {}, dialog: {}, shell: { trashItem: mocks.trash } }));
vi.mock("./store", () => ({ getSetting: vi.fn(), setSetting: vi.fn() }));
import {
  copyStylePromptPreviewImages,
  deleteStylePromptPresetImage,
  deleteStylePromptPresetImages,
  reconcileStylePromptPreviewImages,
  stylePromptPreviewDirectory,
} from "./style-preset-images";

const temporary: string[] = [];
beforeEach(() => {
  mocks.trash.mockReset();
  // Simulate a recoverable move without using the actual system recycle bin.
  mocks.trash.mockImplementation(async (filePath: string) => fs.renameSync(filePath, `${filePath}.recycled`));
});

afterEach(() => {
  for (const directory of temporary.splice(0)) {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

describe("style prompt preview images", () => {
  it("copies selected images into the persistent preset directory and respects slots", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "style-preview-"));
    temporary.push(root);
    const sourceA = path.join(root, "a.png");
    const sourceB = path.join(root, "b.jpg");
    fs.writeFileSync(sourceA, "png");
    fs.writeFileSync(sourceB, "jpg");

    const copied = copyStylePromptPreviewImages(
      [sourceA, sourceB],
      "style/unsafe",
      1,
      root,
    );

    expect(copied).toHaveLength(1);
    expect(fs.existsSync(copied[0].filePath)).toBe(true);
    expect(path.dirname(copied[0].filePath)).toBe(
      stylePromptPreviewDirectory("style/unsafe", root),
    );
    expect(copied[0].fileUrl).toMatch(/^nai-local:\/\/file\//);
  });

  it("ignores unsupported files and never exceeds three images", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "style-preview-"));
    temporary.push(root);
    const sources = ["a.png", "b.jpg", "c.webp", "d.jpeg", "bad.txt"].map(
      (name) => {
        const file = path.join(root, name);
        fs.writeFileSync(file, name);
        return file;
      },
    );
    expect(copyStylePromptPreviewImages(sources, "style", 99, root)).toHaveLength(3);
  });

  it("recovers orphaned preview files when settings metadata was lost", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "style-preview-"));
    temporary.push(root);
    const directory = stylePromptPreviewDirectory("lost-metadata", root);
    fs.mkdirSync(directory, { recursive: true });
    const imageId = "1dbd285d-6e08-4458-905c-f4cad4fa9ae1";
    fs.writeFileSync(path.join(directory, `${imageId}.png`), "png");

    const restored = reconcileStylePromptPreviewImages("lost-metadata", [], root);

    expect(restored).toHaveLength(1);
    expect(restored[0].id).toBe(imageId);
    expect(fs.existsSync(path.join(directory, "manifest.json"))).toBe(false);
  });

  it("preserves original names from presets.json without a manifest", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "style-preview-"));
    temporary.push(root);
    const source = path.join(root, "my-style-reference.png");
    fs.writeFileSync(source, "png");
    const copied = copyStylePromptPreviewImages([source], "style", 3, root);
    fs.writeFileSync(path.join(root, "style-prompt-previews", "presets.json"), JSON.stringify({
      version: 1, stylePromptPresetGroups: ["Default"], positivePromptPresets: [],
      stylePromptPresets: [{ id: "style", previewImages: copied.map(({ filePath, fileUrl, ...image }) => ({
        ...image, fileName: path.basename(filePath),
      })) }],
    }));

    const restored = reconcileStylePromptPreviewImages("style", [], root);

    expect(restored[0].id).toBe(copied[0].id);
    expect(restored[0].name).toBe("my-style-reference.png");
    expect(restored[0].createdAt).toBe(copied[0].createdAt);
    expect(fs.existsSync(path.join(stylePromptPreviewDirectory("style", root), "manifest.json"))).toBe(false);
  });

  it("recycles only the selected copy without creating a manifest", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "style-preview-trash-"));
    temporary.push(root);
    const source = path.join(root, "source.png");
    fs.writeFileSync(source, "recoverable image bytes");
    const [image, other] = copyStylePromptPreviewImages([source, source], "style", 3, root);

    expect(await deleteStylePromptPresetImage("style", image.id, root)).toEqual({ ok: true });
    expect(mocks.trash).toHaveBeenCalledExactlyOnceWith(image.filePath);
    expect(fs.readFileSync(`${image.filePath}.recycled`, "utf8")).toBe("recoverable image bytes");
    expect(fs.existsSync(source)).toBe(true);
    expect(fs.existsSync(other.filePath)).toBe(true);
    expect(reconcileStylePromptPreviewImages("style", [image, other], root).map(item => item.id)).toEqual([other.id]);
    expect(fs.existsSync(path.join(stylePromptPreviewDirectory("style", root), "manifest.json"))).toBe(false);
  });

  it.each(["style", "prompt"])("keeps manually reordered %s references when reconciling, reopening, adding and deleting", async kind => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "style-preview-order-"));
    temporary.push(root);
    const source = path.join(root, "original.png");
    fs.writeFileSync(source, "original bytes");
    const presetId = kind === "style" ? "style" : "positive-prompt-prompt";
    const copied = copyStylePromptPreviewImages([source, source], presetId, 3, root)
      .map((image, index) => ({ ...image, createdAt: new Date(1000 + index).toISOString() }));
    const reordered = [copied[1], copied[0]];
    const save = () => fs.writeFileSync(path.join(root, "style-prompt-previews", "presets.json"), JSON.stringify({
      version: 1, stylePromptPresetGroups: ["Default"],
      [kind === "style" ? "positivePromptPresets" : "stylePromptPresets"]: [],
      [kind === "style" ? "stylePromptPresets" : "positivePromptPresets"]: [{ id: kind, previewImages: reordered.map(({ filePath, fileUrl, ...image }) => ({
        ...image, fileName: path.basename(filePath),
      })) }],
    }));
    save();

    expect(reconcileStylePromptPreviewImages(presetId, reordered, root)).toEqual(reordered);
    expect(reconcileStylePromptPreviewImages(presetId, [], root)).toEqual(reordered);
    // Even an orphan with an earlier mtime must not undo the user's saved order.
    const orphan = path.join(stylePromptPreviewDirectory(presetId, root), "orphan.png");
    fs.writeFileSync(orphan, "orphan bytes");
    fs.utimesSync(orphan, new Date(0), new Date(0));
    expect(reconcileStylePromptPreviewImages(presetId, [], root).map(image => image.id))
      .toEqual([...reordered.map(image => image.id), "orphan"]);
    await deleteStylePromptPresetImage(presetId, "orphan", root);
    const [added] = copyStylePromptPreviewImages([source], presetId, 1, root);
    expect(reconcileStylePromptPreviewImages(presetId, [], root).map(image => image.id))
      .toEqual([...reordered.map(image => image.id), added.id]);
    await deleteStylePromptPresetImage(presetId, copied[1].id, root);
    expect(reconcileStylePromptPreviewImages(presetId, [], root).map(image => image.id)).toEqual([copied[0].id, added.id]);
    expect(fs.readFileSync(source, "utf8")).toBe("original bytes");
  });

  it("keeps the image when recycling fails", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "style-preview-trash-"));
    temporary.push(root);
    const source = path.join(root, "source.png");
    fs.writeFileSync(source, "png");
    const [image] = copyStylePromptPreviewImages([source], "style", 3, root);
    mocks.trash.mockRejectedValueOnce(new Error("Recycle failed"));
    await expect(deleteStylePromptPresetImage("style", image.id, root)).rejects.toThrow("Recycle failed");
    expect(fs.existsSync(image.filePath)).toBe(true);
    expect(reconcileStylePromptPreviewImages("style", [image], root)).toEqual([image]);
  });

  it("recycles the whole preset directory when deleting a preset", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "style-preview-trash-"));
    temporary.push(root);
    const source = path.join(root, "source.png");
    fs.writeFileSync(source, "png");
    const [image] = copyStylePromptPreviewImages([source], "style", 3, root);
    const directory = stylePromptPreviewDirectory("style", root);
    expect(await deleteStylePromptPresetImages("style", root)).toEqual({ ok: true });
    expect(mocks.trash).toHaveBeenCalledExactlyOnceWith(directory);
    expect(fs.existsSync(path.join(`${directory}.recycled`, path.basename(image.filePath)))).toBe(true);
    expect(fs.existsSync(path.join(`${directory}.recycled`, "manifest.json"))).toBe(false);
    expect(fs.existsSync(source)).toBe(true);
    expect(await deleteStylePromptPresetImages("style", root)).toEqual({ ok: true });
    expect(mocks.trash).toHaveBeenCalledTimes(1);
  });

  it("does not recycle the manifest or files outside the preset directory", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "style-preview-trash-"));
    temporary.push(root);
    const source = path.join(root, "outside.png");
    fs.writeFileSync(source, "png");
    copyStylePromptPreviewImages([source], "style", 3, root);
    const manifest = path.join(stylePromptPreviewDirectory("style", root), "manifest.json");
    fs.writeFileSync(manifest, "{invalid legacy manifest");
    await deleteStylePromptPresetImage("style", "manifest", root);
    await deleteStylePromptPresetImage("style", "../../outside", root);
    expect(mocks.trash).not.toHaveBeenCalled();
    expect(fs.existsSync(source)).toBe(true);
    expect(fs.readFileSync(manifest, "utf8")).toBe("{invalid legacy manifest");
  });
});
