import { useEffect, useState } from "react";
import { Button, Toggle } from "../../components/ui";
import { useAppStore } from "../../app/store";
import { enterStandby } from "../../app/StandbyDisplay";

export function StandbySettings() {
  const settings = useAppStore(state => state.settings);
  const path = useAppStore(state => state.settings?.standbyBackgroundImage);
  const refreshSettings = useAppStore(state => state.refreshSettings);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [previewMode, setPreviewMode] = useState("background");
  useEffect(() => {
    let active = true;
    void window.naiDesktop.getStandbyPreviewStatus().then(status => { if (active) setPreviewMode(status.mode); }).catch(() => { if (active) setPreviewMode("hidden"); });
    void window.naiDesktop.getStandbyBackground().then(value => { if (active) setUrl(value); }).catch(() => { if (active) setUrl(""); });
    return () => { active = false; };
  }, [path, settings?.standbyEnabled]);
  async function change(clear: boolean) {
    setBusy(true); setError("");
    try {
      if (clear) await window.naiDesktop.setSetting("standbyBackgroundImage", "");
      else if (await window.naiDesktop.selectStandbyBackground() === null) return;
      await refreshSettings();
    } catch (error) { setError(String(error)); }
    finally { setBusy(false); }
  }
  async function toggle(value: boolean) {
    setBusy(true); setError("");
    try { await window.naiDesktop.setSetting("standbyEnabled", value); await refreshSettings(); }
    catch (error) { setError(String(error)); }
    finally { setBusy(false); }
  }
  return <div className="settings-span-12 field">
    <Toggle label="启用待机显示" checked={settings?.standbyEnabled !== false} disabled={busy} onChange={value => void toggle(value)} />
    {previewMode === "hidden" && <p role="status">系统预览背景暂不可用，已改为隐藏窗口预览。</p>}
    {url && <img className="standby-settings-preview" src={url} alt="待机背景预览" onError={() => setUrl("")} />}
    <div className="row-actions">
      <Button disabled={busy} onClick={() => void change(false)}>选择背景图片</Button>
      <Button disabled={busy || !path} onClick={() => void change(true)}>恢复纯色背景</Button>
      <Button onClick={enterStandby}>预览待机显示</Button>
    </div>
    <small className="field-hint">背景图片居中铺满；图片不可用时显示纯色背景。</small>
    {error && <p role="alert">{error}</p>}
  </div>;
}
