import { describe, expect, it } from "vitest";
import { movePreset } from "./preset-order";

describe("preset order", () => {
  const presets = ["a", "hidden", "b", "c"].map(id => ({ id, prompt: id }));
  const ids = (items: typeof presets) => items.map(item => item.id);

  it("inserts before or after a target in either direction without changing content", () => {
    expect(ids(movePreset(presets, "a", "c", "after"))).toEqual(["hidden", "b", "c", "a"]);
    expect(ids(movePreset(presets, "a", "c", "before"))).toEqual(["hidden", "b", "a", "c"]);
    expect(ids(movePreset(presets, "c", "a", "before"))).toEqual(["c", "a", "hidden", "b"]);
    expect(ids(movePreset(presets, "c", "a", "after"))).toEqual(["a", "c", "hidden", "b"]);
    expect(movePreset(presets, "a", "c", "after")[3]).toBe(presets[0]);
    expect(ids(presets)).toEqual(["a", "hidden", "b", "c"]);
  });

  it("preserves filtered-out items and treats missing or unchanged targets as no-ops", () => {
    expect(ids(movePreset(presets, "c", "b", "before"))).toEqual(["a", "hidden", "c", "b"]);
    expect(movePreset(presets, "a", "a", "after")).toBe(presets);
    expect(movePreset(presets, "missing", "a", "before")).toBe(presets);
    expect(movePreset(presets, "a", "missing", "after")).toBe(presets);
    expect(movePreset(presets, "b", "c", "before")).toBe(presets);
    expect(movePreset([], "a", "b", "before")).toEqual([]);
  });
});
