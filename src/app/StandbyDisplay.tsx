import { useEffect, useRef, useState } from "react";
import { AppPortal, Button } from "../components/ui";
import { useAppStore } from "./store";
import "./standby.css";

const STANDBY_EVENT = "nai:standby";
export function enterStandby() {
  window.dispatchEvent(new Event(STANDBY_EVENT));
  void window.naiDesktop.enterStandby?.().catch(console.error);
}

export function StandbyDisplay() {
  const dialog = useRef<HTMLDialogElement>(null);
  const revision = useRef(0);
  const backgroundPath = useAppStore(state => state.settings?.standbyBackgroundImage);
  const [background, setBackground] = useState("");
  useEffect(() => {
    let active = true;
    void window.naiDesktop.getStandbyBackground().then(url => { if (active) setBackground(url); }).catch(() => { if (active) setBackground(""); });
    return () => { active = false; };
  }, [backgroundPath]);
  useEffect(() => {
    let disposed = false;
    const show = () => {
      revision.current += 1;
      if (dialog.current && !dialog.current.open) dialog.current.showModal();
    };
    const sync = () => {
      const requestedRevision = revision.current;
      void window.naiDesktop.getStandbyState?.().then(active => {
        if (!disposed && active && requestedRevision === revision.current) show();
      }).catch(() => undefined);
    };
    // The main process distinguishes external focus from native file dialogs
    // and owned preview windows. DOM blur alone cannot make that distinction.
    const visibility = sync;
    window.addEventListener(STANDBY_EVENT, show);
    window.addEventListener("blur", sync);
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", visibility);
    const unsubscribe = window.naiDesktop.onStandby?.(show);
    sync();
    return () => {
      disposed = true;
      unsubscribe?.();
      window.removeEventListener(STANDBY_EVENT, show);
      window.removeEventListener("blur", sync);
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", visibility);
      dialog.current?.close();
    };
  }, []);
  const dismiss = () => {
    revision.current += 1;
    dialog.current?.close();
    void window.naiDesktop.dismissStandby?.().catch(() => undefined);
  };
  return <AppPortal><dialog ref={dialog} className="standby-display" aria-label="待机显示"
    onCancel={event => event.preventDefault()} onKeyDown={event => event.stopPropagation()} onKeyUp={event => event.stopPropagation()}>
    {background && <img className="standby-background" src={background} alt="" onError={() => setBackground("")} />}
    <div className="standby-return">
      <span>待机显示</span>
      <Button onClick={dismiss}>返回应用</Button>
    </div>
  </dialog></AppPortal>;
}
