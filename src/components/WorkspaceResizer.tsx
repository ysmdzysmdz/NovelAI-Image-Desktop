import { useCallback, useEffect, useRef } from "react";
import { desktopUiText } from "../shared/i18n";
import { useAppStore } from "../app/store";

// Width changes apply live; releasing or cancelling a drag saves the layout.
export function WorkspaceResizer({ edge }: { edge: "left" | "right" }) {
  const width = useAppStore((s) => edge === "left" ? s.wsLeftWidth : s.wsRightWidth);
  const setWsWidth = useAppStore((s) => s.setWsWidth);
  const saveWsWidths = useAppStore((s) => s.saveWsWidths);
  const language = useAppStore((s) => s.settings?.language);
  const drag = useRef<{ startX: number; startW: number } | null>(null);

  const finishDrag = useCallback(() => {
    if (!drag.current) return;
    drag.current = null;
    saveWsWidths();
  }, [saveWsWidths]);

  useEffect(() => {
    const move = (event: PointerEvent) => {
      if (!drag.current) return;
      const dx = event.clientX - drag.current.startX;
      setWsWidth(edge, drag.current.startW + (edge === "left" ? dx : -dx));
    };
    // Collapsing moves the divider away from the pointer. Keep the gesture
    // alive even if the platform stops routing events to the captured element.
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", finishDrag);
    document.addEventListener("pointercancel", finishDrag);
    return () => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", finishDrag);
      document.removeEventListener("pointercancel", finishDrag);
      finishDrag();
    };
  }, [edge, setWsWidth, finishDrag]);

  return <div
    className={`ws-resizer ${edge}`}
    role="separator"
    aria-orientation="vertical"
    title={desktopUiText(language, edge === "right" ? "workspace.resizeRightTitle" : "workspace.resizeTitle")}
    onPointerDown={(event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      const panel = edge === "left" ? event.currentTarget.previousElementSibling : event.currentTarget.nextElementSibling;
      const visibleWidth = panel?.getBoundingClientRect().width;
      // Grid percentages can make the visible rail narrower than its saved width.
      drag.current = { startX: event.clientX, startW: visibleWidth || width };
    }}
    onPointerUp={(event) => {
      finishDrag();
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    }}
    onPointerCancel={finishDrag}
    onLostPointerCapture={finishDrag}
  >
    <span className="ws-resizer-grip" />
  </div>;
}
