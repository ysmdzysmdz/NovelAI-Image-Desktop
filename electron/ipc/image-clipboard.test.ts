import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { PNG } from "pngjs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const native = vi.hoisted(() => ({ create: vi.fn(), write: vi.fn() }));
vi.mock("electron", () => ({ app: {}, clipboard: { writeImage: native.write }, nativeImage: { createFromBuffer: native.create } }));

let root: string;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "nai-image-copy-"));
  native.write.mockReset();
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
  expect(native.write).toHaveBeenCalledTimes(1);
  expect(native.write.mock.calls[0][0].getSize()).toEqual({ width: 32, height: 24 });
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
});
