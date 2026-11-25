import { useState } from "react";
import { useAppStore } from "../../app/store";
import { LocalGalleryDetail } from "../../components/LocalGalleryDetail";
import { desktopUiText } from "../../shared/i18n";
import type { LocalPose } from "../../shared/local-pose";

export function PoseDetail({ pose, initialView, onClose }: { pose: LocalPose; initialView: number; onClose: () => void }) {
  const language = useAppStore(state => state.settings?.language);
  const t = (key: string) => desktopUiText(language, key);
  const [index, setIndex] = useState(initialView);
  const [depth, setDepth] = useState(false);
  const [imageInfo, setImageInfo] = useState<{ src: string; size: string } | null>(null);
  const view = pose.views[index];
  const src = depth ? view.depthUrl : view.imageUrl;
  const title = [pose.name, view.angle, t(depth ? "pose.depth" : "pose.model")].join(" · ");

  return <LocalGalleryDetail className="pose-dialog" title={pose.name}
    badges={<span className="portrait-badges"><span>{view.angle}</span></span>}
    image={{ src, alt: title }} basePrompt={`${pose.system},${pose.name}`} replyImageUrl={pose.views[0].imageUrl} onClose={onClose}
    onImageLoad={image => setImageInfo({ src: image.currentSrc, size: `${image.naturalWidth} × ${image.naturalHeight} ${depth ? "WebP" : "PNG"}` })}
    onImageError={() => setImageInfo({ src, size: t("pose.imageFailed") })}
    onKeyDown={event => {
      if (event.altKey || event.ctrlKey || event.metaKey || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      if (event.target instanceof Element && event.target.closest(".local-gallery-detail-info")) return;
      event.preventDefault(); event.stopPropagation();
      const delta = event.key === "ArrowRight" ? 1 : -1;
      setIndex(current => (current + delta + pose.views.length) % pose.views.length);
    }}
    imageControls={<>
      <div className="portrait-chips pose-modes" role="group" aria-label={t("pose.mode")}>
        <button type="button" aria-pressed={!depth} onClick={() => setDepth(false)}>{t("pose.model")}</button>
        <button type="button" aria-pressed={depth} onClick={() => setDepth(true)}>{t("pose.depth")}</button>
      </div>
      <div className="pose-angles" role="group" aria-label={t("pose.angles")}>
        {pose.views.map((item, i) => <button type="button" key={item.id} aria-pressed={i === index} onClick={() => setIndex(i)}>
          <img src={depth ? item.depthThumbnailUrl : item.thumbnailUrl} alt="" /><span>{item.angle}</span>
        </button>)}
      </div>
    </>}
    info={<dl>
      <dt>{t("pose.system")}</dt><dd>{pose.system}</dd>
      <dt>{t("pose.category")}</dt><dd>{pose.category}</dd>
      <dt>{t("pose.mode")}</dt><dd>{t(depth ? "pose.depth" : "pose.modelDetail")}</dd>
      <dt>{t("portrait.size")}</dt><dd aria-live="polite">{imageInfo?.src === src ? imageInfo.size : t("common.loading")}</dd>
    </dl>} />;
}
