/**
 * Scroll events are captured at document level so a portalled menu can close
 * when its anchor scrolls away. Scrolling the menu itself is different: that
 * is how users reach later options and must keep the menu open.
 */
export function isScrollInsideFloatingMenu(
  menu: Pick<Node, "contains"> | null,
  target: EventTarget | null,
): boolean {
  if (!menu || !target) return false;
  try {
    return menu.contains(target as Node);
  } catch {
    return false;
  }
}

/** Include portalled submenus owned by controls inside this menu. */
export function isInsideFloatingMenu(menu: HTMLElement | null, target: EventTarget | null): boolean {
  if (isScrollInsideFloatingMenu(menu, target)) return true;
  if (!menu || !target) return false;
  return Array.from(menu.querySelectorAll("[aria-controls]")).some((trigger) => {
    const ids = (trigger.getAttribute("aria-controls") ?? "").split(/\s+/).filter(Boolean);
    return ids.some((id) => isScrollInsideFloatingMenu(menu.ownerDocument.getElementById(id), target));
  });
}
