/** Quote a font family as a CSS string, including unusual names from the OS. */
export function fontFamilyCss(name: string): string {
  return `"${name.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\r\n\f]/g, " ")}", var(--font-sans)`;
}

export function applyTypography(root: HTMLElement, family: string | undefined, size: number | undefined) {
  if (family) root.style.setProperty("--app-font-family", fontFamilyCss(family));
  else root.style.removeProperty("--app-font-family");
  root.classList.toggle("custom-font", !!family);
  const validSize = typeof size === "number" && Number.isInteger(size) && size >= 10 && size <= 32;
  if (validSize) root.style.setProperty("--textarea-font-size", `${size}px`);
  else root.style.removeProperty("--textarea-font-size");
  root.classList.toggle("custom-textarea-size", validSize);
}
