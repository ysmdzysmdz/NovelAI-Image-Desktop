import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { InspirationCatalog, loadInspirationCatalog, parseInspirationCsv } from "./inspiration-catalog";
import type { InspirationEntry } from "../../src/shared/inspiration";

function entry(tag: string, fields: Record<string, string> = {}): InspirationEntry {
  return { tag, fields: { tag, ...fields } };
}

describe("bundled inspiration catalog", () => {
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

  it("loads the real portable resources and searches Chinese and appearance fields", async () => {
    const bundled = await loadInspirationCatalog("resources/inspiration");
    const result = bundled.search({ query: "初音 twintails", sources: ["character"] });
    expect(result.groups[0].entries.some(item => item.tag === "hatsune_miku")).toBe(true);
    expect(bundled.search({ query: "dairi", sources: ["artist"] }).groups[0].total).toBeGreaterThan(0);
    expect(bundled.search({ query: "长发", sources: ["general"] }).groups[0].total).toBeGreaterThan(0);
    const config = JSON.parse(readFileSync("package.json", "utf8"));
    expect(config.build.extraResources).toContainEqual({ from: "resources/inspiration", to: "inspiration", filter: ["*-done.csv"] });
  });
});
