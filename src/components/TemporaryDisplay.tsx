import { useEffect, useMemo, useRef, useState } from "react";
import { useTemporaryDisplay } from "../app/temporary-display-store";
export { useTemporaryDisplay, addToTemporaryDisplay } from "../app/temporary-display-store";
import { Icon } from "./icons";
import { OutputGenerationFrame } from "./OutputGenerationFrame";
import type { GenerationPreviewEvent } from "../shared/types";
import { useAppStore } from "../app/store";
import { desktopUiText } from "../shared/i18n";

function useTrayText() {
  const language = useAppStore(state => state.settings?.language);
  return (key: string) => desktopUiText(language, `displayTray.${key}`);
}

function focusThumbnail(id: string) {
  const state = useAppStore.getState();
  const image = state.history.find(item => item.id === id);
  if (!image) return;
  state.selectImage(image);
  useTemporaryDisplay.setState({ focusId: id });
}

function useDisplayImages() {
  const history = useAppStore(state => state.history);
  const lastBrowsedId = useTemporaryDisplay(state => state.lastBrowsedId);
  const entries = useTemporaryDisplay(state => state.entries);
  return useMemo(() => {
    const byId = new Map(history.map(image => [image.id, image]));
    const images = entries.flatMap(entry => {
      const image = byId.get(entry.id);
      return image ? [{ key: entry.key, image }] : [];
    });
    return { images, recent: lastBrowsedId ? byId.get(lastBrowsedId) : undefined };
  }, [history, entries, lastBrowsedId]);
}

export function TemporaryDisplayBox({ buttonRef, targeted, pending }: {
  buttonRef: React.RefObject<HTMLButtonElement | null>;
  targeted: boolean;
  pending?: { label: string; preview: GenerationPreviewEvent | null; selected: boolean; onSelect: () => void };
}) {
  const t = useTrayText();
  const { images, recent } = useDisplayImages();
  const [open, setOpen] = useState(false);
  const itemCount = images.length + Number(Boolean(pending));
  const hasItems = itemCount > 0 || Boolean(recent);
  useEffect(() => { if (!hasItems) setOpen(false); }, [hasItems]);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = listRef.current;
    if (open && list) list.scrollTop = 0;
  }, [open, itemCount]);
  const menu = useRef<HTMLDivElement>(null);
  const dragged = useRef<string | null>(null);
  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return <>
    <button type="button" ref={buttonRef} className="temporary-display-box" data-targeted={targeted}
      onContextMenu={event => {
        event.preventDefault();
        setOpen(false);
        const element = menu.current;
        if (!element) return;
        element.showPopover();
        element.style.left = Math.max(0, Math.min(event.clientX, window.innerWidth - element.offsetWidth)) + "px";
        element.style.top = Math.max(0, Math.min(event.clientY, window.innerHeight - element.offsetHeight)) + "px";
        element.querySelector("button")?.focus();
      }}
      aria-expanded={open && hasItems} title={t("hint")}
      onClick={() => {
        if (!hasItems) return;
        setOpen(!open);
      }}>
      {hasItems ? <span className="temporary-display-montage" aria-hidden="true">
        {pending && <OutputGenerationFrame preview={pending.preview} label={pending.label} />}
        {images.map(({ key, image }) => <img key={key} src={image.fileUrl} alt="" draggable={false}
          style={{ flexGrow: Math.max(1, image.height) / Math.max(1, image.width) }} />)}
        {recent && <img src={recent.fileUrl} alt="" draggable={false}
          style={{ flexGrow: Math.max(1, recent.height) / Math.max(1, recent.width) }} />}
      </span> : <Icon name="images" />}
      <span>{t("title")}</span>
    </button>
    <div ref={menu} popover="auto" role="menu" aria-label={t("title")} className="output-image-menu temporary-display-menu">
      <button type="button" role="menuitem" disabled={!images.length} onClick={() => {
        menu.current?.hidePopover();
        useTemporaryDisplay.setState({ entries: [] });
        buttonRef.current?.focus();
      }}>{t("clear")}</button>
    </div>
    {open && hasItems && <div className="temporary-display-panel">
      <div ref={listRef} className="temporary-display-items">
        {pending && <button type="button" className="temporary-display-pending"
          title={pending.label} aria-label={pending.label} aria-current={pending.selected} onClick={pending.onSelect}>
          <OutputGenerationFrame preview={pending.preview} label={pending.label} />
        </button>}
        {images.map(({ key, image }) => <button key={key} type="button" draggable
          title={`${image.filePath.split(/[\\/]/).pop()} · ${t("editHint")}`}
          onClick={() => focusThumbnail(image.id)}
          onDragStart={event => {
            dragged.current = key;
            event.dataTransfer.effectAllowed = "move";
            event.dataTransfer.setData("application/x-temporary-display-entry", key);
          }}
          onDragEnd={() => { dragged.current = null; }}
          onDragOver={event => { if (dragged.current) event.preventDefault(); }}
          onDrop={event => {
            const source = dragged.current;
            if (!source || source === key) return;
            event.preventDefault();
            useTemporaryDisplay.setState(({ entries }) => {
              const next = [...entries];
              const from = next.findIndex(entry => entry.key === source);
              const to = next.findIndex(entry => entry.key === key);
              if (from < 0 || to < 0) return {};
              next.splice(to, 0, next.splice(from, 1)[0]);
              return { entries: next };
            });
          }}
          onDoubleClick={() => useTemporaryDisplay.setState(state => ({
            entries: state.entries.filter(entry => entry.key !== key),
          }))}><img src={image.fileUrl} alt={image.filePath.split(/[\\/]/).pop()} draggable={false} /></button>)}
        {recent && <button type="button" className="tray-last-browsed" onClick={() => focusThumbnail(recent.id)}>
          <img src={recent.fileUrl} alt={recent.filePath.split(/[\\/]/).pop()} draggable={false} />
        </button>}
      </div>
    </div>}
  </>;
}
