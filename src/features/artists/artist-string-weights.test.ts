import { describe, expect, it } from "vitest";
import { countV5PromptTags, drawAllV5ArtistWeights, normalizeArtistStringSyntax } from "./artist-string-weights";

const MALFORMED_MIXED_PROMPT = String.raw`xiaoluo\_xl ，beijuu，yd\_(orange\_maru，2::ohisashiburi:: ，2::nonco :: ，no halo，::,yutokamizu,,1::mx2j:: ,doremi (doremi4704),impasto ，， ,{{extremely detailed CG}}, {{{best quality}}}, {{ultra-detailed}}, {{illustration}}`;

describe("artist-string normalization", () => {

  it("normalizes all valid tags without applying the migration multiplier", () => {
    const result = normalizeArtistStringSyntax(
      "(artist:foo:1.5), {artist:bar}, artist:baz, year 2025, {{illustration}}",
    );
    expect(result.output).toBe(
      "1.5::artist:foo ::, 1.05::artist:bar ::, 1::artist:baz ::, 1::year 2025 ::, 1.1::illustration ::",
    );
    expect(result.totalAdjusted).toBe(5);
    expect(result.artistTagCount).toBe(3);
  });

  it("carries brace emphasis across comma-separated tags", () => {
    const result = normalizeArtistStringSyntax("{{masterpiece, best quality}}, [no text]");
    expect(result.output).toBe(
      "1.1::masterpiece ::, 1.1::best quality ::, 0.95::no text ::",
    );
  });

  it("does not guess an unknown bare tag as an artist", () => {
    const result = normalizeArtistStringSyntax("unknown_creator, illustration");
    expect(result.output).toBe(
      "1::unknown_creator ::, 1::illustration ::",
    );
    expect(result.artistTagCount).toBe(0);
    expect(result.totalAdjusted).toBe(2);
  });
});

describe("drawAllV5ArtistWeights", () => {
  it("draws every tag independently across the complete selected range", () => {
    const values = [0, 0.5, 1, 0.25];
    let cursor = 0;
    const recipes = drawAllV5ArtistWeights(
      "artist:foo, {{best quality}}, impasto, no halo",
      1,
      0.2,
      1.2,
      () => values[cursor++] ?? 0,
    );
    expect(recipes).toHaveLength(1);
    expect(recipes[0].prompt).toBe(
      "0.2::artist:foo ::, 0.7::best quality ::, 1.2::impasto ::, 0.45::no halo ::",
    );
    expect(recipes[0].artists).toEqual([{ name: "foo", weight: 0.2 }]);
    expect(recipes[0].auxiliary.map((tag) => tag.kind)).toEqual([
      "quality",
      "style",
      "negative",
    ]);
    expect(recipes[0].artists.length + recipes[0].auxiliary.length).toBe(4);
  });

  it("draws prompts that contain no artist tag instead of rejecting them", () => {
    const recipes = drawAllV5ArtistWeights(
      "{{best quality}}, illustration, 1girl",
      2,
      0.2,
      1.2,
      () => 0,
    );
    expect(recipes).toHaveLength(2);
    expect(recipes[0].artists).toEqual([]);
    expect(recipes[0].auxiliary).toHaveLength(3);
    expect(recipes[0].prompt).toBe(
      "0.2::best quality ::, 0.2::illustration ::, 0.2::1girl ::",
    );
  });

  it("ignores legacy relative weight and uses only the selected final bounds", () => {
    const values = [0, 0.5, 1];
    let cursor = 0;
    const recipes = drawAllV5ArtistWeights(
      "2::artist:foo ::, 0.1::best quality ::, 10::impasto ::",
      1,
      0.2,
      1.2,
      () => values[cursor++] ?? 0,
    );
    expect(recipes[0].prompt).toBe(
      "0.2::artist:foo ::, 0.7::best quality ::, 1.2::impasto ::",
    );
  });

  it("creates the requested number of complete candidates", () => {
    let value = 0;
    const recipes = drawAllV5ArtistWeights(
      "artist:foo, best quality, 1girl",
      3,
      0.2,
      1.2,
      () => (value = (value + 0.17) % 1),
    );
    expect(recipes).toHaveLength(3);
    expect(new Set(recipes.map((recipe) => recipe.prompt)).size).toBe(3);
    for (const recipe of recipes) {
      expect(recipe.artists.length + recipe.auxiliary.length).toBe(3);
    }
  });

  it("reports the total number of retained tags", () => {
    expect(countV5PromptTags(MALFORMED_MIXED_PROMPT)).toBe(14);
    expect(countV5PromptTags("，，, ::, ;")).toBe(0);
  });
});
