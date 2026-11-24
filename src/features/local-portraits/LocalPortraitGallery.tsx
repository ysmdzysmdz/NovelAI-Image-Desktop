import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useAppStore } from "../../app/store";
import { Icon } from "../../components/icons";
import { PreviewImageViewer } from "../../components/PreviewImageViewer";
import { Button, SelectMenu } from "../../components/ui";
import { desktopUiFormat, desktopUiText } from "../../shared/i18n";
import type { LocalPortrait } from "../../shared/local-portrait";

const PAGE_SIZE = 60;

function PortraitBadges({ portrait }: { portrait: LocalPortrait }) {
  return <span className="portrait-badges"><span>{portrait.section}</span><span>{portrait.length}</span></span>;
}

function PortraitDetail({ portrait, onClose }: { portrait: LocalPortrait; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const language = useAppStore(state => state.settings?.language);
  const t = (key: string) => desktopUiText(language, key);
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  return <dialog ref={dialog} className="portrait-dialog" aria-labelledby="portrait-detail-title"
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === dialog.current) onClose(); }}>
    <div className="portrait-detail">
      <PreviewImageViewer images={[{ src: portrait.imageUrl, alt: portrait.title }]} index={0} showNavigation={false} onIndex={() => {}} clickToZoom />
      <section className="portrait-detail-info">
        <header>
          <PortraitBadges portrait={portrait} />
          <button type="button" className="btn btn-ghost" aria-label={t("common.close")} onClick={onClose}><Icon name="close" /></button>
        </header>
        <h2 id="portrait-detail-title">{portrait.title}</h2>
        <dl>
          <dt>{t("portrait.style")}</dt><dd>{portrait.style}</dd>
          <dt>{t("portrait.size")}</dt><dd>{portrait.width} × {portrait.height}</dd>
        </dl>
      </section>
    </div>
  </dialog>;
}

export function LocalPortraitGallery({ active, onClose }: { active: boolean; onClose: () => void }) {
  const language = useAppStore(state => state.settings?.language);
  const t = (key: string) => desktopUiText(language, key);
  const [portraits, setPortraits] = useState<LocalPortrait[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  const [section, setSection] = useState("");
  const [length, setLength] = useState("");
  const [style, setStyle] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<LocalPortrait | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const scroll = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    window.naiDesktop.listLocalPortraits().then(rows => {
      if (!cancelled) { setPortraits(rows); setStatus("ready"); }
    }).catch(() => { if (!cancelled) setStatus("error"); });
    return () => { cancelled = true; };
  }, [attempt]);
  useEffect(() => { if (active) search.current?.focus(); }, [active, status]);
  useLayoutEffect(() => { if (scroll.current) scroll.current.scrollTop = 0; }, [query, section, length, style, page]);

  const catalog = useMemo(() => ({
    sections: [...new Set(portraits.map(row => row.section))],
    lengths: [...new Set(portraits.map(row => row.length))],
    styles: [...new Set(portraits.map(row => row.style))],
  }), [portraits]);
  const styleOptions = useMemo(() => [
    { value: "", label: desktopUiFormat(language, "portrait.allStyles", { count: catalog.styles.length }) },
    ...catalog.styles.map(value => ({ value, label: value })),
  ], [catalog.styles, language]);
  const results = useMemo(() => {
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const candidates = portraits.filter(row => (!style || row.style === style) && tokens.every(token => row.search.includes(token)));
    const sections = new Map<string, number>(), lengths = new Map<string, number>();
    const matches = candidates.filter(row => {
      const inSection = !section || row.section === section;
      const inLength = !length || row.length === length;
      if (inLength) sections.set(row.section, (sections.get(row.section) ?? 0) + 1);
      if (inSection) lengths.set(row.length, (lengths.get(row.length) ?? 0) + 1);
      return inSection && inLength;
    });
    return { matches, sections, lengths, total: candidates.length };
  }, [portraits, query, section, length, style]);
  const pageCount = Math.ceil(results.matches.length / PAGE_SIZE);
  function clearFilters() {
    setSection(""); setLength(""); setStyle(""); setQuery(""); setPage(0);
  }

  return <div className="inspiration-panel portrait-panel">
    <div className="translation-toolbar">
      <button type="button" onClick={onClose} aria-label={t("common.close")}><Icon name="close" /></button>
      <span>{t("portrait.title")}</span>
    </div>
    {status !== "ready" ? <div className="portrait-status" role="status">
      {status === "loading" ? t("common.loading") : <>{t("localGallery.unavailable")} <Button onClick={() => setAttempt(value => value + 1)}>{t("common.retry")}</Button></>}
    </div> : <>
      <div className="portrait-filters">
        <div className="portrait-chips">
          <button type="button" aria-pressed={!section && !length} onClick={() => { setSection(""); setLength(""); setPage(0); }}>{t("portrait.all")} ({results.total})</button>
          {catalog.sections.map(value => <button type="button" key={value} aria-pressed={section === value}
            onClick={() => { setSection(section === value ? "" : value); setPage(0); }}>{value} ({results.sections.get(value) ?? 0})</button>)}
          {catalog.lengths.map(value => <button type="button" key={value} aria-pressed={length === value}
            onClick={() => { setLength(length === value ? "" : value); setPage(0); }}>{value} ({results.lengths.get(value) ?? 0})</button>)}
        </div>
        <div className="portrait-search">
          <label><Icon name="search" /><input ref={search} type="search" value={query} placeholder={t("portrait.search")} aria-label={t("portrait.search")}
            onChange={event => { setQuery(event.target.value); setPage(0); }} /></label>
          <SelectMenu value={style} options={styleOptions} ariaLabel={t("portrait.style")} onChange={value => { setStyle(value); setPage(0); }} />
          <Button disabled={!section && !length && !style && !query && !page} onClick={clearFilters}>{t("common.reset")}</Button>
        </div>
      </div>
      <div ref={scroll} className="portrait-results">
        {results.matches.length ? <div className="portrait-grid">
          {results.matches.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(row =>
            <button type="button" key={row.id} className="portrait-card" aria-haspopup="dialog" onClick={() => setSelected(row)}>
              <span className="portrait-thumb"><img loading="lazy" decoding="async" src={row.thumbnailUrl} alt="" /><PortraitBadges portrait={row} /></span>
              <strong>{row.style}</strong>
            </button>)}
        </div> : <div className="portrait-status" role="status">
          <span>{t("inspiration.noResults")}</span><Button onClick={clearFilters}>{t("inspiration.clearFilters")}</Button>
        </div>}
      </div>
      {pageCount > 1 && <div className="portrait-pages">
        <Button disabled={page === 0} onClick={() => setPage(page - 1)}>{t("inspiration.previous")}</Button>
        <span>{page + 1} / {pageCount}</span>
        <Button disabled={page + 1 >= pageCount} onClick={() => setPage(page + 1)}>{t("inspiration.next")}</Button>
      </div>}
    </>}
    {active && selected && <PortraitDetail portrait={selected} onClose={() => setSelected(null)} />}
  </div>;
}
