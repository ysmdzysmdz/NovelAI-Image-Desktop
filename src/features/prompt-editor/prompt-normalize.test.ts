import { mapCharacterPrompts, normalizeGenerationTags } from "./prompt-normalize";
import { describe, it, expect } from "vitest";
import { normalizePrompt, DEFAULT_NORMALIZE_OPTIONS, NormalizeOptions } from "./prompt-normalize";

const opts = (over: Partial<NormalizeOptions> = {}): NormalizeOptions => ({
  ...DEFAULT_NORMALIZE_OPTIONS,
  ...over,
});

describe("normalizePrompt", () => {
  it("lowercases, converts underscores and trims tags", () => {
    expect(normalizePrompt("1Girl, Blue_Eyes ,  Long_Hair", opts())).toBe(
      "1girl, blue eyes, long hair",
    );
  });

  it("converts full-width punctuation and newlines to a comma list", () => {
    expect(normalizePrompt("1girl，solo\nblue eyes", opts({ newlineToComma: true }))).toBe("1girl, solo, blue eyes");
  });

  it("strips decorative brackets but keeps NovelAI weight braces", () => {
    expect(normalizePrompt("{blue eyes}, 【cute】, [old]", opts())).toBe(
      "{blue eyes}, cute, [old]",
    );
  });

  it("removes quality / artist boosters", () => {
    expect(
      normalizePrompt(
        "masterpiece, best quality, 1girl, artist:foo",
        opts({ stripQualityPrefix: true }),
      ),
    ).toBe("1girl");
  });

  it("removes non-ASCII (leftover Chinese) characters", () => {
    expect(
      normalizePrompt(
        "1girl, 蓝眼睛blue eyes, 城市",
        opts({ stripNonAscii: true }),
      ),
    ).toBe("1girl, blue eyes");
  });

  it("dedupes case-insensitively, keeping the first", () => {
    expect(
      normalizePrompt(
        "1girl, Solo, solo, 1GIRL",
        opts({ dedupe: true }),
      ),
    ).toBe("1girl, solo");
  });

  it("preserves wildcard groups verbatim", () => {
    expect(
      normalizePrompt("1girl, {red|blue|GREEN} Hair, [a|b]", opts()),
    ).toBe("1girl, {red|blue|GREEN} hair, [a|b]");
  });

  it("respects disabled options", () => {
    expect(
      normalizePrompt("1Girl, Blue_Eyes", opts({ lowercase: false, underscoreToSpace: false })),
    ).toBe("1Girl, Blue_Eyes");
  });

  it("returns empty string for blank input", () => {
    expect(normalizePrompt("   \n  ", opts())).toBe("");
  });
});

 it("retains line breaks and comma boundaries by default", () => {
   expect(DEFAULT_NORMALIZE_OPTIONS.newlineToComma).toBe(false);
   expect(normalizePrompt("From_Side,\nIndoors, Multiple_Girls,\n\nSolo", opts()))
     .toBe("from side,\nindoors, multiple girls,\n\nsolo");
 });
 it("retains CRLF even with ASCII filtering and global deduplication", () => {
   expect(normalizePrompt("Blue_Eyes, 蓝色\r\nblue eyes, Solo\r\n城市", opts({stripNonAscii: true, dedupe: true})))
     .toBe("blue eyes\r\nsolo\r\n");
 });
 it("preserves multiline wildcards and separates tags on adjacent lines", () => {
   expect(normalizePrompt("{RED|\nBLUE}\nLong_Hair", opts())).toBe("{RED|\nBLUE}\nlong hair");
   expect(normalizePrompt("solo\nblue eyes", opts())).toBe("solo\nblue eyes");
 });


describe("generation tag normalization", () => {
  it("keeps lines, drops empty and duplicate tags, and preserves periods and spelling", () => {
    const input = "  Solo , ,   blue eyes ,\r\n\r\n   SOLO, blue EYES, Tag. ,\n ,\n ,tag., .";
    expect(normalizeGenerationTags(input)).toBe("Solo, blue eyes\nTag.\n.");
  });

  it("keeps comments in the editor and excludes their contents from tag comparison", () => {
    const input = "solo,  // note, blue, blue\nSOLO, blue,  // blue\n // keep me";
    expect(normalizeGenerationTags(input)).toBe("solo // note, blue, blue\nblue // blue\n// keep me");
  });

  it("separates digits from closing weight markers across tags and lines", () => {
    const input = "1.2::line, more\ntag2::-3::tag4::, 5::plain::, 2::unfinished";
    const expected = "1.2::line, more\ntag2 ::-3::tag4 ::, 5::plain::, 2::unfinished";
    expect(normalizeGenerationTags(input)).toBe(expected);
    expect(normalizeGenerationTags(expected)).toBe(expected);
  });

  it("normalizes each character field independently and preserves coordinates", () => {
    const captions = [
      { prompt: "Blue, blue", negativePrompt: "blue, BLUE", useCoords: true, x: 0.2, y: 0.7 },
      { prompt: "Blue", useCoords: false, x: 0.5, y: 0.5 },
    ];
    expect(mapCharacterPrompts(captions, normalizeGenerationTags)).toEqual([
      { ...captions[0], prompt: "Blue", negativePrompt: "blue" },
      captions[1],
    ]);
  });
});
