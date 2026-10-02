import { useEffect, useRef, useState, type ReactNode } from "react";
import { desktopUiText } from "../i18n";
import { useAppStore } from "../store";
import { Icon } from "./icons";

const TRANSLATE_URL = "https://translate.google.com/?sl=auto&tl=en&op=translate";

function GoogleTranslate() {
  const host = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  useEffect(() => {
    const webview = document.createElement("webview");
    webview.setAttribute("src", TRANSLATE_URL);
    webview.setAttribute("partition", "persist:google-translate");
    // The main process routes allowed Google sign-in links into this guest.
    webview.setAttribute("allowpopups", "");
    webview.setAttribute("webpreferences", "contextIsolation=yes,sandbox=yes,nodeIntegration=no");
    webview.setAttribute("aria-label", "谷歌翻译网页");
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
  return <div className="translation-panel">
    <div className="translation-toolbar">
      <span>Google 翻译</span>
      <button type="button" onClick={() => setAttempt((value) => value + 1)}>重新加载</button>
    </div>
    <div className="translation-webview" ref={host} />
    {status !== "ready" && <div className="translation-status" role="status">
      {status === "loading" ? "正在加载谷歌翻译…" : <>
        <p>无法加载谷歌翻译，请检查网络连接后重试。</p>
        <button type="button" onClick={() => setAttempt((value) => value + 1)}>重试</button>
      </>}
    </div>}
  </div>;
}

export function PreviewSidebar({ children, collapsed, onExpand }: { children: ReactNode; collapsed: boolean; onExpand: () => void }) {
  const [tab, setTab] = useState<"translate" | "capsule">("translate");
  const language = useAppStore((s) => s.settings?.language);
  const expandLabel = desktopUiText(language, "workspace.expandRight");
  return <aside className={`preview-sidebar${collapsed ? " is-collapsed" : ""}`} aria-label="创作助手">
    {collapsed && <button className="preview-sidebar-expand" type="button" title={expandLabel} aria-label={expandLabel} onClick={onExpand}>
      <Icon name="chevronRight" />
    </button>}
    <div className="preview-sidebar-tabs" role="tablist" aria-label="创作助手" hidden={collapsed}>
      {([ ["translate", "谷歌翻译"], ["capsule", "灵感胶囊"] ] as const).map(([id, label]) =>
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
      <GoogleTranslate />
    </div>
    <div role="tabpanel" id="assistant-panel-capsule" aria-labelledby="assistant-tab-capsule" hidden={collapsed || tab !== "capsule"}>
      {children}
    </div>
  </aside>;
}
