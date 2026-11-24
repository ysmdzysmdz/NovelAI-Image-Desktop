import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { create } from "tar";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DEFAULT_LOCAL_GALLERY_REPOSITORY, LOCAL_GALLERY_FOLDER } from "../../src/shared/local-gallery";

const mock = vi.hoisted(() => ({
  root: "", handle: vi.fn(), choose: vi.fn(), open: vi.fn(), get: vi.fn(), send: vi.fn(),
}));
vi.mock("electron", () => ({
  app: { getPath: (key: string) => key === "exe" ? path.join(mock.root, "installed", "app.exe") : mock.root },
  safeStorage: { isEncryptionAvailable: () => false },
  dialog: { showOpenDialog: mock.choose },
  ipcMain: { handle: mock.handle },
  shell: { openPath: mock.open },
}));
vi.mock("axios", () => ({
  default: { get: mock.get, isAxiosError: (error: { isAxiosError?: boolean }) => error.isAxiosError === true },
}));

function invoke(channel: string, ...args: unknown[]) {
  const [, handler] = mock.handle.mock.calls.find(([name]) => name === channel)!;
  return handler({ sender: { send: mock.send, isDestroyed: () => false } }, ...args);
}

function writeFixture(directory: string) {
  function write(name: string, data: string) {
    const file = path.join(directory, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data);
  }
  function manifest(name: string, row: object) {
    write(`data/${name}-zh.json`, JSON.stringify([row]));
  }
  manifest("portrait", {
    id: "person", 缩略图: "thumbs/portrait/person.webp", 原图: "img/portrait/person.webp",
  });
  manifest("pose", {
    id: "pose", 体系: "全身单人・标准系", 姿势编号: "P001", 角度: "正面",
    缩略图: "thumbs/pose/mesh/pose.jpg", 原图: "img/pose/mesh/pose.png",
  });
  for (const [set, name] of [
    ["realistic", "costume"], ["shisei", "costume-shisei"],
    ["charadb", "costume-anime"], ["gia-anime", "costume-gia-anime"],
  ]) {
    const thumbnail = `thumbs/costumes/${set}/outfit.webp`;
    const image = `img/costumes/${set}/outfit.webp`;
    manifest(name, { id: "outfit", 标签: [], 缩略图: thumbnail, 原图: image });
    write(thumbnail, "thumb");
    write(image, "image");
  }
  write("thumbs/portrait/person.webp", "thumb");
  write("img/portrait/person.webp", "image");
  write("thumbs/pose/mesh/pose.jpg", "thumb");
  write("img/pose/mesh/pose.png", "image");
  write("thumbs/pose/depth/pose.webp", "thumb");
  write("img/pose/depth/pose.webp", "image");
  write("README.md", "Repository documentation");
  write(".gitattributes", "*.webp binary");
}

const fixtureName = "ai-pose-gallery-ysmdz-HEAD";
function fixtureArchive() {
  return create({ cwd: mock.root, gzip: true }, [fixtureName]);
}

beforeEach(async () => {
  vi.resetModules();
  vi.resetAllMocks();
  mock.root = fs.mkdtempSync(path.join(os.tmpdir(), "nai-local-gallery-"));
  (await import("./local-gallery")).registerLocalGalleryIpc();
});
afterEach(() => fs.rmSync(mock.root, { recursive: true, force: true }));

it("streams a complete GitHub archive into the custom folder and loads all three catalogs", async () => {
  const { getSetting, setSetting } = await import("./store");
  const folder = path.join(mock.root, "所选目录");
  const database = path.join(folder, LOCAL_GALLERY_FOLDER);
  expect(getSetting("localGalleryRepository")).toBe(DEFAULT_LOCAL_GALLERY_REPOSITORY);
  expect(invoke("localGallery:status")).toEqual({ databaseDirectory: null, progress: null });
  expect(() => invoke("localPoses:list")).toThrow("下载本地数据库");
  mock.choose.mockResolvedValue({ canceled: false, filePaths: [folder] });
  await expect(invoke("localGallery:selectDir")).resolves.toBe(folder);
  setSetting("proxyMode", "custom");
  setSetting("proxyUrl", "http://127.0.0.1:3128");
  writeFixture(path.join(mock.root, fixtureName));
  mock.get.mockImplementation(async (_url, options) => {
    options.onDownloadProgress({ loaded: 100, total: 500 });
    return { data: fixtureArchive() };
  });
  await invoke("localGallery:download", folder, DEFAULT_LOCAL_GALLERY_REPOSITORY);

  expect(mock.get).toHaveBeenCalledWith("https://codeload.github.com/ysmdzysmdz/ai-pose-gallery-ysmdz/tar.gz/HEAD",
    expect.objectContaining({ responseType: "stream", proxy: false, httpsAgent: expect.anything() }));
  expect(mock.send).toHaveBeenCalledWith("localGallery:progress", { loaded: 100, total: 500 });
  expect(mock.send).toHaveBeenCalledWith("localGallery:installed");
  expect(invoke("localGallery:status")).toEqual({ databaseDirectory: database, progress: null });
  expect(fs.readFileSync(path.join(database, "README.md"), "utf8")).toBe("Repository documentation");
  expect(fs.readFileSync(path.join(database, ".gitattributes"), "utf8")).toBe("*.webp binary");
  await expect(invoke("localPortraits:list")).resolves.toMatchObject([{ id: "person" }]);
  await expect(invoke("localPoses:list")).resolves.toMatchObject([{ views: [{ id: "pose" }] }]);
  await expect(invoke("localOutfits:list", "realistic")).resolves.toMatchObject([{ id: "outfit" }]);

  mock.open.mockResolvedValue("");
  await invoke("localGallery:openDir");
  expect(mock.open).toHaveBeenCalledWith(database);
  expect(invoke("localGallery:resetDir")).toBe(path.join(mock.root, "local-gallery"));
});

it("keeps the previous database if extraction fails, then replaces it on a successful retry", async () => {
  const { getSetting, setSetting } = await import("./store");
  const folder = getSetting("localGalleryDir");
  const database = path.join(folder, LOCAL_GALLERY_FOLDER);
  const fixture = path.join(mock.root, fixtureName);
  writeFixture(fixture);
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, "user.txt"), "User file");
  setSetting("proxyForGitHubDownloads", false);
  mock.get.mockImplementationOnce(async () => ({ data: fixtureArchive() }));
  await invoke("localGallery:download", folder, DEFAULT_LOCAL_GALLERY_REPOSITORY);

  mock.get.mockResolvedValueOnce({ data: Readable.from([Buffer.from("not an archive")]) });
  await expect(invoke("localGallery:download", folder, DEFAULT_LOCAL_GALLERY_REPOSITORY)).rejects.toThrow();
  expect(fs.readFileSync(path.join(database, "README.md"), "utf8")).toBe("Repository documentation");
  expect(fs.readdirSync(folder).sort()).toEqual([LOCAL_GALLERY_FOLDER, "user.txt"]);

  fs.writeFileSync(path.join(fixture, "README.md"), "Updated documentation");
  mock.get.mockImplementationOnce(async () => ({ data: fixtureArchive() }));
  await invoke("localGallery:download", folder, DEFAULT_LOCAL_GALLERY_REPOSITORY);
  expect(mock.get.mock.lastCall?.[1]).toMatchObject({ proxy: false });
  expect(mock.get.mock.lastCall?.[1].httpsAgent).toBeUndefined();
  expect(fs.readFileSync(path.join(database, "README.md"), "utf8")).toBe("Updated documentation");
  expect(fs.readFileSync(path.join(folder, "user.txt"), "utf8")).toBe("User file");
});

it("opens a manually selected database or its parent and protects manually placed files", async () => {
  const { setSetting } = await import("./store");
  const folder = path.join(mock.root, "manual");
  const database = path.join(folder, LOCAL_GALLERY_FOLDER);
  writeFixture(database);
  setSetting("localGalleryDir", database);
  expect(invoke("localGallery:status").databaseDirectory).toBe(database);
  setSetting("localGalleryDir", folder);
  await expect(invoke("localPortraits:list")).resolves.toMatchObject([{ id: "person" }]);
  await expect(invoke("localGallery:download", folder, DEFAULT_LOCAL_GALLERY_REPOSITORY)).rejects.toThrow("同名目录已存在");
  expect(mock.get).not.toHaveBeenCalled();
  expect(fs.readFileSync(path.join(database, "README.md"), "utf8")).toBe("Repository documentation");
});
