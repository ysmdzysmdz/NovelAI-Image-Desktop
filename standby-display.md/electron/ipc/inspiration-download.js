"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.downloadInspirationCsvs = downloadInspirationCsvs;
const node_path_1 = __importDefault(require("node:path"));
const axios_1 = __importDefault(require("axios"));
const jszip_1 = __importDefault(require("jszip"));
const inspiration_1 = require("../../src/shared/inspiration");
const proxy_1 = require("./proxy");
async function downloadInspirationCsvs(repository, useProxy) {
    const url = `https://codeload.github.com/${repository}/zip/HEAD`;
    let archive;
    try {
        const response = await axios_1.default.get(url, {
            ...await (0, proxy_1.sourceProxyConfig)(useProxy, url),
            responseType: "arraybuffer",
            timeout: 60_000,
            maxRedirects: 0,
        });
        archive = response.data;
    }
    catch (error) {
        if (!axios_1.default.isAxiosError(error))
            throw error;
        const status = error.response?.status;
        if (status === 404)
            throw new Error("GitHub 仓库为空或不可公开访问，请检查链接和默认分支。");
        throw new Error(`GitHub 灵感胶囊数据库下载失败${status ? `（HTTP ${status}）` : `：${error.message}`}`);
    }
    const zip = await jszip_1.default.loadAsync(archive).catch(() => {
        throw new Error("GitHub 返回的源码 ZIP 无法读取。");
    });
    const candidates = new Map();
    for (const entry of Object.values(zip.files)) {
        if (entry.dir || (entry.unsafeOriginalName && entry.unsafeOriginalName !== entry.name))
            continue;
        const type = Number(entry.unixPermissions) & 0o170000;
        if (type && type !== 0o100000)
            continue;
        const source = inspiration_1.INSPIRATION_SOURCES.find(item => node_path_1.default.posix.basename(entry.name) === `${item}-done.csv`);
        if (!source)
            continue;
        const folder = node_path_1.default.posix.dirname(entry.name);
        const files = candidates.get(folder) ?? new Map();
        files.set(source, entry);
        candidates.set(folder, files);
    }
    const complete = [...candidates].filter(([, files]) => files.size === inspiration_1.INSPIRATION_SOURCES.length);
    if (!complete.length)
        throw new Error("仓库中没有找到同一目录下的 artist-done.csv、general-done.csv 和 character-done.csv。");
    const root = complete.find(([folder]) => !folder.includes("/"));
    if (!root && complete.length > 1)
        throw new Error("仓库有多套灵感胶囊 CSV，请保留一套或将要下载的 CSV 放在仓库根目录。");
    const files = (root ?? complete[0])[1];
    const entries = await Promise.all(inspiration_1.INSPIRATION_SOURCES.map(async (source) => [source, await files.get(source).async("string")]));
    return Object.fromEntries(entries);
}
//# sourceMappingURL=inspiration-download.js.map