type PromptRect = { left: number; right: number; top: number; bottom: number; width: number };

/** Viewport coordinates: prefer a side panel that never covers the textarea. */
export function promptAutocompletePosition(
  rect: PromptRect,
  caret: { top: number; height: number },
  viewport: { width: number; height: number },
) {
  const gap = 10;
  const edge = 8;
  const availableHeight = Math.max(0, viewport.height - edge * 2);
  const maxHeight = Math.min(260, availableHeight);
  const caretTop = Math.max(edge, Math.min(viewport.height - edge,
    Math.max(rect.top, Math.min(rect.bottom - caret.height, caret.top))));
  const rightSpace = viewport.width - edge - rect.right - gap;
  const leftSpace = rect.left - gap - edge;
  const side = rightSpace >= 240 ? "right" : leftSpace >= 240 ? "left" : null;
  if (side) {
    const width = Math.min(360, side === "right" ? rightSpace : leftSpace);
    return {
      left: side === "right" ? rect.right + gap : rect.left - gap - width,
      top: Math.max(edge, Math.min(caretTop, viewport.height - edge - maxHeight)),
      width,
      maxHeight,
    };
  }

  // Narrow windows: stay strictly above/below the editing line rather than
  // clamping a full-height menu over the caret.
  const belowTop = Math.min(viewport.height - edge, caretTop + caret.height + gap);
  const below = Math.max(0, viewport.height - edge - belowTop);
  const above = Math.max(0, caretTop - gap - edge);
  const opensDown = below >= 160 || below >= above;
  const height = Math.min(maxHeight, opensDown ? below : above);
  const width = Math.max(0, Math.min(360, rect.width, viewport.width - edge * 2));
  return {
    left: Math.max(edge, Math.min(rect.left, viewport.width - edge - width)),
    top: opensDown ? belowTop : caretTop - gap - height,
    width,
    maxHeight: height,
  };
}
