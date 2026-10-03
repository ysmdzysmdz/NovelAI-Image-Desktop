import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { PreviewImageViewer } from "../components/PreviewImageViewer";
import { Icon } from "../components/icons";
import { desktopUiText } from "../shared/i18n";
import type { PresetImagePreviewData } from "../shared/images/preset-image-preview";
import "../styles/styles.css";

function PresetImagePreview({ data }: { data: PresetImagePreviewData }) {
  const [index, setIndex] = useState(data.index);
  const close = () => { void window.naiImagePreview.close(); };
  useEffect(() => {
    let active = true;
    let frame = 0;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        void window.naiImagePreview.close();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    const afterFrame = () => new Promise<void>(resolve => {
      frame = requestAnimationFrame(() => resolve());
    });
    void (async () => {
      const image = document.querySelector<HTMLImageElement>(".image-preview-stage img");
      // Decoding can outlast mounting. onLoad also changes the fitted aspect
      // ratio; let React commit it and paint before the native window appears.
      await image?.decode().catch(() => undefined);
      if (!active) return;
      await afterFrame();
      if (!active) return;
      await afterFrame();
      if (active) window.naiImagePreview.ready();
    })();
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);
  const closeLabel = `${desktopUiText(data.language, "common.close")} (Esc)`;
  return <main className="preset-image-preview-window" role="dialog" aria-modal="true" aria-label={data.images[index].alt}>
    <PreviewImageViewer fitToWindow language={data.language} images={data.images} index={index} onIndex={setIndex} onBackgroundClick={close} />
    <button type="button" className="preset-image-preview-close" aria-label={closeLabel} title={closeLabel} onClick={close}><Icon name="close" /></button>
  </main>;
}

window.naiImagePreview.getData().then(data => {
  document.documentElement.lang = data.language;
  createRoot(document.getElementById("root")!).render(<PresetImagePreview data={data} />);
}).catch(error => {
  console.error("[preset-image-preview]", error);
  void window.naiImagePreview.close();
});
