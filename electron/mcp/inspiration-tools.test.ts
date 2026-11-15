import { describe, expect, it } from "vitest";
import { InspirationCatalog } from "../ipc/inspiration-catalog";
import { callMcpInspirationTool } from "./inspiration-tools";

const catalog = new InspirationCatalog({
  artist: [{ tag: "artist_a", fields: { tag: "artist_a", aliases: "ink", notes: "blue_hair" } }],
  general: [],
  character: Array.from({ length: 61 }, (_, index) => ({ tag: `hero_${index}`, fields: {
    tag: `hero_${index}`, looks: "blue_hair long_hair", zh: "角色", count: "99999", series: "sample_series",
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

  it("returns the first three original records and all matches when fewer than three", () => {
    const data = callMcpInspirationTool({ source: "character", query: "blue_hair long_hair" }, catalog).structuredContent!;
    expect(data).toMatchObject({ total: 61, entries: [0, 1, 2].map(index => ({ tag: `hero_${index}`, fields: { count: "99999", looks: "blue_hair long_hair" } })) });
    expect(callMcpInspirationTool({ source: "artist", query: "ink" }, catalog).structuredContent)
      .toMatchObject({ total: 1, entries: [{ tag: "artist_a" }] });
    expect(callMcpInspirationTool({ source: "general", query: "ink" }, catalog).structuredContent)
      .toEqual({ total: 0, entries: [] });
  });

  it("supports explicit three-result and unlimited modes beyond the UI page size", () => {
    const args = { source: "character", query: "blue_hair long_hair" };
    const all = callMcpInspirationTool({ ...args, limit: 0 }, catalog).structuredContent!;
    expect(all.total).toBe(61);
    expect(all.entries).toHaveLength(61);
    expect((all.entries as { tag: string }[])[60].tag).toBe("hero_60");
    expect(callMcpInspirationTool({ ...args, limit: 3 }, catalog).structuredContent)
      .toEqual(callMcpInspirationTool(args, catalog).structuredContent);
    expect(callMcpInspirationTool({ source: "general", query: "ink", limit: 0 }, catalog).structuredContent)
      .toEqual({ total: 0, entries: [] });
    for (const limit of [-1, 1, 2, 4, 0.5, "0", null]) {
      expect(() => callMcpInspirationTool({ ...args, limit }, catalog)).toThrow();
    }
  });

  it("rejects invalid or unbounded input", () => {
    for (const args of [{}, { source: "all", query: "a" }, { source: "artist", query: " " },
      { source: "artist", query: "a", page: -1 }, { source: "artist", query: "a", page: 0.5 },
      { source: "artist", query: "a".repeat(2001) }, { source: "artist", query: "a", extra: true }]) {
      expect(() => callMcpInspirationTool(args, catalog)).toThrow();
    }
  });
});
