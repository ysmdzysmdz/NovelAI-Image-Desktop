import { describe, expect, it } from "vitest";
import {
  splitPromptTags,
  parseWeightedTag,
  serializeWeightedTag,
  formatMultiplier,
  setTagWeightInPrompt,
  groupPromptTagsByLine,
} from "./prompt-weight";

describe("groupPromptTagsByLine", () => {
  it("keeps line order and color indices across blank lines and CRLF", () => {
    const prompt = "  solo, smile\r\n\r\n [blue eyes], solo\nflowers";
    const lines = groupPromptTagsByLine(prompt);
    expect(lines.map(line => line.lineNumber)).toEqual([1, 3, 4]);
    expect(lines.map(line => line.tags.map(tag => tag.core))).toEqual([
      ["solo", "smile"], ["blue eyes", "solo"], ["flowers"],
    ]);
    const line = lines[1];
    const updated = setTagWeightInPrompt(line.text, 1, 1.05);
    expect(prompt.slice(0, line.from) + updated + prompt.slice(line.from + line.text.length))
      .toBe("  solo, smile\r\n\r\n [blue eyes], 1.05::solo::\nflowers");
  });
  it("does not create cards for blank or comma-only lines", () => {
    expect(groupPromptTagsByLine("\n , ,\n\t")).toEqual([]);
  });
});

describe("splitPromptTags", () => {
  it("splits on commas and trims, dropping empties", () => {
    expect(splitPromptTags("1girl, , blue eyes,  ")).toEqual(["1girl", "blue eyes"]);
  });
});

describe("numeric weights", () => {
  it("reads default, explicit, zero and negative weights", () => {
    expect(parseWeightedTag("solo")).toMatchObject({ core: "solo", weight: 1 });
    expect(parseWeightedTag("1.1::artist:foo::")).toMatchObject({ core: "artist:foo", weight: 1.1 });
    expect(parseWeightedTag("0::solo::").weight).toBe(0);
    expect(parseWeightedTag("-2::solo::").weight).toBe(-2);
  });
  it("reads legacy braces", () => {
    expect(parseWeightedTag("{{solo}}").weight).toBeCloseTo(1.1025);
    expect(parseWeightedTag("[solo]").weight).toBeCloseTo(1 / 1.05);
  });
  it("increments and decrements by 0.05 without nesting wrappers or float tails", () => {
    let prompt = "solo";
    for (let i = 0; i < 2; i++) {
      prompt = setTagWeightInPrompt(prompt, 0, parseWeightedTag(prompt).weight + 0.05);
    }
    expect(prompt).toBe("1.1::solo::");
    expect(setTagWeightInPrompt(prompt, 0, parseWeightedTag(prompt).weight - 0.05)).toBe("1.05::solo::");
    expect(serializeWeightedTag("solo", 1)).toBe("solo");
    expect(setTagWeightInPrompt("1.05::solo::", 0, 1.05 - 0.05)).toBe("solo");
    expect(setTagWeightInPrompt("0.95::solo::", 0, 0.95 + 0.05)).toBe("solo");
    expect(setTagWeightInPrompt(" 1.00::solo::, other", 0, 1)).toBe(" solo, other");
    expect(formatMultiplier(1.1)).toBe("×1.10");
  });
  it("preserves whitespace and edits only the selected repeated tag", () => {
    expect(setTagWeightInPrompt("solo,\r\n\r\n  1.1::solo::,, ", 1, 1.15))
      .toBe("solo,\r\n\r\n  1.15::solo::,, ");
    expect(setTagWeightInPrompt("{solo}, other", 0, 1.1)).toBe("1.1::solo::, other");
  });
  it("ignores invalid indices and non-finite weights", () => {
    expect(setTagWeightInPrompt("solo", 4, 1.05)).toBe("solo");
    expect(setTagWeightInPrompt("solo", 0, Infinity)).toBe("solo");
  });
});
