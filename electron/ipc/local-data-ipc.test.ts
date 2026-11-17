import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { INSPIRATION_SOURCES } from "../../src/shared/inspiration";

const electron = vi.hoisted(() => ({ root: "", handle: vi.fn(), showOpenDialog: vi.fn() }));
vi.mock("electron", () => ({
  app: { getPath: (name: string) => name === "exe" ? path.join(electron.root, "installed", "app.exe") : electron.root },
  safeStorage: { isEncryptionAvailable: () => false },
  dialog: { showOpenDialog: electron.showOpenDialog },
  ipcMain: { handle: electron.handle },
}));

let bundled: string;
beforeEach(async () => {
  vi.resetModules();
  electron.handle.mockReset();
  electron.showOpenDialog.mockReset();
  electron.root = await mkdtemp(path.join(tmpdir(), "nai-local-data-ipc-"));
  bundled = path.join(electron.root, "bundled");
  await mkdir(bundled);
  for (const source of INSPIRATION_SOURCES) await writeFile(path.join(bundled, `${source}-done.csv`), `tag,zh\n${source}_bundled,`);
});
afterEach(async () => { await rm(electron.root, { recursive: true, force: true }); });

function invoke(channel: string, ...args: unknown[]) {
  const [, listener] = electron.handle.mock.calls.findLast(([name]) => name === channel)!;
  return listener({}, ...args);
}

it("switches browse, search and editing to a persisted directory while preserving existing CSVs and copying missing data", async () => {
  const { registerLocalDataIpc } = await import("./local-data-ipc");
  const { getSetting } = await import("./store");
  const original = path.join(electron.root, "inspiration");
  const destination = path.join(electron.root, "本地数据");
  const artistQuery = { source: "artist", query: "", page: 0 };
  const generalQuery = { ...artistQuery, source: "general" };
  const tools = registerLocalDataIpc(bundled);
  expect(getSetting("localDataDir")).toBe(original);
  const originalArtist = await invoke("localData:list", artistQuery);
  const originalGeneral = await invoke("localData:list", generalQuery);
  const edit = { source: "artist", index: 0, revision: originalArtist.revision, values: ["edited_artist", "已修改"] };
  await invoke("localData:update", edit);
  await invoke("localData:category", { operation: "create", level: 1, name: "My category", revision: originalGeneral.revision });
  const editedGeneral = await invoke("localData:list", generalQuery);

  await mkdir(destination);
  await writeFile(path.join(destination, "character-done.csv"), "tag,zh\nexisting_character,现有数据");
  electron.showOpenDialog.mockResolvedValueOnce({ canceled: true, filePaths: [] });
  await expect(invoke("localData:selectDirectory")).resolves.toBeNull();
  expect(getSetting("localDataDir")).toBe(original);
  electron.showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [destination] });
  await expect(invoke("localData:selectDirectory")).resolves.toBe(destination);
  expect(electron.showOpenDialog).toHaveBeenLastCalledWith(expect.objectContaining({ defaultPath: original }));
  expect(getSetting("localDataDir")).toBe(destination);
  const movedArtist = await invoke("localData:list", artistQuery);
  expect(movedArtist).toMatchObject({ filePath: path.join(destination, "artist-done.csv"), rows: [{ values: edit.values }] });
  expect(await readFile(movedArtist.filePath + ".bak", "utf8")).toBe("tag,zh\nartist_bundled,");
  expect(await invoke("localData:list", generalQuery)).toMatchObject({ categories: [{ name: "My category", count: 0 }] });
  await expect(invoke("localData:category", { operation: "delete", level: 1, name: "My category", revision: editedGeneral.revision })).rejects.toThrow("重新加载");
  expect(await invoke("inspiration:search", { query: "existing_character", sources: ["character"] })).toMatchObject({ groups: [{ total: 1 }] });
  expect(await tools.searchInspiration({ query: "edited_artist", source: "artist" })).toMatchObject({ structuredContent: { total: 1 } });

  await invoke("localData:update", { ...edit, revision: movedArtist.revision, values: ["new_directory_edit", ""] });
  expect(await readFile(originalArtist.filePath, "utf8")).toContain("edited_artist");
  vi.resetModules();
  (await import("./local-data-ipc")).registerLocalDataIpc(bundled);
  expect((await import("./store")).getSetting("localDataDir")).toBe(destination);
  // Restart installs a new set of IPC listeners.
  expect(await invoke("localData:list", artistQuery)).toMatchObject({ rows: [{ values: ["new_directory_edit", ""] }] });
});

it("keeps the current setting and catalog when a typed path contains a malformed CSV", async () => {
  const { registerLocalDataIpc } = await import("./local-data-ipc");
  const { getSetting } = await import("./store");
  const tools = registerLocalDataIpc(bundled);
  const original = getSetting("localDataDir");
  const destination = path.join(electron.root, "invalid");
  await mkdir(destination);
  const badCsv = path.join(destination, "artist-done.csv");
  await writeFile(badCsv, "tag,zh\nmissing_second_field");
  await expect(tools.setDirectory(destination)).rejects.toThrow("CSV 列格式不正确");
  expect(getSetting("localDataDir")).toBe(original);
  expect(await readFile(badCsv, "utf8")).toBe("tag,zh\nmissing_second_field");
  expect(await invoke("inspiration:search", { query: "artist_bundled", sources: ["artist"] })).toMatchObject({ groups: [{ total: 1 }] });
  await expect(tools.setDirectory(path.join(electron.root, "new directory"))).resolves.toBe(path.join(electron.root, "new directory"));
});
