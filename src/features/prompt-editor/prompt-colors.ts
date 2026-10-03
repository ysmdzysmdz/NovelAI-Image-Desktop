export const DEFAULT_PROMPT_COLORS = ["#77A669", "#5B9BCD", "#C49D4A", "#A97BB9"];
export const DEFAULT_PROMPT_SELECTION_COLOR = "#B8CFF5";

export function normalizeRgb(value: string): string | null {
  const hex = value.trim().replace(/^#/, "");
  return /^[\da-f]{6}$/i.test(hex) ? `#${hex.toUpperCase()}` : null;
}

export function normalizePromptColors(value: unknown): string[] {
  return DEFAULT_PROMPT_COLORS.map((fallback, index) => {
    const entry = Array.isArray(value) ? value[index] : undefined;
    return typeof entry === "string" ? normalizeRgb(entry) ?? fallback : fallback;
  });
}

export function applyPromptColors(root: HTMLElement, colors: unknown, selectionColor?: string) {
  normalizePromptColors(colors).forEach((color, index) => root.style.setProperty(`--prompt-line-color-${index}`, color));
  root.style.setProperty("--prompt-selection-color", normalizeRgb(selectionColor ?? "") ?? DEFAULT_PROMPT_SELECTION_COLOR);
}
