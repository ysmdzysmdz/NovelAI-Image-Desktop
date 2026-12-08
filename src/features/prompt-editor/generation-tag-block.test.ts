import { expect, it } from "vitest";
import { DEFAULT_GENERATION_TAG_BLOCK, findBlockedGenerationTags, findMissingCharacterPairs, normalizeGenerationTagBlock } from "./generation-tag-block";

it.each([
  ["source#hug", "target#hug", "target#hug"],
  ["source#hug", "source#hug", "target#hug"],
  ["mutual#hug", "mutual#hug"],
])("allows multi-character interactions (%s, %s)", (...prompts) => {
  expect(findMissingCharacterPairs(prompts.map((prompt, index) => ({ prompt, index })))).toEqual([]);
});

it.each(["text:", "TEXT:", "TeXt:"])("ignores the rest of each prompt after %s", (marker) => {
  const prompts = [`pose, ${marker} hello, wall\nlight`, "context: detail, uniform"];
  expect(findBlockedGenerationTags("pose,wall,light,uniform", prompts)).toEqual(["pose", "uniform"]);
});

it("loads the built-in rule for new and previously unconfigured installations", () => {
  const defaults = normalizeGenerationTagBlock(undefined);
  expect(defaults.enabled).toBe(true);
  expect(new Set(defaults.tags.split(",")).size).toBe(135);
  expect(findBlockedGenerationTags(defaults.tags, ["ink (medium), eyebrows, hand on another's mouth"]))
    .toEqual(["ink\\_(medium)", "eyebrows", "hand_on_another's_mouth"]);
  expect(normalizeGenerationTagBlock({ enabled: false, tags: "", reason: "", checkCharacterPairs: false }))
    .toEqual({ ...defaults, checkCharacterPairs: false });
});

it("preserves customized legacy rules and subsequent edits including clearing the defaults", () => {
  const custom = { enabled: false, tags: "custom", reason: "custom reason" };
  expect(normalizeGenerationTagBlock(custom)).toMatchObject(custom);
  const cleared = { ...DEFAULT_GENERATION_TAG_BLOCK, enabled: false, tags: "", reason: "" };
  expect(normalizeGenerationTagBlock(normalizeGenerationTagBlock(cleared))).toEqual(cleared);
});
