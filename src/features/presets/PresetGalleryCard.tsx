import { useEffect, useRef, useState } from "react";
import { MdArrowDownward, MdArrowUpward } from "react-icons/md";
import { Button } from "../../components/ui";
import { Icon } from "../../components/icons";
import { confirmAction } from "../../components/confirm";
import { defaultPresetGalleryLink, presetGalleryDateLink, presetGalleryText, validatePresetGalleryLink } from "../../shared/preset-gallery";
import { droppedImagePaths, hasDraggedFiles } from "../../shared/images/drag-drop";
import { PresetImageRow } from "./PresetImageRow";
import { desktopUiText } from "../../shared/i18n";
import type { AppLanguage, PresetGallery } from "../../shared/types";

function GalleryRowName({ name, fallback, disabled, language, onSave }: {
  name: string; fallback: string; disabled: boolean; language: AppLanguage; onSave: (name: string) => void;
}) {
  const text = presetGalleryText(language);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const editingRef = useRef(false);

  function startEditing() {
    if (disabled) return;
    setDraft(name || fallback);
    editingRef.current = true;
    setEditing(true);
  }

  function finishEditing(save: boolean) {
    if (!editingRef.current) return;
    editingRef.current = false;
    setEditing(false);
    if (save && draft.trim() !== name) onSave(draft);
  }

  return editing ? <input className="preset-gallery-row-name-input" autoFocus aria-label={text.rowName}
    value={draft} disabled={disabled} onFocus={event => event.currentTarget.select()}
    onChange={event => setDraft(event.target.value)} onBlur={() => finishEditing(true)}
    onKeyDown={event => {
      if (event.nativeEvent.isComposing) return;
      if (event.key === "Enter" || event.key === "Escape") {
        event.preventDefault(); event.stopPropagation(); finishEditing(event.key === "Enter");
      }
    }} />
    : <button type="button" className="preset-gallery-row-name" disabled={disabled} title={text.renameRow}
      onDoubleClick={startEditing} onKeyDown={event => {
        if (event.key === "Enter" || event.key === "F2") { event.preventDefault(); event.stopPropagation(); startEditing(); }
      }}>{name || fallback}</button>;
}

export function PresetGalleryCard({ presetId, prompt, language, addImages, onRowCountChange }: {
  presetId: string; prompt: string; language: AppLanguage; addImages: string;
  onRowCountChange: (count: number) => void;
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
  const links = [
    { label: "All", href: link },
    { label: "2月前", href: presetGalleryDateLink(link, "<") },
    { label: "2月后", href: presetGalleryDateLink(link, ">") },
  ];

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
      if (!cancelled) {
        setGallery(data);
        onRowCountChange(data.rows.length);
      }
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
      if (alive.current) {
        setGallery(next);
        onRowCountChange(next.rows.length);
      }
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
      <div className="preset-gallery-links">
        {links.map(({ label, href }, index) => editing && index === 0 ? <input key={label} autoFocus type="url" aria-label={text.gallery} value={draft} disabled={disabled}
          onChange={event => setDraft(event.target.value)} onKeyDown={event => {
            if (event.key === "Enter" && event.nativeEvent.isComposing) event.preventDefault();
            if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setEditing(false); }
          }} />
          : <a key={label} href={href} title={href} onClick={event => {
            event.preventDefault();
            void window.naiDesktop.openExternal(href).catch(error => setError(String(error)));
          }}>{label}</a>)}
      </div>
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
        <div className="preset-gallery-row-heading">
          <GalleryRowName name={row.name} fallback={text.row.replace("{n}", String(rowIndex + 1))}
            disabled={disabled} language={language}
            onSave={name => void run(() => window.naiDesktop.savePresetGalleryRowName(presetId, row.id, name))} />
          <small>{row.images.length}/3</small>
        </div>
        <div className="preset-manager-image-toolbar">
          <Button type="button" variant="secondary" className="preset-gallery-move-row"
            disabled={disabled || rowIndex === 0} aria-label={text.moveRowUp} title={text.moveRowUp}
            onClick={() => void run(() => window.naiDesktop.movePresetGalleryRow(presetId, row.id, -1))}>
            <MdArrowUpward className="ui-icon" aria-hidden="true" focusable="false" />
          </Button>
          <Button type="button" variant="secondary" className="preset-gallery-move-row"
            disabled={disabled || rowIndex === gallery.rows.length - 1} aria-label={text.moveRowDown} title={text.moveRowDown}
            onClick={() => void run(() => window.naiDesktop.movePresetGalleryRow(presetId, row.id, 1))}>
            <MdArrowDownward className="ui-icon" aria-hidden="true" focusable="false" />
          </Button>
          <Button type="button" variant="secondary" disabled={disabled || row.images.length >= 3}
            onClick={() => void run(() => window.naiDesktop.importPresetGalleryImages(presetId, row.id))}><Icon name="plus" />{addImages}</Button>
          <Button type="button" variant="ghost" disabled={disabled} aria-label={text.removeRow} title={text.removeRow}
            onClick={() => void run(async () => {
              if (row.images.length && !await confirmAction(text.removeRowConfirm)) return gallery;
              return window.naiDesktop.deletePresetGalleryRow(presetId, row.id);
            })}><Icon name="trash" /></Button>
        </div>
      </header>
      {row.images.length ? <PresetImageRow scope={`${presetId}:${row.id}`} images={row.images}
        language={language} disabled={disabled} onError={setError}
        onDelete={image => run(() => window.naiDesktop.deletePresetGalleryImage(presetId, row.id, image.id))}
        onReorder={images => void run(() => window.naiDesktop.reorderPresetGalleryImages(presetId, row.id, images.map(image => image.id)))}
      /> : <button type="button" className="positive-preset-image-empty" disabled={disabled}
        onClick={() => void run(() => window.naiDesktop.importPresetGalleryImages(presetId, row.id))}>
        <Icon name="images" /><strong>{text.empty}</strong>
      </button>}
    </section>)}
    <Button type="button" variant="secondary" className="preset-gallery-add-row" disabled={disabled}
      onClick={() => void run(() => window.naiDesktop.addPresetGalleryRow(presetId))}><Icon name="plus" />{text.addRow}</Button>
    {loading && <span role="status">{desktopUiText(language, "common.loading")}</span>}
  </section>;
}
