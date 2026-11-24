import { useLayoutEffect, useRef, useState } from "react";
import { useAppStore } from "../../app/store";
import { Icon } from "../../components/icons";
import { PreviewImageViewer } from "../../components/PreviewImageViewer";
import { desktopUiText } from "../../shared/i18n";
import type { LocalPose } from "../../shared/local-pose";

export function PoseDetail({ pose, initialView, onClose }: { pose: LocalPose; initialView: number; onClose: () => void }) {
  const language = useAppStore(state => state.settings?.language);
  const t = (key: string) => desktopUiText(language, key);
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(initialView);
  const [depth, setDepth] = useState(false);
  const [imageInfo, setImageInfo] = useState<{ src: string; size: string } | null>(null);
  const view = pose.views[index];
  const src = depth ? view.depthUrl : view.imageUrl;
  const title = [pose.name, view.angle, t(depth ? "pose.depth" : "pose.model")].join(" · ");

  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  return <dialog ref={dialog} className="portrait-dialog pose-dialog" aria-labelledby="pose-detail-title"
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === dialog.current) onClose(); }}
    onKeyDown={event => {
      if (event.altKey || event.ctrlKey || event.metaKey || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault(); event.stopPropagation();
      const delta = event.key === "ArrowRight" ? 1 : -1;
      setIndex(current => (current + delta + pose.views.length) % pose.views.length);
    }}>
    <div className="portrait-detail">
      <PreviewImageViewer images={[{ src, alt: title }]} index={0} onIndex={() => {}} showNavigation={false} clickToZoom
        onImageLoad={image => setImageInfo({ src: image.currentSrc, size: `${image.naturalWidth} × ${image.naturalHeight} ${depth ? "WebP" : "PNG"}` })}
        onImageError={() => setImageInfo({ src, size: t("pose.imageFailed") })} />
      <section className="portrait-detail-info">
        <header>
          <span className="portrait-badges"><span>{view.angle}</span></span>
          <div className="portrait-chips pose-modes" role="group" aria-label={t("pose.mode")}>
            <button type="button" aria-pressed={!depth} onClick={() => setDepth(false)}>{t("pose.model")}</button>
            <button type="button" aria-pressed={depth} onClick={() => setDepth(true)}>{t("pose.depth")}</button>
          </div>
          <button type="button" className="btn btn-ghost" aria-label={t("common.close")} onClick={onClose}><Icon name="close" /></button>
        </header>
        <h2 id="pose-detail-title">{pose.name}</h2>
        <p id="pose-angle-label">{t("pose.angles")}</p>
        <div className="pose-angles" role="group" aria-labelledby="pose-angle-label">
          {pose.views.map((item, i) => <button type="button" key={item.id} aria-pressed={i === index} onClick={() => setIndex(i)}>
            <img src={depth ? item.depthThumbnailUrl : item.thumbnailUrl} alt="" /><span>{item.angle}</span>
          </button>)}
        </div>
        <dl>
          <dt>{t("pose.system")}</dt><dd>{pose.system}</dd>
          <dt>{t("pose.category")}</dt><dd>{pose.category}</dd>
          <dt>{t("pose.mode")}</dt><dd>{t(depth ? "pose.depth" : "pose.modelDetail")}</dd>
          <dt>{t("portrait.size")}</dt><dd aria-live="polite">{imageInfo?.src === src ? imageInfo.size : t("common.loading")}</dd>
        </dl>
      </section>
    </div>
  </dialog>;
}
