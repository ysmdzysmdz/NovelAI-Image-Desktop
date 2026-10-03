import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from "@codemirror/view";

// Inline marks wrap with the text, unlike line decorations which fill the editor.
function backgrounds(view: EditorView): DecorationSet {
  const marks = [];
  let lastLine = 0;
  for (const { from, to } of view.visibleRanges) {
    for (let pos = from; pos <= to;) {
      const line = view.state.doc.lineAt(pos);
      if (line.number !== lastLine) {
        const first = line.text.search(/\S/);
        const end = line.text.trimEnd().length;
        if (first >= 0) {
          const start = line.from + first, finish = line.from + end;
          const selections = view.state.selection.ranges.filter(range => !range.empty && range.to > start && range.from < finish);
          const boundaries = [...new Set([start, finish, ...selections.flatMap(range => [Math.max(start, range.from), Math.min(finish, range.to)])])].sort((a, b) => a - b);
          for (let i = 0; i < boundaries.length - 1; i++) {
            const selected = selections.some(range => range.from <= boundaries[i] && range.to >= boundaries[i + 1]);
            marks.push(Decoration.mark({
              class: `cm-prompt-line-text cm-prompt-line-tone-${(line.number - 1) % 4}${selected ? " cm-prompt-selected" : ""}`,
            }).range(boundaries[i], boundaries[i + 1]));
          }
        }
        lastLine = line.number;
      }
      pos = line.to + 1;
    }
  }
  return Decoration.set(marks, true);
}

export const promptLineBackgrounds = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(view: EditorView) { this.decorations = backgrounds(view); }
  update(update: ViewUpdate) {
    if (update.docChanged || update.viewportChanged || update.selectionSet) this.decorations = backgrounds(update.view);
  }
}, { decorations: plugin => plugin.decorations });
