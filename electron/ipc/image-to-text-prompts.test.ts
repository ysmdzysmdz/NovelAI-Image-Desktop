import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import JSZip from "jszip";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DEFAULT_IMAGE_TO_TEXT_PROMPT_REPOSITORY } from "../../src/shared/image-to-text-prompts";

const mock = vi.hoisted(() => ({
  root: "",
  handle: vi.fn(),
  choose: vi.fn(),
  open: vi.fn(),
  trash: vi.fn(),
  copyText: vi.fn(),
  createClient: vi.fn(),
}));

vi.mock("electron", () => ({
  app: { getPath: (key: string) => key === "exe" ? path.join(mock.root, "installed", "app.exe") : mock.root },
  safeStorage: { isEncryptionAvailable: () => false },
  dialog: { showOpenDialog: mock.choose },
  clipboard: { writeText: mock.copyText },
  ipcMain: { handle: mock.handle },
  shell: { openPath: mock.open, trashItem: mock.trash },
}));
vi.mock("axios", () => ({
  default: { create: mock.createClient, isAxiosError: (error: { isAxiosError?: boolean }) => error.isAxiosError === true },
}));

function invoke(channel: string, ...args: unknown[]) {
  const [, listener] = mock.handle.mock.calls.find(([name]) => name === `imageToTextPrompts:${channel}`)!;
  return listener({}, ...args);
}

beforeEach(async () => {
  vi.resetModules();
  vi.resetAllMocks();
  mock.root = fs.mkdtempSync(path.join(os.tmpdir(), "nai-image-to-text-prompts-"));
  (await import("./image-to-text-prompts")).registerImageToTextPromptIpc();
});
afterEach(() => fs.rmSync(mock.root, { recursive: true, force: true }));

const commit = "a".repeat(40);
const tree = "b".repeat(40);

it("previews and copies the selected Markdown with the exact metadata and native image path", async () => {
  const { getSetting } = await import("./store");
  const { toLocalMediaUrl } = await import("./local-media-protocol");
  const directory = getSetting("imageToTextPromptDir");
  const file = "子目录/详细 #2.MD";
  const templatePath = path.join(directory, file);
  const imagePath = path.join(mock.root, "图库 #1", "姿势", "侧面.png");
  const base = "全身单人・标准系,后仰坐";
  fs.mkdirSync(path.dirname(templatePath), { recursive: true });
  fs.writeFileSync(templatePath, "# Template\r\n保留空白  \n");
  const tail = `\n\n# 基础提示词\n${base}\n\n# 图片路径\n${imagePath}`;
  const unauthorized = `nai-local://file/${encodeURIComponent(pathToFileURL(imagePath).href)}`;
  expect(() => invoke("assemble", directory, file, base, unauthorized, true)).toThrow("请选择本地图片");
  const imageUrl = toLocalMediaUrl(imagePath);
  expect(invoke("assemble", directory, file, base, imageUrl)).toBe("# Template\r\n保留空白  \n" + tail);
  expect(mock.copyText).not.toHaveBeenCalled();
  fs.writeFileSync(templatePath, "# Edited");
  expect(invoke("assemble", directory, file, base, imageUrl, true)).toBe("# Edited" + tail);
  expect(mock.copyText).toHaveBeenCalledExactlyOnceWith("# Edited" + tail);
  expect(fs.readFileSync(templatePath, "utf8")).toBe("# Edited");
});

function githubFixture() {
  const api = vi.fn()
    .mockResolvedValueOnce({ data: [{ sha: commit, commit: { tree: { sha: tree } } }] })
    .mockResolvedValueOnce({ data: {
      truncated: false,
      tree: [
        { path: "same.md", type: "blob", mode: "100644" },
        { path: "中文/图像 #1.MD", type: "blob", mode: "100644" },
        { path: "skip.json", type: "blob", mode: "100644" },
        { path: "link.md", type: "blob", mode: "120000" },
      ],
    } });
  const raw = vi.fn()
    .mockResolvedValueOnce({ data: Buffer.from("# Updated\r\n") })
    .mockResolvedValueOnce({ data: Buffer.from("# 子目录") });
  mock.createClient.mockReturnValueOnce({ get: api }).mockReturnValueOnce({ get: raw });
  return { api, raw };
}

it("downloads only regular Markdown files at the selected commit and routes both GitHub hosts using the enabled proxy", async () => {
  const { getSetting, setSetting } = await import("./store");
  const directory = getSetting("imageToTextPromptDir");
  expect(getSetting("imageToTextPromptRepository")).toBe(DEFAULT_IMAGE_TO_TEXT_PROMPT_REPOSITORY);
  expect(getSetting("proxyForGitHubDownloads")).toBe(true);
  setSetting("proxyMode", "custom");
  setSetting("proxyUrl", "http://127.0.0.1:3128");
  await invoke("save", directory, null, "same", "Previous");
  const { api, raw } = githubFixture();
  await expect(invoke("download", directory, DEFAULT_IMAGE_TO_TEXT_PROMPT_REPOSITORY)).resolves.toBe(2);
  expect(api.mock.calls).toEqual([
    ["commits", { params: { per_page: 1 }, validateStatus: expect.any(Function) }],
    [`git/trees/${tree}`, { params: { recursive: 1 } }],
  ]);
  expect(raw.mock.calls).toEqual([["same.md"], ["%E4%B8%AD%E6%96%87/%E5%9B%BE%E5%83%8F%20%231.MD"]]);
  expect(mock.createClient.mock.calls.map(([config]) => config)).toEqual([
    expect.objectContaining({ baseURL: "https://api.github.com/repos/ysmdzysmdz/image2text-prompt/", proxy: false, httpsAgent: expect.anything() }),
    expect.objectContaining({ baseURL: `https://raw.githubusercontent.com/ysmdzysmdz/image2text-prompt/${commit}/`, proxy: false, httpsAgent: expect.anything() }),
  ]);
  expect(invoke("list", directory)).toEqual(expect.arrayContaining(["same.md", "中文/图像 #1.MD"]));
  expect(fs.readdirSync(directory).sort()).toEqual(["same.md", "中文"]);
  expect(invoke("read", directory, "same.md")).toBe("# Updated\r\n");
  expect(invoke("read", directory, "中文/图像 #1.MD")).toBe("# 子目录");
});

it("bypasses the configured proxy when disabled and preserves the original files if a download fails", async () => {
  const { getSetting, setSetting } = await import("./store");
  const directory = getSetting("imageToTextPromptDir");
  setSetting("proxyMode", "custom");
  setSetting("proxyUrl", "http://127.0.0.1:3128");
  setSetting("proxyForGitHubDownloads", false);
  await invoke("save", directory, null, "same.md", "Previous");
  const { raw } = githubFixture();
  raw.mockReset().mockResolvedValueOnce({ data: Buffer.from("Replacement") })
    .mockRejectedValueOnce(Object.assign(new Error("temporary failure"), { isAxiosError: true }));
  await expect(invoke("download", directory, DEFAULT_IMAGE_TO_TEXT_PROMPT_REPOSITORY)).rejects.toThrow("GitHub 下载失败");
  expect(mock.createClient.mock.calls).toHaveLength(2);
  for (const [config] of mock.createClient.mock.calls) {
    expect(config.proxy).toBe(false);
    expect(config.httpsAgent).toBeUndefined();
  }
  expect(invoke("read", directory, "same.md")).toBe("Previous");
  expect(fs.readdirSync(directory)).toEqual(["same.md"]);
});

it.each([403, 429])("falls back to the ZIP on HTTP %i and preserves the Markdown-only import", async status => {
  const { getSetting, setSetting } = await import("./store");
  const directory = getSetting("imageToTextPromptDir");
  setSetting("proxyMode", "custom");
  setSetting("proxyUrl", "http://127.0.0.1:3128");
  await invoke("save", directory, null, "same.md", "Previous");
  const denied = { isAxiosError: true, response: { status } };
  if (status === 403) {
    mock.createClient.mockReturnValueOnce({ get: vi.fn().mockRejectedValueOnce(denied) });
  } else {
    const { raw } = githubFixture();
    raw.mockReset().mockResolvedValueOnce({ data: Buffer.from("Partially downloaded") }).mockRejectedValueOnce(denied);
  }

  const zip = new JSZip();
  zip.file("image2text-prompt-HEAD/same.md", "# From the archive");
  zip.file("image2text-prompt-HEAD/子目录/另一个.MD", "# Nested");
  zip.file("image2text-prompt-HEAD/skip.js", "Other data");
  zip.file("image2text-prompt-HEAD/link.md", "same.md", { unixPermissions: 0o120777 });
  zip.file("image2text-prompt-HEAD/../escaping.md", "Outside the archive root");
  const getArchive = vi.fn().mockResolvedValueOnce({ data: await zip.generateAsync({ type: "nodebuffer", platform: "UNIX" }) });
  mock.createClient.mockReturnValueOnce({ get: getArchive });

  await expect(invoke("download", directory, DEFAULT_IMAGE_TO_TEXT_PROMPT_REPOSITORY)).resolves.toBe(2);
  expect(mock.createClient).toHaveBeenLastCalledWith(expect.objectContaining({
    baseURL: "https://codeload.github.com/ysmdzysmdz/image2text-prompt/",
    proxy: false,
    httpsAgent: expect.anything(),
  }));
  expect(getArchive).toHaveBeenCalledExactlyOnceWith("zip/HEAD");
  expect(invoke("list", directory)).toEqual(expect.arrayContaining(["same.md", "子目录/另一个.MD"]));
  expect(fs.readdirSync(directory).sort()).toEqual(["same.md", "子目录"]);
  expect(invoke("read", directory, "same.md")).toBe("# From the archive");
});

it("reports which download host failed if both GitHub requests are rejected", async () => {
  const { getSetting, setSetting } = await import("./store");
  setSetting("proxyForGitHubDownloads", false);
  const reject = vi.fn().mockRejectedValue({ isAxiosError: true, response: { status: 403 } });
  mock.createClient.mockReturnValue({ get: reject });

  await expect(invoke("download", getSetting("imageToTextPromptDir"), DEFAULT_IMAGE_TO_TEXT_PROMPT_REPOSITORY))
    .rejects.toThrow("codeload.github.com，HTTP 403");
  expect(mock.createClient.mock.calls).toHaveLength(2);
  expect(mock.createClient.mock.lastCall?.[0]).toMatchObject({ proxy: false });
  expect(mock.createClient.mock.lastCall?.[0].httpsAgent).toBeUndefined();
});

it("handles empty repositories and saves, renames, and trashes prompts in the persisted custom folder", async () => {
  const { getSetting } = await import("./store");
  const original = getSetting("imageToTextPromptDir");
  const directory = path.join(mock.root, "自定义");
  mock.choose.mockResolvedValue({ canceled: false, filePaths: [directory] });
  await expect(invoke("selectDir")).resolves.toBe(directory);
  expect(getSetting("imageToTextPromptDir")).toBe(directory);
  expect(() => invoke("list", original)).toThrow("保存目录已更改");
  mock.open.mockResolvedValue("");
  await invoke("openDir");
  const canonicalDirectory = fs.realpathSync.native(directory);
  expect(mock.open).toHaveBeenCalledWith(canonicalDirectory);
  mock.createClient.mockReturnValue({ get: vi.fn().mockResolvedValue({ status: 409 }) });
  await expect(invoke("download", directory, DEFAULT_IMAGE_TO_TEXT_PROMPT_REPOSITORY)).resolves.toBe(0);
  await invoke("save", directory, null, "图像描述", "# 内容");
  await expect(invoke("save", directory, null, "图像描述.md", "overwritten")).rejects.toThrow("已存在同名文件");
  await expect(invoke("save", directory, "图像描述.md", "..\\outside.md", "unsafe")).rejects.toThrow("有效的文件名");
  await invoke("save", directory, "图像描述.md", "新名字.md", "# 新内容");
  expect(invoke("list", directory)).toEqual(["新名字.md"]);
  expect(invoke("read", directory, "新名字.md")).toBe("# 新内容");
  mock.trash.mockImplementation(async (file: string) => fs.unlinkSync(file));
  await invoke("delete", directory, "新名字.md");
  expect(invoke("list", directory)).toEqual([]);
  expect(mock.trash).toHaveBeenCalledWith(path.join(canonicalDirectory, "新名字.md"));
  expect(invoke("resetDir")).toBe(original);
});
