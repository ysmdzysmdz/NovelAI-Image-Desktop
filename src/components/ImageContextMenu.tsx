import { useEffect, useLayoutEffect, useRef } from "react";
import { AppPortal } from "./ui";
import { confirmAction } from "./confirm";
import { useAppStore } from "../app/store";
import { imageActionText } from "../shared/images/image-actions";
import { wallpaperText, type WallpaperSaveResult } from "../shared/wallpaper";
import type { AppLanguage } from "../shared/types";

export function ImageContextMenu({ image, x, y, language, onClose, onDelete, onFavorite, onRename, onRefresh, onError }: {
  image: { name: string; filePath: string } | null;
  x: number;
  y: number;
  language?: AppLanguage;
  onClose: () => void;
  onDelete: () => void | Promise<unknown>;
  onFavorite?: () => Promise<WallpaperSaveResult>;
  onRename?: () => void;
  onRefresh?: () => void | Promise<unknown>;
  onError?: (message: string) => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const text = imageActionText(language);
  const wallpaper = wallpaperText(language);
  const setToast = useAppStore(state => state.setToast);

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const bounds = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - bounds.width - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - bounds.height - 8))}px`;
    const previous = document.activeElement;
    menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected
        && (menu.contains(document.activeElement) || document.activeElement === document.body)) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [x, y, image?.filePath]);

  useEffect(() => {
    const outside = (event: Event) => {
      if (!(event.target instanceof Node) || !menuRef.current?.contains(event.target)) onClose();
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("contextmenu", outside, true);
    document.addEventListener("scroll", outside, true);
    window.addEventListener("blur", onClose);
    window.addEventListener("resize", onClose);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("contextmenu", outside, true);
      document.removeEventListener("scroll", outside, true);
      window.removeEventListener("blur", onClose);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  function run(operation: () => void | Promise<unknown>) {
    onClose();
    void Promise.resolve().then(operation).catch(error => {
      (onError ?? setToast)(error instanceof Error ? error.message : String(error));
    });
  }

  return <AppPortal><div ref={menuRef} className="output-image-menu" role="menu" aria-label={image?.name}
    style={{ left: x, top: y }} onContextMenu={event => { event.preventDefault(); event.stopPropagation(); }}
    onKeyDown={event => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(); return; }
      if (event.key === "Tab") { onClose(); return; }
      const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
      const index = items.indexOf(document.activeElement as HTMLButtonElement);
      const next = event.key === "ArrowDown" ? (index + 1) % items.length
        : event.key === "ArrowUp" ? (index + items.length - 1) % items.length
        : event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : -1;
      if (next < 0) return;
      event.preventDefault(); event.stopPropagation(); items[next]?.focus();
    }}>
    <button type="button" role="menuitem" disabled={!image} onClick={() => run(async () => {
      if (!image) return;
      try {
        const result = await (onFavorite ? onFavorite() : window.naiDesktop.favoriteWallpaperFile(image.filePath));
        setToast(result.alreadySaved ? wallpaper.exists : wallpaper.saved);
      } catch (error) { throw new Error(wallpaper.failed + (error instanceof Error ? error.message : String(error))); }
    })}>{wallpaper.favorite}</button>
    <button type="button" role="menuitem" disabled={!image} onClick={() => run(async () => {
      if (image && !(await window.naiDesktop.openInExplorer(image.filePath)).ok) throw new Error(text.reveal);
    })}>{text.reveal}</button>
    <button type="button" role="menuitem" disabled={!image} onClick={() => run(async () => {
      if (!image) return;
      await window.naiDesktop.copyImageToClipboard(image.filePath);
      setToast(text.copied);
    })}>{text.copy}</button>
    {onRename && <button type="button" role="menuitem" disabled={!image} onClick={() => run(onRename)}>{text.rename}</button>}
    <button type="button" role="menuitem" disabled={!image} onClick={() => run(async () => {
      if (image && await confirmAction(text.deleteConfirm.replace("{name}", () => image.name), text.deleteTitle)) await onDelete();
    })}>{text.remove}</button>
    {onRefresh && <button type="button" role="menuitem" onClick={() => run(onRefresh)}>{text.refresh}</button>}
  </div></AppPortal>;
}
