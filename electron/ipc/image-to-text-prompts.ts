import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import axios from "axios";
import { clipboard, ipcMain, shell } from "electron";
import JSZip from "jszip";
import { parseGitHubRepository } from "../../src/shared/github-repository";
import { installedAppDir } from "./app-mode";
import { localMediaUrlToPath } from "./local-media-protocol";
import { sourceProxyConfig } from "./proxy";
import { standbyDialog } from "./standby-dialog";
import { defaultImageToTextPromptDir, getSetting, setSetting } from "./store";
import { assertSafeDataDirectory, canonicalDataPath } from "./update-output-protection";

const MARKDOWN_EXTENSION = /\.md$/i;
const GIT_SHA = /^[a-f0-9]{40}$/i;
const GITHUB_API = "https://api.github.com";
const GITHUB_RAW = "https://raw.githubusercontent.com";
const GITHUB_CODELOAD = "https://codeload.github.com";
const githubRequestOptions = { timeout: 30_000, maxRedirects: 0 };

function validName(name: string): boolean {
  // Win32 reserves these names even when followed by a file extension.
  return !!name && !/[<>:"/\\|?*\x00-\x1f]|[. ]$/.test(name)
    && !/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])$/i.test(name.split(".", 1)[0].trimEnd());
}

function promptPath(directory: string, file: string): string {
  if (typeof file !== "string" || !MARKDOWN_EXTENSION.test(file)) throw new Error("请选择有效的 .md 文件。");
  const parts = file.split("/");
  if (!parts.every(validName)) throw new Error(`文件名或目录名无效：${file}`);
  let target = directory;
  for (const [index, part] of parts.entries()) {
    target = path.join(target, part);
    const stat = fs.lstatSync(target, { throwIfNoEntry: false });
    if (stat && !(index === parts.length - 1 ? stat.isFile() : stat.isDirectory())) {
      throw new Error(`目标路径已被占用或包含文件链接：${file}`);
    }
  }
  return target;
}

function listPrompts(directory: string, prefix = ""): string[] {
  if (!prefix && !fs.existsSync(directory)) return [];
  const entries = fs.readdirSync(path.join(directory, prefix), { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    if (!validName(entry.name)) continue;
    const file = prefix + entry.name;
    if (entry.isDirectory()) files.push(...listPrompts(directory, `${file}/`));
    else if (entry.isFile() && MARKDOWN_EXTENSION.test(entry.name)) files.push(file);
  }
  return files.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

function readPrompt(directory: string, file: string): string {
  return fs.readFileSync(promptPath(directory, file), "utf8");
}

function replacePrompt(file: string, content: string) {
  const temp = path.join(path.dirname(file), `.prompt-${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(temp, content, { encoding: "utf8", flag: "wx", flush: true });
    fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

function savePrompt(directory: string, previous: string | null, name: string, content: string) {
  if (typeof name !== "string" || typeof content !== "string") throw new Error("文件名或内容无效。");
  const draft = name.trim();
  if (!validName(draft)) throw new Error("请输入有效的文件名。");
  const filename = MARKDOWN_EXTENSION.test(draft) ? draft : `${draft}.md`;
  const original = previous === null ? null : promptPath(directory, previous);
  const target = promptPath(directory, (previous === null ? "" : previous.slice(0, previous.lastIndexOf("/") + 1)) + filename);

  if (original && !fs.existsSync(original)) throw new Error("原文件已不存在，请重新打开文件列表。");
  if (target !== original && fs.existsSync(target)) {
    // On a case-insensitive filesystem, a case-only rename names the same file.
    if (!original || fs.realpathSync.native(target) !== fs.realpathSync.native(original)) {
      throw new Error(`已存在同名文件：${filename}`);
    }
    fs.renameSync(original, target);
    try { replacePrompt(target, content); }
    catch (error) { fs.renameSync(target, original); throw error; }
    return;
  }

  fs.mkdirSync(path.dirname(target), { recursive: true });
  replacePrompt(target, content);
  if (original && original !== target) {
    try { fs.unlinkSync(original); }
    catch (error) { fs.unlinkSync(target); throw error; }
  }
}

type GitTreeEntry = { path: string; sha: string; type: string; mode: string };
type GitTree = { truncated: boolean; tree: GitTreeEntry[] };
type GitCommit = { sha: string; commit: { tree: { sha: string } } };
type DownloadablePrompt = { file: string; read: () => Promise<Buffer> };

async function listGitHubPrompts(repository: string, useProxy: boolean): Promise<DownloadablePrompt[]> {
  const api = axios.create({
    ...githubRequestOptions, ...await sourceProxyConfig(useProxy, GITHUB_API),
    baseURL: `${GITHUB_API}/repos/${repository}/`,
    headers: { Accept: "application/vnd.github+json" },
  });
  const response = await api.get<GitCommit[]>("commits", {
    params: { per_page: 1 },
    validateStatus: status => status === 200 || status === 409,
  });
  if (response.status === 409) return []; // An empty repository has no commits.
  const commit = Array.isArray(response.data) ? response.data[0] : undefined;
  const treeSha = commit?.commit?.tree?.sha;
  if (!commit || !GIT_SHA.test(commit.sha) || !treeSha || !GIT_SHA.test(treeSha)) throw new Error("无法读取 GitHub 仓库的默认分支。");

  const readTree = async (sha: string, recursive = false) => {
    if (!GIT_SHA.test(sha)) throw new Error("GitHub 仓库目录无效。");
    const { data } = await api.get<GitTree>(`git/trees/${sha}`, { params: recursive ? { recursive: 1 } : undefined });
    if (!Array.isArray(data.tree)) throw new Error("无法读取 GitHub 仓库的文件列表。");
    return data;
  };
  const files: string[] = [];
  const collect = async (tree: GitTree, prefix = "", followTrees = false) => {
    for (const entry of tree.tree) {
      const file = prefix + entry.path;
      if (entry.type === "blob" && /^100(644|755)$/.test(entry.mode) && MARKDOWN_EXTENSION.test(file)) files.push(file);
      if (followTrees && entry.type === "tree") {
        const child = await readTree(entry.sha);
        if (child.truncated) throw new Error("GitHub 仓库的文件列表不完整。");
        await collect(child, `${file}/`, true);
      }
    }
  };
  const tree = await readTree(treeSha, true);
  if (tree.truncated) {
    const root = await readTree(treeSha);
    if (root.truncated) throw new Error("GitHub 仓库的文件列表不完整。");
    await collect(root, "", true);
  } else {
    await collect(tree);
  }
  if (!files.length) return [];

  const raw = axios.create({
    ...githubRequestOptions, ...await sourceProxyConfig(useProxy, GITHUB_RAW),
    baseURL: `${GITHUB_RAW}/${repository}/${commit.sha}/`,
    responseType: "arraybuffer",
  });
  return files.map(file => ({
    file,
    read: async () => (await raw.get<Buffer>(file.split("/").map(encodeURIComponent).join("/"))).data,
  }));
}

async function listArchivedPrompts(repository: string, useProxy: boolean): Promise<DownloadablePrompt[]> {
  const archive = axios.create({
    ...githubRequestOptions, ...await sourceProxyConfig(useProxy, GITHUB_CODELOAD),
    baseURL: `${GITHUB_CODELOAD}/${repository}/`,
    responseType: "arraybuffer",
  });
  const { data } = await archive.get<Buffer>("zip/HEAD");
  const zip = await JSZip.loadAsync(data).catch(() => {
    throw new Error("GitHub 返回的源码 ZIP 无法读取。");
  });
  const prompts: DownloadablePrompt[] = [];
  for (const entry of Object.values(zip.files)) {
    if (entry.dir || (entry.unsafeOriginalName && entry.name !== entry.unsafeOriginalName)) continue;
    const type = Number(entry.unixPermissions) & 0o170000;
    if (type && type !== 0o100000) continue;
    // GitHub wraps the contents in a single directory named after the repository and ref.
    const separator = entry.name.indexOf("/");
    if (separator < 1) continue;
    const file = entry.name.slice(separator + 1);
    if (MARKDOWN_EXTENSION.test(file)) prompts.push({ file, read: () => entry.async("nodebuffer") });
  }
  return prompts;
}

async function installDownloadedPrompts(
  getDirectory: () => string, directory: string, prompts: DownloadablePrompt[],
): Promise<number> {
  if (!prompts.length) return 0;
  if (getDirectory() !== directory) throw new Error("保存目录已更改，请重新下载。");
  const paths = new Map<string, string>();
  for (const { file } of prompts) {
    promptPath(directory, file);
    let prefix = "";
    for (const part of file.split("/")) {
      prefix += (prefix ? "/" : "") + part;
      const folded = prefix.toLowerCase();
      const existing = paths.get(folded);
      if (existing && existing !== prefix) throw new Error(`仓库包含仅大小写不同的路径：${existing}、${prefix}`);
      paths.set(folded, prefix);
    }
  }

  fs.mkdirSync(directory, { recursive: true });
  const staging = fs.mkdtempSync(path.join(directory, ".prompt-download-"));
  try {
    for (const [index, prompt] of prompts.entries()) {
      fs.writeFileSync(path.join(staging, String(index)), await prompt.read());
    }

    if (getDirectory() !== directory) throw new Error("保存目录已更改，请重新下载。");
    const targets = prompts.map(({ file }) => promptPath(directory, file));
    for (const target of targets) fs.mkdirSync(path.dirname(target), { recursive: true });
    for (const [index, target] of targets.entries()) fs.renameSync(path.join(staging, String(index)), target);
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
  return prompts.length;
}

async function downloadPrompts(getDirectory: () => string, repositoryUrl: string): Promise<number> {
  const repository = parseGitHubRepository(repositoryUrl);
  if (!repository) throw new Error("请输入有效的 GitHub 仓库 HTTPS 链接。");
  const directory = getDirectory();
  const useProxy = getSetting("proxyForGitHubDownloads");
  try {
    return await installDownloadedPrompts(getDirectory, directory, await listGitHubPrompts(repository, useProxy));
  } catch (error) {
    if (!axios.isAxiosError(error)) throw error;
    const status = error.response?.status;
    if (status === 404) throw new Error("GitHub 未找到仓库或文件，请检查链接和仓库的公开权限。");
    if (status !== 403 && status !== 429) {
      throw new Error(`GitHub 下载失败${status ? `（HTTP ${status}）` : `：${error.message}`}`);
    }
  }

  try {
    return await installDownloadedPrompts(getDirectory, directory, await listArchivedPrompts(repository, useProxy));
  } catch (error) {
    if (!axios.isAxiosError(error)) throw error;
    const status = error.response?.status;
    if (status === 404) throw new Error("GitHub 未找到源码 ZIP，请检查链接、仓库的公开权限和默认分支是否已有提交。");
    throw new Error(`GitHub 源码 ZIP 下载失败（codeload.github.com${status ? `，HTTP ${status}` : `：${error.message}`}）。`);
  }
}

export function registerImageToTextPromptIpc() {
  function directory(expected: string): string {
    const current = getSetting("imageToTextPromptDir");
    if (current !== expected) throw new Error("保存目录已更改，请重试。");
    assertSafeDataDirectory(current, installedAppDir());
    return canonicalDataPath(current);
  }

  let pending = Promise.resolve();
  function write<T>(operation: () => T | Promise<T>) {
    const result = pending.then(operation);
    pending = result.then(() => {}, () => {});
    return result;
  }

  ipcMain.handle("imageToTextPrompts:selectDir", async () => {
    const result = await standbyDialog.showOpenDialog({
      properties: ["openDirectory", "createDirectory"],
      defaultPath: getSetting("imageToTextPromptDir"),
    });
    return result.canceled || !result.filePaths[0] ? null : setSetting("imageToTextPromptDir", result.filePaths[0]);
  });
  ipcMain.handle("imageToTextPrompts:resetDir", () => setSetting("imageToTextPromptDir", defaultImageToTextPromptDir()));
  ipcMain.handle("imageToTextPrompts:openDir", async () => {
    const folder = directory(getSetting("imageToTextPromptDir"));
    fs.mkdirSync(folder, { recursive: true });
    const error = await shell.openPath(folder);
    if (error) throw new Error(error);
  });
  ipcMain.handle("imageToTextPrompts:list", (_event, folder: string) => listPrompts(directory(folder)));
  ipcMain.handle("imageToTextPrompts:download", (_event, folder: string, repository: string) =>
    write(() => downloadPrompts(() => directory(folder), repository)));
  ipcMain.handle("imageToTextPrompts:read", (_event, folder: string, file: string) =>
    readPrompt(directory(folder), file));
  ipcMain.handle("imageToTextPrompts:assemble", (_event, folder: string, file: string,
    basePrompt: string, imageUrl: string, copyToClipboard = false) => {
    const imagePath = typeof imageUrl === "string" ? localMediaUrlToPath(imageUrl) : null;
    if (!imagePath || typeof basePrompt !== "string") throw new Error("请选择本地图片。");
    const markdown = readPrompt(directory(folder), file);
    const assembled = `${markdown}\n\n# 基础提示词\n${basePrompt}\n\n# 图片路径\n${imagePath}`;
    if (copyToClipboard === true) clipboard.writeText(assembled);
    return assembled;
  });
  ipcMain.handle("imageToTextPrompts:save", (_event, folder: string, file: string | null, name: string, content: string) =>
    write(() => savePrompt(directory(folder), file, name, content)));
  ipcMain.handle("imageToTextPrompts:delete", (_event, folder: string, file: string) =>
    write(() => shell.trashItem(promptPath(directory(folder), file))));
}
