import { useEffect, useLayoutEffect, useRef } from "react";
import { AppPortal } from "./ui";

export function InspirationEditMenu({ x, y, label, onEdit, onClose }: {
  x: number; y: number; label: string; onEdit: () => void; onClose: () => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const bounds = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - bounds.width - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - bounds.height - 8))}px`;
    const previous = document.activeElement;
    menu.querySelector("button")?.focus();
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected &&
        (menu.contains(document.activeElement) || document.activeElement === document.body)) previous.focus({ preventScroll: true });
    };
  }, [x, y]);
  useEffect(() => {
    const outside = (event: Event) => {
      if (!(event.target instanceof Node) || !menuRef.current?.contains(event.target)) onClose();
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("contextmenu", outside, true);
    document.addEventListener("scroll", outside, true);
    window.addEventListener("resize", onClose);
    window.addEventListener("blur", onClose);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("contextmenu", outside, true);
      document.removeEventListener("scroll", outside, true);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("blur", onClose);
    };
  }, [onClose]);
  return <AppPortal><div ref={menuRef} className="output-image-menu" role="menu" aria-label={label}
    style={{ left: x, top: y }} onContextMenu={event => { event.preventDefault(); event.stopPropagation(); }}
    onKeyDown={event => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(); }
      if (event.key === "Tab") onClose();
    }}>
    <button type="button" role="menuitem" onClick={onEdit}>{label}</button>
  </div></AppPortal>;
}
