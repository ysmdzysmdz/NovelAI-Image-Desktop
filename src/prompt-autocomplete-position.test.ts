import { describe, expect, it } from "vitest";
import { promptAutocompletePosition } from "./prompt-autocomplete-position";

const rect = { left: 30, right: 530, top: 60, bottom: 500, width: 500 };
const viewport = { width: 1280, height: 800 };

describe("prompt autocomplete positioning", () => {
  it("stays outside the textarea on the right, including its last line", () => {
    for (const top of [80, 250, 475]) {
      const menu = promptAutocompletePosition(rect, { top, height: 24 }, viewport);
      expect(menu.left).toBeGreaterThan(rect.right);
      expect(menu.top).toBe(top);
      expect(menu.left + menu.width).toBeLessThan(viewport.width);
    }
  });

  it("follows the editing line as the caret moves or the text scrolls", () => {
    const first = promptAutocompletePosition(rect, { top: 300, height: 24 }, viewport);
    const moved = promptAutocompletePosition(rect, { top: 324, height: 24 }, viewport);
    const scrolled = promptAutocompletePosition(rect, { top: 204, height: 24 }, viewport);
    expect(moved.top - first.top).toBe(24);
    expect(scrolled.top - moved.top).toBe(-120);
    expect(scrolled.left).toBe(first.left);
  });

  it("keeps the menu inside the bottom edge without crossing into the textarea", () => {
    const lowRect = { ...rect, top: 400, bottom: 780 };
    const menu = promptAutocompletePosition(lowRect, { top: 750, height: 24 }, viewport);
    expect(menu.top + menu.maxHeight).toBeLessThanOrEqual(viewport.height - 8);
    expect(menu.left).toBeGreaterThan(rect.right);
  });

  it("uses the left side when the editor is against the right window edge", () => {
    const rightRect = { ...rect, left: 750, right: 1250 };
    const menu = promptAutocompletePosition(rightRect, { top: 200, height: 24 }, viewport);
    expect(menu.left + menu.width).toBeLessThan(rightRect.left);
    expect(menu.top).toBe(200);
  });

  it("does not cover the editing line when neither side has room", () => {
    const narrow = { width: 560, height: 600 };
    for (const top of [80, 280, 475]) {
      const menu = promptAutocompletePosition(rect, { top, height: 24 }, narrow);
      expect(menu.top >= top + 24 || menu.top + menu.maxHeight <= top).toBe(true);
      expect(menu.top).toBeGreaterThanOrEqual(8);
      expect(menu.top + menu.maxHeight).toBeLessThanOrEqual(narrow.height - 8);
      expect(menu.left + menu.width).toBeLessThanOrEqual(narrow.width - 8);
    }
  });
});
