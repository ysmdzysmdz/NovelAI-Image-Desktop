import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "./icons";
import { InspirationCapsules } from "./InspirationCapsules";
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
  const [activePanel, setActivePanel] = useState<"translate" | "inspiration" | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [inspirationLoaded, setInspirationLoaded] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const inspirationToggleRef = useRef<HTMLButtonElement>(null);
  const label = desktopUiText(language, "assistant.translate");
  const inspirationLabel = desktopUiText(language, "inspiration.title");
  const close = () => {
    setActivePanel(null);
    (activePanel === "inspiration" ? inspirationToggleRef : toggleRef).current?.focus();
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
    </aside>
  </div>;
}
