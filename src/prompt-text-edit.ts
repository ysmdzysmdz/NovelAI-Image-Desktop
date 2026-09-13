type EditorSnapshot = {
  value: string;
  start: number;
  end: number;
  direction: "forward" | "backward" | "none";
  top: number;
  left: number;
};
type Edit = { before: EditorSnapshot; after: EditorSnapshot; undone: boolean };
const histories = new WeakMap<HTMLTextAreaElement, { edits: Edit[]; value: string; inserting: boolean }>();

function snapshot(ta: HTMLTextAreaElement): EditorSnapshot {
  return { value: ta.value, start: ta.selectionStart, end: ta.selectionEnd,
    direction: ta.selectionDirection, top: ta.scrollTop, left: ta.scrollLeft };
}

function restore(ta: HTMLTextAreaElement, saved: EditorSnapshot) {
  ta.setSelectionRange(saved.start, saved.end, saved.direction);
  ta.scrollTop = saved.top;
  ta.scrollLeft = saved.left;
  // Chromium can reveal the command's temporary selection after input dispatch.
  // Restore scrolling after that, but never override a subsequent user edit.
  ta.ownerDocument.defaultView?.requestAnimationFrame(() => {
    if (ta.value !== saved.value || ta.selectionStart !== saved.start || ta.selectionEnd !== saved.end) return;
    ta.scrollTop = saved.top;
    ta.scrollLeft = saved.left;
  });
}

function historyFor(ta: HTMLTextAreaElement) {
  const existing = histories.get(ta);
  if (existing) return existing;
  const history = { edits: [] as Edit[], value: ta.value, inserting: false };
  histories.set(ta, history);
  ta.addEventListener("input", (event) => {
    if (history.inserting) return;
    const type = (event as InputEvent).inputType;
    if (type === "historyUndo" || type === "historyRedo") {
      const undo = type === "historyUndo";
      const candidates = undo ? [...history.edits].reverse() : history.edits;
      const edit = candidates.find((item) => item.undone !== undo
        && (undo ? item.after : item.before).value === history.value
        && (undo ? item.before : item.after).value === ta.value);
      if (edit) {
        edit.undone = undo;
        restore(ta, undo ? edit.before : edit.after);
      }
    } else {
      history.edits = history.edits.filter((edit) => !edit.undone);
    }
    history.value = ta.value;
  });
  return history;
}

/** Use Chromium's editing command so programmatic inserts join native undo/redo.
 * Assigning textarea.value (including through React) discards that edit history.
 */
export function editPromptText(
  textarea: HTMLTextAreaElement,
  next: { value: string; cursor: number },
  onChange: (value: string) => void,
) {
  const history = historyFor(textarea);
  const before = snapshot(textarea);
  textarea.focus({ preventScroll: true });
  if (textarea.value !== next.value) {
    // External controlled-value changes invalidate the old native history.
    if (history.value !== before.value) history.edits = [];
    history.inserting = true;
    try {
      // An explicit replacement selection makes each chosen tag an undo step.
      // Restore the real selection from our snapshots when this step is undone.
      textarea.select();
      textarea.ownerDocument.execCommand("insertText", false, next.value);
      // Keep React in sync without assigning the DOM value again.
      onChange(textarea.value);
    } finally {
      history.inserting = false;
    }
    const after = { ...before, value: textarea.value, start: next.cursor, end: next.cursor, direction: "none" as const };
    restore(textarea, after);
    if (after.value !== before.value) {
      history.edits = history.edits.filter((edit) => !edit.undone);
      history.edits.push({ before, after, undone: false });
    }
    history.value = textarea.value;
  } else {
    restore(textarea, { ...before, start: next.cursor, end: next.cursor });
  }
}
