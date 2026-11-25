import { useId, useLayoutEffect, useRef, type KeyboardEventHandler, type ReactNode } from "react";
import { useAppStore } from "../app/store";
import { desktopUiText } from "../shared/i18n";
import { Icon } from "./icons";
import { LocalGalleryPrompt } from "./LocalGalleryPrompt";
import { LocalGalleryReply } from "./LocalGalleryReply";
import { PreviewImageViewer, type PreviewImage } from "./PreviewImageViewer";
import { Button } from "./ui";

export function LocalGalleryDetail({ title, badges, image, imageControls, info, basePrompt, replyImageUrl = image.src,
  className, onClose, onKeyDown, onImageLoad, onImageError }: {
  title: string;
  badges: ReactNode;
  image: PreviewImage;
  imageControls?: ReactNode;
  info: ReactNode;
  basePrompt: string;
  replyImageUrl?: string;
  className?: string;
  onClose: () => void;
  onKeyDown?: KeyboardEventHandler<HTMLDialogElement>;
  onImageLoad?: (image: HTMLImageElement) => void;
  onImageError?: () => void;
}) {
  const language = useAppStore(state => state.settings?.language);
  const t = (key: string) => desktopUiText(language, key);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  return <dialog ref={dialog} className={className ? `portrait-dialog ${className}` : "portrait-dialog"} aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === dialog.current) onClose(); }}
    onKeyDown={onKeyDown}>
    <div className="local-gallery-detail">
      <header className="local-gallery-detail-header">
        <div>
          <h2 id={titleId}>{title}</h2>
          {badges}
        </div>
        <Button type="button" variant="ghost" className="local-gallery-detail-close" aria-label={t("common.close")} onClick={onClose}>
          <Icon name="close" />
        </Button>
      </header>
      <div className="local-gallery-detail-body">
        <div className="local-gallery-detail-media">
          <PreviewImageViewer images={[image]} index={0} onIndex={() => {}} showNavigation={false} clickToZoom localImageMenu
            onImageLoad={onImageLoad} onImageError={onImageError} />
          {imageControls && <div className="local-gallery-detail-image-controls">{imageControls}</div>}
        </div>
        <div className="local-gallery-detail-info">
          <LocalGalleryReply imageUrl={replyImageUrl} />
          <details className="local-gallery-detail-disclosure" open>
            <summary>{t("localGallery.detailedPrompt")}<Icon name="chevronDown" /></summary>
            <LocalGalleryPrompt basePrompt={basePrompt} imageUrl={image.src} />
          </details>
          <details className="local-gallery-detail-disclosure" open>
            <summary>{t("localGallery.imageInfo")}<Icon name="chevronDown" /></summary>
            <div className="local-gallery-detail-metadata">{info}</div>
          </details>
        </div>
      </div>
    </div>
  </dialog>;
}
