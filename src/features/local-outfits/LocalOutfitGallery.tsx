import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useAppStore } from "../../app/store";
import { Icon } from "../../components/icons";
import { Button, SelectMenu } from "../../components/ui";
import { desktopUiText } from "../../shared/i18n";
import { OUTFIT_COLLECTIONS, type LocalOutfit, type OutfitCollection } from "../../shared/local-outfit";
import { OutfitDetail } from "./OutfitDetail";

const PAGE_SIZE = 60;
const adultCategories = new Set(["内衣・睡衣", "性感穿搭"]);
type Scope = "all" | OutfitCollection;
type Library = { collection: OutfitCollection; rows: LocalOutfit[] | null };

export function LocalOutfitGallery({ onClose }: { onClose: () => void }) {
  const language = useAppStore(state => state.settings?.language);
  const t = (key: string) => desktopUiText(language, key);
  const [libraries, setLibraries] = useState<Library[]>([]);
  const [scope, setScope] = useState<Scope>("all");
  const [category, setCategory] = useState("");
  const [tag, setTag] = useState("");
  const [query, setQuery] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<LocalOutfit | null>(null);
  const scroll = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    void Promise.all(OUTFIT_COLLECTIONS.map(async collection => {
      try { return { collection, rows: await window.naiDesktop.listLocalOutfits(collection) }; }
      catch { return { collection, rows: null }; }
    })).then(loaded => { if (!cancelled) setLibraries(loaded); });
    return () => { cancelled = true; };
  }, [attempt]);

  useLayoutEffect(() => { if (scroll.current) scroll.current.scrollTop = 0; }, [scope, category, tag, query, page]);
  const visibleLibraries = useMemo(() => libraries.filter(lib => scope === "all" || lib.collection === scope), [libraries, scope]);
  const failed = visibleLibraries.some(lib => lib.rows === null);
  const outfits = useMemo(() => visibleLibraries.flatMap(lib => lib.rows ?? []), [visibleLibraries]);
  const categories = useMemo(() => [...new Set(outfits.map(outfit => outfit.category))], [outfits]);
  const tagOptions = useMemo(() => [
    { value: "", label: desktopUiText(language, "outfit.allTags") },
    ...[...new Set(outfits.flatMap(outfit => outfit.tags))].map(value => ({ value, label: value })),
  ], [outfits, language]);

  const { matches, counts, total } = useMemo(() => {
    const words = query.normalize("NFKC").toLowerCase().split(/[\s,、]+/).filter(Boolean);
    const counts = new Map<string, number>();
    const matches: LocalOutfit[] = [];
    let total = 0;
    for (const outfit of outfits) {
      if (tag && !outfit.tags.includes(tag)) continue;
      if (!words.every(word => outfit.searchText.includes(word))) continue;
      total++;
      counts.set(outfit.category, (counts.get(outfit.category) ?? 0) + 1);
      if (!category || category === outfit.category) matches.push(outfit);
    }
    return { matches, counts, total };
  }, [outfits, tag, query, category]);

  const pages = Math.ceil(matches.length / PAGE_SIZE);
  function changeScope(next: Scope) {
    const rows = libraries.find(lib => lib.collection === next)?.rows;
    if (rows && category && !rows.some(row => row.category === category)) setCategory("");
    if (rows && tag && !rows.some(row => row.tags.includes(tag))) setTag("");
    setScope(next);
    setPage(0);
  }
  function reset() {
    setScope("all"); setCategory(""); setTag(""); setQuery(""); setPage(0);
  }

  return <div className="inspiration-panel outfit-panel">
    <div className="translation-toolbar">
      <button type="button" onClick={onClose} aria-label={t("common.close")}><Icon name="close" /></button>
      <span>{t("portrait.outfits")}</span>
    </div>
    <div className="portrait-filters">
      <div className="portrait-chips outfit-collections" role="group" aria-label={t("portrait.outfits")}>
        <button type="button" aria-pressed={scope === "all"} onClick={() => changeScope("all")}>{t("inspiration.all")}</button>
        {OUTFIT_COLLECTIONS.map(value => <button key={value} type="button" aria-pressed={value === scope}
          onClick={() => changeScope(value)}>{t("outfit." + value)}</button>)}
      </div>
      {libraries.length > 0 && !failed && <>
        <div className="portrait-chips outfit-categories" role="group" aria-label={t("outfit.allCategories")}>
          <button type="button" aria-pressed={!category} onClick={() => { setCategory(""); setPage(0); }}>{t("outfit.allCategories")} ({total})</button>
          {categories.map(value => <button type="button" key={value} aria-pressed={category === value}
            onClick={() => { setCategory(value); setPage(0); }}>{value} ({counts.get(value) ?? 0}){adultCategories.has(value) && " · 18+"}</button>)}
        </div>
        <div className="portrait-search">
          <label><Icon name="search" /><input type="search" value={query} placeholder={t("outfit.search")} aria-label={t("outfit.search")}
            onChange={event => { setQuery(event.target.value); setPage(0); }} /></label>
          <SelectMenu value={tag} options={tagOptions} ariaLabel={t("outfit.allTags")} onChange={value => { setTag(value); setPage(0); }} />
          <Button disabled={scope === "all" && !category && !tag && !query && !page} onClick={reset}>{t("common.reset")}</Button>
        </div>
      </>}
    </div>
    {!libraries.length || failed ? <div className="portrait-status" role="status">
      {failed ? <>{t("localGallery.unavailable")} <Button onClick={() => { setLibraries([]); setPage(0); setAttempt(n => n + 1); }}>{t("common.retry")}</Button></> : t("common.loading")}
    </div> : <>
      <div ref={scroll} className="portrait-results">
        {matches.length ? <div className="portrait-grid">
          {matches.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(outfit =>
            <button type="button" key={outfit.id} className="portrait-card outfit-card" aria-haspopup="dialog" onClick={() => setSelected(outfit)}>
              <span className="portrait-thumb">
                <img loading="lazy" decoding="async" src={outfit.thumbnailUrl} alt="" />
                <span className="outfit-category">{outfit.category}</span>
              </span>
              <strong>{outfit.name}</strong>
            </button>)}
        </div> : <p className="portrait-status" role="status">{t("inspiration.noResults")}</p>}
      </div>
      {pages > 1 && <div className="portrait-pages">
        <Button disabled={page === 0} onClick={() => setPage(page - 1)}>{t("inspiration.previous")}</Button>
        <span>{page + 1} / {pages}</span>
        <Button disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>{t("inspiration.next")}</Button>
      </div>}
    </>}
    {selected && <OutfitDetail outfit={selected} onClose={() => setSelected(null)} />}
  </div>;
}
