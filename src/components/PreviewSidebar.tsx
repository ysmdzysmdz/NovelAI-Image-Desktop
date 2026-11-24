import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "./icons";
import { InspirationCapsules } from "./InspirationCapsules";
import { LocalPortraitGallery } from "../features/local-portraits/LocalPortraitGallery";
import { LocalPoseGallery } from "../features/local-poses/LocalPoseGallery";
import { LocalOutfitGallery } from "../features/local-outfits/LocalOutfitGallery";
import { desktopUiText } from "../shared/i18n";
import { useAppStore } from "../app/store";

const TRANSLATE_URL = "https://translate.google.com/?sl=auto&tl=en&op=translate";

function GoogleTranslate({ language, onClose }: { language: unknown; onClose: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const t = (key: string) => desktopUiText(language, key);
  const pageLabel = t("assistant.translatePage");
  useEffect(() => {
    const webview = document.createElement("webview");
    webview.setAttribute("src", TRANSLATE_URL);
    webview.setAttribute("partition", "persist:google-translate");
    // The main process routes allowed Google sign-in links into this guest.
    webview.setAttribute("allowpopups", "");
    webview.setAttribute("webpreferences", "contextIsolation=yes,sandbox=yes,nodeIntegration=no");
    setStatus("loading");
    const timeout = window.setTimeout(() => setStatus("error"), 30000);
    const ready = () => { window.clearTimeout(timeout); setStatus("ready"); };
    const failed = (event: Event) => {
      const failure = event as Event & { errorCode: number; isMainFrame: boolean };
      if (failure.isMainFrame && failure.errorCode !== -3) {
        window.clearTimeout(timeout);
        setStatus("error");
      }
    };
    webview.addEventListener("dom-ready", ready);
    webview.addEventListener("did-fail-load", failed);
    host.current?.appendChild(webview);
    return () => {
      window.clearTimeout(timeout);
      webview.removeEventListener("dom-ready", ready);
      webview.removeEventListener("did-fail-load", failed);
      webview.remove();
    };
  }, [attempt]);
  useEffect(() => {
    host.current?.querySelector("webview")?.setAttribute("aria-label", pageLabel);
  }, [attempt, pageLabel]);
  return <div className="translation-panel">
    <div className="translation-toolbar">
      <button type="button" onClick={onClose} aria-label={t("common.close")} title={t("common.close")}><Icon name="close" /></button>
      <span>{t("assistant.translate")}</span>
      <button type="button" onClick={() => setAttempt((value) => value + 1)}>{t("workbench.reload")}</button>
    </div>
    <div className="translation-webview" ref={host} />
    {status !== "ready" && <div className="translation-status" role="status">
      {status === "loading" ? t("assistant.translateLoading") : <>
        <p>{t("assistant.translateFailed")}</p>
        <button type="button" onClick={() => setAttempt((value) => value + 1)}>{t("common.retry")}</button>
      </>}
    </div>}
  </div>;
}

export function TranslationPreview({ children }: { children: ReactNode }) {
  const language = useAppStore((state) => state.settings?.language);
  const localGalleryDir = useAppStore((state) => state.settings?.localGalleryDir);
  const [localGalleryRevision, setLocalGalleryRevision] = useState(0);
  useEffect(() => window.naiDesktop?.onLocalGalleryInstalled?.(() => setLocalGalleryRevision(revision => revision + 1)), []);
  const localGalleryKey = `${localGalleryDir ?? ""}:${localGalleryRevision}`;
  const [activePanel, setActivePanel] = useState<"translate" | "inspiration" | "portrait" | "pose" | "outfit" | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [inspirationLoaded, setInspirationLoaded] = useState(false);
  const [portraitLoaded, setPortraitLoaded] = useState(false);
  const [poseLoaded, setPoseLoaded] = useState(false);
  const [outfitLoaded, setOutfitLoaded] = useState(false);
  const outfitToggleRef = useRef<HTMLButtonElement>(null);
  const poseToggleRef = useRef<HTMLButtonElement>(null);
  const portraitToggleRef = useRef<HTMLButtonElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const inspirationToggleRef = useRef<HTMLButtonElement>(null);
  const label = desktopUiText(language, "assistant.translate");
  const inspirationLabel = desktopUiText(language, "inspiration.title");
  const portraitLabel = desktopUiText(language, "portrait.title");
  const poseLabel = desktopUiText(language, "portrait.poses");
  const outfitLabel = desktopUiText(language, "portrait.outfits");
  const close = () => {
    setActivePanel(null);
    const triggers = { translate: toggleRef, inspiration: inspirationToggleRef, portrait: portraitToggleRef, pose: poseToggleRef, outfit: outfitToggleRef };
    if (activePanel) triggers[activePanel].current?.focus();
  };
  return <div className="translation-preview-workspace">
    <div className="translation-preview-stage">
      <div className="translation-preview-images" inert={activePanel !== null}>{children}</div>
      {loaded && <section id="google-translate-overlay" className="translation-preview-overlay" hidden={activePanel !== "translate"} aria-label={label}>
        <GoogleTranslate language={language} onClose={close} />
      </section>}
      {inspirationLoaded && <section id="inspiration-overlay" className="translation-preview-overlay" hidden={activePanel !== "inspiration"} aria-label={inspirationLabel}>
        <InspirationCapsules active={activePanel === "inspiration"} onClose={close} />
      </section>}
      {portraitLoaded && <section id="portrait-overlay" className="translation-preview-overlay" hidden={activePanel !== "portrait"} aria-label={portraitLabel}>
        <LocalPortraitGallery key={localGalleryKey} active={activePanel === "portrait"} onClose={close} />
      </section>}
      {poseLoaded && <section id="pose-overlay" className="translation-preview-overlay" hidden={activePanel !== "pose"} aria-label={poseLabel}>
        <LocalPoseGallery key={localGalleryKey} active={activePanel === "pose"} onClose={close} />
      </section>}
      {outfitLoaded && <section id="outfit-overlay" className="translation-preview-overlay" hidden={activePanel !== "outfit"} aria-label={outfitLabel}>
        <LocalOutfitGallery key={localGalleryKey} onClose={close} />
      </section>}
    </div>
    <aside className="translation-action-rail">
      <button ref={toggleRef} type="button" className="translation-toggle" title={label} aria-label={label}
        aria-expanded={activePanel === "translate"} aria-controls={loaded ? "google-translate-overlay" : undefined}
        onClick={() => { setLoaded(true); setActivePanel(value => value === "translate" ? null : "translate"); }}>
        <Icon name="translate" />
        <span>{label}</span>
      </button>
      <div className="translation-action-divider" role="separator" />
      <button ref={inspirationToggleRef} type="button" className="translation-toggle" title={inspirationLabel} aria-label={inspirationLabel}
        aria-expanded={activePanel === "inspiration"} aria-controls={inspirationLoaded ? "inspiration-overlay" : undefined}
        onClick={() => { setInspirationLoaded(true); setActivePanel(value => value === "inspiration" ? null : "inspiration"); }}>
        <Icon name="bulb" />
        <span>{inspirationLabel}</span>
      </button>
      <div className="translation-action-divider" role="separator" />
      <button ref={portraitToggleRef} type="button" className="translation-toggle" title={portraitLabel} aria-label={portraitLabel}
        aria-expanded={activePanel === "portrait"} aria-controls={portraitLoaded ? "portrait-overlay" : undefined}
        onClick={() => { setPortraitLoaded(true); setActivePanel(value => value === "portrait" ? null : "portrait"); }}>
        <Icon name="user" />
        <span>{portraitLabel}</span>
      </button>
      <button ref={poseToggleRef} type="button" className="translation-toggle" title={poseLabel} aria-label={poseLabel}
        aria-expanded={activePanel === "pose"} aria-controls={poseLoaded ? "pose-overlay" : undefined}
        onClick={() => { setPoseLoaded(true); setActivePanel(value => value === "pose" ? null : "pose"); }}>
        <Icon name="pose" /><span>{poseLabel}</span>
      </button>
      <button ref={outfitToggleRef} type="button" className="translation-toggle" title={outfitLabel} aria-label={outfitLabel}
        aria-expanded={activePanel === "outfit"} aria-controls={outfitLoaded ? "outfit-overlay" : undefined}
        onClick={() => { setOutfitLoaded(true); setActivePanel(value => value === "outfit" ? null : "outfit"); }}>
        <Icon name="outfit" /><span>{outfitLabel}</span>
      </button>
    </aside>
  </div>;
}
