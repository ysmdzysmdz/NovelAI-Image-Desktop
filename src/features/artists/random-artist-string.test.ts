import { describe, expect, it } from "vitest";
import type { StylePromptPreset } from "../../shared/types";
import { cleanArtistPrompt, defaultGroupRule, matchingArtistPresets, rollArtistString } from "./random-artist-string";

const preset = (id: string, patch: Partial<StylePromptPreset> = {}): StylePromptPreset => ({
  id, name: id, prompt: `artist:${id}`, group: "Default", createdAt: "", ratingVersion: 2,
  rating: 2, aestheticRating: 2, sunRating: 2, ...patch,
});
describe("random artist strings", () => {
  it("removes standalone year tags before wrapping and preserves existing weights", () => {
    expect(cleanArtistPrompt("0.87::artist:laoan, year 2025, year 2026::")).toBe("0.87::artist:laoan::");
    expect(cleanArtistPrompt("year 2024，artist:laoan\nYEAR 2025, year 2026")).toBe("artist:laoan");
    expect(cleanArtistPrompt("year 2025, year 2026")).toBe("");
    expect(cleanArtistPrompt("artist:year 2025, year 20250, new year 2025")).toBe("artist:year 2025, year 20250, new year 2025");
    const rule = { ...defaultGroupRule(), enabled: true, weightMin: 0.87, weightMax: 0.87 };
    expect(rollArtistString([preset("laoan", { prompt: "artist:laoan, year 2025, year 2026" })],
      [{ group: "Default", rule }]).prompt).toBe("0.87::artist:laoan::");
  });
  it("removes indented comment lines and normalizes all line endings and edge separators", () => {
    expect(cleanArtistPrompt(", ;\r\n // note\r\na\rb\n// other\u2028c\u2029，")).toBe("a, b, c");
    expect(cleanArtistPrompt(" // comment only")).toBe("");
    expect(cleanArtistPrompt(", 1.2::artist:a::, ")).toBe("1.2::artist:a::");
    expect(cleanArtistPrompt("{artist:a}, artist:b_(series) ")).toBe("{artist:a}, artist:b_(series)");
  });
  it("combines ratings and include/exclude rules and omits empty prompts", () => {
    const rule = defaultGroupRule();
    rule.ratings.rating = { comparison: "≥", value: 2 };
    rule.ratings.aestheticRating = { comparison: "≤", value: 1 };
    rule.ratings.sunRating = { comparison: "=", value: 3 };
    rule.keywords = [{ mode: "include", text: "ARTIST" }, { mode: "exclude", text: "bad" }];
    const good = preset("good", { rating: 2, aestheticRating: 1, sunRating: 3 });
    expect(matchingArtistPresets([good, { ...good, id: "old", rating: 4, ratingVersion: undefined },
      { ...good, name: "bad" }, { ...good, group: "other" }, { ...good, prompt: "// artist" }, { ...good, sunRating: 0 }], "Default", rule).map(p => p.id)).toEqual(["good", "old"]);
  });
  it("samples without replacement, reports shortages, and adds keywords once", () => {
    const rule = { ...defaultGroupRule(), enabled: true, countMin: 3, countMax: 3, weightMin: 0.5, weightMax: 0.5 };
    const result = rollArtistString([preset("a"), preset("b")], [{ group: "Default", rule }], [{ text: "intro", position: "start", weightMin: 1, weightMax: 1 }], () => 0);
    expect(result.count).toBe(2);
    expect(result.shortages).toEqual(["Default"]);
    expect(result.prompt).toBe("intro, 0.5::artist:a::, 0.5::artist:b::");
  });
  it("supports disabled groups, zero counts and keyword-only output without stray commas", () => {
    expect(rollArtistString([preset("a")], [{ group: "Default", rule: defaultGroupRule() }], [{ text: "solo", position: "end", weightMin: 1, weightMax: 1 }]).prompt).toBe("solo");
    const rule = { ...defaultGroupRule(), enabled: true, countMin: 0, countMax: 0 };
    expect(rollArtistString([preset("a")], [{ group: "Default", rule }]).prompt).toBe("");
  });
  it("replaces duplicate input and sampled tags while keeping adjacent weighted tags intact", () => {
    const rule = { ...defaultGroupRule(), enabled: true, countMax: 1, weightMin: 1, weightMax: 1 };
    const keyword = { text: "artist:a，ARTIST: A, soft light", position: "end" as const, weightMin: 0.2, weightMax: 1.2 };
    const result = rollArtistString([preset("a", { prompt: "0.8::artist:a, artist:ab::, {soft_light}" })],
      [{ group: "Default", rule }], [keyword], () => 0.5);
    expect(result.prompt).toBe("0.8::artist:ab::, 0.7::artist:a::, 0.7::soft light::");
  });
  it("keeps row order on both sides, draws independently and uses the first duplicate", () => {
    const row = { text: "artist:a", position: "end" as const, weightMin: 0.2, weightMax: 1.2 };
    const rule = { ...defaultGroupRule(), enabled: true, countMax: 1, weightMin: 1, weightMax: 1 };
    const result = rollArtistString([preset("b")], [{ group: "Default", rule }], [
      row, { ...row, text: "first, ARTIST:A", position: "start", weightMin: 0.6 },
      { ...row, text: "second", position: "start", weightMax: 0.6 }, { ...row, text: "last" },
    ], () => 0.5);
    expect(result.prompt).toBe("0.9::first::, 0.4::second::, artist:b, 0.7::artist:a::, 0.7::last::");
  });
  it("ignores empty input and identifies invalid rows", () => {
    const keyword = { text: "artist:a", position: "start" as const, weightMin: 0.2, weightMax: 0 };
    expect(() => rollArtistString([], [], [{ ...keyword, text: " " }, keyword])).toThrow("关键词 2");
    expect(rollArtistString([], [], [{ ...keyword, text: " " }]).prompt).toBe("");
  });
  it("rejects invalid count and weight ranges", () => {
    for (const patch of [{ countMin: -1 }, { countMax: 0 }, { countMin: 0.5 }, { weightMin: NaN }, { weightMax: 0 }]) {
      expect(() => rollArtistString([], [{ group: "Default", rule: { ...defaultGroupRule(), enabled: true, ...patch } }])).toThrow();
    }
  });
});
