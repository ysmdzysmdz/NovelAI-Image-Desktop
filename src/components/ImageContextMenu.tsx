import { useEffect, useLayoutEffect, useRef } from "react";
import { desktopUiText } from "../shared/i18n";
import { AppPortal } from "./ui";
import { confirmAction } from "./confirm";
import { useAppStore } from "../app/store";
import { imageActionText } from "../shared/images/image-actions";
import { wallpaperText, type WallpaperSaveResult } from "../shared/wallpaper";
import type { AppLanguage } from "../shared/types";

type ImageMenuAction = {
  label: string;
  run: () => void | Promise<unknown>;
  disabled?: boolean;
};

type ImageMenuPosition = {
  x: number;
  y: number;
  onClose: () => void;
  onError?: (message: string) => void;
};

export function ImageActionMenu({ name, x, y, onClose, onError, actions, inline = false }: ImageMenuPosition & {
  name?: string;
  actions: ImageMenuAction[];
  inline?: boolean;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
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
  }, [x, y, name]);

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

  const menu = <div ref={menuRef} className="output-image-menu" role="menu" aria-label={name}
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
    {actions.map(action => <button key={action.label} type="button" role="menuitem" disabled={action.disabled}
      onClick={() => run(action.run)}>{action.label}</button>)}
  </div>;
  return inline ? menu : <AppPortal>{menu}</AppPortal>;
}

export function ImageContextMenu({ image, language, onDelete, onFavorite, onRename, onRefresh, onAddToDisplay, ...position }: ImageMenuPosition & {
  image: { name: string; filePath: string } | null;
  language?: AppLanguage;
  onDelete: () => void | Promise<unknown>;
  onFavorite?: () => Promise<WallpaperSaveResult>;
  onAddToDisplay?: () => void;
  onRename?: () => void;
  onRefresh?: () => void | Promise<unknown>;
}) {
  const text = imageActionText(language);
  const wallpaper = wallpaperText(language);
  const setToast = useAppStore(state => state.setToast);
  const disabled = !image;
  const actions: ImageMenuAction[] = [
    { label: wallpaper.favorite, disabled, run: async () => {
      if (!image) return;
      try {
        const result = await (onFavorite ? onFavorite() : window.naiDesktop.favoriteWallpaperFile(image.filePath));
        setToast(result.alreadySaved ? wallpaper.exists : wallpaper.saved);
      } catch (error) { throw new Error(wallpaper.failed + (error instanceof Error ? error.message : String(error))); }
    } },
    { label: text.reveal, disabled, run: async () => {
      if (image && !(await window.naiDesktop.openInExplorer(image.filePath)).ok) throw new Error(text.reveal);
    } },
    { label: text.copy, disabled, run: async () => {
      if (!image) return;
      await window.naiDesktop.copyImageToClipboard(image.filePath);
      setToast(text.copied);
    } },
  ];
  if (onAddToDisplay) actions.unshift({ label: desktopUiText(language, "displayTray.add"), run: onAddToDisplay });
  if (onRename) actions.push({ label: text.rename, disabled, run: onRename });
  actions.push({ label: text.remove, disabled, run: async () => {
    if (image && await confirmAction(text.deleteConfirm.replace("{name}", () => image.name), text.deleteTitle)) await onDelete();
  } });
  if (onRefresh) actions.push({ label: text.refresh, run: onRefresh });

  return <ImageActionMenu key={image?.filePath} {...position} name={image?.name} actions={actions} />;
}
