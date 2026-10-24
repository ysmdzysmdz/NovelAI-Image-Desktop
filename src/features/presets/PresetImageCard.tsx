import { useState, type PointerEventHandler } from "react";
import clsx from "clsx";
import { ImageContextMenu } from "../../components/ImageContextMenu";
import { openPresetImagePreview } from "../../shared/images/open-preset-image-preview";
import type { AppLanguage, StylePromptPreviewImage } from "../../shared/types";

export function PresetImageCard({ images, index, language, disabled, onDelete, onError, alt, title, drag }: {
  images: StylePromptPreviewImage[];
  index: number;
  language: AppLanguage;
  disabled?: boolean;
  onDelete: () => void | Promise<unknown>;
  onError: (message: string) => void;
  alt?: string;
  title?: string;
  drag?: {
    group: string;
    active: boolean;
    edge?: "before" | "after";
    onPointerDown: PointerEventHandler<HTMLButtonElement>;
    consumeClick: (detail: number) => boolean;
  };
}) {
  const image = images[index];
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  return <article className={clsx("positive-preset-image-card", drag && "preset-image-reorderable",
    drag?.active && "is-dragging", drag?.edge && `preset-image-drop-${drag.edge}`)}
    data-preset-drag-id={drag ? image.id : undefined} data-preset-drag-group={drag?.group}
    onContextMenu={event => {
    event.preventDefault(); event.stopPropagation();
    if (!disabled) setMenu({ x: event.clientX, y: event.clientY });
  }}>
    <button type="button" className="positive-preset-large-preview" title={title ?? image.name}
      draggable={false} onPointerDown={drag?.onPointerDown}
      onClick={event => {
        if (drag?.consumeClick(event.detail)) return;
        void openPresetImagePreview(images, index);
      }}>
      <img src={image.fileUrl} alt={alt ?? image.name} loading="lazy" draggable={false} />
    </button>
    {menu && !disabled && <ImageContextMenu image={image} x={menu.x} y={menu.y} language={language}
      onClose={() => setMenu(null)} onDelete={onDelete} onError={onError} />}
  </article>;
}
