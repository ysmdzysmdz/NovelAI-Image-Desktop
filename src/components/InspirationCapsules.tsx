import { externalPromptSources } from "../shared/external-prompt-sources";
import type { TagSuggestion } from "../shared/types";
import { updateExternalSources } from "../features/settings/external-source-settings";
import { useEffect, useRef, useState } from "react";
import { useAppStore } from "../app/store";
import { desktopUiText } from "../shared/i18n";
import { INSPIRATION_SOURCES, promptDataSources, type InspirationSource, type InspirationSearchResult } from "../shared/inspiration";
import { Icon } from "./icons";

export function InspirationCapsules({ onClose, active = true }: { onClose: () => void; active?: boolean }) {
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (active) searchRef.current?.focus(); }, [active]);
  const settings = useAppStore(state => state.settings);
  const language = settings?.language;
  const external = externalPromptSources(settings);
  const externalKey = JSON.stringify(external);
  const [externalResults, setExternalResults] = useState<Record<string, {tags: TagSuggestion[]; status: "loading" | "ready" | "error"}>>({});
  const t = (key: string) => desktopUiText(language, key);
  const [query, setQuery] = useState("");
  const [isComposing, setIsComposing] = useState(false);
  const configuredSources = useAppStore(state => state.settings?.promptDataSources);
  const sourcesKey = JSON.stringify(promptDataSources(configuredSources));
  const [sources, setSources] = useState<InspirationSource[]>(() => promptDataSources(configuredSources));
  useEffect(() => { setSources(promptDataSources(configuredSources)); setPages({}); }, [sourcesKey]);
  const [pages, setPages] = useState<Partial<Record<InspirationSource, number>>>({});
  const [result, setResult] = useState<InspirationSearchResult | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [attempt, setAttempt] = useState(0);
  const [copyNotice, setCopyNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setResult(null);
    if (isComposing || !query.trim() || !sources.length) { setStatus("idle"); return; }
    setStatus("loading");
    const timer = window.setTimeout(() => {
      void window.naiDesktop.searchInspiration({ query, sources, pages }).then(value => {
        if (!cancelled) { setResult(value); setStatus("ready"); }
      }).catch(() => { if (!cancelled) setStatus("error"); });
    }, 180);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [query, isComposing, sources, pages, attempt]);

  useEffect(() => {
    let cancelled = false;
    setExternalResults({});
    if (isComposing || !query.trim()) return;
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
  }, [query, isComposing, externalKey, attempt]);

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
      <input ref={searchRef} type="search" value={query} placeholder={t("inspiration.placeholder")} aria-label={t("inspiration.placeholder")}
        onCompositionStart={() => setIsComposing(true)}
        onCompositionEnd={event => {
          setQuery(event.currentTarget.value);
          setPages({});
          setIsComposing(false);
        }}
        onChange={event => { setQuery(event.target.value); setPages({}); }} />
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
          <input type="checkbox" checked={source.capsules} onChange={event => {
            const capsules = event.target.checked;
            void updateExternalSources(items => items.map(item => item.id === source.id ? {...item,capsules} : item));
          }}/>{source.name || "未命名数据源"}
        </label>)}
      </div>
      {copyNotice && <span role="status">{t(copyNotice)}</span>}
    </div>
    <div className="inspiration-results" aria-busy={status === "loading"}>
      {!sources.length && !external.some(source => source.capsules) ? <p role="status">{t("inspiration.noSources")}</p>
        : !query.trim() ? <p role="status">{t("inspiration.empty")}</p>
        : status === "loading" ? <p role="status">{t("inspiration.loading")}</p>
        : status === "error" ? <div role="alert"><p>{t("inspiration.error")}</p><button type="button" onClick={() => setAttempt(value => value + 1)}>{t("common.retry")}</button></div>
        : result?.groups.length === 0 && !external.some(source => source.capsules) ? <p role="status">{t("inspiration.noResults")}</p> : null}
      {result?.groups.map(group => <section key={group.source} className="inspiration-result-group" aria-label={t(`inspiration.${group.source}`)}>
        <header>
          <h3>{t(`inspiration.${group.source}`)} <small>{group.total.toLocaleString()}</small></h3>
          <div className="inspiration-pagination">
            <button type="button" disabled={group.page === 0} onClick={() => setPages(current => ({ ...current, [group.source]: group.page - 1 }))}>{t("inspiration.previous")}</button>
            <span>{group.page + 1} / {Math.ceil(group.total / result.pageSize)}</span>
            <button type="button" disabled={(group.page + 1) * result.pageSize >= group.total} onClick={() => setPages(current => ({ ...current, [group.source]: group.page + 1 }))}>{t("inspiration.next")}</button>
          </div>
        </header>
        <div className="inspiration-result-grid">
          {group.entries.map(entry => <article key={entry.tag} className="inspiration-result-card">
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
      {external.filter(source => source.capsules && query.trim() && !isComposing).map(source => {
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
  </div>;
}
