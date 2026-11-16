import { describe, expect, it } from "vitest";
import { stripPromptComments } from "./prompt-comments";
import { expandWildcards } from "./wildcards";

describe("prompt line comments", () => {
  it("strips inline comments and removes comment-only lines", () => {
    expect(stripPromptComments("// heading\r\n1girl, // note\nblue eyes//end"))
      .toBe("1girl, \nblue eyes");
    expect(stripPromptComments("a//x\rb//y\u2028c//z\u2029d")).toBe("a\rb\u2028c\u2029d");
  });
  it("leaves a single line separator across a run of comment-only lines", () => {
    expect(stripPromptComments("xxx\n// note\nyyy")).toBe("xxx\nyyy");
    expect(stripPromptComments("xxx\r\n  // one\r\n\t// two\r\nyyy\r\n// end")).toBe("xxx\r\nyyy");
    expect(stripPromptComments("xxx\n\n// note\nyyy")).toBe("xxx\n\nyyy");
  });
  it("preserves weights and single slashes", () => {
    expect(stripPromptComments("1.2::blue eyes::, {solo}, [rain], day/night"))
      .toBe("1.2::blue eyes::, {solo}, [rain], day/night");
  });
  it("removes comments before wildcard parsing", () => {
    expect(expandWildcards("// {broken|\n{red|blue} hair", () => 0)).toBe("red hair");
    expect(stripPromptComments("// only a comment")).toBe("");
  });
});
