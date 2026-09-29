import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ root: "" }));
vi.mock("electron", () => ({
  app: { isPackaged: false, getPath: () => env.root, getVersion: () => "test" },
  safeStorage: {},
  dialog: {},
  shell: {},
}));
afterEach(() => {
  if (env.root) fs.rmSync(env.root, { recursive: true, force: true });
  vi.resetModules();
});

it("keeps generation history in memory but omits it from disk and ignores legacy history on restart", async () => {
  env.root = fs.mkdtempSync(path.join(os.tmpdir(), "nai-session-history-"));
  const file = path.join(env.root, "novelai-image-desktop.json");
  fs.writeFileSync(file, JSON.stringify({ history: [{ id: "legacy" }] }));
  const store = await import("./store");
  const data = store.readStore();
  expect(data.history).toEqual([]);
  data.history.push({ id: "session" } as never);
  data.settings.language = "en-US";
  store.writeStore(data);
  expect(store.readStore().history).toEqual([{ id: "session" }]);
  const disk = JSON.parse(fs.readFileSync(file, "utf8"));
  expect(disk).not.toHaveProperty("history");
  expect(disk.settings.language).toBe("en-US");
  expect(disk).toHaveProperty("reverseHistory");
  expect(disk).toHaveProperty("convertHistory");
  vi.resetModules();
  const restarted = await import("./store");
  expect(restarted.readStore().history).toEqual([]);
  expect(restarted.readStore().settings.language).toBe("en-US");
});

it("excludes the retired image category even when an older caller requests it", async () => {
  env.root = fs.mkdtempSync(path.join(os.tmpdir(), "nai-backup-history-"));
  const { exportDataBackup } = await import("./data-backup");
  const result = await exportDataBackup({
    destination: "internal",
    categories: ["configuration", "imageHistory"] as never,
  });
  expect(result.ok).toBe(true);
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(fs.readFileSync(result.path!));
  expect(zip.file("data/configuration.json")).not.toBeNull();
  expect(zip.file("data/image-history.json")).toBeNull();
  const manifest = JSON.parse(await zip.file("manifest.json")!.async("string"));
  expect(manifest.categories.map((item: { category: string }) => item.category)).toEqual(["configuration"]);
});
