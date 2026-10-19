import { useState } from "react";
import { ImageContextMenu } from "../../components/ImageContextMenu";
import { openPresetImagePreview } from "../../shared/images/open-preset-image-preview";
import type { AppLanguage, StylePromptPreviewImage } from "../../shared/types";

export function PresetImageCard({ images, index, language, disabled, onDelete, onError, alt, title }: {
  images: StylePromptPreviewImage[];
  index: number;
  language: AppLanguage;
  disabled?: boolean;
  onDelete: () => void | Promise<unknown>;
  onError: (message: string) => void;
  alt?: string;
  title?: string;
}) {
  const image = images[index];
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  return <article className="positive-preset-image-card" onContextMenu={event => {
    event.preventDefault(); event.stopPropagation();
    if (!disabled) setMenu({ x: event.clientX, y: event.clientY });
  }}>
    <button type="button" className="positive-preset-large-preview" title={title ?? image.name}
      onClick={() => void openPresetImagePreview(images, index)}>
      <img src={image.fileUrl} alt={alt ?? image.name} loading="lazy" />
    </button>
    {menu && !disabled && <ImageContextMenu image={image} x={menu.x} y={menu.y} language={language}
      onClose={() => setMenu(null)} onDelete={onDelete} onError={onError} />}
  </article>;
}
