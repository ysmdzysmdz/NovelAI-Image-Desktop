"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.InspirationCatalog = void 0;
exports.parseInspirationCsv = parseInspirationCsv;
exports.loadInspirationCatalog = loadInspirationCatalog;
const promises_1 = require("node:fs/promises");
const node_path_1 = __importDefault(require("node:path"));
const inspiration_1 = require("../../src/shared/inspiration");
/** CSV with BOM, quoted commas/newlines and doubled quotes. */
function parseInspirationCsv(text) {
    const rows = [];
    let row = [], field = "", quoted = false;
    text = text.replace(/^\uFEFF/, "");
    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        if (char === '"') {
            if (quoted && text[i + 1] === '"') {
                field += '"';
                i++;
            }
            else
                quoted = !quoted;
        }
        else if (!quoted && (char === "," || char === "\n" || char === "\r")) {
            row.push(field);
            field = "";
            if (char !== ",") {
                if (row.some(value => value.trim()))
                    rows.push(row);
                row = [];
                if (char === "\r" && text[i + 1] === "\n")
                    i++;
            }
        }
        else
            field += char;
    }
    if (quoted)
        throw new Error("Invalid inspiration CSV: unterminated quoted field");
    row.push(field);
    if (row.some(value => value.trim()))
        rows.push(row);
    const headers = rows.shift()?.map(value => value.trim()) ?? [];
    if (!headers.includes("tag"))
        throw new Error("Invalid inspiration CSV: missing tag column");
    return rows.map(values => {
        const fields = Object.fromEntries(headers.map((header, index) => [header, (values[index] ?? "").trim()]));
        return { tag: fields.tag, fields };
    }).filter(entry => entry.tag);
}
class InspirationCatalog {
    sources;
    constructor(data) {
        this.sources = Object.fromEntries(inspiration_1.INSPIRATION_SOURCES.map(source => [source, data[source].map(entry => ({
                entry,
                key: entry.tag.toLowerCase(),
                text: Object.entries(entry.fields).filter(([key]) => key !== "count").map(([, value]) => value).join("\n").toLowerCase(),
            }))]));
    }
    search(request, options = {}) {
        if (!request || typeof request.query !== "string" || !Array.isArray(request.sources)
            || request.sources.some(source => !inspiration_1.INSPIRATION_SOURCES.includes(source))
            || [request.categoryL1, request.categoryL2, request.series].some(value => value !== undefined && value !== null && typeof value !== "string")) {
            throw new Error("Invalid inspiration search request");
        }
        const isFiltered = (value) => value === null || !!value;
        const matchesField = (field, filter) => !isFiltered(filter) || (filter === null ? !field?.trim() : field === filter);
        const keywords = [...new Set(request.query.toLowerCase().trim().split(/\s+/).filter(Boolean))];
        const pageSize = 60;
        const seen = new Set();
        const groups = [];
        for (const source of inspiration_1.INSPIRATION_SOURCES) {
            if (!request.sources.includes(source))
                continue;
            const hasFilter = source === "general" ? (isFiltered(request.categoryL1) || isFiltered(request.categoryL2)) : source === "character" && isFiltered(request.series);
            if (!keywords.length && !hasFilter)
                continue;
            const matches = this.sources[source].filter(({ text, key, entry }) => {
                if (source === "general" && (!matchesField(entry.fields.category_l1, request.categoryL1)
                    || !matchesField(entry.fields.category_l2, request.categoryL2)))
                    return false;
                if (source === "character" && !matchesField(entry.fields.series, request.series))
                    return false;
                if (seen.has(key) || !keywords.every(keyword => text.includes(keyword)))
                    return false;
                seen.add(key);
                return true;
            });
            if (!matches.length)
                continue;
            const requestedPage = options.allResults ? 0 : request.pages?.[source];
            const page = Math.min(Number.isSafeInteger(requestedPage) ? Math.max(0, requestedPage) : 0, Math.ceil(matches.length / pageSize) - 1);
            groups.push({ source, total: matches.length, page, entries: (options.allResults ? matches : matches.slice(page * pageSize, (page + 1) * pageSize)).map(item => item.entry) });
        }
        return { groups, pageSize };
    }
}
exports.InspirationCatalog = InspirationCatalog;
async function loadInspirationCatalog(directory, { allowMissing = false } = {}) {
    const sources = await Promise.all(inspiration_1.INSPIRATION_SOURCES.map(async (source) => {
        try {
            return [source, parseInspirationCsv(await (0, promises_1.readFile)(node_path_1.default.join(directory, `${source}-done.csv`), "utf8"))];
        }
        catch (error) {
            if (allowMissing && error.code === "ENOENT")
                return [source, []];
            throw error;
        }
    }));
    return new InspirationCatalog(Object.fromEntries(sources));
}
//# sourceMappingURL=inspiration-catalog.js.map