import { readFile } from "node:fs/promises";
import path from "node:path";
import { INSPIRATION_SOURCES, type InspirationEntry, type InspirationSource, type InspirationSearchRequest, type InspirationSearchResult } from "../../src/shared/inspiration";
import { compileInspirationQuery } from "../../src/shared/inspiration-query";

/** CSV with BOM, quoted commas/newlines and doubled quotes. */
export function parseInspirationCsv(text: string): InspirationEntry[] {
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  text = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      if (quoted && text[i + 1] === '"') { field += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && (char === "," || char === "\n" || char === "\r")) {
      row.push(field); field = "";
      if (char !== ",") {
        if (row.some(value => value.trim())) rows.push(row);
        row = [];
        if (char === "\r" && text[i + 1] === "\n") i++;
      }
    } else field += char;
  }
  if (quoted) throw new Error("Invalid inspiration CSV: unterminated quoted field");
  row.push(field);
  if (row.some(value => value.trim())) rows.push(row);
  const headers = rows.shift()?.map(value => value.trim()) ?? [];
  if (!headers.includes("tag")) throw new Error("Invalid inspiration CSV: missing tag column");
  return rows.map(values => {
    const fields = Object.fromEntries(headers.map((header, index) => [header, (values[index] ?? "").trim()]));
    return { tag: fields.tag, fields };
  }).filter(entry => entry.tag);
}

type IndexedEntry = { entry: InspirationEntry; text: string; key: string };
export class InspirationCatalog {
  private readonly sources: Record<InspirationSource, IndexedEntry[]>;
  constructor(data: Record<InspirationSource, InspirationEntry[]>) {
    this.sources = Object.fromEntries(INSPIRATION_SOURCES.map(source => [source, data[source].map(entry => ({
      entry,
      key: entry.tag.toLowerCase(),
      text: Object.entries(entry.fields).filter(([key]) => key !== "count").map(([, value]) => value).join("\n").toLowerCase(),
    }))])) as Record<InspirationSource, IndexedEntry[]>;
  }

  search(request: InspirationSearchRequest, options: { allResults?: boolean } = {}): InspirationSearchResult {
    if (!request || typeof request.query !== "string" || !Array.isArray(request.sources)
      || request.sources.some(source => !INSPIRATION_SOURCES.includes(source))
      || (request.advancedSearch !== undefined && typeof request.advancedSearch !== "boolean")
      || [request.categoryL1, request.categoryL2, request.series].some(value => value !== undefined && value !== null && typeof value !== "string")) {
      throw new Error("Invalid inspiration search request");
    }
    const isFiltered = (value: string | null | undefined) => value === null || !!value;
    const matchesField = (field: string | undefined, filter: string | null | undefined) =>
      !isFiltered(filter) || (filter === null ? !field?.trim() : field === filter);
    const matchesQuery = compileInspirationQuery(request.query, request.advancedSearch);
    if (!matchesQuery) throw new SyntaxError("Invalid advanced inspiration query");
    const hasQuery = !!request.query.trim();
    const pageSize = 60;
    const seen = new Set<string>();
    const groups: InspirationSearchResult["groups"] = [];
    for (const source of INSPIRATION_SOURCES) {
      if (!request.sources.includes(source)) continue;
      const hasFilter = source === "general" ? (isFiltered(request.categoryL1) || isFiltered(request.categoryL2)) : source === "character" && isFiltered(request.series);
      if (!hasQuery && !hasFilter) continue;
      const matches = this.sources[source].filter(({ text, key, entry }) => {
        if (source === "general" && (!matchesField(entry.fields.category_l1, request.categoryL1)
          || !matchesField(entry.fields.category_l2, request.categoryL2))) return false;
        if (source === "character" && !matchesField(entry.fields.series, request.series)) return false;
        if (seen.has(key) || !matchesQuery(text)) return false;
        seen.add(key);
        return true;
      });
      if (!matches.length) continue;
      const requestedPage = options.allResults ? 0 : request.pages?.[source];
      const page = Math.min(Number.isSafeInteger(requestedPage) ? Math.max(0, requestedPage!) : 0, Math.ceil(matches.length / pageSize) - 1);
      groups.push({ source, total: matches.length, page, entries: (options.allResults ? matches : matches.slice(page * pageSize, (page + 1) * pageSize)).map(item => item.entry) });
    }
    return { groups, pageSize };
  }
}

export async function loadInspirationCatalog(directory: string, { allowMissing = false } = {}): Promise<InspirationCatalog> {
  const sources = await Promise.all(INSPIRATION_SOURCES.map(async source => {
    try {
      return [source, parseInspirationCsv(await readFile(path.join(directory, `${source}-done.csv`), "utf8"))] as const;
    } catch (error) {
      if (allowMissing && (error as NodeJS.ErrnoException).code === "ENOENT") return [source, []] as const;
      throw error;
    }
  }));
  return new InspirationCatalog(Object.fromEntries(sources) as Record<InspirationSource, InspirationEntry[]>);
}
