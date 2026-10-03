import { useEffect, useRef, useState, type ReactNode } from "react";
import { desktopUiText, getGeneratePanelText } from "../shared/i18n";
import { useAppStore } from "../app/store";

const TRANSLATE_URL = "https://translate.google.com/?sl=auto&tl=en&op=translate";

function GoogleTranslate({ language }: { language: unknown }) {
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

export function PreviewSidebar({ children, collapsed }: { children: ReactNode; collapsed: boolean }) {
  const language = useAppStore((state) => state.settings?.language);
  const t = (key: string) => desktopUiText(language, key);
  const [tab, setTab] = useState<"translate" | "capsule">("translate");
  return <aside className={`preview-sidebar${collapsed ? " is-collapsed" : ""}`} aria-label={t("assistant.title")}>
    <div className="preview-sidebar-tabs" role="tablist" aria-label={t("assistant.title")} hidden={collapsed}>
      {([ ["translate", t("assistant.translate")], ["capsule", getGeneratePanelText(language).prompt.capsuleTitle] ] as const).map(([id, label]) =>
        <button key={id} type="button" role="tab" id={`assistant-tab-${id}`}
          aria-selected={tab === id} aria-controls={`assistant-panel-${id}`}
          tabIndex={tab === id ? 0 : -1}
          onKeyDown={(event) => {
            if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
              event.preventDefault();
              const next = event.key === "Home" ? "translate" : event.key === "End" ? "capsule" : tab === "translate" ? "capsule" : "translate";
              setTab(next);
              document.getElementById(`assistant-tab-${next}`)?.focus();
            }
          }} onClick={() => setTab(id)}>{label}</button>)}
    </div>
    <div role="tabpanel" id="assistant-panel-translate" aria-labelledby="assistant-tab-translate" hidden={collapsed || tab !== "translate"}>
      <GoogleTranslate language={language} />
    </div>
    <div role="tabpanel" id="assistant-panel-capsule" aria-labelledby="assistant-tab-capsule" hidden={collapsed || tab !== "capsule"}>
      {children}
    </div>
  </aside>;
}
