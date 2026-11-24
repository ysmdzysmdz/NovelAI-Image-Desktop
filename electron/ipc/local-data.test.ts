import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { INSPIRATION_SOURCES } from "../../src/shared/inspiration";
import { LocalDataService, parseLocalCsv, serializeLocalCsv } from "./local-data";
import { loadInspirationCatalog } from "./inspiration-catalog";

const directories: string[] = [];
afterEach(async () => { await Promise.all(directories.splice(0).map(directory => rm(directory, { recursive: true, force: true }))); });
async function fixture() {
  const directory = await mkdtemp(path.join(tmpdir(), "local-data-test-"));
  directories.push(directory);
  const rows = [["tag", "aliases", "notes"], ...Array.from({ length: 105 }, (_, i) => [`tag_${i}`, "", "original"])];
  for (const source of INSPIRATION_SOURCES) await writeFile(path.join(directory, `${source}-done.csv`), serializeLocalCsv(rows));
  return { service: new LocalDataService(directory), directory };
}
describe("local CSV editor", () => {
  it("counts empty filter values across the entire CSV and scopes secondary counts by parent", async () => {
    const { service, directory } = await fixture();
    await writeFile(path.join(directory, "general-done.csv"), serializeLocalCsv([
      ["tag", "category_l1", "category_l2"],
      ["a", "A", "child"], ["b", "A", ""], ["c", "", ""], ["d", " ", "orphan"], ["e", "B", " "],
    ]));
    const result = await service.list({ source: "general", query: "no-match", page: 9 });
    expect(result.total).toBe(0);
    expect(result.filterCounts).toMatchObject({ total: 5, emptyCategoryL1: 2, emptyCategoryL2: 3,
      categoryL2ByParent: [{ name: "A", total: 2, empty: 1 }, { name: "", total: 2, empty: 1 }, { name: "B", total: 1, empty: 1 }] });
    await writeFile(path.join(directory, "character-done.csv"), serializeLocalCsv([
      ["tag", "series"], ["a", "Series"], ["b", ""], ["c", " "],
    ]));
    expect((await service.list({ source: "character", query: "a", page: 0 })).filterCounts).toMatchObject({ total: 3, emptySeries: 2 });
  });

  it("locates capsule entries using all column values in the requested CSV", async () => {
    const { service, directory } = await fixture();
    for (const source of INSPIRATION_SOURCES) {
      await writeFile(path.join(directory, `${source}-done.csv`), serializeLocalCsv([
        ["tag", "aliases", "count", "notes", "zh"],
        ["target_variant", "中文别名 alias", "100", "other", ""],
        ["target_variant", "中文别名 alias", "200", "多行\n说明", ""],
        ["target_variant", "中文别名 alias", "100", "多行\n说明", ""],
      ]));
      const result = await service.list({ source, query: "target_variant 中文别名 alias 100 多行 说明", page: 0 });
      expect(result.rows).toEqual([{ index: 2, values: ["target_variant", "中文别名 alias", "100", "多行\n说明", ""] }]);

    }
  });

  it("combines category and keyword filters before paging while retaining original CSV indexes", async () => {
    const { service, directory } = await fixture();
    await writeFile(path.join(directory, "general-done.csv"), serializeLocalCsv([
      ["tag", "notes", "category_l1", "category_l2"],
      ...Array.from({ length: 110 }, (_, i) => [`tag_${i}`, "match", i % 2 ? "A" : "B", "child"]),
      ["parent_only", "match", "A", " "],
      ["unclassified", "", " ", ""],
      ["other", "different", "A", "child"],
    ]));
    const general = { source: "general" as const, query: "match", page: 0 };
    const filtered = await service.list({ ...general, categoryL1: "A", categoryL2: "child", page: 9 });
    expect(filtered).toMatchObject({ total: 55, page: 1, filterCounts: { total: 113 } });
    expect(filtered.rows.map(row => row.index)).toEqual([101, 103, 105, 107, 109]);
    expect((await service.list({ ...general, categoryL1: "A", categoryL2: null })).rows.map(row => row.index)).toEqual([110]);
    expect((await service.list({ ...general, query: "", categoryL2: null })).rows.map(row => row.index)).toEqual([110, 111]);
    expect((await service.list({ ...general, query: "", categoryL1: null })).rows.map(row => row.index)).toEqual([111]);
  });

  it("filters character rows by series and includes blank series when requested", async () => {
    const { service, directory } = await fixture();
    await writeFile(path.join(directory, "character-done.csv"), serializeLocalCsv([
      ["tag", "series"], ["alice", "Work A"], ["bob", "Work B"], ["clara", " "], ["dave", ""],
    ]));
    const character = { source: "character" as const, query: "", page: 0 };
    expect((await service.list({ ...character, series: "Work A" })).rows.map(row => row.index)).toEqual([0]);
    expect((await service.list({ ...character, series: null })).rows.map(row => row.index)).toEqual([2, 3]);
    expect((await service.list({ ...character, series: "Work A", query: "bob" })).total).toBe(0);
    expect((await service.list({ ...character, series: "" })).total).toBe(4);
  });

  it("inserts new rows by descending numeric count in every source, keeping ties stable", async () => {
    const { service, directory } = await fixture();
    for (const source of INSPIRATION_SOURCES) {
      const target = path.join(directory, `${source}-done.csv`);
      const headers = ["tag", "count", "category_l1", "category_l2", "series"];
      const original = [["high", "100"], ["tie_a", "20"], ["tie_b", "20"], ["low", "9"]].map(row => [...row, "", "", ""]);
      await writeFile(target, serializeLocalCsv([headers, ...original]));
      for (const [tag, count] of [["middle", "50"], ["first", "200"], ["tie_new", "20"], ["last", "1"], ["blank", ""], ["zero", "0"]]) {
        const snapshot = await service.list({ source, query: "", page: 0 });
        await service.update({ source, operation: "create", values: [tag, count, "", "", ""], revision: snapshot.revision });
        await expect(readFile(target + ".bak")).rejects.toMatchObject({ code: "ENOENT" });
      }
      const rows = parseLocalCsv(await readFile(target, "utf8"));
      expect(rows[0]).toEqual(headers);
      expect(rows.slice(1).map(row => row[0])).toEqual(["first", "high", "middle", "tie_a", "tie_b", "tie_new", "low", "last", "blank", "zero"]);
      expect(rows.slice(1).filter(row => original.some(old => old[0] === row[0]))).toEqual(original);
      expect((await service.list({ source, query: "middle", page: 0 })).rows[0].index).toBe(2);
      const catalog = await loadInspirationCatalog(directory);
      expect(catalog.search({ sources: [source], query: "tie" }).groups[0].entries.map(entry => entry.tag)).toEqual(["tie_a", "tie_b", "tie_new"]);
      const beforeInvalid = await readFile(target, "utf8");
      const snapshot = await service.list({ source, query: "", page: 0 });
      for (const count of ["invalid", "-1", "1.5", "Infinity"]) {
        await expect(service.update({ source, operation: "create", values: ["invalid_count", count, "", "", ""], revision: snapshot.revision })).rejects.toThrow("count");
      }
      expect(await readFile(target, "utf8")).toBe(beforeInvalid);
    }
  });

  it("round trips Chinese, whitespace, empty cells, commas, quotes and newlines", () => {
    const rows = [["tag", "notes", "aliases"], ["初音", '  blue, "hair"\r\n下一行  ', ""]];
    expect(parseLocalCsv(serializeLocalCsv(rows))).toEqual(rows);
    expect(() => parseLocalCsv('tag,notes\nx,"open')).toThrow();
    expect(() => parseLocalCsv('tag,notes\nx')).toThrow();
  });
  it("keeps every column when reading the selected CSVs", async () => {
    const { service, directory } = await fixture();
    const variants = {
      artist: [["tag", "aliases", "notes"], ["sample_artist", "画师", ""]],
      general: [["tag", "category_l1", "category_l2"], ["sample_tag", "外观", ""]],
      character: [["tag", "series", "looks", "outfit"], ["sample_character", "作品", "发型", ""]],
    };
    for (const source of INSPIRATION_SOURCES) {
      const [headers, values] = variants[source];
      await writeFile(path.join(directory, `${source}-done.csv`), serializeLocalCsv([headers, values]));
      expect(await service.list({ source, query: "", page: 0 })).toMatchObject({
        headers, rows: [{ index: 0, values }],
      });
    }
  });
  it("paginates and edits the original row index after filtering and preserves other rows", async () => {
    const { service, directory } = await fixture();
    const target = path.join(directory, "artist-done.csv");
    const before = await readFile(target, "utf8");
    const last = await service.list({ source: "artist", query: "", page: 2 });
    expect(last.rows).toHaveLength(5);
    const filtered = await service.list({ source: "artist", query: "tag_104", page: 0 });
    expect(filtered.rows[0].index).toBe(104);
    await service.update({ source: "artist", index: 104, values: ["new_artist", " alias ", '中文, "描述"\n下一行'], revision: filtered.revision });
    await expect(readFile(target + ".bak")).rejects.toMatchObject({ code: "ENOENT" });
    const after = parseLocalCsv(await readFile(target, "utf8"));
    expect(after.slice(0, 105)).toEqual(parseLocalCsv(before).slice(0, 105));
    expect(after[105][1]).toBe(" alias ");
    const catalog = await loadInspirationCatalog(directory);
    expect(catalog.search({ query: "new_artist", sources: ["artist"] }).groups[0].entries[0].fields.notes).toContain("中文");
    await expect(service.update({ source: "artist", index: 0, values: ["stale", "", ""], revision: filtered.revision })).rejects.toThrow("文件已被修改");
  });
  it("rejects unknown files, empty tags and invalid edits without changing data", async () => {
    const { service, directory } = await fixture();
    const page = await service.list({ source: "general", query: "", page: 0 });
    const update = { source: "general" as const, index: 0, revision: page.revision, values: ["", "", ""] };
    await expect(service.update(update)).rejects.toThrow("tag 不能为空");
    await expect(service.update({ ...update, index: 999 })).rejects.toThrow();
    await expect(service.update({ ...update, values: ["only_tag"] })).rejects.toThrow();
    await expect(service.list({ source: "../other" as "artist", query: "", page: 0 })).rejects.toThrow();
    expect(parseLocalCsv(await readFile(path.join(directory, "general-done.csv"), "utf8"))[1][0]).toBe("tag_0");
  });
  it("uses the selected directory as-is and keeps edits on subsequent startup", async () => {
    const { directory } = await fixture();
    const service = new LocalDataService(path.join(directory, "user-data"));
    await service.initialize();
    expect(service.availableSources()).toEqual([]);
    const csv = await readFile(path.join(directory, "character-done.csv"), "utf8");
    await writeFile(path.join(service.directory, "character-done.csv"), csv);
    const page = await service.list({ source: "character", query: "", page: 0 });
    await service.update({ source: "character", index: 0, values: ["custom_character", "", ""], revision: page.revision });
    await service.initialize();
    expect((await service.list({ source: "character", query: "custom_character", page: 0 })).total).toBe(1);
    expect(parseLocalCsv(await readFile(path.join(directory, "character-done.csv"), "utf8"))[1][0]).toBe("tag_0");
  });
  it("creates and deletes rows in every CSV with refreshed search results", async () => {
    const { service, directory } = await fixture();
    for (const source of INSPIRATION_SOURCES) {
      const target = path.join(directory, `${source}-done.csv`);
      const before = await readFile(target, "utf8");
      const initial = await service.list({ source, query: "", page: 0 });
      const values = ["custom_new_tag", "中文别名", '带逗号, 和"引号"\n下一行'];
      await service.update({ source, operation: "create", values, revision: initial.revision });
      await expect(readFile(target + ".bak")).rejects.toMatchObject({ code: "ENOENT" });
      const added = await service.list({ source, query: "custom_new_tag", page: 0 });
      expect(added.rows).toEqual([{ index: 105, values }]);
      expect((await loadInspirationCatalog(directory)).search({ sources: [source], query: "custom_new_tag" }).groups[0].total).toBe(1);
      const afterCreate = await readFile(target, "utf8");
      await expect(service.update({ source, operation: "delete", index: 105, revision: initial.revision })).rejects.toThrow("文件已被修改");
      await expect(service.update({ source, operation: "create", values: ["CUSTOM_NEW_TAG", "", ""], revision: added.revision })).rejects.toThrow("已存在");
      await expect(service.update({ source, operation: "create", values: [" ", "", ""], revision: added.revision })).rejects.toThrow("tag 不能为空");
      await expect(service.update({ source, operation: "delete", index: 999, revision: added.revision })).rejects.toThrow();
      expect(await readFile(target, "utf8")).toBe(afterCreate);
      await service.update({ source, operation: "delete", index: added.rows[0].index, revision: added.revision });
      await expect(readFile(target + ".bak")).rejects.toMatchObject({ code: "ENOENT" });
      expect(await readFile(target, "utf8")).toBe(before);
      expect((await loadInspirationCatalog(directory)).search({ sources: [source], query: "custom_new_tag" }).groups).toEqual([]);
    }
  });
  it("deletes the final row, retains headers, and allows adding to an empty file", async () => {
    const { service, directory } = await fixture();
    const target = path.join(directory, "general-done.csv");
    await writeFile(target, serializeLocalCsv([["tag", "notes"], ["last_tag", "last"]]));
    const before = await service.list({ source: "general", query: "", page: 99 });
    await service.update({ source: "general", operation: "delete", index: 0, revision: before.revision });
    const empty = await service.list({ source: "general", query: "", page: 99 });
    expect(empty.headers).toEqual(["tag", "notes"]);
    expect(empty.rows).toEqual([]);
    expect(empty.page).toBe(0);
    await service.update({ source: "general", operation: "create", values: ["first_tag", "new"], revision: empty.revision });
    expect((await service.list({ source: "general", query: "", page: 0 })).total).toBe(1);
  });

  it("manages persistent category trees, scoped renames and guarded deletion", async () => {
    const { service, directory } = await fixture();
    const target = path.join(directory, "general-done.csv");
    await writeFile(target, serializeLocalCsv([
      ["tag", "category_l1", "category_l2", "notes"],
      ["a", "人数", "单人", "keep"], ["b", "人数", "单人", "keep"],
      ["c", "构图", "单人", "keep"], ["d", "人数", "", "keep"],
    ]));
    const list = () => service.list({ source: "general", query: "no_match", page: 0 });
    const mutate = async (action: Omit<import("../../src/shared/local-data").LocalCategoryUpdate, "revision">) => {
      const snapshot = await list();
      return service.updateCategory({ ...action, revision: snapshot.revision });
    };
    const initial = await list();
    expect(initial.rows).toEqual([]);
    expect(initial.categories?.find(item => item.name === "人数")?.count).toBe(3);
    await expect(mutate({ operation: "delete", level: 1, name: "人数" })).rejects.toThrow("仍有数据");
    await expect(mutate({ operation: "delete", level: 2, parent: "人数", name: "单人" })).rejects.toThrow("仍有数据");
    await expect(mutate({ operation: "rename", level: 1, name: "人数", newName: " 构图 " })).rejects.toThrow("已存在");
    await mutate({ operation: "create", level: 1, name: "新分类" });
    await mutate({ operation: "create", level: 2, parent: "新分类", name: "Test" });
    await expect(mutate({ operation: "create", level: 2, parent: "新分类", name: " test " })).rejects.toThrow("已存在");
    await expect(mutate({ operation: "create", level: 2, parent: "不存在", name: "test" })).rejects.toThrow();
    await expect(mutate({ operation: "create", level: 1, name: " " })).rejects.toThrow();
    const restarted = new LocalDataService(directory);
    expect((await restarted.list({ source: "general", query: "", page: 0 })).categories?.find(item => item.name === "新分类")?.children).toEqual([{ name: "Test", count: 0 }]);
    await mutate({ operation: "rename", level: 2, parent: "人数", name: "单人", newName: "单独人物" });
    let rows = parseLocalCsv(await readFile(target, "utf8"));
    expect(rows.slice(1).map(row => row[2])).toEqual(["单独人物", "单独人物", "单人", ""]);
    expect(rows.slice(1).map(row => row[3])).toEqual(["keep", "keep", "keep", "keep"]);
    await mutate({ operation: "rename", level: 1, name: "人数", newName: "人物数量" });
    rows = parseLocalCsv(await readFile(target, "utf8"));
    expect(rows.slice(1).map(row => row[1])).toEqual(["人物数量", "人物数量", "构图", "人物数量"]);
    expect((await loadInspirationCatalog(directory)).search({ query: "人物数量", sources: ["general"] }).groups[0].total).toBe(3);
    await expect(service.updateCategory({ operation: "delete", level: 1, name: "新分类", revision: initial.revision })).rejects.toThrow("已被修改");
    await mutate({ operation: "delete", level: 2, parent: "新分类", name: "Test" });
    await mutate({ operation: "delete", level: 1, name: "新分类" });
    expect((await list()).categories?.some(item => item.name === "新分类")).toBe(false);
  });
  it("validates row category membership and keeps emptied categories until explicitly deleted", async () => {
    const { service, directory } = await fixture();
    await writeFile(path.join(directory, "general-done.csv"), serializeLocalCsv([
      ["tag", "category_l1", "category_l2"], ["a", "A", "child"], ["b", "B", "other"],
    ]));
    const list = () => service.list({ source: "general", query: "", page: 0 });
    let snapshot = await list();
    await expect(service.update({ source: "general", operation: "create", values: ["c", "A", "other"], revision: snapshot.revision })).rejects.toThrow("不属于");
    await expect(service.update({ source: "general", operation: "create", values: ["c", "unknown", ""], revision: snapshot.revision })).rejects.toThrow("不存在");
    await service.update({ source: "general", operation: "delete", index: 0, revision: snapshot.revision });
    snapshot = await list();
    expect(snapshot.categories?.find(item => item.name === "A")).toEqual({ name: "A", count: 0, children: [{ name: "child", count: 0 }] });
    await service.updateCategory({ operation: "rename", level: 1, name: "A", newName: "Renamed", revision: snapshot.revision });
    snapshot = await list();
    await service.update({ source: "general", operation: "create", values: ["c", "Renamed", "child"], revision: snapshot.revision });
    expect((await list()).categories?.find(item => item.name === "Renamed")?.count).toBe(1);
  });
  it("recovers an interrupted CSV and category registry transaction together", async () => {
    const { directory } = await fixture();
    const csv = serializeLocalCsv([["tag", "category_l1", "category_l2"], ["a", "新名称", "子类"]]);
    await writeFile(path.join(directory, "general-categories.pending.json"), JSON.stringify({ csv, categories: JSON.stringify([{ name: "新名称", children: ["子类", "空子类"] }]) }));
    const service = new LocalDataService(directory);
    await service.initialize();
    const data = await service.list({ source: "general", query: "", page: 0 });
    expect(data.rows[0].values).toEqual(["a", "新名称", "子类"]);
    expect(data.categories?.[0].children).toContainEqual({ name: "空子类", count: 0 });
    await expect(readFile(path.join(directory, "general-categories.pending.json"))).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("lists distinct character series from the entire file regardless of search or pagination", async () => {
    const { service, directory } = await fixture();
    const rows = [["tag", "series"], ...Array.from({ length: 110 }, (_, index) => [`character_${index}`, index < 50 ? "Series A" : "Series B"]), ["no_series", ""], ["last_character", "最后系列"]];
    await writeFile(path.join(directory, "character-done.csv"), serializeLocalCsv(rows));
    const filtered = await service.list({ source: "character", query: "character_0", page: 0 });
    expect(filtered.rows).toHaveLength(1);
    expect(filtered.series).toHaveLength(3);
    expect(filtered.series).toEqual(expect.arrayContaining(["Series A", "Series B", "最后系列"]));
    const empty = await service.list({ source: "character", query: "no_match", page: 99 });
    expect(empty.rows).toEqual([]);
    expect(empty.series).toEqual(filtered.series);
    await service.update({ source: "character", index: 0, values: ["character_0", "Series B"], revision: filtered.revision });
    expect((await service.list({ source: "character", query: "character_0", page: 0 })).rows[0].values[1]).toBe("Series B");
  });

  it("persists empty series, renames all matching characters, and prevents duplicates or deleting used series", async () => {
    const { service, directory } = await fixture();
    const target = path.join(directory, "character-done.csv");
    await writeFile(target, serializeLocalCsv([["tag", "series", "notes"], ["a", "Original", "keep"], ["b", "Original", "keep"], ["c", "Other", "keep"]]));
    const list = () => service.list({ source: "character", query: "", page: 0 });
    const mutate = async (action: Omit<import("../../src/shared/local-data").LocalSeriesUpdate, "revision">) => service.updateSeries({ ...action, revision: (await list()).revision });
    const initial = await list();
    await expect(mutate({ operation: "delete", name: "Original" })).rejects.toThrow("仍有数据");
    await expect(mutate({ operation: "create", name: " original " })).rejects.toThrow("已存在");
    await expect(mutate({ operation: "rename", name: "Original", newName: "Other" })).rejects.toThrow("已存在");
    await expect(mutate({ operation: "create", name: " " })).rejects.toThrow();
    await mutate({ operation: "create", name: "New Series" });
    const restarted = new LocalDataService(directory);
    expect((await restarted.list({ source: "character", query: "no-match", page: 0 })).seriesDetails).toContainEqual({ name: "New Series", count: 0 });
    await expect(service.updateSeries({ operation: "delete", name: "New Series", revision: initial.revision })).rejects.toThrow("已被修改");
    await mutate({ operation: "rename", name: "Original", newName: "Renamed" });
    await expect(readFile(target + ".bak")).rejects.toMatchObject({ code: "ENOENT" });
    await expect(readFile(path.join(directory, "character-series.json.bak"))).rejects.toMatchObject({ code: "ENOENT" });
    expect(parseLocalCsv(await readFile(target, "utf8")).slice(1)).toEqual([["a", "Renamed", "keep"], ["b", "Renamed", "keep"], ["c", "Other", "keep"]]);
    expect((await loadInspirationCatalog(directory)).search({ query: "Renamed", sources: ["character"] }).groups[0].total).toBe(2);
    let snapshot = await list();
    await service.update({ source: "character", index: 0, values: ["a", "New Series", "keep"], revision: snapshot.revision });
    await expect(mutate({ operation: "delete", name: "New Series" })).rejects.toThrow();
    snapshot = await list();
    await service.update({ source: "character", index: 0, values: ["a", "", "keep"], revision: snapshot.revision });
    expect((await list()).seriesDetails).toContainEqual({ name: "New Series", count: 0 });
    await mutate({ operation: "delete", name: "New Series" });
    expect((await list()).series).not.toContain("New Series");
    snapshot = await list();
    await expect(service.update({ source: "character", index: 0, values: ["a", "New Series", "keep"], revision: snapshot.revision })).rejects.toThrow("不存在");
  });
  it("recovers interrupted character series saves", async () => {
    const { directory } = await fixture();
    const csv = serializeLocalCsv([["tag", "series"], ["a", "Recovered"]]);
    await writeFile(path.join(directory, "character-series.pending.json"), JSON.stringify({ csv, categories: JSON.stringify([{ name: "Recovered", children: [] }, { name: "Empty", children: [] }]) }));
    const service = new LocalDataService(directory);
    await service.initialize();
    const data = await service.list({ source: "character", query: "", page: 0 });
    expect(data.rows[0].values).toEqual(["a", "Recovered"]);
    expect(data.seriesDetails).toContainEqual({ name: "Empty", count: 0 });
    await expect(readFile(path.join(directory, "character-series.pending.json"))).rejects.toMatchObject({ code: "ENOENT" });
  });

});
