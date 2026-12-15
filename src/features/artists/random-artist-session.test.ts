import { describe, expect, it } from "vitest";
import type { AppSettings } from "../../shared/types";
import { defaultArtistGroupRule, defaultArtistKeywords, rollCurrentArtistString } from "./random-artist-session";
import { defaultGroupRule, validArtistGroupDefaults } from "./random-artist-string";

describe("saved artist group defaults", () => {
  it("reads legacy single keywords and rolls saved rows without the retired fixed prompt", () => {
    const row = { text: "artist:a", position: "end" as const, weightMin: 1, weightMax: 1 };
    const settings = { randomArtistKeywordDefault: row, randomArtistFixedDefault: { fixed: "old", position: "start" } } as unknown as AppSettings;
    expect(defaultArtistKeywords(settings)).toEqual([row]);
    settings.randomArtistKeywordDefault = [row, { ...row, text: "artist:b", position: "start" }];
    expect(rollCurrentArtistString(settings).prompt).toBe("artist:b, artist:a");
  });
  it("prioritizes saved conditions and keeps default selection independent", () => {
    const saved = { ...defaultGroupRule(), countMin: 4, countMax: 5, weightMin: 0.6,
      keywords: [{ mode: "exclude" as const, text: "sketch" }] };
    const settings = { randomArtistGroupDefaults: { A: saved }, randomArtistDefaultGroups: ["A", "B"] } as unknown as AppSettings;
    const restored = defaultArtistGroupRule(settings, "A");
    expect(restored).toEqual({ ...saved, enabled: true });
    restored.keywords[0].text = "edited";
    expect(saved.keywords[0].text).toBe("sketch");
    expect(defaultArtistGroupRule(settings, "B")).toEqual({ ...defaultGroupRule(), enabled: true });
    settings.randomArtistDefaultGroups = [];
    expect(defaultArtistGroupRule(settings, "A").enabled).toBe(false);
  });
  it("rejects incomplete and invalid conditions, falling back to built-in defaults", () => {
    for (const invalid of [{}, { ...defaultGroupRule(), countMin: NaN }, { ...defaultGroupRule(), countMin: 4 }, { ...defaultGroupRule(), weightMin: 2 }]) {
      expect(validArtistGroupDefaults(invalid)).toBe(false);
      expect(defaultArtistGroupRule({ randomArtistGroupDefaults: { A: invalid } } as unknown as AppSettings, "A")).toEqual(defaultGroupRule());
    }
  });
});
