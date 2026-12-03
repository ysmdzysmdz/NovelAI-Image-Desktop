import { useEffect, useMemo, useRef, useState } from "react";
import { useTemporaryDisplay } from "../app/temporary-display-store";
export { useTemporaryDisplay, addToTemporaryDisplay } from "../app/temporary-display-store";
import { Icon } from "./icons";
import { OutputGenerationFrame } from "./OutputGenerationFrame";
import type { GenerationPreviewEvent } from "../shared/types";
import { useAppStore } from "../app/store";
import { desktopUiText } from "../shared/i18n";

import { createPortal } from "react-dom";

function pencilPath(x: number, y: number, endX: number, endY: number) {
  const dx = endX - x;
  const dy = endY - y;
  const length = Math.max(1, Math.hypot(dx, dy));
  const side = dx >= 0 ? 1 : -1;
  const loops = length > 520 ? [0.32, 0.66] : length > 220 ? [0.48] : [];
  const steps = Math.ceil(length / 3) + 1;
  const points: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    let along = t * length;
    let across = -Math.sin(Math.PI * t) * Math.min(48, length * 0.16);
    for (const center of loops) {
      const radius = center > 0.6 ? 12 : 15;
      const phase = (t - center) * length / radius;
      const envelope = Math.exp(-phase * phase / 5);
      along -= 2.2 * radius * Math.sin(phase) * envelope;
      across += radius * 2 * Math.cos(phase) * envelope;
    }
    // Fixed grain keeps the pencil edge irregular without shimmering between frames.
    across += Math.sin(Math.PI * t) * (0.55 * Math.sin(i * 1.83) + 0.8 * Math.sin(i * 0.29));
    const px = x + (dx * along - side * dy * across) / length;
    const py = y + (dy * along + side * dx * across) / length;
    points.push(`${i ? "L" : "M"}${px.toFixed(1)} ${py.toFixed(1)}`);
  }
  return points.join(" ");
}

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

export function TemporaryDisplayBox({ buttonRef, targeted, pending, stripRef }: {
  buttonRef: React.RefObject<HTMLButtonElement | null>;
  targeted: boolean;
  stripRef: React.RefObject<HTMLDivElement | null>;
  pending?: { label: string; preview: GenerationPreviewEvent | null; selected: boolean; onSelect: () => void };
}) {
  const t = useTrayText();
  const { images, recent } = useDisplayImages();
  const [open, setOpen] = useState(false);
  const [guide, setGuide] = useState<{ x: number; y: number; selector: string } | null>(null);
  const overlay = useRef<SVGSVGElement>(null);
  function guideFrom(button: HTMLButtonElement, selector: string) {
    const rect = button.getBoundingClientRect();
    setGuide({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, selector });
  }
  useEffect(() => {
    if (!guide) return;
    const svg = overlay.current;
    const pencil = svg?.querySelector("path");
    const ring = svg?.querySelector("rect");
    const strip = stripRef.current;
    if (!svg || !pencil || !ring || !strip) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let lastX = NaN;
    let lastY = NaN;
    pencil.style.opacity = "0";
    ring.style.opacity = "0";
    const requested = performance.now();
    let started: number | undefined;
    let frame: number;
    function draw(now: number) {
      const target = strip!.querySelector(guide!.selector)?.getBoundingClientRect();
      const bounds = strip!.getBoundingClientRect();
      if (target && target.right > bounds.left && target.left < bounds.right) {
        started ??= now;
        const elapsed = now - started;
        const x = target.left + target.width / 2;
        const y = target.top + target.height / 2;
        svg!.setAttribute("viewBox", `0 0 ${window.innerWidth} ${window.innerHeight}`);
        if (!reduced) {
          if (x !== lastX || y !== lastY) {
            pencil!.setAttribute("d", pencilPath(guide!.x, guide!.y, x, y));
            lastX = x;
            lastY = y;
          }
          pencil!.style.strokeDashoffset = String(1 - Math.min(1, elapsed / 620));
          pencil!.style.opacity = String(Math.min(1, Math.max(0, (1080 - elapsed) / 300)));
        }
        ring!.setAttribute("x", String(target.left + 2));
        ring!.setAttribute("y", String(target.top + 2));
        ring!.setAttribute("width", String(Math.max(0, target.width - 4)));
        ring!.setAttribute("height", String(Math.max(0, target.height - 4)));
        ring!.style.opacity = reduced ? "1" : String(Math.min(1, Math.max(0, (elapsed - 590) / 120), Math.max(0, (1140 - elapsed) / 320)));
        if (elapsed >= 1140) { setGuide(null); return; }
      } else if (started !== undefined || now - requested > 800) { setGuide(null); return; }
      frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [guide, stripRef]);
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
    {guide && createPortal(<svg ref={overlay} aria-hidden="true" preserveAspectRatio="none"
      style={{ position: "fixed", inset: 0, width: "100vw", height: "100vh", pointerEvents: "none", zIndex: 2147483646 }}
      fill="none" stroke="#393531" strokeWidth="2">
      <path pathLength="1" strokeDasharray="1 1" strokeDashoffset="1" strokeLinecap="round" strokeLinejoin="round"
        style={{ filter: "drop-shadow(0 0 0.8px #fff9)" }} />
      <rect rx="6" opacity="0" />
    </svg>, document.body)}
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
          title={pending.label} aria-label={pending.label} aria-current={pending.selected} onClick={event => { guideFrom(event.currentTarget, ".output-generation-slot"); pending.onSelect(); }}>
          <OutputGenerationFrame preview={pending.preview} label={pending.label} />
        </button>}
        {images.map(({ key, image }) => <button key={key} type="button" draggable
          title={`${image.filePath.split(/[\\/]/).pop()} · ${t("editHint")}`}
          onClick={event => { guideFrom(event.currentTarget, `[data-thumbnail-id="${CSS.escape(image.id)}"]`); focusThumbnail(image.id); }}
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
        {recent && <button type="button" className="tray-last-browsed" onClick={event => { guideFrom(event.currentTarget, `[data-thumbnail-id="${CSS.escape(recent.id)}"]`); focusThumbnail(recent.id); }}>
          <img src={recent.fileUrl} alt={recent.filePath.split(/[\\/]/).pop()} draggable={false} />
        </button>}
      </div>
    </div>}
  </>;
}
