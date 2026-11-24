import { useLayoutEffect, useRef, useState } from "react";
import { useAppStore } from "../../app/store";
import { Icon } from "../../components/icons";
import { PreviewImageViewer } from "../../components/PreviewImageViewer";
import { desktopUiText } from "../../shared/i18n";
import type { LocalOutfit } from "../../shared/local-outfit";

const angles = ["front", "diag", "side", "back"] as const;

export function OutfitDetail({ outfit, onClose }: { outfit: LocalOutfit; onClose: () => void }) {
  const language = useAppStore(state => state.settings?.language);
  const t = (key: string) => desktopUiText(language, key);
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(Math.max(0, outfit.views.findIndex(view => view.id === "front")));
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">("idle");
  const view = outfit.views[index];
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(outfit.prompt);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("failed");
    }
  }

  return <dialog ref={dialog} className="portrait-dialog outfit-dialog" aria-labelledby="outfit-detail-title"
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === dialog.current) onClose(); }}>
    <div className="portrait-detail">
      <PreviewImageViewer images={[{ src: view?.imageUrl ?? outfit.imageUrl, alt: view ? outfit.name + " · " + t("outfit." + view.id) : outfit.name }]}
        index={0} onIndex={() => {}} showNavigation={false} clickToZoom />
      <section className="portrait-detail-info outfit-info">
        <header>
          <span className="portrait-badges"><span>{outfit.category}</span></span>
          <button type="button" className="btn btn-ghost" aria-label={t("common.close")} onClick={onClose}><Icon name="close" /></button>
        </header>
        <h2 id="outfit-detail-title">{outfit.name}</h2>
        {view && <div className="portrait-chips outfit-angles" role="group" aria-label={t("outfit.angles")}>
          {angles.map(angle => {
            const i = outfit.views.findIndex(item => item.id === angle);
            return <button type="button" key={angle} disabled={i < 0} aria-pressed={index === i} onClick={() => setIndex(i)}>{t("outfit." + angle)}</button>;
          })}
        </div>}
        <h3>{t("outfit.tags")}</h3>
        <ul className="outfit-tags">{outfit.tags.map((tag, i) => <li key={i}>{tag}</li>)}</ul>
        <div className="outfit-prompt-heading">
          <h3>{t("outfit.prompt")}</h3>
          <button type="button" className="btn btn-ghost" onClick={copyPrompt}>
            <Icon name={copyStatus === "copied" ? "check" : "copy"} /><span aria-live="polite">{t(copyStatus === "copied" ? "inspiration.copied" : "outfit.copy")}</span>
          </button>
        </div>
        <pre className="outfit-prompt">{outfit.prompt}</pre>
        {copyStatus === "failed" && <p role="status">{t("outfit.copyFailed")}</p>}
      </section>
    </div>
  </dialog>;
}
