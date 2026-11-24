import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useAppStore } from "../../app/store";
import { Icon } from "../../components/icons";
import { Button, SelectMenu } from "../../components/ui";
import { desktopUiText } from "../../shared/i18n";
import type { LocalPose } from "../../shared/local-pose";
import { PoseDetail } from "./PoseDetail";

const PAGE_SIZE = 60;
const adultSystems = new Set(["全身单人・性感系", "双人缠绵"]);
type PoseMatch = { pose: LocalPose; initialView: number };

export function LocalPoseGallery({ active, onClose }: { active: boolean; onClose: () => void }) {
  const language = useAppStore(state => state.settings?.language);
  const t = (key: string) => desktopUiText(language, key);
  const [poses, setPoses] = useState<LocalPose[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  const [system, setSystem] = useState("");
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<PoseMatch | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const scroll = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    window.naiDesktop.listLocalPoses().then(rows => {
      if (!cancelled) { setPoses(rows); setStatus("ready"); }
    }).catch(() => { if (!cancelled) setStatus("error"); });
    return () => { cancelled = true; };
  }, [attempt]);
  useEffect(() => { if (active) search.current?.focus(); }, [active, status]);
  useLayoutEffect(() => { if (scroll.current) scroll.current.scrollTop = 0; }, [query, system, category, page]);

  const systems = useMemo(() => [...new Set(poses.map(pose => pose.system))], [poses]);
  const categories = useMemo(() => [...new Set(poses.filter(pose => !system || pose.system === system).map(pose => pose.category))]
    .sort((a, b) => a.localeCompare(b, "zh-CN")), [poses, system]);
  const results = useMemo(() => {
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const counts = new Map<string, number>();
    const matches: PoseMatch[] = [];
    let total = 0;
    for (const pose of poses) {
      if (category && pose.category !== category) continue;
      const initialView = pose.views.findIndex(view => tokens.every(token => view.search.includes(token)));
      if (initialView < 0) continue;
      counts.set(pose.system, (counts.get(pose.system) ?? 0) + 1);
      total += 1;
      if (!system || pose.system === system) matches.push({ pose, initialView });
    }
    return { counts, total, matches };
  }, [poses, query, system, category]);
  const pages = Math.ceil(results.matches.length / PAGE_SIZE);
  function chooseSystem(next: string) {
    setSystem(next);
    if (next && category && !poses.some(pose => pose.system === next && pose.category === category)) setCategory("");
    setPage(0);
  }
  function reset() {
    setSystem(""); setCategory(""); setQuery(""); setPage(0);
  }

  return <div className="inspiration-panel pose-panel">
    <div className="translation-toolbar">
      <button type="button" onClick={onClose} aria-label={t("common.close")}><Icon name="close" /></button>
      <span>{t("portrait.poses")}</span>
    </div>
    {status === "ready" ? <>
      <div className="portrait-filters">
        <div className="portrait-chips">
          <button type="button" aria-pressed={!system} onClick={() => chooseSystem("")}>{t("inspiration.all")} ({results.total})</button>
          {systems.map(value => <button type="button" key={value} aria-pressed={system === value} onClick={() => chooseSystem(value)}>
            {value} ({results.counts.get(value) ?? 0}){adultSystems.has(value) && " · 18+"}
          </button>)}
        </div>
        <div className="portrait-search">
          <label><Icon name="search" /><input ref={search} type="search" value={query} placeholder={t("pose.search")} aria-label={t("pose.search")}
            onChange={event => { setQuery(event.target.value); setPage(0); }} /></label>
          <SelectMenu value={category} options={[{ value: "", label: t("pose.allCategories") }, ...categories.map(value => ({ value, label: value }))]}
            ariaLabel={t("pose.category")} onChange={value => { setCategory(value); setPage(0); }} />
          <Button disabled={!system && !query && !category && !page} onClick={reset}>{t("common.reset")}</Button>
        </div>
      </div>
      <div ref={scroll} className="portrait-results">
        {results.matches.length ? <div className="portrait-grid">
          {results.matches.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(match => {
            const { pose } = match;
            return <button type="button" key={pose.id} className="portrait-card pose-card" aria-haspopup="dialog" onClick={() => setSelected(match)}>
              <span className="portrait-thumb"><img loading="lazy" decoding="async" src={pose.views[0].thumbnailUrl} alt="" /></span>
              <strong>{pose.name}</strong>
              <span className="pose-card-meta"><span>{pose.system}</span><span>{pose.category}</span></span>
            </button>;
          })}
        </div> : <div className="portrait-status" role="status">{t("inspiration.noResults")}</div>}
      </div>
      {pages > 1 && <div className="portrait-pages">
        <Button disabled={page === 0} onClick={() => setPage(page - 1)}>{t("inspiration.previous")}</Button>
        <span>{page + 1} / {pages}</span>
        <Button disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>{t("inspiration.next")}</Button>
      </div>}
    </> : <div className="portrait-status" role="status">
      {status === "loading" ? t("common.loading") : <>{t("localGallery.unavailable")} <Button onClick={() => setAttempt(value => value + 1)}>{t("common.retry")}</Button></>}
    </div>}
    {active && selected && <PoseDetail pose={selected.pose} initialView={selected.initialView} onClose={() => setSelected(null)} />}
  </div>;
}
