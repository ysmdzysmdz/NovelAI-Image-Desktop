import { describe, expect, it } from "vitest";
import type { AppSettings } from "../../shared/types";
import { defaultArtistGroupRule, currentArtistFixedPrompt, defaultArtistFixedPrompt, useRandomArtistSession } from "./random-artist-session";
import { defaultGroupRule, validArtistGroupDefaults } from "./random-artist-string";

describe("saved artist group defaults", () => {
  it("restores saved fixed text and position, allowing an explicitly empty session override", () => {
    const settings = { randomArtistFixedDefault: { fixed: "artist:a", position: "end" } } as AppSettings;
    const initial = useRandomArtistSession.getInitialState();
    expect(currentArtistFixedPrompt(settings, initial)).toEqual({ fixed: "artist:a", position: "end" });
    expect(currentArtistFixedPrompt(settings, { ...initial, fixed: "", position: "start" })).toEqual({ fixed: "", position: "start" });
    expect(defaultArtistFixedPrompt(settings)).toEqual({ fixed: "artist:a", position: "end" });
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
