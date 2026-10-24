import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { addPresetGalleryRow, copyPresetGalleryImages, movePresetGalleryRow, presetGalleryDirectory, readPresetGallery, relocatePresetGallery, removePresetGalleryItem, reorderPresetGalleryImages, savePresetGalleryLink, savePresetGalleryRowName } from "./preset-gallery-storage";

let workspace: string;
beforeEach(() => { workspace = fs.mkdtempSync(path.join(os.tmpdir(), "nai-gallery-storage-")); });
afterEach(() => {
  if (path.dirname(path.resolve(workspace)) !== path.resolve(os.tmpdir()) || !path.basename(workspace).startsWith("nai-gallery-storage-")) throw new Error("Unexpected test root");
  fs.rmSync(workspace, { recursive: true, force: true });
});
const root = () => path.join(workspace, "gallery");
function source() { const file = path.join(workspace, "original.png"); fs.writeFileSync(file, "original bytes"); return file; }
const trash = async (file: string) => { fs.renameSync(file, `${file}.recycled`); };

it("persists editable links and multiple independent three-image rows, with portable paths", () => {
  const original = source();
  savePresetGalleryLink(root(), "style-a", "https://example.com/artist");
  const first = addPresetGalleryRow(root(), "style-a").rows[0].id;
  const second = addPresetGalleryRow(root(), "style-a").rows[1].id;
  savePresetGalleryRowName(root(), "style-a", first, "  早期作品  ");
  copyPresetGalleryImages(root(), "style-a", first, [original, original, original, original]);
  const data = copyPresetGalleryImages(root(), "style-a", second, [original, original]);
  expect(data.rows.map(row => row.images.length)).toEqual([3, 2]);
  expect(readPresetGallery(root(), "style-b").rows).toEqual([]);
  expect(fs.readFileSync(original, "utf8")).toBe("original bytes");
  const raw = fs.readFileSync(path.join(root(), "style-a", "gallery.json"), "utf8");
  expect(raw).not.toContain(workspace.replaceAll("\\", "\\\\"));
  expect(raw).not.toContain("fileUrl");
  const moved = path.join(workspace, "copied");
  relocatePresetGallery(root(), moved, true, () => undefined);
  const reloaded = readPresetGallery(moved, "style-a");
  expect(reloaded.link).toBe("https://example.com/artist");
  expect(reloaded.rows.map(row => row.images.length)).toEqual([3, 2]);
  expect(reloaded.rows.map(row => row.name)).toEqual(["早期作品", ""]);
  expect(reloaded.rows[0].images[0].filePath.startsWith(moved)).toBe(true);
  expect(fs.existsSync(data.rows[0].images[0].filePath)).toBe(true);
});

it("reads legacy unnamed rows and persists or clears their names without changing row IDs", () => {
  const directory = presetGalleryDirectory(root(), "legacy");
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(path.join(directory, "gallery.json"), JSON.stringify({ version: 1, rows: [{ id: "old-row", images: [] }] }));
  expect(readPresetGallery(root(), "legacy").rows[0]).toEqual({ id: "old-row", name: "", images: [] });
  savePresetGalleryRowName(root(), "legacy", "old-row", "参考作品");
  expect(readPresetGallery(root(), "legacy").rows[0].name).toBe("参考作品");
  expect(savePresetGalleryRowName(root(), "legacy", "old-row", "  ").rows[0]).toEqual({ id: "old-row", name: "", images: [] });
  expect(() => savePresetGalleryRowName(root(), "legacy", "missing", "wrong row")).toThrow("作品图行不存在");
  expect(readPresetGallery(root(), "legacy").rows).toHaveLength(1);
});

it("persists row moves in both directions with names, image order and paths intact", () => {
  savePresetGalleryLink(root(), "style", "https://example.com/artist");
  const first = addPresetGalleryRow(root(), "style").rows[0].id;
  const second = addPresetGalleryRow(root(), "style").rows[1].id;
  addPresetGalleryRow(root(), "style");
  savePresetGalleryRowName(root(), "style", second, "参考作品");
  const original = copyPresetGalleryImages(root(), "style", second, [source(), source()]);
  const [a, b, c] = original.rows;

  expect(movePresetGalleryRow(root(), "style", second, -1).rows).toEqual([b, a, c]);
  expect(readPresetGallery(root(), "style")).toEqual({ ...original, rows: [b, a, c] });
  expect(movePresetGalleryRow(root(), "style", first, 1).rows).toEqual([b, c, a]);
  expect(readPresetGallery(root(), "style")).toEqual({ ...original, rows: [b, c, a] });
  for (const image of b.images) expect(fs.readFileSync(image.filePath, "utf8")).toBe("original bytes");
});

it("does not wrap boundary rows or change data for invalid row moves", () => {
  const first = addPresetGalleryRow(root(), "style").rows[0].id;
  const second = addPresetGalleryRow(root(), "style").rows[1].id;
  const original = readPresetGallery(root(), "style");
  const file = path.join(root(), "style", "gallery.json");
  const contents = fs.readFileSync(file, "utf8");

  expect(movePresetGalleryRow(root(), "style", first, -1)).toEqual(original);
  expect(movePresetGalleryRow(root(), "style", second, 1)).toEqual(original);
  expect(() => movePresetGalleryRow(root(), "style", "missing", 1)).toThrow("作品图行不存在");
  expect(() => movePresetGalleryRow(root(), "style", "../invalid", 1)).toThrow("Invalid gallery id");
  expect(() => movePresetGalleryRow(root(), "style", first, 0 as 1)).toThrow("Invalid gallery row direction");
  expect(fs.readFileSync(file, "utf8")).toBe(contents);
  expect(readPresetGallery(root(), "style")).toEqual(original);
});

it("persists image reordering within one row and rejects duplicates, missing IDs and cross-row moves", () => {
  const first = addPresetGalleryRow(root(), "style").rows[0].id;
  const second = addPresetGalleryRow(root(), "style").rows[1].id;
  copyPresetGalleryImages(root(), "style", first, [source(), source(), source()]);
  const original = copyPresetGalleryImages(root(), "style", second, [source()]);
  const [a, b, c] = original.rows[0].images;
  const reordered = reorderPresetGalleryImages(root(), "style", first, [c.id, a.id, b.id]);
  expect(reordered.rows[0].images).toEqual([c, a, b]);
  expect(reordered.rows[1]).toEqual(original.rows[1]);
  expect(readPresetGallery(root(), "style")).toEqual(reordered);
  const file = path.join(root(), "style", "gallery.json");
  const contents = fs.readFileSync(file, "utf8");
  for (const invalid of [[a.id, a.id, c.id], [a.id, b.id], [original.rows[1].images[0].id, b.id, c.id], ["missing", b.id, c.id]]) {
    expect(() => reorderPresetGalleryImages(root(), "style", first, invalid)).toThrow("Invalid gallery image order");
  }
  expect(fs.readFileSync(file, "utf8")).toBe(contents);
  expect(reorderPresetGalleryImages(root(), "style", first, [a.id, b.id, c.id])).toEqual(original);
});

it("recycles only the selected image or row, preserving originals and the other rows", async () => {
  const original = source();
  const first = addPresetGalleryRow(root(), "style").rows[0].id;
  const second = addPresetGalleryRow(root(), "style").rows[1].id;
  const imported = copyPresetGalleryImages(root(), "style", first, [original, original]);
  copyPresetGalleryImages(root(), "style", second, [original]);
  const image = imported.rows[0].images[0];
  await removePresetGalleryItem(root(), "style", first, image.id, trash);
  expect(fs.existsSync(`${image.filePath}.recycled`)).toBe(true);
  expect(readPresetGallery(root(), "style").rows.map(row => row.images.length)).toEqual([1, 1]);
  await removePresetGalleryItem(root(), "style", first, undefined, trash);
  expect(readPresetGallery(root(), "style").rows.map(row => row.id)).toEqual([second]);
  expect(fs.existsSync(original)).toBe(true);
});

it("keeps metadata if recycling fails and rejects traversal IDs or unsafe links", async () => {
  const row = addPresetGalleryRow(root(), "style").rows[0].id;
  copyPresetGalleryImages(root(), "style", row, [source()]);
  await expect(removePresetGalleryItem(root(), "style", row, undefined, async () => { throw new Error("Recycle failed"); })).rejects.toThrow("Recycle failed");
  expect(readPresetGallery(root(), "style").rows[0].images).toHaveLength(1);
  expect(() => presetGalleryDirectory(root(), "../../private")).toThrow();
  expect(() => savePresetGalleryLink(root(), "style", "javascript:alert(1)")).toThrow();
});

it("remembers whether the stored link is generated or manually edited", () => {
  savePresetGalleryLink(root(), "style", "https://danbooru.donmai.us/posts?tags=first", true);
  expect(readPresetGallery(root(), "style").linkIsDefault).toBe(true);
  savePresetGalleryLink(root(), "style", "https://example.com/custom");
  expect(readPresetGallery(root(), "style").linkIsDefault).toBe(false);
});

it("supports switching without copying and rolls back failed copies without overwriting target data", () => {
  const row = addPresetGalleryRow(root(), "style").rows[0].id;
  copyPresetGalleryImages(root(), "style", row, [source()]);
  const empty = path.join(workspace, "empty");
  const commit = vi.fn();
  relocatePresetGallery(root(), empty, false, commit);
  expect(commit).toHaveBeenCalledOnce();
  expect(readPresetGallery(empty, "style").rows).toEqual([]);
  expect(() => relocatePresetGallery(root(), empty, true, () => { throw new Error("Commit failed"); })).toThrow("Commit failed");
  expect(fs.existsSync(path.join(empty, "style", "gallery.json"))).toBe(false);
  savePresetGalleryLink(empty, "style", "https://example.com/different");
  expect(() => relocatePresetGallery(root(), empty, true, commit)).toThrow("目标目录已有不同");
  expect(readPresetGallery(empty, "style").link).toBe("https://example.com/different");
  expect(readPresetGallery(root(), "style").rows[0].images).toHaveLength(1);
  expect(() => relocatePresetGallery(root(), path.join(root(), "nested"), true, commit)).toThrow();
});
