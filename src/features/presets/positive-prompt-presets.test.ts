import { describe, expect, it } from "vitest";
import {
  defaultPositivePromptPresetName,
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
