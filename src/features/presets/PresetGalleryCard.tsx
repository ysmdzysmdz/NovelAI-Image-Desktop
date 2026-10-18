import { useEffect, useRef, useState } from "react";
import { Button } from "../../components/ui";
import { Icon } from "../../components/icons";
import { confirmAction } from "../../components/confirm";
import { defaultPresetGalleryLink, presetGalleryText, validatePresetGalleryLink } from "../../shared/preset-gallery";
import { droppedImagePaths, hasDraggedFiles } from "../../shared/images/drag-drop";
import { openPresetImagePreview } from "../../shared/images/open-preset-image-preview";
import { desktopUiText } from "../../shared/i18n";
import type { AppLanguage, PresetGallery } from "../../shared/types";

export function PresetGalleryCard({ presetId, prompt, language, addImages, reveal, recycle }: {
  presetId: string; prompt: string; language: AppLanguage; addImages: string; reveal: string; recycle: string;
}) {
  const text = presetGalleryText(language);
  const [gallery, setGallery] = useState<PresetGallery>({ rows: [] });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [dragging, setDragging] = useState("");
  const alive = useRef(true);
  const working = useRef(false);
  const link = gallery.link ?? defaultPresetGalleryLink(prompt);

  useEffect(() => {
    alive.current = true;
    setLoading(true);
    let cancelled = false;
    void (async () => {
      let data = await window.naiDesktop.readPresetGallery(presetId);
      if (cancelled) return;
      const defaultLink = defaultPresetGalleryLink(prompt);
      if (data.link === undefined || (data.linkIsDefault && data.link !== defaultLink)) {
        data = await window.naiDesktop.savePresetGalleryLink(presetId, defaultLink, true);
      }
      if (cancelled) return;
      if (!data.rows.length) data = await window.naiDesktop.addPresetGalleryRow(presetId);
      if (!cancelled) setGallery(data);
    })().catch(error => { if (!cancelled) setError(String(error)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; alive.current = false; };
  }, [presetId, prompt]);

  async function run(operation: () => Promise<PresetGallery>) {
    if (working.current || loading) return;
    working.current = true;
    setBusy(true);
    setError("");
    try {
      const next = await operation();
      if (alive.current) setGallery(next);
    } catch (error) {
      if (alive.current) setError(error instanceof Error ? error.message : String(error));
    } finally {
      working.current = false;
      if (alive.current) setBusy(false);
    }
  }

  function saveLink() {
    let value: string;
    try { value = validatePresetGalleryLink(draft); }
    catch { setError(text.invalidLink); return; }
    void run(async () => {
      const data = await window.naiDesktop.savePresetGalleryLink(presetId, value);
      if (alive.current) setEditing(false);
      return data;
    });
  }

  const disabled = loading || busy;
  return <section className="preset-gallery-card" aria-busy={disabled}>
    <form className="preset-gallery-link" onSubmit={event => { event.preventDefault(); saveLink(); }}>
      {editing ? <input autoFocus type="url" aria-label={text.gallery} value={draft} disabled={disabled}
        onChange={event => setDraft(event.target.value)} onKeyDown={event => {
          if (event.key === "Enter" && event.nativeEvent.isComposing) event.preventDefault();
          if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setEditing(false); }
        }} />
        : <a href={link} title={link} onClick={event => {
          event.preventDefault();
          void window.naiDesktop.openExternal(link).catch(error => setError(String(error)));
        }}>{link}</a>}
      <Button type="button" variant="secondary" disabled={disabled} onClick={() => {
        if (editing) saveLink();
        else { setDraft(link); setEditing(true); setError(""); }
      }}><Icon name={editing ? "check" : "draw"} />{editing ? text.done : text.edit}</Button>
    </form>
    {error && <p className="preset-gallery-error" role="alert">{error}</p>}
    {gallery.rows.map((row, rowIndex) => <section key={row.id}
      className={`positive-preset-images preset-gallery-row${dragging === row.id ? " dragging" : ""}`}
      tabIndex={0} data-image-paste="drop" data-image-paste-multiple="true"
      onDragOver={event => {
        if (!hasDraggedFiles(event.dataTransfer) || disabled) return;
        event.preventDefault(); event.dataTransfer.dropEffect = "copy"; setDragging(row.id);
      }}
      onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(""); }}
      onDrop={event => {
        event.preventDefault(); setDragging("");
        if (disabled) return;
        const paths = droppedImagePaths(event.dataTransfer, 3 - row.images.length);
        if (paths.length) void run(() => window.naiDesktop.importPresetGalleryImages(presetId, row.id, paths));
      }}>
      <header>
        <div><strong>{text.row.replace("{n}", String(rowIndex + 1))}</strong><small>{row.images.length}/3</small></div>
        <div className="preset-manager-image-toolbar">
          <Button type="button" variant="secondary" disabled={disabled} onClick={() => {
            void window.naiDesktop.openPresetGalleryDirectory(presetId).catch(error => setError(String(error)));
          }}><Icon name="folderOpen" />{reveal}</Button>
          <Button type="button" variant="secondary" disabled={disabled || row.images.length >= 3}
            onClick={() => void run(() => window.naiDesktop.importPresetGalleryImages(presetId, row.id))}><Icon name="plus" />{addImages}</Button>
          <Button type="button" variant="ghost" disabled={disabled} aria-label={text.removeRow} title={text.removeRow}
            onClick={() => void run(async () => {
              if (row.images.length && !await confirmAction(text.removeRowConfirm)) return gallery;
              return window.naiDesktop.deletePresetGalleryRow(presetId, row.id);
            })}><Icon name="trash" /></Button>
        </div>
      </header>
      {row.images.length ? <div className="positive-preset-image-row">
        {row.images.map((image, index) => <article key={image.id} className="positive-preset-image-card">
          <button type="button" className="positive-preset-large-preview" title={image.name}
            onClick={() => void openPresetImagePreview(row.images, index)}><img src={image.fileUrl} alt={image.name} loading="lazy" /></button>
          <button type="button" className="positive-preset-image-remove" aria-label={`${recycle}: ${image.name}`} title={recycle} disabled={disabled}
            onClick={() => void run(() => window.naiDesktop.deletePresetGalleryImage(presetId, row.id, image.id))}><Icon name="trash" /></button>
        </article>)}
      </div> : <button type="button" className="positive-preset-image-empty" disabled={disabled}
        onClick={() => void run(() => window.naiDesktop.importPresetGalleryImages(presetId, row.id))}>
        <Icon name="images" /><strong>{text.empty}</strong>
      </button>}
    </section>)}
    <Button type="button" variant="secondary" className="preset-gallery-add-row" disabled={disabled}
      onClick={() => void run(() => window.naiDesktop.addPresetGalleryRow(presetId))}><Icon name="plus" />{text.addRow}</Button>
    {loading && <span role="status">{desktopUiText(language, "common.loading")}</span>}
  </section>;
}
