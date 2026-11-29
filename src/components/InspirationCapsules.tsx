import { externalPromptSources } from "../shared/external-prompt-sources";
import type { TagSuggestion } from "../shared/types";
import { updateExternalSources } from "../features/settings/external-source-settings";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useAppStore } from "../app/store";
import { desktopUiText } from "../shared/i18n";
import { INSPIRATION_SOURCES, promptDataSources, type InspirationSource, type InspirationSearchResult } from "../shared/inspiration";
import { compileInspirationQuery } from "../shared/inspiration-query";
import { Icon } from "./icons";
import { InspirationEditMenu } from "./InspirationEditMenu";
import { Button, SelectMenu } from "./ui";
import type { LocalDataCategory, LocalDataFilterCounts } from "../shared/local-data";
import { useInspirationDatabaseVersion } from "../features/local-data/useInspirationDatabaseVersion";

const EMPTY_FILTER = "\0empty";
const searchFilter = (value: string) => value === EMPTY_FILTER ? null : value || undefined;

export function InspirationCapsules({ onClose, active = true }: { onClose: () => void; active?: boolean }) {
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (active) searchRef.current?.focus(); }, [active]);
  const settings = useAppStore(state => state.settings);
  const databaseVersion = useInspirationDatabaseVersion();
  const language = settings?.language;
  const external = externalPromptSources(settings);
  const externalKey = JSON.stringify(external);
  const [externalResults, setExternalResults] = useState<Record<string, {tags: TagSuggestion[]; status: "loading" | "ready" | "error"}>>({});
  const t = (key: string) => desktopUiText(language, key);
  const [query, setQuery] = useState("");
  const [advancedSearch, setAdvancedSearch] = useState(false);
  const [isComposing, setIsComposing] = useState(false);
  const errorId = useId();
  const hasQuery = !!query.trim();
  const invalidQuery = useMemo(() => advancedSearch && !isComposing && !compileInspirationQuery(query, true), [advancedSearch, isComposing, query]);
  const enabledExternal = advancedSearch ? [] : external.filter(source => source.capsules);
  const configuredSources = useAppStore(state => state.settings?.promptDataSources);
  const sourcesKey = JSON.stringify(promptDataSources(configuredSources));
  const [sources, setSources] = useState<InspirationSource[]>(() => promptDataSources(configuredSources));
  useEffect(() => { setSources(promptDataSources(configuredSources)); setPages({}); }, [sourcesKey]);
  const [pages, setPages] = useState<Partial<Record<InspirationSource, number>>>({});
  const [result, setResult] = useState<InspirationSearchResult | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [attempt, setAttempt] = useState(0);
  const [copyNotice, setCopyNotice] = useState<string | null>(null);
  const [editMenu, setEditMenu] = useState<{ x: number; y: number; source: InspirationSource; values: string[] } | null>(null);
  useEffect(() => { if (!active) setEditMenu(null); }, [active]);
  const [categories, setCategories] = useState<LocalDataCategory[]>([]);
  const [seriesOptions, setSeriesOptions] = useState<{ name: string; count: number }[]>([]);
  const [generalCounts, setGeneralCounts] = useState<LocalDataFilterCounts | null>(null);
  const [characterCounts, setCharacterCounts] = useState<LocalDataFilterCounts | null>(null);
  const [categoryL1, setCategoryL1] = useState("");
  const [categoryL2, setCategoryL2] = useState("");
  const [series, setSeries] = useState("");
  const categoryL1Ref = useRef(categoryL1);
  categoryL1Ref.current = categoryL1;
  const [filtersStatus, setFiltersStatus] = useState<"loading" | "ready" | "error">("loading");
  const secondCounts = categoryL1
    ? generalCounts?.categoryL2ByParent.find(item => item.name === (categoryL1 === EMPTY_FILTER ? "" : categoryL1))
    : { total: generalCounts?.total ?? 0, empty: generalCounts?.emptyCategoryL2 ?? 0 };
  const countLabel = (key: string, count: number | undefined) => `${t(key)} (${count ?? 0})`;
  const hasFilter = (sources.includes("general") && !!(categoryL1 || categoryL2)) || (sources.includes("character") && !!series);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    setFiltersStatus("loading");
    void Promise.all([
      window.naiDesktop.listLocalData({ source: "general", query: "", page: 0 }),
      window.naiDesktop.listLocalData({ source: "character", query: "", page: 0 }),
    ]).then(([general, character]) => {
      if (cancelled) return;
      const nextCategories = general.categories ?? [];
      const nextSeries = character.seriesDetails ?? [];
      setCategories(nextCategories); setSeriesOptions(nextSeries);
      setGeneralCounts(general.filterCounts); setCharacterCounts(character.filterCounts);
      setCategoryL1(current => current === EMPTY_FILTER || nextCategories.some(item => item.name === current) ? current : "");
      setCategoryL2(current => current === EMPTY_FILTER || nextCategories.find(item => item.name === categoryL1Ref.current)?.children.some(item => item.name === current) ? current : "");
      setSeries(current => current === EMPTY_FILTER || nextSeries.some(item => item.name === current) ? current : "");
      setPages({}); setFiltersStatus("ready");
    }).catch(() => { if (!cancelled) setFiltersStatus("error"); });
    return () => { cancelled = true; };
  }, [active, attempt, settings?.localDataDir, databaseVersion]);

  useEffect(() => {
    let cancelled = false;
    setResult(null);
    if (!active || isComposing || invalidQuery || (!hasQuery && !hasFilter) || !sources.length) { setStatus("idle"); return; }
    setStatus("loading");
    const timer = window.setTimeout(() => {
      void window.naiDesktop.searchInspiration({ query, advancedSearch, sources, pages, categoryL1: searchFilter(categoryL1), categoryL2: searchFilter(categoryL2), series: searchFilter(series) }).then(value => {
        if (!cancelled) { setResult(value); setStatus("ready"); }
      }).catch(() => { if (!cancelled) setStatus("error"); });
    }, 180);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [query, advancedSearch, isComposing, invalidQuery, hasQuery, sources, pages, attempt, categoryL1, categoryL2, series, hasFilter, active, settings?.localDataDir, databaseVersion]);

  useEffect(() => {
    let cancelled = false;
    setExternalResults({});
    if (advancedSearch || isComposing || !hasQuery) return;
    const timer = window.setTimeout(() => {
      for (const source of external.filter(item => item.capsules)) {
        setExternalResults(current => ({...current, [source.id]: {tags:[], status:"loading"}}));
        void window.naiDesktop.searchExternalPromptSource(query, source.id, "capsules").then(tags => {
          if (!cancelled) setExternalResults(current => ({...current, [source.id]:{tags,status:"ready"}}));
        }).catch(() => {
          if (!cancelled) setExternalResults(current => ({...current, [source.id]:{tags:[],status:"error"}}));
        });
      }
    }, 180);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [query, advancedSearch, isComposing, hasQuery, externalKey, attempt]);

  async function copyTag(tag: string) {
    try { await navigator.clipboard.writeText(tag); setCopyNotice(null); }
    catch { setCopyNotice("inspiration.copyFailed"); }
  }

  return <div className="inspiration-panel">
    <div className="translation-toolbar">
      <button type="button" onClick={onClose} aria-label={t("common.close")} title={t("common.close")}><Icon name="close" /></button>
      <span>{t("inspiration.title")}</span>
    </div>
    <div className="inspiration-search-controls">
      <div className="inspiration-search-row">
        <Button type="button" className={`stream-preview-toggle${advancedSearch ? " active" : ""}`} role="switch"
          aria-checked={advancedSearch} title={t("inspiration.advancedSearchHelp")}
          onClick={() => { setAdvancedSearch(value => !value); setPages({}); }}>
          {t("inspiration.advancedSearch")}<span className="stream-preview-state" aria-hidden="true"><i /></span>
        </Button>
        <input ref={searchRef} type="search" value={query} placeholder={t("inspiration.placeholder")} aria-label={t("inspiration.placeholder")}
          aria-invalid={invalidQuery || undefined} aria-describedby={invalidQuery ? errorId : undefined}
          onCompositionStart={() => setIsComposing(true)}
          onCompositionEnd={event => {
            setQuery(event.currentTarget.value);
            setPages({});
            setIsComposing(false);
          }}
          onChange={event => { setQuery(event.target.value); setPages({}); }} />
      </div>
      <div className="inspiration-sources">
        {INSPIRATION_SOURCES.map(source => <label key={source}>
          <input type="checkbox" checked={sources.includes(source)} onChange={event => {
            const next = INSPIRATION_SOURCES.filter(item => item === source ? event.target.checked : sources.includes(item));
            setSources(next);
            void window.naiDesktop.setSetting("promptDataSources", next).then(() => useAppStore.getState().refreshSettings()).catch(error => {
              setSources(promptDataSources(configuredSources));
              useAppStore.setState({ toast: error instanceof Error ? error.message : String(error) });
            });
            setPages({});
          }} />
          {t(`inspiration.${source}`)} <small>{source}</small>
        </label>)}
        {external.map(source => <label key={source.id}>
          <input type="checkbox" checked={source.capsules} disabled={advancedSearch} onChange={event => {
            const capsules = event.target.checked;
            void updateExternalSources(items => items.map(item => item.id === source.id ? {...item,capsules} : item));
          }}/>{source.name || "未命名数据源"}
        </label>)}
      </div>
      <div className="inspiration-filters">
        {sources.includes("general") && <>
          <label><span>{t("inspiration.categoryL1")}</span><SelectMenu ariaLabel={t("inspiration.categoryL1")} value={categoryL1} disabled={filtersStatus !== "ready"}
            options={[{ value: "", label: countLabel("inspiration.all", generalCounts?.total) }, { value: EMPTY_FILTER, label: countLabel("inspiration.uncategorized", generalCounts?.emptyCategoryL1) }, ...categories.map(item => ({ value: item.name, label: `${item.name} (${item.count})` }))]}
            onChange={value => { setCategoryL1(value); setCategoryL2(""); setPages({}); }} /></label>
          <label><span>{t("inspiration.categoryL2")}</span><SelectMenu ariaLabel={t("inspiration.categoryL2")} value={categoryL2} disabled={filtersStatus !== "ready"}
            options={[{ value: "", label: countLabel("inspiration.all", secondCounts?.total) }, { value: EMPTY_FILTER, label: countLabel("inspiration.uncategorized", secondCounts?.empty) }, ...(categories.find(item => item.name === categoryL1)?.children ?? []).map(item => ({ value: item.name, label: `${item.name} (${item.count})` }))]}
            onChange={value => { setCategoryL2(value); setPages({}); }} /></label>
        </>}
        {sources.includes("character") && <label><span>{t("inspiration.series")}</span><SelectMenu ariaLabel={t("inspiration.series")} value={series} disabled={filtersStatus !== "ready"}
          options={[{ value: "", label: countLabel("inspiration.all", characterCounts?.total) }, { value: EMPTY_FILTER, label: countLabel("inspiration.noSeries", characterCounts?.emptySeries) }, ...seriesOptions.map(item => ({ value: item.name, label: `${item.name} (${item.count})` }))]}
          onChange={value => { setSeries(value); setPages({}); }} /></label>}
        {hasFilter && <button type="button" onClick={() => { setCategoryL1(""); setCategoryL2(""); setSeries(""); setPages({}); }}>{t("inspiration.clearFilters")}</button>}
      </div>
      {filtersStatus === "error" && <div role="alert">{t("inspiration.filtersError")} <button type="button" onClick={() => setAttempt(value => value + 1)}>{t("common.retry")}</button></div>}
      {copyNotice && <span role="status">{t(copyNotice)}</span>}
    </div>
    <div className="inspiration-results" aria-busy={!invalidQuery && status === "loading"}>
      {invalidQuery ? <p id={errorId} role="status">{t("inspiration.invalidQuery")}</p>
        : !sources.length && !enabledExternal.length ? <p role="status">{t("inspiration.noSources")}</p>
        : !hasQuery && !hasFilter ? <p role="status">{t("inspiration.empty")}</p>
        : status === "loading" ? <p role="status">{t("inspiration.loading")}</p>
        : status === "error" ? <div role="alert"><p>{t("inspiration.error")}</p><button type="button" onClick={() => setAttempt(value => value + 1)}>{t("common.retry")}</button></div>
        : result?.groups.length === 0 && (!hasQuery || !enabledExternal.length) ? <p role="status">{t("inspiration.noResults")}</p> : null}
      {!invalidQuery && result?.groups.map(group => <section key={group.source} className="inspiration-result-group" aria-label={t(`inspiration.${group.source}`)}>
        <header>
          <h3>{t(`inspiration.${group.source}`)} <small>{group.total.toLocaleString()}</small></h3>
          <div className="inspiration-pagination">
            <button type="button" disabled={group.page === 0} onClick={() => setPages(current => ({ ...current, [group.source]: group.page - 1 }))}>{t("inspiration.previous")}</button>
            <span>{group.page + 1} / {Math.ceil(group.total / result.pageSize)}</span>
            <button type="button" disabled={(group.page + 1) * result.pageSize >= group.total} onClick={() => setPages(current => ({ ...current, [group.source]: group.page + 1 }))}>{t("inspiration.next")}</button>
          </div>
        </header>
        <div className="inspiration-result-grid">
          {group.entries.map(entry => <article key={entry.tag} className="inspiration-result-card" tabIndex={0}
            onContextMenu={event => {
              event.preventDefault(); event.stopPropagation();
              event.currentTarget.focus({ preventScroll: true });
              const bounds = event.currentTarget.getBoundingClientRect();
              setEditMenu({ x: event.clientX || bounds.left, y: event.clientY || bounds.top, source: group.source, values: Object.values(entry.fields) });
            }}>
            <div className="inspiration-result-title"><strong>{entry.fields.zh || entry.tag}</strong>
              <button type="button" title={t("inspiration.copy")} aria-label={`${t("inspiration.copy")}: ${entry.tag}`} onClick={() => void copyTag(entry.tag)}><Icon name="copy" /></button>
            </div>
            <code>{entry.tag}</code>
            {entry.fields.notes && <p>{entry.fields.notes}</p>}
            <dl>
              {(["aliases", "series", "looks", "outfit"] as const).map(field => entry.fields[field] && <div key={field}><dt>{t(`inspiration.${field}`)}</dt><dd>{entry.fields[field]}</dd></div>)}
              {(entry.fields.category_l1 || entry.fields.category_l2) && <div><dt>{t("inspiration.category")}</dt><dd>{[entry.fields.category_l1, entry.fields.category_l2].filter(Boolean).join(" / ")}</dd></div>}
            </dl>
          </article>)}
        </div>
      </section>)}
      {hasQuery && !isComposing && enabledExternal.map(source => {
        const result = externalResults[source.id];
        return <section key={source.id} className="inspiration-result-group">
          <header><h3>{source.name || "未命名数据源"}</h3></header>
          {!result || result.status === "loading" ? <p role="status">{t("inspiration.loading")}</p>
            : result.status === "error" ? <p role="alert">{t("inspiration.error")}</p>
            : !result.tags.length ? <p>{t("inspiration.noResults")}</p> : null}
          <div className="inspiration-result-grid">{result?.tags.map(tag => <article key={tag.tag} className="inspiration-result-card">
            <div className="inspiration-result-title"><strong>{tag.tag}</strong><button type="button" title={t("inspiration.copy")} onClick={() => void copyTag(tag.tag)}><Icon name="copy"/></button></div>
            {tag.description && <p>{tag.description}</p>}
          </article>)}</div>
        </section>;
      })}
    </div>
    {active && editMenu && <InspirationEditMenu x={editMenu.x} y={editMenu.y} label={t("inspiration.edit")} onClose={() => setEditMenu(null)}
      onEdit={() => {
        useAppStore.setState({ activeTab: "tools", localDataRequest: { source: editMenu.source, values: editMenu.values } });
        setEditMenu(null); onClose();
      }} />}
  </div>;
}
