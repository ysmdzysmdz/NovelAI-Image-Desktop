import { useLayoutEffect, useRef } from "react";
import { Compartment, EditorState, Prec } from "@codemirror/state";
import { EditorView, drawSelection, keymap, placeholder as placeholderExtension } from "@codemirror/view";
import { rememberPromptTarget } from "./prompt-insertion-target";
import { promptLineBackgrounds } from "./prompt-line-backgrounds";
import { defaultKeymap, history, historyKeymap, isolateHistory } from "@codemirror/commands";

/** A single transaction shared by completions, capsules and external prompt tools. */
export function replacePrompt(view: EditorView, value: string, cursor?: number) {
  const current = view.state.doc.toString();
  if (current === value) return;
  // Preserve unchanged text so selections map naturally through tool edits.
  let from = 0;
  while (from < current.length && from < value.length && current[from] === value[from]) from++;
  let oldEnd = current.length, newEnd = value.length;
  while (oldEnd > from && newEnd > from && current[oldEnd - 1] === value[newEnd - 1]) { oldEnd--; newEnd--; }
  view.dispatch({
    changes: { from, to: oldEnd, insert: value.slice(from, newEnd) },
    selection: cursor === undefined ? undefined : { anchor: Math.min(cursor, value.length) },
    annotations: isolateHistory.of("full"),
  });
}

export function PromptEditor(props: {
  readOnly?: boolean;
  highlightLines?: boolean;
  ariaLabelledBy?: string;
  id?: string; value: string; className?: string; placeholder?: string; capsuleTarget?: string;
  onReady?: (view: EditorView | null) => void;
  onChange?: (value: string, cursor: number) => void;
  onSelection?: () => void;
  onKeyDown?: (event: KeyboardEvent) => void;
  onCompositionStart?: () => void;
  onCompositionEnd?: () => void;
  onBlur?: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const config = useRef(new Compartment());
  const syncing = useRef(false);
  const attributes = () => [
    placeholderExtension(latest.current.placeholder ?? ""),
    EditorState.readOnly.of(Boolean(latest.current.readOnly)),
    EditorView.contentAttributes.of({
      id: latest.current.id ?? "",
      ...(latest.current.ariaLabelledBy
        ? { "aria-labelledby": latest.current.ariaLabelledBy }
        : { "aria-label": latest.current.placeholder || "Prompt" }),
      spellcheck: "false",
    }),
    latest.current.highlightLines === false ? [] : promptLineBackgrounds,
  ];
  useLayoutEffect(() => {
    const view = new EditorView({ parent: host.current!, state: EditorState.create({
      doc: latest.current.value,
      extensions: [history(), drawSelection(), EditorView.lineWrapping, config.current.of(attributes()),
        Prec.highest(EditorView.domEventHandlers({
          keydown: (event) => { latest.current.onKeyDown?.(event); return event.defaultPrevented; },
          compositionstart: () => { latest.current.onCompositionStart?.(); },
          compositionend: () => { latest.current.onCompositionEnd?.(); },
          focus: () => {
            if (latest.current.capsuleTarget && host.current) rememberPromptTarget(host.current);
            latest.current.onSelection?.();
          },
          blur: () => { latest.current.onBlur?.(); },
        })),
        keymap.of([...defaultKeymap, ...historyKeymap]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !syncing.current) latest.current.onChange?.(update.state.doc.toString(), update.state.selection.main.head);
          if (update.selectionSet || update.docChanged) latest.current.onSelection?.();
        }),
      ],
    }) });
    editor.current = view;
    latest.current.onReady?.(view);
    return () => { latest.current.onReady?.(null); editor.current = null; view.destroy(); };
  }, []);
  useLayoutEffect(() => {
    const view = editor.current;
    if (!view) return;
    syncing.current = true;
    try { replacePrompt(view, props.value); } finally { syncing.current = false; }
  }, [props.value]);
  useLayoutEffect(() => {
    editor.current?.dispatch({ effects: config.current.reconfigure(attributes()) });
  }, [props.placeholder, props.id, props.readOnly, props.highlightLines, props.ariaLabelledBy]);
  return <div ref={host} className={`prompt-box prompt-cm ${props.className ?? ""}`} data-capsule-prompt={props.capsuleTarget} />;
}
