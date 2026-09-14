import { describe, expect, it } from "vitest";
import { stripPromptComments } from "./prompt-comments";
import { expandWildcards } from "./wildcards";

describe("prompt line comments", () => {
  it("strips inline, full-line and final comments while preserving line endings", () => {
    expect(stripPromptComments("// heading\r\n1girl, // note\nblue eyes//end"))
      .toBe("\r\n1girl, \nblue eyes");
    expect(stripPromptComments("a//x\rb//y\u2028c//z\u2029d")).toBe("a\rb\u2028c\u2029d");
  });
  it("preserves weights and single slashes", () => {
    expect(stripPromptComments("1.2::blue eyes::, {solo}, [rain], day/night"))
      .toBe("1.2::blue eyes::, {solo}, [rain], day/night");
  });
  it("removes comments before wildcard parsing", () => {
    expect(expandWildcards("// {broken|\n{red|blue} hair", () => 0)).toBe("\nred hair");
    expect(stripPromptComments("// only a comment")).toBe("");
  });
});
