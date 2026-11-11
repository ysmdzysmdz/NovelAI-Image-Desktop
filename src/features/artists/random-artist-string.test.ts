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
      [{ group: "Default", rule }], "", "start").prompt).toBe("0.87::artist:laoan::");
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
  it("samples without replacement, reports shortages, and adds fixed text once", () => {
    const rule = { ...defaultGroupRule(), enabled: true, countMin: 3, countMax: 3, weightMin: 0.5, weightMax: 0.5 };
    const result = rollArtistString([preset("a"), preset("b")], [{ group: "Default", rule }], ", fixed,", "start", () => 0);
    expect(result.count).toBe(2);
    expect(result.shortages).toEqual(["Default"]);
    expect(result.prompt).toBe("fixed, 0.5::artist:a::, 0.5::artist:b::");
  });
  it("supports disabled groups, zero counts and fixed-only output without stray commas", () => {
    expect(rollArtistString([preset("a")], [{ group: "Default", rule: defaultGroupRule() }], "fixed", "end").prompt).toBe("fixed");
    const rule = { ...defaultGroupRule(), enabled: true, countMin: 0, countMax: 0 };
    expect(rollArtistString([preset("a")], [{ group: "Default", rule }], "", "start").prompt).toBe("");
  });
  it("rejects invalid count and weight ranges", () => {
    for (const patch of [{ countMin: -1 }, { countMax: 0 }, { countMin: 0.5 }, { weightMin: NaN }, { weightMax: 0 }]) {
      expect(() => rollArtistString([], [{ group: "Default", rule: { ...defaultGroupRule(), enabled: true, ...patch } }], "", "start")).toThrow();
    }
  });
});
