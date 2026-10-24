import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";

type DropTarget = { id: string; edge: "before" | "after" };
type Gesture = {
  id: string; group: string; name: string; pointerId: number;
  startX: number; startY: number; x: number; y: number;
  offsetX: number; offsetY: number; width: number; height: number; active: boolean;
};

export function usePresetListDrag({ listRef, enabled, scope, onReorder, axis = "vertical", itemSelector = "[data-preset-drag-id]" }: {
  listRef: RefObject<HTMLElement | null>;
  enabled: boolean;
  scope: string;
  axis?: "vertical" | "horizontal";
  itemSelector?: string;
  onReorder: (id: string, target: DropTarget) => void;
}) {
  const gesture = useRef<Gesture | null>(null);
  const suppressClick = useRef(false);
  const reorderRef = useRef(onReorder);
  useLayoutEffect(() => { reorderRef.current = onReorder; }, [onReorder]);
  const [preview, setPreview] = useState<Gesture | null>(null);
  const [target, setTarget] = useState<DropTarget | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const cancel = () => {
      if (gesture.current) suppressClick.current = gesture.current.active;
      gesture.current = null;
      setPreview(null);
      setTarget(null);
    };
    const findTarget = (drag: Gesture): DropTarget | null => {
      const list = listRef.current;
      if (!list) return null;
      const bounds = list.getBoundingClientRect();
      if (drag.x < bounds.left || drag.x > bounds.right || drag.y < bounds.top || drag.y > bounds.bottom) return null;
      const hovered = document.elementFromPoint(drag.x, drag.y)?.closest<HTMLElement>(itemSelector);
      if (!hovered || !list.contains(hovered) || hovered.dataset.presetDragGroup !== drag.group) return null;
      const rect = hovered.getBoundingClientRect();
      const before = axis === "horizontal" ? drag.x < rect.left + rect.width / 2 : drag.y < rect.top + rect.height / 2;
      return { id: hovered.dataset.presetDragId!, edge: before ? "before" : "after" };
    };
    const move = (event: PointerEvent) => {
      const drag = gesture.current;
      if (!drag || event.pointerId !== drag.pointerId) return;
      drag.x = event.clientX;
      drag.y = event.clientY;
      if (!drag.active && Math.hypot(drag.x - drag.startX, drag.y - drag.startY) > 8) drag.active = true;
      if (!drag.active) return;
      event.preventDefault();
      setPreview({ ...drag });
      setTarget(findTarget(drag));
    };
    const finish = (event: PointerEvent) => {
      const drag = gesture.current;
      if (!drag || event.pointerId !== drag.pointerId) return;
      drag.x = event.clientX;
      drag.y = event.clientY;
      const destination = drag.active ? findTarget(drag) : null;
      cancel();
      if (destination && destination.id !== drag.id) reorderRef.current(drag.id, destination);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !gesture.current) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      cancel();
    };
    const tick = window.setInterval(() => {
      const drag = gesture.current, list = listRef.current;
      if (!drag?.active || !list) return;
      const bounds = list.getBoundingClientRect();
      if (drag.x < bounds.left || drag.x > bounds.right || drag.y < bounds.top || drag.y > bounds.bottom) return;
      if (axis === "horizontal") {
        if (drag.x < bounds.left + 35) list.scrollLeft -= 18;
        else if (drag.x > bounds.right - 35) list.scrollLeft += 18;
      } else {
        if (drag.y < bounds.top + 35) list.scrollTop -= 18;
        else if (drag.y > bounds.bottom - 35) list.scrollTop += 18;
      }
      setTarget(findTarget(drag));
    }, 40);
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("blur", cancel);
    window.addEventListener("keydown", escape, true);
    return () => {
      cancel();
      window.clearInterval(tick);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("keydown", escape, true);
    };
  }, [enabled, scope, listRef, axis, itemSelector]);

  function begin(event: ReactPointerEvent<HTMLButtonElement>, id: string, group: string, name: string) {
    if (!enabled || event.button !== 0 || !event.isPrimary || event.pointerType === "touch") return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    window.getSelection()?.removeAllRanges();
    suppressClick.current = false;
    const bounds = event.currentTarget.getBoundingClientRect();
    gesture.current = {
      id, group, name, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY,
      x: event.clientX, y: event.clientY, offsetX: event.clientX - bounds.left, offsetY: event.clientY - bounds.top,
      width: bounds.width, height: bounds.height, active: false,
    };
  }

  function consumeClick(detail: number) {
    const suppressed = suppressClick.current && detail !== 0;
    suppressClick.current = false;
    return suppressed;
  }

  return { begin, consumeClick, preview, target, isDragging: () => gesture.current !== null };
}
