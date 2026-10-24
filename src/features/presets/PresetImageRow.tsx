import { useRef } from "react";
import { AppPortal } from "../../components/ui";
import type { AppLanguage, StylePromptPreviewImage } from "../../shared/types";
import { PresetImageCard } from "./PresetImageCard";
import { movePreset } from "./preset-order";
import { usePresetListDrag } from "./use-preset-list-drag";

export function PresetImageRow({ images, scope, language, disabled, onDelete, onError, onReorder, alt, title }: {
  images: StylePromptPreviewImage[];
  scope: string;
  language: AppLanguage;
  disabled?: boolean;
  onDelete: (image: StylePromptPreviewImage) => void | Promise<unknown>;
  onError: (message: string) => void;
  onReorder: (images: StylePromptPreviewImage[]) => void;
  alt?: (image: StylePromptPreviewImage) => string;
  title?: string;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const enabled = !disabled && images.length > 1;
  const drag = usePresetListDrag({
    listRef, enabled, axis: "horizontal",
    scope: JSON.stringify([scope, images.map(image => image.id)]),
    onReorder: (id, target) => {
      const next = movePreset(images, id, target.id, target.edge);
      if (next !== images) onReorder(next);
    },
  });
  const previewImage = images.find(image => image.id === drag.preview?.id);
  const previewScale = drag.preview
    ? Math.min(0.25, 160 / drag.preview.width, 120 / drag.preview.height)
    : 1;

  return <>
    <div ref={listRef} className="positive-preset-image-row">
      {images.map((image, index) => <PresetImageCard key={image.id} images={images} index={index}
        language={language} disabled={disabled} alt={alt?.(image)} title={title}
        onDelete={() => onDelete(image)} onError={onError}
        drag={images.length > 1 ? {
          group: scope, active: drag.preview?.id === image.id,
          edge: drag.preview?.id !== image.id && drag.target?.id === image.id ? drag.target.edge : undefined,
          onPointerDown: event => drag.begin(event, image.id, scope, image.name),
          consumeClick: drag.consumeClick,
        } : undefined} />)}
    </div>
    {drag.preview && previewImage && <AppPortal>
      <div className="preset-manager-drag-preview preset-image-drag-preview" aria-hidden="true" style={{
        left: drag.preview.x - drag.preview.offsetX * previewScale,
        top: drag.preview.y - drag.preview.offsetY * previewScale,
        width: drag.preview.width * previewScale, height: drag.preview.height * previewScale,
      }}><img src={previewImage.fileUrl} alt="" draggable={false} /></div>
    </AppPortal>}
  </>;
}
