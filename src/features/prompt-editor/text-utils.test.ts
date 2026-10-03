import { describe, it, expect } from "vitest";
import { completePromptTag, insertPromptTag, fmtCount, wordAtCursor } from "./text-utils";

describe("fmtCount", () => {
  it("formats millions", () => expect(fmtCount(1_900_000)).toBe("1.9M"));
  it("formats thousands", () => expect(fmtCount(12_000)).toBe("12k"));
  it("leaves small numbers", () => expect(fmtCount(420)).toBe("420"));
});

describe("wordAtCursor", () => {
  it("returns the latin word left of the cursor", () => {
    const r = wordAtCursor("1girl, blue", 11);
    expect(r.word).toBe("blue");
    expect(r.start).toBe(7);
  });

  it("captures CJK runs so Chinese triggers autocomplete", () => {
    const r = wordAtCursor("1girl, 蓝眼", 9);
    expect(r.word).toBe("蓝眼");
  });

  it("stops at commas and spaces", () => {
    expect(wordAtCursor("a, b", 4).word).toBe("b");
  });

  it("returns empty at a boundary", () => {
    expect(wordAtCursor("a, ", 3).word).toBe("");
  });
});

describe("completePromptTag", () => {
  it.each(["\n\n", "\r\n\r\n", "\n\n  "])("preserves following blank lines %j", (breaks) => {
    expect(completePromptTag(`class${breaks}chalkboard`, 5, "classroom").value)
      .toBe(`classroom, ${breaks}chalkboard`);
    expect(completePromptTag(`class,${breaks}chalkboard`, 5, "classroom").value)
      .toBe(`classroom, ${breaks}chalkboard`);
  });
  it("preserves earlier paragraphs and replaces only the token at the caret", () => {
    const prefix = "1girl,\n\n";
    const result = completePromptTag(prefix + "classroom, chalkboard", prefix.length + 5, "classroom");
    expect(result).toEqual({ value: prefix + "classroom, chalkboard", cursor: prefix.length + 11 });
  });
  it("replaces the remaining Chinese token and avoids duplicate same-line commas", () => {
    expect(completePromptTag("蓝眼睛, long hair", 1, "blue eyes").value).toBe("blue eyes, long hair");
  });
});

describe("insertPromptTag", () => {
  it("inserts at the caret while preserving subsequent paragraphs", () => {
    expect(insertPromptTag("glasses,\n\nclassroom", "1girl", { start: 8, end: 8 }).value)
      .toBe("glasses,1girl, \n\nclassroom");
  });
  it("replaces a selected range", () => {
    expect(insertPromptTag("old, background", "new", { start: 0, end: 5 }).value).toBe("new, background");
  });
  it("appends only when there is no selection, preserving trailing blank lines", () => {
    expect(insertPromptTag("classroom\n\n", "1girl").value).toBe("classroom\n\n1girl, ");
    expect(insertPromptTag("classroom", "1girl").value).toBe("classroom, 1girl, ");
  });
  it("honors a caret at the very beginning", () => {
    expect(insertPromptTag("classroom", "1girl", { start: 0, end: 0 }).value).toBe("1girl, classroom");
  });
});
