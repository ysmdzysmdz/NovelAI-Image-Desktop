import { useEffect, useId, useRef, useState } from "react";
import { useAppStore } from "../../app/store";
import { Icon } from "../../components/icons";
import { AppPortal, Button } from "../../components/ui";
import { desktopUiText } from "../../shared/i18n";
import { DEFAULT_GENERATION_TAG_BLOCK, type GenerationTagBlockRule } from "./generation-tag-block";

export function GenerationTagBlockSettings() {
  const settings = useAppStore(state => state.settings);
  const rule = settings?.generationTagBlock ?? DEFAULT_GENERATION_TAG_BLOCK;
  const t = (key: string) => desktopUiText(settings?.language, key);
  const [draft, setDraft] = useState<GenerationTagBlockRule | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const editing = draft !== null;

  useEffect(() => {
    if (!editing) return;
    const dialog = dialogRef.current;
    dialog?.showModal();
    dialog?.querySelector("textarea")?.focus();
    return () => dialog?.close();
  }, [editing]);

  function closeEditor() {
    if (saving) return;
    setDraft(null);
    setError("");
  }

  async function save(next: GenerationTagBlockRule, close = false) {
    setSaving(true);
    setError("");
    try {
      const saved = await window.naiDesktop.setSetting("generationTagBlock", next);
      useAppStore.setState(state => ({
        settings: state.settings && { ...state.settings, generationTagBlock: saved ?? next },
        generationTagBlockNotice: null,
      }));
      if (close) setDraft(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSaving(false);
    }
  }

  return <section className="normalize-auto-options" aria-label={t("normalize.generationBlock")}>
    <h3 className="normalize-section-title">{t("normalize.generationBlock")}</h3>
    <div className="normalize-block-controls">
      <label className="checkbox-line">
        <input type="checkbox" checked={rule.enabled} disabled={!settings || saving}
          onChange={event => void save({ ...rule, enabled: event.target.checked })} />
        <span>{t("normalize.blockedTags")}</span>
      </label>
      <Button type="button" disabled={!settings || saving} aria-haspopup="dialog" onClick={() => { setError(""); setDraft(rule); }}>
        {t("normalize.blockedTagsEdit")}
      </Button>
    </div>
    <label className="checkbox-line">
      <input type="checkbox" checked={rule.checkCharacterPairs} disabled={!settings || saving}
        onChange={event => void save({ ...rule, checkCharacterPairs: event.target.checked })} />
      <span>{t("normalize.checkCharacterPairs")}</span>
    </label>
    {!editing && error && <p role="alert">{error}</p>}
    {draft && <AppPortal>
      <dialog ref={dialogRef} className="modal normalize-modal normalize-block-dialog" aria-labelledby={titleId}
        onCancel={event => { event.preventDefault(); closeEditor(); }}>
        <header>
          <h2 id={titleId}>{t("normalize.blockedTags")}</h2>
          <button type="button" aria-label={t("common.close")} disabled={saving} onClick={closeEditor}><Icon name="close" /></button>
        </header>
        <div className="normalize-body">
          <label className="field">
            <span>{t("normalize.blockedTags")}</span>
            <textarea rows={3} value={draft.tags} disabled={saving} placeholder={t("normalize.blockedTagsPlaceholder")}
              onChange={event => setDraft({ ...draft, tags: event.target.value })} />
          </label>
          <label className="field">
            <span>{t("normalize.blockedTagsReason")}</span>
            <textarea rows={2} value={draft.reason} disabled={saving} onChange={event => setDraft({ ...draft, reason: event.target.value })} />
          </label>
          {error && <p role="alert">{error}</p>}
        </div>
        <footer>
          <Button type="button" disabled={saving} onClick={closeEditor}>{t("common.cancel")}</Button>
          <Button type="button" variant="primary" disabled={saving} onClick={() => void save(draft, true)}>{t("normalize.blockedTagsSave")}</Button>
        </footer>
      </dialog>
    </AppPortal>}
  </section>;
}
