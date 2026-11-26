"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerImageToTextPromptIpc = registerImageToTextPromptIpc;
const node_crypto_1 = require("node:crypto");
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const axios_1 = __importDefault(require("axios"));
const electron_1 = require("electron");
const jszip_1 = __importDefault(require("jszip"));
const github_repository_1 = require("../../src/shared/github-repository");
const app_mode_1 = require("./app-mode");
const local_media_protocol_1 = require("./local-media-protocol");
const proxy_1 = require("./proxy");
const standby_dialog_1 = require("./standby-dialog");
const store_1 = require("./store");
const update_output_protection_1 = require("./update-output-protection");
const MARKDOWN_EXTENSION = /\.md$/i;
const GIT_SHA = /^[a-f0-9]{40}$/i;
const GITHUB_API = "https://api.github.com";
const GITHUB_RAW = "https://raw.githubusercontent.com";
const GITHUB_CODELOAD = "https://codeload.github.com";
const githubRequestOptions = { timeout: 30_000, maxRedirects: 0 };
function validName(name) {
    // Win32 reserves these names even when followed by a file extension.
    return !!name && !/[<>:"/\\|?*\x00-\x1f]|[. ]$/.test(name)
        && !/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])$/i.test(name.split(".", 1)[0].trimEnd());
}
function promptPath(directory, file) {
    if (typeof file !== "string" || !MARKDOWN_EXTENSION.test(file))
        throw new Error("请选择有效的 .md 文件。");
    const parts = file.split("/");
    if (!parts.every(validName))
        throw new Error(`文件名或目录名无效：${file}`);
    let target = directory;
    for (const [index, part] of parts.entries()) {
        target = node_path_1.default.join(target, part);
        const stat = node_fs_1.default.lstatSync(target, { throwIfNoEntry: false });
        if (stat && !(index === parts.length - 1 ? stat.isFile() : stat.isDirectory())) {
            throw new Error(`目标路径已被占用或包含文件链接：${file}`);
        }
    }
    return target;
}
function listPrompts(directory, prefix = "") {
    if (!prefix && !node_fs_1.default.existsSync(directory))
        return [];
    const entries = node_fs_1.default.readdirSync(node_path_1.default.join(directory, prefix), { withFileTypes: true });
    const files = [];
    for (const entry of entries) {
        if (!validName(entry.name))
            continue;
        const file = prefix + entry.name;
        if (entry.isDirectory())
            files.push(...listPrompts(directory, `${file}/`));
        else if (entry.isFile() && MARKDOWN_EXTENSION.test(entry.name))
            files.push(file);
    }
    return files.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}
function readPrompt(directory, file) {
    return node_fs_1.default.readFileSync(promptPath(directory, file), "utf8");
}
function replacePrompt(file, content) {
    const temp = node_path_1.default.join(node_path_1.default.dirname(file), `.prompt-${(0, node_crypto_1.randomUUID)()}.tmp`);
    try {
        node_fs_1.default.writeFileSync(temp, content, { encoding: "utf8", flag: "wx", flush: true });
        node_fs_1.default.renameSync(temp, file);
    }
    finally {
        node_fs_1.default.rmSync(temp, { force: true });
    }
}
function savePrompt(directory, previous, name, content) {
    if (typeof name !== "string" || typeof content !== "string")
        throw new Error("文件名或内容无效。");
    const draft = name.trim();
    if (!validName(draft))
        throw new Error("请输入有效的文件名。");
    const filename = MARKDOWN_EXTENSION.test(draft) ? draft : `${draft}.md`;
    const original = previous === null ? null : promptPath(directory, previous);
    const target = promptPath(directory, (previous === null ? "" : previous.slice(0, previous.lastIndexOf("/") + 1)) + filename);
    if (original && !node_fs_1.default.existsSync(original))
        throw new Error("原文件已不存在，请重新打开文件列表。");
    if (target !== original && node_fs_1.default.existsSync(target)) {
        // On a case-insensitive filesystem, a case-only rename names the same file.
        if (!original || node_fs_1.default.realpathSync.native(target) !== node_fs_1.default.realpathSync.native(original)) {
            throw new Error(`已存在同名文件：${filename}`);
        }
        node_fs_1.default.renameSync(original, target);
        try {
            replacePrompt(target, content);
        }
        catch (error) {
            node_fs_1.default.renameSync(target, original);
            throw error;
        }
        return;
    }
    node_fs_1.default.mkdirSync(node_path_1.default.dirname(target), { recursive: true });
    replacePrompt(target, content);
    if (original && original !== target) {
        try {
            node_fs_1.default.unlinkSync(original);
        }
        catch (error) {
            node_fs_1.default.unlinkSync(target);
            throw error;
        }
    }
}
async function listGitHubPrompts(repository, useProxy) {
    const api = axios_1.default.create({
        ...githubRequestOptions, ...await (0, proxy_1.sourceProxyConfig)(useProxy, GITHUB_API),
        baseURL: `${GITHUB_API}/repos/${repository}/`,
        headers: { Accept: "application/vnd.github+json" },
    });
    const response = await api.get("commits", {
        params: { per_page: 1 },
        validateStatus: status => status === 200 || status === 409,
    });
    if (response.status === 409)
        return []; // An empty repository has no commits.
    const commit = Array.isArray(response.data) ? response.data[0] : undefined;
    const treeSha = commit?.commit?.tree?.sha;
    if (!commit || !GIT_SHA.test(commit.sha) || !treeSha || !GIT_SHA.test(treeSha))
        throw new Error("无法读取 GitHub 仓库的默认分支。");
    const readTree = async (sha, recursive = false) => {
        if (!GIT_SHA.test(sha))
            throw new Error("GitHub 仓库目录无效。");
        const { data } = await api.get(`git/trees/${sha}`, { params: recursive ? { recursive: 1 } : undefined });
        if (!Array.isArray(data.tree))
            throw new Error("无法读取 GitHub 仓库的文件列表。");
        return data;
    };
    const files = [];
    const collect = async (tree, prefix = "", followTrees = false) => {
        for (const entry of tree.tree) {
            const file = prefix + entry.path;
            if (entry.type === "blob" && /^100(644|755)$/.test(entry.mode) && MARKDOWN_EXTENSION.test(file))
                files.push(file);
            if (followTrees && entry.type === "tree") {
                const child = await readTree(entry.sha);
                if (child.truncated)
                    throw new Error("GitHub 仓库的文件列表不完整。");
                await collect(child, `${file}/`, true);
            }
        }
    };
    const tree = await readTree(treeSha, true);
    if (tree.truncated) {
        const root = await readTree(treeSha);
        if (root.truncated)
            throw new Error("GitHub 仓库的文件列表不完整。");
        await collect(root, "", true);
    }
    else {
        await collect(tree);
    }
    if (!files.length)
        return [];
    const raw = axios_1.default.create({
        ...githubRequestOptions, ...await (0, proxy_1.sourceProxyConfig)(useProxy, GITHUB_RAW),
        baseURL: `${GITHUB_RAW}/${repository}/${commit.sha}/`,
        responseType: "arraybuffer",
    });
    return files.map(file => ({
        file,
        read: async () => (await raw.get(file.split("/").map(encodeURIComponent).join("/"))).data,
    }));
}
async function listArchivedPrompts(repository, useProxy) {
    const archive = axios_1.default.create({
        ...githubRequestOptions, ...await (0, proxy_1.sourceProxyConfig)(useProxy, GITHUB_CODELOAD),
        baseURL: `${GITHUB_CODELOAD}/${repository}/`,
        responseType: "arraybuffer",
    });
    const { data } = await archive.get("zip/HEAD");
    const zip = await jszip_1.default.loadAsync(data).catch(() => {
        throw new Error("GitHub 返回的源码 ZIP 无法读取。");
    });
    const prompts = [];
    for (const entry of Object.values(zip.files)) {
        if (entry.dir || (entry.unsafeOriginalName && entry.name !== entry.unsafeOriginalName))
            continue;
        const type = Number(entry.unixPermissions) & 0o170000;
        if (type && type !== 0o100000)
            continue;
        // GitHub wraps the contents in a single directory named after the repository and ref.
        const separator = entry.name.indexOf("/");
        if (separator < 1)
            continue;
        const file = entry.name.slice(separator + 1);
        if (MARKDOWN_EXTENSION.test(file))
            prompts.push({ file, read: () => entry.async("nodebuffer") });
    }
    return prompts;
}
async function installDownloadedPrompts(getDirectory, directory, prompts) {
    if (!prompts.length)
        return 0;
    if (getDirectory() !== directory)
        throw new Error("保存目录已更改，请重新下载。");
    const paths = new Map();
    for (const { file } of prompts) {
        promptPath(directory, file);
        let prefix = "";
        for (const part of file.split("/")) {
            prefix += (prefix ? "/" : "") + part;
            const folded = prefix.toLowerCase();
            const existing = paths.get(folded);
            if (existing && existing !== prefix)
                throw new Error(`仓库包含仅大小写不同的路径：${existing}、${prefix}`);
            paths.set(folded, prefix);
        }
    }
    node_fs_1.default.mkdirSync(directory, { recursive: true });
    const staging = node_fs_1.default.mkdtempSync(node_path_1.default.join(directory, ".prompt-download-"));
    try {
        for (const [index, prompt] of prompts.entries()) {
            node_fs_1.default.writeFileSync(node_path_1.default.join(staging, String(index)), await prompt.read());
        }
        if (getDirectory() !== directory)
            throw new Error("保存目录已更改，请重新下载。");
        const targets = prompts.map(({ file }) => promptPath(directory, file));
        for (const target of targets)
            node_fs_1.default.mkdirSync(node_path_1.default.dirname(target), { recursive: true });
        for (const [index, target] of targets.entries())
            node_fs_1.default.renameSync(node_path_1.default.join(staging, String(index)), target);
    }
    finally {
        node_fs_1.default.rmSync(staging, { recursive: true, force: true });
    }
    return prompts.length;
}
async function downloadPrompts(getDirectory, repositoryUrl) {
    const repository = (0, github_repository_1.parseGitHubRepository)(repositoryUrl);
    if (!repository)
        throw new Error("请输入有效的 GitHub 仓库 HTTPS 链接。");
    const directory = getDirectory();
    const useProxy = (0, store_1.getSetting)("proxyForGitHubDownloads");
    try {
        return await installDownloadedPrompts(getDirectory, directory, await listGitHubPrompts(repository, useProxy));
    }
    catch (error) {
        if (!axios_1.default.isAxiosError(error))
            throw error;
        const status = error.response?.status;
        if (status === 404)
            throw new Error("GitHub 未找到仓库或文件，请检查链接和仓库的公开权限。");
        if (status !== 403 && status !== 429) {
            throw new Error(`GitHub 下载失败${status ? `（HTTP ${status}）` : `：${error.message}`}`);
        }
    }
    try {
        return await installDownloadedPrompts(getDirectory, directory, await listArchivedPrompts(repository, useProxy));
    }
    catch (error) {
        if (!axios_1.default.isAxiosError(error))
            throw error;
        const status = error.response?.status;
        if (status === 404)
            throw new Error("GitHub 未找到源码 ZIP，请检查链接、仓库的公开权限和默认分支是否已有提交。");
        throw new Error(`GitHub 源码 ZIP 下载失败（codeload.github.com${status ? `，HTTP ${status}` : `：${error.message}`}）。`);
    }
}
function registerImageToTextPromptIpc() {
    function directory(expected) {
        const current = (0, store_1.getSetting)("imageToTextPromptDir");
        if (current !== expected)
            throw new Error("保存目录已更改，请重试。");
        (0, update_output_protection_1.assertSafeDataDirectory)(current, (0, app_mode_1.installedAppDir)());
        return (0, update_output_protection_1.canonicalDataPath)(current);
    }
    let pending = Promise.resolve();
    function write(operation) {
        const result = pending.then(operation);
        pending = result.then(() => { }, () => { });
        return result;
    }
    electron_1.ipcMain.handle("imageToTextPrompts:selectDir", async () => {
        const result = await standby_dialog_1.standbyDialog.showOpenDialog({
            properties: ["openDirectory", "createDirectory"],
            defaultPath: (0, store_1.getSetting)("imageToTextPromptDir"),
        });
        return result.canceled || !result.filePaths[0] ? null : (0, store_1.setSetting)("imageToTextPromptDir", result.filePaths[0]);
    });
    electron_1.ipcMain.handle("imageToTextPrompts:resetDir", () => (0, store_1.setSetting)("imageToTextPromptDir", (0, store_1.defaultImageToTextPromptDir)()));
    electron_1.ipcMain.handle("imageToTextPrompts:openDir", async () => {
        const folder = directory((0, store_1.getSetting)("imageToTextPromptDir"));
        node_fs_1.default.mkdirSync(folder, { recursive: true });
        const error = await electron_1.shell.openPath(folder);
        if (error)
            throw new Error(error);
    });
    electron_1.ipcMain.handle("imageToTextPrompts:list", (_event, folder) => listPrompts(directory(folder)));
    electron_1.ipcMain.handle("imageToTextPrompts:download", (_event, folder, repository) => write(() => downloadPrompts(() => directory(folder), repository)));
    electron_1.ipcMain.handle("imageToTextPrompts:read", (_event, folder, file) => readPrompt(directory(folder), file));
    electron_1.ipcMain.handle("imageToTextPrompts:assemble", (_event, folder, file, basePrompt, imageUrl, copyToClipboard = false) => {
        const imagePath = typeof imageUrl === "string" ? (0, local_media_protocol_1.localMediaUrlToPath)(imageUrl) : null;
        if (!imagePath || typeof basePrompt !== "string")
            throw new Error("请选择本地图片。");
        const markdown = readPrompt(directory(folder), file);
        const assembled = `${markdown}\n\n# 基础提示词\n${basePrompt}\n\n# 图片路径\n${imagePath}`;
        if (copyToClipboard === true)
            electron_1.clipboard.writeText(assembled);
        return assembled;
    });
    electron_1.ipcMain.handle("imageToTextPrompts:save", (_event, folder, file, name, content) => write(() => savePrompt(directory(folder), file, name, content)));
    electron_1.ipcMain.handle("imageToTextPrompts:delete", (_event, folder, file) => write(() => electron_1.shell.trashItem(promptPath(directory(folder), file))));
}
//# sourceMappingURL=image-to-text-prompts.js.map