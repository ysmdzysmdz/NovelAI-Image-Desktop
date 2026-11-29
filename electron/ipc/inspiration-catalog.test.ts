import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { InspirationCatalog, loadInspirationCatalog, parseInspirationCsv } from "./inspiration-catalog";
import type { InspirationEntry } from "../../src/shared/inspiration";

function entry(tag: string, fields: Record<string, string> = {}): InspirationEntry {
  return { tag, fields: { tag, ...fields } };
}

describe("inspiration catalog", () => {
  it("filters empty fields independently, combines them with parents and keywords, and paginates", () => {
    const uncategorized = entry("missing");
    const parentOnly = entry("parent_only", { category_l1: "A", category_l2: " " });
    const characters = Array.from({ length: 61 }, (_, i) => entry(`hero_${i}`, { series: "" }));
    const catalog = new InspirationCatalog({ artist: [],
      general: [uncategorized, parentOnly, entry("complete", { category_l1: "A", category_l2: "B" })],
      character: [...characters, entry("named", { series: "作品" })],
    });
    expect(catalog.search({ query: "", sources: ["general"], categoryL1: null }).groups[0].entries).toEqual([uncategorized]);
    expect(catalog.search({ query: "", sources: ["general"], categoryL2: null }).groups[0].entries).toEqual([uncategorized, parentOnly]);
    expect(catalog.search({ query: "", sources: ["general"], categoryL1: "A", categoryL2: null }).groups[0].entries).toEqual([parentOnly]);
    expect(catalog.search({ query: "complete", sources: ["general"], categoryL2: null }).groups).toEqual([]);
    expect(catalog.search({ query: "", sources: ["character"], series: null, pages: { character: 1 } }).groups[0])
      .toMatchObject({ total: 61, page: 1, entries: [characters[60]] });
    expect(catalog.search({ query: "hero_60", sources: ["character"], series: null }).groups[0].entries).toEqual([characters[60]]);
    expect(catalog.search({ query: "", sources: ["general"], categoryL1: "", categoryL2: "" }).groups).toEqual([]);
  });

  it("browses exact categories and series without keywords and combines filters with search", () => {
    const filtered = new InspirationCatalog({
      artist: [entry("artist")],
      general: [entry("blue", { category_l1: "外观", category_l2: "头发" }), entry("red", { category_l1: "服饰", category_l2: "头发" })],
      character: [entry("alice", { series: "作品A" }), entry("bob", { series: "作品AB" })],
    });
    const sources = ["artist", "general", "character"] as const;
    expect(filtered.search({ query: "", sources: [...sources], categoryL1: "外观", categoryL2: "头发" }).groups.map(group => group.entries.map(item => item.tag))).toEqual([["blue"]]);
    expect(filtered.search({ query: "", sources: [...sources], series: "作品A" }).groups.map(group => group.entries.map(item => item.tag))).toEqual([["alice"]]);
    expect(filtered.search({ query: "red", sources: ["general"], categoryL1: "外观" }).groups).toEqual([]);
    expect(filtered.search({ query: "blue", sources: ["general"], categoryL1: "外观" }).groups[0].total).toBe(1);
    expect(filtered.search({ query: "", sources: ["artist"], categoryL1: "外观", series: "作品A" }).groups).toEqual([]);
  });

  it("paginates after category filtering", () => {
    const items = Array.from({ length: 125 }, (_, i) => entry(`tag_${i}`, { category_l1: i < 61 ? "A" : "B" }));
    const filtered = new InspirationCatalog({ artist: [], general: items, character: [] });
    const result = filtered.search({ query: "", sources: ["general"], categoryL1: "A", pages: { general: 9 } });
    expect(result.groups[0]).toMatchObject({ total: 61, page: 1, entries: [items[60]] });
  });

  it("reads BOM, CRLF, quoted commas, escaped quotes and multiline fields", () => {
    expect(parseInspirationCsv('\uFEFFtag,zh,notes\r\nblue_hair,蓝发,"blue, long\r\nhair with ""ribbon"""\r\n\r\n'))
      .toEqual([entry("blue_hair", { zh: "蓝发", notes: 'blue, long\r\nhair with "ribbon"' })]);
    expect(() => parseInspirationCsv('tag,notes\nx,"open')).toThrow();
    expect(() => parseInspirationCsv('name\nx')).toThrow();
  });

  const catalog = new InspirationCatalog({
    artist: [entry("artist_a", { aliases: "Miku", notes: "蓝发" })],
    general: [entry("blue_hair", { zh: "蓝发" }), entry("blue_hair", { zh: "蓝发" })],
    character: [entry("miku", { zh: "初音", aliases: "HATSUNE", looks: "blue_hair", notes: "蓝发" }), entry("red", { notes: "red hair" })],
  });

  it("intersects keywords across searchable fields, ignores case and repeated whitespace", () => {
    const result = catalog.search({ query: "  HATSUNE\t蓝发\nHATSUNE ", sources: ["general", "character"] });
    expect(result.groups.map(group => [group.source, group.entries.map(item => item.tag)]))
      .toEqual([["character", ["miku"]]]);
    expect(catalog.search({ query: "HATSUNE red", sources: ["character"] }).groups).toEqual([]);
  });

  it("applies explicit boolean operators with precedence, grouping and filters only in advanced mode", () => {
    const items = [
      entry("miku", { looks: "blue_hair", series: "A" }),
      entry("alice", { looks: "blue_hair glasses", series: "A" }),
      entry("bob", { looks: "black_hair glasses", series: "B" }),
      entry("carol", { looks: "black_hair", series: "B" }),
      entry("red-hair", { looks: "red_hair", series: "A" }),
    ];
    const catalog = new InspirationCatalog({ artist: [], general: [], character: items });
    const search = (query: string, advancedSearch?: boolean, series?: string) =>
      catalog.search({ query, sources: ["character"], advancedSearch, series }).groups.flatMap(group => group.entries.map(item => item.tag));

    expect(search("BLUE_HAIR | black_hair + -glasses", true)).toEqual(["miku", "alice", "carol"]);
    expect(search("(BLUE_HAIR|black_hair)+-glasses", true)).toEqual(["miku", "carol"]);
    expect(search("(blue_hair | black_hair) + -glasses", true, "B")).toEqual(["carol"]);
    expect(search("-((blue_hair|black_hair)+glasses)", true)).toEqual(["miku", "carol", "red-hair"]);
    expect(search("  ", true, "B")).toEqual(["bob", "carol"]);
    expect(search("blue_hair glasses")).toEqual(["alice"]);
    expect(search("red-hair", false)).toEqual(["red-hair"]);
    expect(search("blue_hair|black_hair", false)).toEqual([]);
    for (const invalid of ["blue_hair glasses", "blue_hair |", "(blue_hair", "blue_hair)", "()", "-"]) {
      expect(() => search(invalid, true)).toThrow(SyntaxError);
    }
  });

  it("honors selected sources and deduplicates records", () => {
    expect(catalog.search({ query: "蓝发", sources: ["general", "character"] }).groups.map(group => [group.source, group.total]))
      .toEqual([["general", 1], ["character", 1]]);
    expect(catalog.search({ query: "蓝发", sources: ["artist"] }).groups[0].entries[0].tag).toBe("artist_a");
    expect(catalog.search({ query: "蓝发", sources: [] }).groups).toEqual([]);
    expect(catalog.search({ query: "  ", sources: ["general"] }).groups).toEqual([]);
  });

  it("deduplicates across sources and provides every result through bounded pages", () => {
    const items = Array.from({ length: 125 }, (_, i) => entry(`tag_${i}`));
    const paged = new InspirationCatalog({ artist: [], general: items, character: [items[0]] });
    const search = (page: number) => paged.search({ query: "tag", sources: ["general", "character"], pages: { general: page } });
    expect(search(0).groups).toHaveLength(1);
    expect([0, 1, 2].flatMap(page => search(page).groups[0].entries)).toEqual(items);
    expect(search(99).groups[0].page).toBe(2);
    expect(search(-1).groups[0].page).toBe(0);
  });

  it("loads CSVs from a selected directory and excludes the distribution data from the package", async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "inspiration-catalog-test-"));
    try {
      await Promise.all([
        writeFile(path.join(directory, "artist-done.csv"), "tag,zh\nsample_artist,示例画师\n"),
        writeFile(path.join(directory, "general-done.csv"), "tag,zh\nlong_hair,长发\n"),
        writeFile(path.join(directory, "character-done.csv"), "tag,zh,looks\nsample_character,示例角色,twintails\n"),
      ]);
      const local = await loadInspirationCatalog(directory);
      expect(local.search({ query: "示例角色 twintails", sources: ["character"] }).groups[0].entries[0].tag).toBe("sample_character");
      expect(local.search({ query: "sample_artist", sources: ["artist"] }).groups[0].total).toBe(1);
      expect(local.search({ query: "长发", sources: ["general"] }).groups[0].total).toBe(1);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
    const config = JSON.parse(readFileSync("package.json", "utf8"));
    expect(config.build.extraResources ?? []).not.toContainEqual(expect.objectContaining({ from: "resources/inspiration" }));
  });
});
