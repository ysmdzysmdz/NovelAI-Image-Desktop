import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { DEFAULT_INSPIRATION_REPOSITORY, INSPIRATION_SOURCES } from "../../src/shared/inspiration";

const electron = vi.hoisted(() => ({ root: "", handle: vi.fn(), showOpenDialog: vi.fn(), send: vi.fn(), get: vi.fn() }));
vi.mock("electron", () => ({
  app: { getPath: (name: string) => name === "exe" ? path.join(electron.root, "installed", "app.exe") : electron.root },
  safeStorage: { isEncryptionAvailable: () => false },
  dialog: { showOpenDialog: electron.showOpenDialog },
  ipcMain: { handle: electron.handle },
}));
vi.mock("axios", () => ({
  default: { get: electron.get, isAxiosError: (error: { isAxiosError?: boolean }) => error.isAxiosError === true },
}));

beforeEach(async () => {
  vi.resetModules();
  vi.resetAllMocks();
  electron.root = await mkdtemp(path.join(tmpdir(), "nai-local-data-ipc-"));
});
afterEach(async () => { await rm(electron.root, { recursive: true, force: true }); });

function invoke(channel: string, ...args: unknown[]) {
  const [, listener] = electron.handle.mock.calls.findLast(([name]) => name === channel)!;
  return listener({ sender: { send: electron.send, isDestroyed: () => false } }, ...args);
}

async function seed(directory: string) {
  await mkdir(directory, { recursive: true });
  for (const source of INSPIRATION_SOURCES) await writeFile(path.join(directory, `${source}-done.csv`), `tag,zh\n${source}_existing,`);
}

it("switches browse, search and editing to a persisted directory without copying CSVs", async () => {
  const { registerLocalDataIpc } = await import("./local-data-ipc");
  const { getSetting } = await import("./store");
  const original = path.join(electron.root, "inspiration");
  const destination = path.join(electron.root, "本地数据");
  const artistQuery = { source: "artist", query: "", page: 0 };
  await seed(original);
  const tools = registerLocalDataIpc();
  expect(getSetting("localDataDir")).toBe(original);
  const originalArtist = await invoke("localData:list", artistQuery);
  const edit = { source: "artist", index: 0, revision: originalArtist.revision, values: ["edited_artist", "已修改"] };
  await invoke("localData:update", edit);
  await expect(readFile(originalArtist.filePath + ".bak")).rejects.toMatchObject({ code: "ENOENT" });

  await mkdir(destination);
  await writeFile(path.join(destination, "character-done.csv"), "tag,zh\nexisting_character,现有数据");
  electron.showOpenDialog.mockResolvedValueOnce({ canceled: true, filePaths: [] });
  await expect(invoke("localData:selectDirectory")).resolves.toBeNull();
  expect(getSetting("localDataDir")).toBe(original);
  electron.showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [destination] });
  await expect(invoke("localData:selectDirectory")).resolves.toBe(destination);
  expect(electron.showOpenDialog).toHaveBeenLastCalledWith(expect.objectContaining({ defaultPath: original }));
  expect(getSetting("localDataDir")).toBe(destination);
  expect(await invoke("localData:availableSources")).toEqual(["character"]);
  await expect(invoke("localData:list", artistQuery)).rejects.toThrow("缺少 artist-done.csv");
  expect(await invoke("inspiration:search", { query: "existing_character", sources: ["character"] })).toMatchObject({ groups: [{ total: 1 }] });
  expect(await tools.searchInspiration({ query: "edited_artist", source: "artist" })).toMatchObject({ structuredContent: { total: 0 } });

  expect(await readFile(originalArtist.filePath, "utf8")).toContain("edited_artist");
  vi.resetModules();
  (await import("./local-data-ipc")).registerLocalDataIpc();
  expect((await import("./store")).getSetting("localDataDir")).toBe(destination);
  // Restart installs a new set of IPC listeners.
  expect(await invoke("localData:list", { ...artistQuery, source: "character" })).toMatchObject({ rows: [{ values: ["existing_character", "现有数据"] }] });
});

it("keeps the current setting and catalog when a typed path contains a malformed CSV", async () => {
  const { registerLocalDataIpc } = await import("./local-data-ipc");
  const { getSetting } = await import("./store");
  const original = getSetting("localDataDir");
  await seed(original);
  const tools = registerLocalDataIpc();
  const destination = path.join(electron.root, "invalid");
  await mkdir(destination);
  const badCsv = path.join(destination, "artist-done.csv");
  await writeFile(badCsv, "tag,zh\nmissing_second_field");
  await expect(tools.setDirectory(destination)).rejects.toThrow("CSV 列格式不正确");
  expect(getSetting("localDataDir")).toBe(original);
  expect(await readFile(badCsv, "utf8")).toBe("tag,zh\nmissing_second_field");
  expect(await invoke("inspiration:search", { query: "artist_existing", sources: ["artist"] })).toMatchObject({ groups: [{ total: 1 }] });
  await expect(tools.setDirectory(path.join(electron.root, "new directory"))).resolves.toBe(path.join(electron.root, "new directory"));
});

it("downloads the three CSVs to the custom folder, refreshes search and rolls back a blocked replacement", async () => {
  const { registerLocalDataIpc } = await import("./local-data-ipc");
  const { getSetting, setSetting } = await import("./store");
  expect(getSetting("inspirationRepository")).toBe(DEFAULT_INSPIRATION_REPOSITORY);
  const tools = registerLocalDataIpc();
  expect(await invoke("localData:availableSources")).toEqual([]);
  expect(await invoke("inspiration:search", { query: "first", sources: ["artist"] })).toMatchObject({ groups: [] });
  const destination = await tools.setDirectory(path.join(electron.root, "已选择"));
  await writeFile(path.join(destination, "notes.txt"), "preserve");
  setSetting("proxyMode", "custom");
  setSetting("proxyUrl", "http://127.0.0.1:3128");
  const zip = new JSZip();
  for (const source of INSPIRATION_SOURCES) zip.file(`inspiration-HEAD/data/${source}-done.csv`, `tag,zh\n${source}_downloaded,中文`);
  zip.file("inspiration-HEAD/other.csv", "excluded");
  electron.get.mockResolvedValue({ data: await zip.generateAsync({ type: "nodebuffer" }) });
  await invoke("localData:download", destination, DEFAULT_INSPIRATION_REPOSITORY);
  expect(electron.get).toHaveBeenCalledWith("https://codeload.github.com/ysmdzysmdz/inspiration/zip/HEAD",
    expect.objectContaining({ proxy: false, httpsAgent: expect.anything() }));
  expect(await invoke("localData:availableSources")).toEqual([...INSPIRATION_SOURCES]);
  expect(electron.send).toHaveBeenCalledWith("localData:downloaded");
  expect(await invoke("inspiration:search", { query: "artist_downloaded", sources: ["artist"] })).toMatchObject({ groups: [{ total: 1 }] });
  expect(await tools.searchInspiration({ query: "general_downloaded", source: "general" })).toMatchObject({ structuredContent: { total: 1 } });
  expect((await readdir(destination)).sort()).toEqual(["artist-done.csv", "character-done.csv", "general-done.csv", "notes.txt"]);

  for (const source of INSPIRATION_SOURCES) zip.file(`inspiration-HEAD/data/${source}-done.csv`, `tag,zh\n${source}_updated,中文`);
  electron.get.mockResolvedValue({ data: await zip.generateAsync({ type: "nodebuffer" }) });
  setSetting("proxyForGitHubDownloads", false);
  await rm(path.join(destination, "general-done.csv"));
  await mkdir(path.join(destination, "general-done.csv"));
  await expect(invoke("localData:download", destination, DEFAULT_INSPIRATION_REPOSITORY)).rejects.toThrow("目标不是普通 CSV 文件");
  expect(await readFile(path.join(destination, "artist-done.csv"), "utf8")).toContain("artist_downloaded");
  expect(electron.get.mock.lastCall?.[1]).toMatchObject({ proxy: false });
  expect(electron.get.mock.lastCall?.[1].httpsAgent).toBeUndefined();
  expect(electron.send).toHaveBeenCalledTimes(1);
});
