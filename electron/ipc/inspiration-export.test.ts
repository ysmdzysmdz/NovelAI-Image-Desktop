import { afterEach, expect, it, vi } from "vitest";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { INSPIRATION_SOURCES } from "../../src/shared/inspiration";
const choose = vi.hoisted(() => vi.fn());
vi.mock("electron", () => ({ dialog: { showOpenDialog: choose } }));
import { exportInspirationData } from "./inspiration-export";

let root: string;
afterEach(async () => { if (root) await rm(root, { recursive: true, force: true }); });

it("exports byte-identical copies without overwriting existing files", async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "inspiration-test-"));
  const source = path.join(root, "source");
  await mkdir(source);
  for (const name of INSPIRATION_SOURCES) await writeFile(path.join(source, `${name}-done.csv`), `\uFEFFtag,中文\r\n${name},测试\r\n`);
  choose.mockResolvedValue({ canceled: false, filePaths: [root] });
  const first = await exportInspirationData(source);
  const second = await exportInspirationData(source);
  expect(first).not.toBe(second);
  for (const name of INSPIRATION_SOURCES) {
    expect(await readFile(path.join(first!, `${name}-done.csv`))).toEqual(await readFile(path.join(source, `${name}-done.csv`)));
  }
});

it("cancels without creating files and cleans up incomplete exports", async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "inspiration-test-"));
  choose.mockResolvedValue({ canceled: true, filePaths: [] });
  expect(await exportInspirationData(root)).toBeNull();
  expect(await readdir(root)).toEqual([]);
  await writeFile(path.join(root, "artist-done.csv"), "tag\nartist");
  choose.mockResolvedValue({ canceled: false, filePaths: [root] });
  await expect(exportInspirationData(root)).rejects.toThrow();
  expect(await readdir(root)).toEqual(["artist-done.csv"]);
});
