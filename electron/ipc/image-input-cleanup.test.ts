import { afterEach, expect, it } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { clearImageInputs } from "./image-input-cleanup";

const roots: string[] = [];
async function fixture() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "nai-input-cleanup-"));
  roots.push(root);
  return root;
}
afterEach(async () => {
  for (const root of roots.splice(0)) {
    if (path.dirname(root) !== path.resolve(os.tmpdir()) || !path.basename(root).startsWith("nai-input-cleanup-")) throw new Error("Invalid fixture path");
    await fs.rm(root, { recursive: true, force: true });
  }
});

it("removes only image-inputs and tolerates an already absent directory", async () => {
  const root = await fixture();
  await fs.mkdir(path.join(root, "image-inputs", "nested"), { recursive: true });
  await fs.writeFile(path.join(root, "image-inputs", "nested", "image.png"), "input");
  await fs.mkdir(path.join(root, "reference-presets"));
  await fs.writeFile(path.join(root, "reference-presets", "saved.png"), "keep");
  await clearImageInputs(root);
  await expect(fs.stat(path.join(root, "image-inputs"))).rejects.toMatchObject({ code: "ENOENT" });
  expect(await fs.readFile(path.join(root, "reference-presets", "saved.png"), "utf8")).toBe("keep");
  await expect(clearImageInputs(root)).resolves.toBeUndefined();
});

it("refuses a redirected input directory and preserves its destination", async () => {
  const root = await fixture();
  const other = await fixture();
  await fs.writeFile(path.join(other, "keep.png"), "keep");
  await fs.symlink(other, path.join(root, "image-inputs"), "junction");
  await expect(clearImageInputs(root)).rejects.toThrow("redirected");
  expect(await fs.readFile(path.join(other, "keep.png"), "utf8")).toBe("keep");
});
