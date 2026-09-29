import { describe, expect, it } from "vitest";
import { isScrollInsideFloatingMenu, isInsideFloatingMenu } from "./floating-menu";

describe("isScrollInsideFloatingMenu", () => {
  it("keeps a floating menu open when its own list is scrolled", () => {
    const inside = {} as EventTarget;
    const menu = { contains: (target: Node) => target === (inside as unknown as Node) };
    expect(isScrollInsideFloatingMenu(menu, inside)).toBe(true);
  });

  it("allows an external scroll to dismiss the floating menu", () => {
    const outside = {} as EventTarget;
    const menu = { contains: () => false };
    expect(isScrollInsideFloatingMenu(menu, outside)).toBe(false);
  });
});

it("keeps owned portalled options open for pointer and scroll events, but dismisses unrelated menus", () => {
  const option = {} as EventTarget;
  const outside = {} as EventTarget;
  const menu = {
    contains: () => false,
    querySelectorAll: () => [{ getAttribute: () => "group-options" }],
    ownerDocument: { getElementById: (id: string) => id === "group-options"
      ? { contains: (target: unknown) => target === option } : null },
  } as unknown as HTMLElement;
  expect(isInsideFloatingMenu(menu, option)).toBe(true);
  expect(isInsideFloatingMenu(menu, outside)).toBe(false);
  expect(isInsideFloatingMenu(null, option)).toBe(false);
});
