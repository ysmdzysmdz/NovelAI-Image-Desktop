import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { PNG } from "pngjs";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const native = vi.hoisted(() => ({ create: vi.fn(), write: vi.fn(), writeText: vi.fn(), writeBuffer: vi.fn(), copyPng: vi.fn(), readBuffer: vi.fn(), readImage: vi.fn(), formats: vi.fn() }));
vi.mock("electron", () => ({ app: {}, protocol: {}, clipboard: { writeImage: native.write, writeText: native.writeText, writeBuffer: native.writeBuffer,
  readBuffer: native.readBuffer, readImage: native.readImage, availableFormats: native.formats }, nativeImage: { createFromBuffer: native.create } }));
vi.mock("./windows-png-clipboard", () => ({ copyPngToWindowsClipboard: native.copyPng }));

let root: string;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "nai-image-copy-"));
  native.write.mockReset();
  native.writeText.mockReset();
  native.writeBuffer.mockReset();
  native.copyPng.mockReset().mockResolvedValue(undefined);
  native.readBuffer.mockReset().mockReturnValue(Buffer.alloc(0));
  native.readImage.mockReset().mockReturnValue({ isEmpty: () => true });
  native.formats.mockReset().mockReturnValue([]);
  native.create.mockImplementation((bytes: Buffer) => {
    try {
      const png = PNG.sync.read(bytes);
      return { isEmpty: () => false, getSize: () => ({ width: png.width, height: png.height }), bytes };
    } catch { return { isEmpty: () => true, getSize: () => ({ width: 0, height: 0 }) }; }
  });
});
afterEach(async () => {
  if (path.dirname(path.resolve(root)) !== path.resolve(os.tmpdir()) || !path.basename(root).startsWith("nai-image-copy-")) throw new Error("Unexpected test folder");
  await fs.rm(root, { recursive: true, force: true });
});

it.each(["png", "webp", "tiff"] as const)("copies decoded %s pixels without changing the original file", async format => {
  const { copyImageToClipboard } = await import("./image-clipboard");
  const bytes = await sharp({ create: { width: 32, height: 24, channels: 4, background: "#7d9c6a" } }).toFormat(format).toBuffer();
  const file = path.join(root, `reference.${format}`);
  await fs.writeFile(file, bytes);
  await copyImageToClipboard(file);
  if (format === "png") {
    if (process.platform === "win32") expect(native.copyPng).toHaveBeenCalledExactlyOnceWith(bytes);
    else expect(native.writeBuffer).toHaveBeenCalledExactlyOnceWith(process.platform === "darwin" ? "public.png" : "image/png", bytes);
    expect(native.write).not.toHaveBeenCalled();
  } else {
    expect(native.write).toHaveBeenCalledTimes(1);
    expect(native.write.mock.calls[0][0].getSize()).toEqual({ width: 32, height: 24 });
  }
  expect(await fs.readFile(file)).toEqual(bytes);
});

it("leaves the clipboard untouched for missing, corrupt or non-image input", async () => {
  const { copyImageToClipboard } = await import("./image-clipboard");
  await expect(copyImageToClipboard("relative.png")).rejects.toThrow();
  await expect(copyImageToClipboard(path.join(root, "missing.png"))).rejects.toThrow();
  const file = path.join(root, "corrupt.png");
  await fs.writeFile(file, "not an image");
  await expect(copyImageToClipboard(file)).rejects.toThrow();
  await expect(copyImageToClipboard(root)).rejects.toThrow();
  expect(native.write).not.toHaveBeenCalled();
  expect(native.writeBuffer).not.toHaveBeenCalled();
  expect(native.copyPng).not.toHaveBeenCalled();
});

it("copies the authorized local preview image or its native path", async () => {
  const { copyLocalMediaToClipboard } = await import("./image-clipboard");
  const { toLocalMediaUrl } = await import("./local-media-protocol");
  const file = path.join(root, "深度图 #1.webp");
  const bytes = await sharp({ create: { width: 19, height: 13, channels: 4, background: "blue" } }).webp().toBuffer();
  await fs.writeFile(file, bytes);
  const unregisteredUrl = `nai-local://file/${encodeURIComponent(pathToFileURL(file).href)}`;
  await expect(copyLocalMediaToClipboard(unregisteredUrl, "path")).rejects.toThrow();
  expect(native.writeText).not.toHaveBeenCalled();
  const url = toLocalMediaUrl(file);
  await copyLocalMediaToClipboard(url, "path");
  expect(native.writeText).toHaveBeenCalledExactlyOnceWith(file);
  expect(native.write).not.toHaveBeenCalled();
  await copyLocalMediaToClipboard(url, "image");
  expect(native.write).toHaveBeenCalledTimes(1);
  expect(native.write.mock.calls[0][0].getSize()).toEqual({ width: 19, height: 13 });
});

it("reads original encoded PNG bytes before the bitmap and keeps embedded metadata", async () => {
  const { readClipboardImageFiles } = await import("./image-clipboard");
  const bytes = await sharp({ create: { width: 8, height: 8, channels: 4, background: "red" } }).png().toBuffer();
  native.readBuffer.mockReturnValue(bytes);
  expect(await readClipboardImageFiles()).toEqual([{ name: "clipboard.png", bytes }]);
  expect(native.readImage).not.toHaveBeenCalled();
});

it("falls back to bitmap paste when no encoded PNG is available", async () => {
  const { readClipboardImageFiles } = await import("./image-clipboard");
  const bytes = await sharp({ create: { width: 8, height: 8, channels: 4, background: "blue" } }).png().toBuffer();
  native.readImage.mockReturnValue({ isEmpty: () => false, getSize: () => ({ width: 8, height: 8 }), toPNG: () => bytes });
  expect(await readClipboardImageFiles()).toEqual([{ name: "clipboard.png", bytes }]);
});

it("rejects corrupt encoded PNG data instead of importing it", async () => {
  const { readClipboardImageFiles } = await import("./image-clipboard");
  native.readBuffer.mockReturnValue(Buffer.from([137,80,78,71,13,10,26,10]));
  await expect(readClipboardImageFiles()).rejects.toThrow();
});
