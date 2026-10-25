import { useCallback, useEffect, useRef, useState } from "react";
import { AppPortal, Button } from "../../components/ui";
import { desktopUiText } from "../../shared/i18n";
import type { GenerationLogRecord } from "../../shared/types";
import { useAppStore } from "../../app/store";

export function GenerationLogDialog({ onClose }: { onClose: () => void }) {
  const language = useAppStore((state) => state.settings?.language);
  const loggingEnabled = useAppStore((state) => state.settings?.loggingEnabled !== false);
  const isGenerating = useAppStore((state) => state.isGenerating);
  const t = (key: string) => desktopUiText(language, `generationLog.${key}`);
  const [records, setRecords] = useState<GenerationLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const dialog = useRef<HTMLDivElement>(null);
  const revision = useRef(0);
  const load = useCallback(async () => {
    const current = ++revision.current;
    setLoading(true);
    try {
      const next = await window.naiDesktop.readGenerationLogs();
      if (current !== revision.current) return;
      setRecords(next);
      setFailed(false);
    } catch {
      if (current === revision.current) setFailed(true);
    } finally {
      if (current === revision.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    return () => { revision.current++; };
  }, [load, isGenerating]);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(); }
      if (event.key !== "Tab") return;
      const buttons = dialog.current?.querySelectorAll<HTMLElement>("button:not(:disabled), [tabindex='0']");
      if (!buttons?.length) return;
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog.current)) {
        event.preventDefault(); first.focus();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => { document.removeEventListener("keydown", onKey, true); previous?.focus(); };
  }, [onClose]);

  return <AppPortal>
    <div className="modal-backdrop generation-log-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="generation-log-dialog" role="dialog" aria-modal="true" aria-labelledby="generation-log-title" tabIndex={-1} ref={dialog}>
        <header>
          <div><h2 id="generation-log-title">{t("title")}</h2><p>{t("subtitle")}</p></div>
          <div className="generation-log-actions">
            <Button disabled={loading} onClick={() => void load()}>{t("refresh")}</Button>
            <Button onClick={onClose}>{t("close")}</Button>
          </div>
        </header>
        {!loggingEnabled && <p className="generation-log-note" role="status">{t("disabled")}</p>}
        {failed && <p className="generation-log-note" role="alert">{t("error")}</p>}
        <div className="generation-log-table-scroll" tabIndex={0} aria-label={t("subtitle")} aria-busy={loading}>
          <table className="generation-log-table">
            <thead><tr>{["status", "time", "seed", "model", "style", "paths", "anlas", "duration", "detail"].map((key) => <th scope="col" key={key}>{t(key)}</th>)}</tr></thead>
            <tbody>
              {records.map((record) => <tr key={record.id}>
                <td><span className={`generation-log-status ${record.status}`}>{t(record.status)}</span></td>
                <td><time dateTime={record.timestamp}>{new Date(record.timestamp).toLocaleString(language)}</time></td>
                <td className="generation-log-seed">{record.seed}</td>
                <td><div>{record.model}</div><small>{record.width} × {record.height} · {record.steps} steps</small></td>
                <td className="generation-log-style">{record.stylePrompt || "—"}</td>
                <td className="generation-log-paths">{record.imagePaths.length ? record.imagePaths.map((path) => <div key={path}>{path}</div>) : "—"}</td>
                <td className="generation-log-anlas">{record.anlasSpent ?? t("anlasUnavailable")}</td>
                <td>{(record.durationMs / 1000).toFixed(1)} s</td>
                <td className="generation-log-detail">{record.deliveryFailure && <strong>{desktopUiText(language, record.deliveryFailure === "not_sent" ? "canvas.notSentTitle" : "canvas.unknownTitle")} · </strong>}{record.message}</td>
              </tr>)}
              {!records.length && <tr><td colSpan={9} className="generation-log-empty">{loading ? t("loading") : failed ? t("error") : t("empty")}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </AppPortal>;
}
