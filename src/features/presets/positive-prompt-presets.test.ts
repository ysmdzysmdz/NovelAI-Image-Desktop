import { describe, expect, it } from "vitest";
import {
  defaultPositivePromptPresetName,
  normalizePositivePromptPresetCharCaptions,
  positivePromptPresetStorageId,
  samePositivePromptPreset,
  stripStylePresetCommentLines,
  uniquePositivePromptPresetName,
} from "./positive-prompt-presets";

describe("positive prompt presets", () => {
  it("omits complete // lines when applying a style preset", () => {
    expect(stripStylePresetCommentLines("// note\n// another note\nartist:a\n// disabled tags\nsoft lighting\n// final note"))
      .toBe("artist:a\nsoft lighting\n");
  });

  it("preserves retained lines, inline slashes, weights, spacing and line endings", () => {
    const prompt = "  1.2::artist:a::, day/night, https://example.com // inline\r\n\r\nsoft lighting\rblue eyes\u2028solo\u2029";
    expect(stripStylePresetCommentLines(prompt)).toBe(prompt);
    expect(stripStylePresetCommentLines("// note\r\nartist:a\r\n// disabled\r\nsoft lighting"))
      .toBe("artist:a\r\nsoft lighting");
    expect(stripStylePresetCommentLines("// note\rartist:a\u2028// disabled\u2029soft lighting"))
      .toBe("artist:a\u2028soft lighting");
  });

  it("applies an empty style when all lines are comments", () => {
    expect(stripStylePresetCommentLines("// note\r\n// another note")).toBe("");
    expect(stripStylePresetCommentLines("")).toBe("");
  });

  it("derives a compact default name without changing Danbooru punctuation", () => {
    expect(defaultPositivePromptPresetName("  1girl, cinematic lighting, masterpiece  "))
      .toBe("1girl, cinematic lighting");
    expect(defaultPositivePromptPresetName("", 3)).toBe("正面提示词 3");
  });

  it("increments same-name presets while ignoring the edited item", () => {
    const presets = [
      { id: "a", name: "夜景" },
      { id: "b", name: "夜景 (1)" },
    ];
    expect(uniquePositivePromptPresetName(presets, "夜景")).toEqual({
      value: "夜景 (2)",
      renamed: true,
    });
    expect(uniquePositivePromptPresetName(presets, "夜景", "a")).toEqual({
      value: "夜景",
      renamed: false,
    });
  });

  it("uses exact name and prompt content for duplicate detection", () => {
    expect(samePositivePromptPreset(
      { name: "Preset", prompt: "1girl, blue hair" },
      { name: "Preset", prompt: "1girl, blue hair" },
    )).toBe(true);
    expect(samePositivePromptPreset(
      { name: "Preset", prompt: "1girl" },
      { name: "Preset", prompt: "1boy" },
    )).toBe(false);
    expect(positivePromptPresetStorageId("abc")).toBe("positive-prompt-abc");
  });
});

it("distinguishes negative prompts and treats legacy missing negatives as empty", () => {
  const base = {name: "Pair", prompt: " blue coat "};
  expect(samePositivePromptPreset(base, {...base, negativePrompt: ""})).toBe(true);
  expect(samePositivePromptPreset(base, {...base, negativePrompt: "red coat"})).toBe(false);
  expect(samePositivePromptPreset({...base, negativePrompt: " red "}, {...base, negativePrompt: "red"})).toBe(false);
});

it("keeps different styles distinct and treats legacy missing styles as empty", () => {
  const base = { name: "Scene", prompt: "blue coat", negativePrompt: "blur" };
  expect(samePositivePromptPreset(base, { ...base, stylePrompt: "" })).toBe(true);
  expect(samePositivePromptPreset({ ...base, stylePrompt: "artist:a" }, { ...base, stylePrompt: "artist:b" })).toBe(false);
  expect(samePositivePromptPreset({ ...base, stylePrompt: " artist:a " }, { ...base, stylePrompt: "artist:a" })).toBe(false);
});

describe("character data in prompt presets", () => {
  const alice = { prompt: " blue coat, smile ", negativePrompt: "red coat\n", useCoords: true, x: 0, y: 1 };
  const bob = { prompt: "", negativePrompt: " hat ", useCoords: false, x: 0.5, y: 0.5 };
  const base = { name: "Pair", prompt: "2girls", charCaptions: [alice, bob] };

  it("stores portable character data with exact text, order and boundary coordinates", () => {
    expect(normalizePositivePromptPresetCharCaptions([{ ...alice, id: "runtime-id" }, bob])).toEqual([alice, bob]);
  });

  it("repairs malformed entries and coordinates without discarding negative-only characters", () => {
    expect(normalizePositivePromptPresetCharCaptions([null, [], "bad", { ...bob, prompt: 7, x: -1, y: NaN }]))
      .toEqual([{ ...bob, prompt: "", x: 0, y: 0.5 }]);
    expect(normalizePositivePromptPresetCharCaptions(undefined)).toEqual([]);
    expect(normalizePositivePromptPresetCharCaptions(Array(40).fill(alice))).toHaveLength(32);
  });

  it("detects changes in character text, order, placement and count", () => {
    expect(samePositivePromptPreset(base, { ...base, charCaptions: [bob, alice] })).toBe(false);
    expect(samePositivePromptPreset(base, { ...base, charCaptions: [{ ...alice, prompt: "blue coat, smile" }, bob] })).toBe(false);
    expect(samePositivePromptPreset(base, { ...base, charCaptions: [{ ...alice, negativePrompt: "hat" }, bob] })).toBe(false);
    expect(samePositivePromptPreset(base, { ...base, charCaptions: [{ ...alice, x: 0.25 }, bob] })).toBe(false);
    expect(samePositivePromptPreset(base, { ...base, charCaptions: [{ ...alice, useCoords: false }, bob] })).toBe(false);
    expect(samePositivePromptPreset(base, { ...base, charCaptions: [alice] })).toBe(false);
  });

  it("ignores runtime IDs but distinguishes legacy preservation from explicit character clearing", () => {
    expect(samePositivePromptPreset(base, { ...base, charCaptions: normalizePositivePromptPresetCharCaptions([
      { ...alice, id: "another-id" }, bob,
    ]) })).toBe(true);
    const legacy = { name: "Scene", prompt: "landscape" };
    expect(samePositivePromptPreset(legacy, { ...legacy, charCaptions: [] })).toBe(false);
    expect(samePositivePromptPreset(legacy, { ...legacy })).toBe(true);
    expect(samePositivePromptPreset({ ...legacy, charCaptions: [] }, { ...legacy, charCaptions: [] })).toBe(true);
    expect(samePositivePromptPreset(legacy, base)).toBe(false);
  });
});
