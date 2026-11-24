import { externalPromptSources } from "../../shared/external-prompt-sources";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import clsx from "clsx";
import type { EditorView } from "@codemirror/view";
import { useAppStore } from "../../app/store";
import { AppPortal } from "../../components/ui";
import type { TagSuggestion } from "../../shared/types";
import { promptDataSources } from "../../shared/inspiration";
import { completePromptTag, insertPromptTag, wordAtCursor } from "./text-utils";
import { PromptEditor, replacePrompt } from "./PromptEditor";
import { registerPromptInsertion } from "./prompt-insertion-target";
import { promptAutocompletePosition } from "./prompt-autocomplete-position";
import { localPromptSuggestions, mergePromptSuggestions } from "./prompt-suggestions";
import { useInspirationDatabaseVersion } from "../local-data/useInspirationDatabaseVersion";

export function PromptTextarea({
  id,
  value,
  onChange,
  model,
  readOnly = false,
  autocomplete = true,
  placeholder,
  className,
  capsuleTarget,
}: {
  value: string;
  onChange?: (v: string) => void;
  model?: string;
  readOnly?: boolean;
  autocomplete?: boolean;
  placeholder?: string;
  className?: string;
  capsuleTarget?: string;
  id?: string;
}) {
  const settings = useAppStore(state => state.settings);
  const databaseVersion = useInspirationDatabaseVersion();
  const enabled = autocomplete && !readOnly;
  const sourcesKey = JSON.stringify([promptDataSources(settings?.promptDataSources), externalPromptSources(settings)]);
  const [suggestions, setSuggestions] = useState<TagSuggestion[]>([]);
  const [acPosition, setAcPosition] = useState<{ left: number; top: number; width: number; maxHeight: number } | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const activeTagRef = useRef<string | undefined>(undefined);
  activeTagRef.current = suggestions[activeIdx]?.tag;
  const composingRef = useRef(false);
  const taRef = useRef<EditorView | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestRef = useRef(0);
  const queryRef = useRef<{ text: string; cursor: number } | null>(null);
  const selectionRef = useRef<{ start: number; end: number; value: string; target: string } | null>(null);
  const rememberSelection = () => {
    const ta = taRef.current;
    const query = queryRef.current;
    if (ta && query && (ta.state.doc.toString() !== query.text || ta.state.selection.main.head !== query.cursor)) clearSuggestions();
    if (ta && capsuleTarget) selectionRef.current = {
      start: ta.state.selection.main.from, end: ta.state.selection.main.to, value: ta.state.doc.toString(), target: capsuleTarget,
    };
  };
  useEffect(() => {
    const ta = taRef.current;
    if (!ta || !capsuleTarget) return;
    selectionRef.current = null;
  }, [capsuleTarget]);
  useEffect(() => {
    const ta = taRef.current;
    if (!ta || !capsuleTarget) return;
    const host = ta.dom.parentElement!;
    return registerPromptInsertion(host, (tag) => {
      const saved = selectionRef.current;
      const selection = saved?.target === capsuleTarget && saved.value === value ? saved : undefined;
      const next = insertPromptTag(value, tag, selection);
      replacePrompt(ta, next.value, next.cursor);
      ta.focus();
      clearSuggestions();
      selectionRef.current = { start: next.cursor, end: next.cursor, value: next.value, target: capsuleTarget };
    });
  }, [capsuleTarget, value, onChange]);

  useEffect(() => {
    const dropdown = dropdownRef.current;
    const selected = dropdown?.children[activeIdx] as HTMLElement | undefined;
    if (!dropdown || !selected) return;
    // Use layout coordinates: bounding rectangles are scaled by the app's UI
    // zoom, whereas scrollTop/clientHeight remain in unscaled CSS pixels.
    const top = selected.offsetTop;
    const bottom = top + selected.offsetHeight;
    if (top < dropdown.scrollTop) dropdown.scrollTop = top;
    else if (bottom > dropdown.scrollTop + dropdown.clientHeight) {
      dropdown.scrollTop = bottom - dropdown.clientHeight;
    }
  }, [activeIdx, suggestions]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      requestRef.current++;
    };
  }, []);

  function clearSuggestions() {
    queryRef.current = null;
    requestRef.current++;
    if (timerRef.current) clearTimeout(timerRef.current);
    setSuggestions([]); setAcPosition(null);
  }

  useEffect(() => { clearSuggestions(); }, [enabled, model, capsuleTarget, sourcesKey, settings?.localDataDir, databaseVersion]);

  useLayoutEffect(() => {
    if (!suggestions.length) return;
    const update = () => {
      const ta = taRef.current;
      if (!ta || !ta.hasFocus || !ta.dom.getClientRects().length) { clearSuggestions(); return; }
      const rect = ta.dom.getBoundingClientRect();
      const caret = ta.coordsAtPos(ta.state.selection.main.head);
      if (!caret) { clearSuggestions(); return; }
      setAcPosition(promptAutocompletePosition(rect, {
        top: caret.top, height: caret.bottom - caret.top,
      }, { width: window.innerWidth, height: window.innerHeight }));
    };
    let frame = 0;
    const scheduleUpdate = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    const onScroll = (event: Event) => {
      if (event.target instanceof Node && dropdownRef.current?.contains(event.target)) return;
      scheduleUpdate();
    };
    update();
    const observer = new ResizeObserver(scheduleUpdate);
    if (taRef.current) observer.observe(taRef.current.dom);
    // Selection changes include arrow keys, clicks and typing. Reposition after
    // native caret scrolling, independently of the debounced suggestion request.
    document.addEventListener("selectionchange", scheduleUpdate);
    window.addEventListener("resize", scheduleUpdate);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener("selectionchange", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [suggestions, value]);

  function handleChange(text: string, cursor: number) {
    clearSuggestions();
    onChange?.(text);
    setActiveIdx(0);
    if (!enabled || composingRef.current) {
      clearSuggestions();
      if (timerRef.current) clearTimeout(timerRef.current);
      return;
    }

    const { word } = wordAtCursor(text, cursor);
    if (word.length < 1) {
      clearSuggestions();
      if (timerRef.current) clearTimeout(timerRef.current);
      return;
    }

    if (timerRef.current) clearTimeout(timerRef.current);
    const request = requestRef.current;
    queryRef.current = { text, cursor };
    timerRef.current = setTimeout(() => {
      const sources = promptDataSources(settings?.promptDataSources);
      let local: TagSuggestion[] = [];
      const external = new Map<string, TagSuggestion[]>();
      const publish = () => {
        const ta = taRef.current;
        if (request === requestRef.current && ta?.hasFocus && ta.state.doc.toString() === text
          && ta.state.selection.main.head === cursor && !composingRef.current) {
          const next = mergePromptSuggestions(local, [...external.values()].flat());
          setActiveIdx(Math.max(0, next.findIndex(item => item.tag === activeTagRef.current)));
          setSuggestions(next);
        }
      };
      if (sources.length) void window.naiDesktop.searchInspiration({ query: word, sources })
        .then(result => { local = localPromptSuggestions(result); publish(); }).catch(() => {});
      for (const source of externalPromptSources(settings).filter(item => item.autocomplete)) {
        void window.naiDesktop.searchExternalPromptSource(word, source.id, "autocomplete")
          .then(result => { external.set(source.id, result); publish(); }).catch(() => {});
      }
    }, 160);
  }

  function applyTag(tag: string) {
    const ta = taRef.current;
    if (!ta) return;
    const cursor = ta.state.selection.main.head;
    const completion = completePromptTag(ta.state.doc.toString(), cursor, tag);
    replacePrompt(ta, completion.value, completion.cursor);
    ta.focus();
    clearSuggestions();
    rememberSelection();
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (e.isComposing || composingRef.current) return;
    if (!suggestions.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActiveIdx((i) => Math.min(i + 1, suggestions.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActiveIdx((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); applyTag(suggestions[activeIdx].tag); }
    else if (e.key === "Escape") { clearSuggestions(); }
  }

  return (
    <div className="prompt-ac-wrap">
      <PromptEditor
        id={id}
        readOnly={readOnly}
        onReady={(view) => { taRef.current = view; }}
        capsuleTarget={capsuleTarget}
        onSelection={rememberSelection}
        className={className}
        value={value}
        placeholder={placeholder}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onCompositionStart={() => {
          composingRef.current = true;
          clearSuggestions();
          if (timerRef.current) clearTimeout(timerRef.current);
        }}
        onCompositionEnd={() => {
          composingRef.current = false;
          const view = taRef.current;
          if (view) handleChange(view.state.doc.toString(), view.state.selection.main.head);
        }}
        onBlur={() => { rememberSelection(); if (timerRef.current) clearTimeout(timerRef.current); clearSuggestions(); }}
      />
      {suggestions.length > 0 && acPosition && (
        <AppPortal><div
          className="ac-dropdown ac-dropdown-portal prompt-data-dropdown"
          ref={dropdownRef}
          style={acPosition}
        >
          {suggestions.map((s, i) => (
            <button
              key={s.tag}
              type="button"
              title={s.description}
              className={clsx("ac-item", s.source && "ac-item-service", i === activeIdx && "ac-active")}
              onMouseDown={(e) => { e.preventDefault(); applyTag(s.tag); }}
              onMouseMove={() => setActiveIdx(i)}
            >
              <span className="ac-main">
                <span className="ac-tag">{s.tag}</span>
                <span className="ac-desc">{s.description ?? ""}</span>
              </span>

            </button>
          ))}
        </div></AppPortal>
      )}
    </div>
  );
}

