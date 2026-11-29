import { describe, expect, it } from "vitest";
import { InspirationCatalog } from "../ipc/inspiration-catalog";
import { callMcpInspirationTool } from "./inspiration-tools";

const catalog = new InspirationCatalog({
  artist: [{ tag: "artist_a", fields: { tag: "artist_a", aliases: "ink", notes: "blue_hair" } }],
  general: [],
  character: Array.from({ length: 61 }, (_, index) => ({ tag: `hero_${index}`, fields: {
    tag: `hero_${index}`, looks: "blue_hair long_hair", outfit: "school_uniform", zh: "角色", count: "99999", series: "sample_series",
  } })),
});

describe("MCP inspiration search", () => {
  it("intersects keywords across fields, preserves underscores and isolates sources", () => {
    const result = callMcpInspirationTool({ source: "character", query: " BLUE_HAIR  sample_series 蓝 " }, catalog);
    expect(result.structuredContent?.total).toBe(0);
    const data = callMcpInspirationTool({ source: "character", query: " BLUE_HAIR  sample_series 角色 BLUE_HAIR " }, catalog).structuredContent!;
    expect(data.total).toBe(61);
    expect(data.entries).toHaveLength(3);
    expect(Object.keys(data).sort()).toEqual(["entries", "total"]);
    expect(JSON.parse(result.content[0].type === "text" ? result.content[0].text : "{}")).toEqual(result.structuredContent);
    expect(callMcpInspirationTool({ source: "general", query: "blue_hair" }, catalog).structuredContent?.entries).toEqual([]);
    expect(callMcpInspirationTool({ source: "artist", query: "ink blue_hair" }, catalog).structuredContent?.total).toBe(1);
    expect(callMcpInspirationTool({ source: "character", query: "99999" }, catalog).structuredContent?.total).toBe(0);
  });

  it("omits looks and outfit by default while still matching against both fields", () => {
    const args = { source: "character", query: "blue_hair school_uniform" };
    const defaultResult = callMcpInspirationTool(args, catalog);
    const data = defaultResult.structuredContent!;
    expect(data).toMatchObject({ total: 61, entries: [0, 1, 2].map(index => ({ tag: `hero_${index}`, fields: { count: "99999" } })) });
    expect(defaultResult.content).toEqual([{ type: "text", text: JSON.stringify(data) }]);
    for (const { fields } of data.entries as { fields: Record<string, string> }[]) {
      expect(fields).not.toHaveProperty("looks");
      expect(fields).not.toHaveProperty("outfit");
    }
    expect(callMcpInspirationTool({ ...args, ignoreLooksAndOutfit: true }, catalog).structuredContent).toEqual(data);
    expect(callMcpInspirationTool({ ...args, ignoreLooksAndOutfit: false }, catalog).structuredContent)
      .toMatchObject({ total: 61, entries: [0, 1, 2].map(index => ({ tag: `hero_${index}`, fields: { looks: "blue_hair long_hair", outfit: "school_uniform" } })) });
  });

  it("returns all matches when fewer than three", () => {
    expect(callMcpInspirationTool({ source: "artist", query: "ink" }, catalog).structuredContent)
      .toMatchObject({ total: 1, entries: [{ tag: "artist_a" }] });
    expect(callMcpInspirationTool({ source: "general", query: "ink" }, catalog).structuredContent)
      .toEqual({ total: 0, entries: [] });
  });

  it("supports three, eight and all results beyond the UI page size", () => {
    const args = { source: "character", query: "blue_hair long_hair" };
    const all = callMcpInspirationTool({ ...args, limit: "all" }, catalog).structuredContent!;
    expect(all.total).toBe(61);
    expect(all.entries).toHaveLength(61);
    expect((all.entries as { tag: string }[])[60].tag).toBe("hero_60");
    expect(callMcpInspirationTool({ ...args, limit: 3 }, catalog).structuredContent)
      .toEqual(callMcpInspirationTool(args, catalog).structuredContent);
    expect(callMcpInspirationTool({ ...args, limit: 8 }, catalog).structuredContent)
      .toEqual({ total: 61, entries: (all.entries as unknown[]).slice(0, 8) });
    expect(callMcpInspirationTool({ ...args, limit: 0 }, catalog).structuredContent).toEqual(all);
    expect(callMcpInspirationTool({ source: "general", query: "ink", limit: "all" }, catalog).structuredContent)
      .toEqual({ total: 0, entries: [] });
    for (const limit of [-1, 1, 2, 4, 0.5, "0", "8", null]) {
      expect(() => callMcpInspirationTool({ ...args, limit }, catalog)).toThrow();
    }
  });

  it("uses boolean syntax only when advanced search is enabled", () => {
    const args = { source: "character", query: "(BLACK_HAIR | blue_hair) + -glasses" };
    expect(callMcpInspirationTool(args, catalog).structuredContent?.total).toBe(0);
    expect(callMcpInspirationTool({ ...args, advancedSearch: true }, catalog).structuredContent?.total).toBe(61);
    expect(() => callMcpInspirationTool({ source: "character", query: "blue_hair long_hair", advancedSearch: true }, catalog))
      .toThrow(SyntaxError);
  });

  it("rejects invalid or unbounded input", () => {
    for (const args of [{}, { source: "all", query: "a" }, { source: "artist", query: " " },
      { source: "artist", query: "a", page: -1 }, { source: "artist", query: "a", page: 0.5 },
      { source: "artist", query: "a".repeat(2001) }, { source: "artist", query: "a", extra: true },
      { source: "artist", query: "a", advancedSearch: "true" }, { source: "artist", query: "a", ignoreLooksAndOutfit: 0 }]) {
      expect(() => callMcpInspirationTool(args, catalog)).toThrow();
    }
  });
});
