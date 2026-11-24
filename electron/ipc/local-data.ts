import { mkdir, mkdtemp, readFile, rename, rm, unlink, writeFile } from "node:fs/promises";
import { lstatSync, renameSync, unlinkSync } from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { INSPIRATION_SOURCES, type InspirationSource } from "../../src/shared/inspiration";
import type { CategoryDefinition, LocalSeriesUpdate, LocalCategoryUpdate, LocalDataPage, LocalDataQuery, LocalDataUpdate } from "../../src/shared/local-data";

import { categoryTree, categoryDefinitions, editCategory, validateRowCategories } from "./local-data-categories";

// Preserve field whitespace, embedded newlines, empty cells and column order.
export function parseLocalCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  text = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '\"') {
      if (quoted && text[i + 1] === '\"') { field += '\"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && (char === "," || char === "\n" || char === "\r")) {
      row.push(field); field = "";
      if (char !== ",") {
        if (row.some(value => value.length)) rows.push(row);
        row = [];
        if (char === "\r" && text[i + 1] === "\n") i++;
      }
    } else field += char;
  }
  if (quoted) throw new Error("CSV 引号未闭合");
  row.push(field);
  if (row.some(value => value.length)) rows.push(row);
  const headers = rows[0];
  if (!headers?.includes("tag") || new Set(headers).size !== headers.length
    || rows.some(values => values.length !== headers.length)) throw new Error("CSV 列格式不正确");
  return rows;
}
export function serializeLocalCsv(rows: string[][]): string {
  return "\uFEFF" + rows.map(row => row.map(value => /[",\r\n]/.test(value)
    ? '"' + value.replace(/"/g, '""') + '"' : value).join(",")).join("\r\n") + "\r\n";
}
function checkSource(source: InspirationSource) {
  if (!INSPIRATION_SOURCES.includes(source)) throw new Error("未知数据文件");
}

function matchesField(value: string | undefined, filter: string | null | undefined) {
  return filter === null ? !value?.trim() : !filter || value === filter;
}

export class LocalDataService {
  private saving = false;
  constructor(readonly directory: string) {}
  async initialize() {
    await mkdir(this.directory, { recursive: true });
    await this.recoverCategories();
    await this.recoverCategories("character");
  }
  availableSources() {
    return INSPIRATION_SOURCES.filter(source => lstatSync(this.file(source), { throwIfNoEntry: false })?.isFile());
  }
  private revision(text: string) {
    return createHash("sha256").update(this.directory).update("\0").update(text).digest("hex");
  }
  async validateDirectory() {
    for (const source of INSPIRATION_SOURCES) {
      const file = this.file(source);
      try {
        if (lstatSync(file, { throwIfNoEntry: false })) parseLocalCsv(await readFile(file, "utf8"));
      } catch (error) {
        throw new Error(`${path.basename(file)} 读取失败\n${error instanceof Error ? error.message : String(error)}`, { cause: error });
      }
      if (source !== "artist") await this.readDefinitions(source);
    }
    const probe = path.join(this.directory, `.${randomUUID()}.tmp`);
    await writeFile(probe, "", { flag: "wx" });
    await unlink(probe);
  }
  async installCsvs(files: Record<InspirationSource, string>) {
    for (const source of INSPIRATION_SOURCES) {
      try { parseLocalCsv(files[source]); }
      catch (error) { throw new Error(`${source}-done.csv 格式无效`, { cause: error }); }
    }
    await this.initialize();
    const staging = await mkdtemp(path.join(this.directory, ".inspiration-download-"));
    const applied: Array<{ target: string; original: string | null }> = [];
    let keepStaging = false;
    try {
      for (const source of INSPIRATION_SOURCES) await writeFile(path.join(staging, source), files[source], "utf8");
      for (const source of INSPIRATION_SOURCES) {
        const target = this.file(source);
        const entry = lstatSync(target, { throwIfNoEntry: false });
        if (entry && !entry.isFile()) throw new Error(`目标不是普通 CSV 文件：${target}`);
        const original = entry ? path.join(staging, `previous-${source}`) : null;
        if (original) renameSync(target, original);
        applied.push({ target, original });
        renameSync(path.join(staging, source), target);
      }
    } catch (error) {
      const rollbackFailures: unknown[] = [];
      for (const { target, original } of applied.reverse()) {
        try {
          if (original) renameSync(original, target);
          else if (lstatSync(target, { throwIfNoEntry: false })) unlinkSync(target);
        } catch (rollbackError) {
          rollbackFailures.push(rollbackError);
        }
      }
      if (rollbackFailures.length) {
        keepStaging = true;
        throw new AggregateError([error, ...rollbackFailures], `安装失败且无法恢复部分 CSV，暂存目录：${staging}`);
      }
      throw error;
    } finally {
      if (!keepStaging) await rm(staging, { recursive: true, force: true }).catch(error => {
        console.warn("[inspiration] Could not remove download staging", error);
      });
    }
  }
  private file(source: InspirationSource) {
    checkSource(source);
    return path.join(this.directory, `${source}-done.csv`);
  }
  private categoryFile(source: "general" | "character") { return path.join(this.directory, source === "general" ? "general-categories.json" : "character-series.json"); }
  private journalFile(source: "general" | "character") { return this.categoryFile(source).replace(/\.json$/, ".pending.json"); }
  private async readDefinitions(source: "general" | "character" = "general"): Promise<{ text: string; definitions: CategoryDefinition[] }> {
    let text = "";
    try { text = await readFile(this.categoryFile(source), "utf8"); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
    const definitions: CategoryDefinition[] = text ? JSON.parse(text) : [];
    if (!Array.isArray(definitions) || definitions.some(item => typeof item?.name !== "string"
      || !Array.isArray(item.children) || item.children.some(child => typeof child !== "string"))) {
      throw new Error(`无效的本地数据分类文件：${this.categoryFile(source)}`);
    }
    return { text, definitions };
  }
  private async replaceFile(target: string, text: string) {
    const temporary = `${target}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, text, { encoding: "utf8", flag: "wx" });
      await rename(temporary, target);
    } finally { await unlink(temporary).catch(() => {}); }
  }
  // A durable intent lets startup finish both files after interruption.
  private async recoverCategories(source: "general" | "character" = "general") {
    let text: string;
    try { text = await readFile(this.journalFile(source), "utf8"); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return; throw error; }
    const pending = JSON.parse(text) as { csv: string; categories: string };
    await this.replaceFile(this.file(source), pending.csv);
    await this.replaceFile(this.categoryFile(source), pending.categories);
    await unlink(this.journalFile(source));
  }
  private async commitGeneral(rows: string[][], definitions: CategoryDefinition[], source: "general" | "character" = "general") {
    await this.replaceFile(this.journalFile(source), JSON.stringify({ csv: serializeLocalCsv(rows), categories: JSON.stringify(definitions) }));
    await this.recoverCategories(source);
  }
  async updateCategory(request: LocalCategoryUpdate) {
    if (this.saving) throw new Error("正在保存，请稍后重试");
    this.saving = true;
    try {
      await this.recoverCategories();
      const original = await readFile(this.file("general"), "utf8");
      const registry = await this.readDefinitions();
      if (!request || this.revision(original + "\0" + registry.text) !== request.revision) throw new Error("文件或分类已被修改，请重新加载");
      const rows = parseLocalCsv(original);
      const definitions = editCategory(rows, categoryTree(rows, registry.definitions), request);
      await this.commitGeneral(rows, definitions);
    } finally { this.saving = false; }
  }
  private seriesTree(rows: string[][], definitions: CategoryDefinition[]) {
    const index = rows[0].indexOf("series");
    return categoryTree([["category_l1", "category_l2"], ...rows.slice(1).map(row => [index >= 0 ? row[index] : "", ""])], definitions);
  }
  async updateSeries(request: LocalSeriesUpdate) {
    if (this.saving) throw new Error("正在保存，请稍后重试");
    this.saving = true;
    try {
      await this.recoverCategories("character");
      const original = await readFile(this.file("character"), "utf8");
      const registry = await this.readDefinitions("character");
      if (!request || this.revision(original + "\0" + registry.text) !== request.revision) throw new Error("文件或系列已被修改，请重新加载");
      const rows = parseLocalCsv(original);
      const index = rows[0].indexOf("series");
      if (index < 0) throw new Error("角色数据缺少作品系列字段");
      const mapped = [["category_l1", "category_l2"], ...rows.slice(1).map(row => [row[index], ""])];
      let definitions: CategoryDefinition[];
      try { definitions = editCategory(mapped, this.seriesTree(rows, registry.definitions), { ...request, level: 1 }); }
      catch (error) { throw new Error((error instanceof Error ? error.message : String(error)).replace(/分类/g, "系列")); }
      rows.slice(1).forEach((row, i) => { row[index] = mapped[i + 1][0]; });
      await this.commitGeneral(rows, definitions, "character");
    } finally { this.saving = false; }
  }
  async list(request: LocalDataQuery): Promise<LocalDataPage> {
    if (!request || typeof request.query !== "string" || !Number.isSafeInteger(request.page)
      || [request.categoryL1, request.categoryL2, request.series].some(value => value != null && typeof value !== "string")) throw new Error("无效查询");
    if (this.saving) throw new Error("正在保存，请稍后重新加载");
    await this.recoverCategories();
    await this.recoverCategories("character");
    const filePath = this.file(request.source);
    const text = await readFile(filePath, "utf8").catch(error => {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        throw new Error(`缺少 ${path.basename(filePath)}。请在「设置 → 数据与存储」下载灵感胶囊数据库或选择已有目录。`);
      }
      throw error;
    });
    const [headers, ...data] = parseLocalCsv(text);
    const registry = request.source === "general" || request.source === "character" ? await this.readDefinitions(request.source) : null;
    const categories = request.source === "general" && registry ? categoryTree([headers, ...data], registry.definitions) : undefined;
    const seriesIndex = headers.indexOf("series");
    const seriesDetails = request.source === "character" && seriesIndex >= 0
      ? this.seriesTree([headers, ...data], registry!.definitions).map(({ name, count }) => ({ name, count })) : undefined;
    const series = seriesDetails?.map(item => item.name);
    const firstIndex = headers.indexOf("category_l1"), secondIndex = headers.indexOf("category_l2");
    const parents = new Map<string, { name: string; total: number; empty: number }>();
    const filterCounts = { total: data.length, emptyCategoryL1: 0, emptyCategoryL2: 0, emptySeries: 0, categoryL2ByParent: [] as { name: string; total: number; empty: number }[] };
    for (const row of data) {
      const first = row[firstIndex]?.trim() || "";
      const second = row[secondIndex]?.trim() || "";
      if (!first) filterCounts.emptyCategoryL1++;
      if (!second) filterCounts.emptyCategoryL2++;
      if (!row[seriesIndex]?.trim()) filterCounts.emptySeries++;
      const parent = parents.get(first) ?? { name: first, total: 0, empty: 0 };
      parent.total++;
      if (!second) parent.empty++;
      parents.set(first, parent);
    }
    filterCounts.categoryL2ByParent = [...parents.values()];
    const words = request.query.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const matches = data.map((values, index) => ({ values, index })).filter(row => {
      if (request.source === "general" && (!matchesField(row.values[firstIndex], request.categoryL1)
        || !matchesField(row.values[secondIndex], request.categoryL2))) return false;
      if (request.source === "character" && !matchesField(row.values[seriesIndex], request.series)) return false;
      if (!words.length) return true;
      const searchable = row.values.join("\n").toLowerCase();
      return words.every(word => searchable.includes(word));
    });
    const pageSize = 50;
    const page = Math.max(0, Math.min(request.page, Math.ceil(matches.length / pageSize) - 1));
    return { source: request.source, headers, rows: matches.slice(page * pageSize, (page + 1) * pageSize),
      total: matches.length, page, pageSize, revision: this.revision(registry ? text + "\0" + registry.text : text), filePath, categories, series, seriesDetails, filterCounts };
  }
  async update(request: LocalDataUpdate) {
    if (this.saving) throw new Error("正在保存，请稍后重试");
    if (!request || ![undefined, "update", "create", "delete"].includes(request.operation)) throw new Error("无效操作");
    if (request.operation !== "create" && (!Number.isSafeInteger(request.index) || request.index < 0)) throw new Error("无效条目");
    if (request.operation !== "delete" && (!Array.isArray(request.values)
      || request.values.some(value => typeof value !== "string"))) throw new Error("无效编辑内容");
    const target = this.file(request.source);
    this.saving = true;
    try {
      await this.recoverCategories();
      await this.recoverCategories("character");
      const original = await readFile(target, "utf8");
      const registry = request.source === "general" || request.source === "character" ? await this.readDefinitions(request.source) : null;
      if (this.revision(registry ? original + "\0" + registry.text : original) !== request.revision) throw new Error("文件已被修改，请重新加载后编辑");
      const rows = parseLocalCsv(original);
      const categories = request.source === "general" && registry ? categoryTree(rows, registry.definitions) : undefined;
      const series = request.source === "character" && registry ? this.seriesTree(rows, registry.definitions) : undefined;
      if (request.operation !== "create" && !rows[request.index + 1]) throw new Error("条目已变化");
      if (request.operation === "delete") {
        rows.splice(request.index + 1, 1);
      } else {
        if (request.values.length !== rows[0].length) throw new Error("字段已变化");
        if (categories) validateRowCategories(rows[0], request.values, categories);
        const seriesIndex = rows[0].indexOf("series");
        if (series && seriesIndex >= 0 && request.values[seriesIndex] && !series.some(item => item.name === request.values[seriesIndex])) throw new Error("作品系列不存在，请先在管理系列中新增");
        const tagColumn = rows[0].indexOf("tag");
        const tag = request.values[tagColumn].trim();
        if (!tag) throw new Error("tag 不能为空");
        if (request.operation === "create") {
          if (rows.slice(1).some(row => row[tagColumn].trim().toLowerCase() === tag.toLowerCase())) throw new Error("该 tag 已存在，请编辑已有条目");
          const countColumn = rows[0].indexOf("count");
          let insertionIndex = rows.length;
          if (countColumn >= 0) {
            const count = Number(request.values[countColumn].trim());
            if (!Number.isSafeInteger(count) || count < 0) throw new Error("count 必须是非负安全整数，留空按 0 排序");
            // Insert after equal counts, retaining the relative order of existing rows.
            const nextIndex = rows.findIndex((row, index) => {
              if (index === 0) return false;
              const existing = Number(row[countColumn].trim());
              return (Number.isFinite(existing) && existing >= 0 ? existing : 0) < count;
            });
            if (nextIndex >= 0) insertionIndex = nextIndex;
          }
          rows.splice(insertionIndex, 0, request.values);
        } else rows[request.index + 1] = request.values;
      }
      if (categories) {
        await this.commitGeneral(rows, categoryDefinitions(categories));
        return;
      }
      if (series) {
        await this.commitGeneral(rows, categoryDefinitions(series), "character");
        return;
      }
      await this.replaceFile(target, serializeLocalCsv(rows));
    } finally { this.saving = false; }
  }
}
