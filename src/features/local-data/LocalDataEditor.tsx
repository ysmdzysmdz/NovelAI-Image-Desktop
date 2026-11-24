import { useEffect, useRef, useState } from "react";
import { Button, SelectMenu } from "../../components/ui";
import { INSPIRATION_SOURCES, type InspirationSource } from "../../shared/inspiration";
import { useAppStore } from "../../app/store";
import SeriesManager from "./SeriesManager";
import SeriesSelect from "./SeriesSelect";
import CategoryManager from "./CategoryManager";
import LocalDataFilterBar from "./LocalDataFilters";
import { useInspirationDatabaseVersion } from "./useInspirationDatabaseVersion";
import type { LocalSeriesUpdate, LocalCategoryUpdate, LocalDataFilters, LocalDataPage } from "../../shared/local-data";
import "./local-data.css";

const LABELS: Record<string, string> = { tag: "标签", aliases: "别名", zh: "中文", count: "数量", notes: "说明", category_l1: "一级分类", category_l2: "二级分类", series: "作品系列", looks: "外观", outfit: "服装" };
const NAMES = { artist: "画师", general: "通用", character: "角色" };
export default function LocalDataEditor({ onDirtyChange }: { onBack: () => void; onDirtyChange?: (dirty: boolean) => void }) {
  const [screen, setScreen] = useState<"entries" | "categories" | "series">("entries");
  const [source, setSource] = useState<InspirationSource>("artist");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<LocalDataFilters>({});
  const [page, setPage] = useState(0);
  const [reload, setReload] = useState(0);
  const [dataDirectory, setDataDirectory] = useState("");
  const [data, setData] = useState<LocalDataPage | null>(null);
  const [selected, setSelected] = useState<{ index: number | null; values: string[] } | null>(null);
  const [values, setValues] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [categoryDirty, setCategoryDirty] = useState(false);
  const rowDirty = !!selected && (selected.index === null || values.some((value, index) => value !== selected.values[index]));
  const dirty = rowDirty || categoryDirty;
  const configuredDirectory = useAppStore(state => state.settings?.localDataDir);
  const [loadedDirectory, setLoadedDirectory] = useState(configuredDirectory);
  const databaseVersion = useInspirationDatabaseVersion();
  const [loadedVersion, setLoadedVersion] = useState(databaseVersion);
  const navigation = useAppStore(state => state.localDataRequest);
  const pendingNavigation = useRef<{ source: InspirationSource; query: string } | null>(null);
  const firstRowRef = useRef<HTMLButtonElement>(null);
  const focusFirst = useRef(false);
  useEffect(() => {
    if (!navigation || saving) return;
    useAppStore.setState({ localDataRequest: null });
    if (dirty && !window.confirm("有未保存的修改，确定放弃并编辑所选条目？")) return;
    const nextQuery = navigation.values.map(value => value.trim()).filter(Boolean).join(" ").replace(/\s+/g, " ");
    pendingNavigation.current = { source: navigation.source, query: nextQuery };
    setScreen("entries"); setCategoryDirty(false); setSelected(null); setMessage("");
    setSource(navigation.source); setSearch(nextQuery); setQuery(nextQuery); setFilters({}); setPage(0);
    setReload(value => value + 1);
  }, [navigation, saving, dirty]);
  useEffect(() => {
    if (focusFirst.current && !loading && data) {
      firstRowRef.current?.focus();
      focusFirst.current = false;
    }
  }, [data, loading]);

  useEffect(() => { onDirtyChange?.(dirty || saving); }, [dirty, saving, onDirtyChange]);
  useEffect(() => {
    if (!dirty && !saving) {
      setLoadedDirectory(configuredDirectory);
      setLoadedVersion(databaseVersion);
    }
  }, [configuredDirectory, databaseVersion, dirty, saving]);
  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => { if (dirty || saving) { event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty, saving]);
  useEffect(() => {
    let cancelled = false;
    setLoading(true); setError(""); setSelected(null);
    window.naiDesktop.listLocalData({ source, query, page, ...filters }).then(result => {
      if (!cancelled) {
        setData(result);
        if (pendingNavigation.current?.source === source && pendingNavigation.current.query === query) {
          pendingNavigation.current = null;
          const first = result.rows[0];
          if (first) { setSelected(first); setValues([...first.values]); focusFirst.current = true; }
        }

        setDataDirectory(result.filePath.slice(0, Math.max(result.filePath.lastIndexOf("/"), result.filePath.lastIndexOf("\\")) + 1));
      }
    }).catch(reason => { if (!cancelled) { setData(null); setError(String(reason)); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [source, query, page, reload, filters, loadedDirectory, loadedVersion]);
  function canLeave() { return !saving && (!dirty || window.confirm("有未保存的修改，确定放弃？")); }
  function changeSource(next: InspirationSource) {
    if (source === next || !canLeave()) return;
    setSource(next); setPage(0); setSearch(""); setQuery(""); setFilters({}); setSelected(null); setMessage("");
  }
  function changeFilters(next: LocalDataFilters) {
    if (next.categoryL1 === filters.categoryL1 && next.categoryL2 === filters.categoryL2 && next.series === filters.series) return;
    if (!canLeave()) return;
    setFilters(next); setPage(0); setMessage("");
  }
  function openCategories() {
    if (!canLeave()) return;
    setSelected(null); setCategoryDirty(false); setError(""); setMessage("");
    if (source !== "general") { setSource("general"); setQuery(""); setSearch(""); setFilters({}); setPage(0); }
    setScreen("categories"); setReload(value => value + 1);
  }
  function openSeries() {
    if (!canLeave()) return;
    setSelected(null); setCategoryDirty(false); setError(""); setMessage("");
    if (source !== "character") { setSource("character"); setQuery(""); setSearch(""); setFilters({}); setPage(0); }
    setScreen("series"); setReload(value => value + 1);
  }
  function reloadManager() {
    if (canLeave()) { setCategoryDirty(false); setReload(value => value + 1); }
  }
  function closeCategories() {
    if (!canLeave()) return;
    setCategoryDirty(false); setError(""); setMessage(""); setScreen("entries");
  }
  async function save() {
    if (!data || !selected || !rowDirty || saving) return;
    if (categoryDirty && !window.confirm("保存条目将放弃未保存的分类名称，是否继续？")) return;
    setSaving(true); setError(""); setMessage("");
    try {
      await window.naiDesktop.updateLocalData(selected.index === null
        ? { source, operation: "create", values, revision: data.revision }
        : { source, index: selected.index, values, revision: data.revision });
      if (selected.index === null) {
        const tag = values[data.headers.indexOf("tag")];
        setSearch(tag); setQuery(tag); setFilters({}); setPage(0);
      }
      setSelected(null); setMessage("已保存，应用内检索数据已更新。"); setReload(value => value + 1);
    } catch (reason) { setError(String(reason)); }
    finally { setSaving(false); }
  }
  function createEntry() {
    if (!data || !canLeave()) return;
    const empty = data.headers.map(() => "");
    setSelected({ index: null, values: empty }); setValues([...empty]); setError(""); setMessage("");
  }
  async function deleteEntry() {
    if (!data || !selected || selected.index === null || saving) return;
    const tag = selected.values[data.headers.indexOf("tag")];
    if (!window.confirm(`确定从 ${source}-done.csv 删除「${tag}」？${dirty ? "当前未保存的修改也将丢弃。" : ""}删除前的文件会自动备份。`)) return;
    setSaving(true); setError(""); setMessage("");
    try {
      await window.naiDesktop.updateLocalData({ source, operation: "delete", index: selected.index, revision: data.revision });
      setSelected(null); setMessage(`已删除「${tag}」，应用内检索数据已更新。`); setReload(value => value + 1);
    } catch (reason) { setError(String(reason)); }
    finally { setSaving(false); }
  }
  async function changeCategory(action: Omit<LocalCategoryUpdate, "revision">) {
    if (!data || saving || (rowDirty && !window.confirm("分类操作会刷新数据，是否放弃未保存的条目修改？"))) return false;
    setSaving(true); setError(""); setMessage("");
    try {
      await window.naiDesktop.updateLocalCategory({ ...action, revision: data.revision });
      if (action.level === 1) setCategoryFilter(previous => {
        if (action.operation === "create") return action.name.trim();
        if (previous !== action.name) return previous;
        return action.operation === "rename" ? action.newName!.trim() : "";
      });
      if (action.operation !== "create") {
        const replacement = action.newName?.trim();
        if (action.level === 1 && filters.categoryL1 === action.name) {
          setFilters(replacement ? { ...filters, categoryL1: replacement } : {});
          setPage(0);
        } else if (action.level === 2 && filters.categoryL1 === action.parent && filters.categoryL2 === action.name) {
          setFilters({ ...filters, categoryL2: replacement });
          setPage(0);
        }
      }
      setSelected(null); setCategoryDirty(false);
      setMessage("分类已更新，相关条目与检索数据已同步。"); setReload(value => value + 1);
      return true;
    } catch (reason) { setError(String(reason)); return false; }
    finally { setSaving(false); }
  }
  async function changeSeries(action: Omit<LocalSeriesUpdate, "revision">) {
    if (!data || saving) return false;
    setSaving(true); setError(""); setMessage("");
    try {
      await window.naiDesktop.updateLocalSeries({ ...action, revision: data.revision });
      if (action.operation !== "create" && filters.series === action.name) {
        setFilters({ series: action.newName?.trim() });
        setPage(0);
      }
      setSelected(null); setCategoryDirty(false);
      setMessage("作品系列已更新，关联角色与检索数据已同步。"); setReload(value => value + 1);
      return true;
    } catch (reason) { setError(String(reason)); return false; }
    finally { setSaving(false); }
  }
  function renderCategorySelect(header: string, index: number) {
    const categories = data?.categories ?? [];
    const parentIndex = data!.headers.indexOf("category_l1");
    const childIndex = data!.headers.indexOf("category_l2");
    const options = header === "category_l1" ? categories : categories.find(item => item.name === values[parentIndex])?.children ?? [];
    return <SelectMenu ariaLabel={LABELS[header]} value={values[index]} disabled={saving || (header === "category_l2" && !values[parentIndex])}
      options={[{ value: "", label: "未分类" }, ...options.map(item => ({ value: item.name, label: `${item.name}（${item.count} 条）` }))]}
      onChange={value => setValues(previous => previous.map((old, i) => i === index ? value : header === "category_l1" && i === childIndex ? "" : old))} />;
  }
  if (screen === "series") return <main className="local-data-editor local-category-screen">
    <header className="local-category-page-heading"><div><span className="eyebrow">CHARACTER CSV</span><h2>管理系列</h2></div><Button disabled={saving} onClick={closeCategories}>← 返回本地数据</Button></header>
    {error && <p className="local-data-error" role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {loading ? <p role="status">正在读取作品系列…</p> : data?.source !== "character" ? <Button onClick={reloadManager}>重新加载系列</Button> : <SeriesManager series={data.seriesDetails ?? []} disabled={saving} onApply={changeSeries} onDirtyChange={setCategoryDirty} onReload={reloadManager} />}
  </main>;
  if (screen === "categories") return <main className="local-data-editor local-category-screen">
    <header className="local-category-page-heading"><div><span className="eyebrow">GENERAL CSV</span><h2>管理分类</h2><p>管理通用数据的一级、二级分类。</p></div><Button disabled={saving} onClick={closeCategories}>← 返回本地数据</Button></header>
    {error && <p className="local-data-error" role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {loading || data?.source !== "general" ? <>
      {loading ? <p role="status">正在读取分类…</p> : <Button onClick={() => setReload(value => value + 1)}>重新加载分类</Button>}
    </> : <CategoryManager categoryFilter={categoryFilter} onCategoryFilterChange={setCategoryFilter} categories={data.categories ?? []} disabled={saving} onApply={changeCategory} onDirtyChange={setCategoryDirty} onReload={reloadManager} />}
  </main>;
  return <main className="local-data-editor local-data-entry-screen">
    <header className="local-data-toolbar">
      <div className="local-data-title"><span className="eyebrow">CSV EDITOR</span><h2>编辑本地数据</h2></div>
    <div className="local-data-sources" aria-label="选择 CSV 文件">
      {INSPIRATION_SOURCES.map(item => <div key={item} className={`local-data-source-card${source === item ? " active" : ""}`}>
        <button className="local-data-source-select" type="button" disabled={saving} aria-pressed={source === item} onClick={() => changeSource(item)}><b>{NAMES[item]}</b><span className="local-data-source-path" title={`${dataDirectory}${item}-done.csv`}><span className="local-data-source-directory">{dataDirectory}</span><span className="local-data-source-filename">{item}-done.csv</span></span></button>
        {item === "character" && <Button className="local-data-manage-categories" disabled={saving} onClick={openSeries}>管理系列</Button>}
        {item === "general" && <Button className="local-data-manage-categories" disabled={saving} onClick={openCategories}>管理分类</Button>}
      </div>)}
    </div>
    </header>
    <form className="local-data-search" onSubmit={event => { event.preventDefault(); if (canLeave()) { setQuery(search); setPage(0); setReload(value => value + 1); setMessage(""); } }}>
      <input aria-label="搜索数据" placeholder="搜索标签、中文、别名或说明…" value={search} onChange={event => setSearch(event.target.value)} />
      <Button type="submit" disabled={saving || loading}>搜索</Button>
      <Button type="button" variant="primary" disabled={saving || loading || !data} onClick={createEntry}>新增条目</Button>
      <Button type="button" disabled={saving || loading} onClick={() => { if (canLeave()) { setReload(value => value + 1); setMessage(""); } }}>重新加载</Button>
    </form>
    {data?.source === source && <LocalDataFilterBar data={data} filters={filters} disabled={saving || loading} onChange={changeFilters} />}
    {error && <p className="local-data-error" role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {loading ? <p role="status">正在读取 {source}-done.csv…</p> : data && <>
      <div className="local-data-workspace">
        <section className="local-data-list" aria-label="数据条目">
          <div className="local-data-pagination"><span>共 {data.total.toLocaleString()} 条 · 第 {data.page + 1} / {Math.max(1, Math.ceil(data.total / data.pageSize))} 页</span><Button disabled={saving || data.page === 0} onClick={() => { if (canLeave()) setPage(data.page - 1); }}>上一页</Button><Button disabled={saving || (data.page + 1) * data.pageSize >= data.total} onClick={() => { if (canLeave()) setPage(data.page + 1); }}>下一页</Button></div>
          <div className="local-data-rows">
            {!data.rows.length && <p>没有匹配条目，试试调整搜索或筛选条件。</p>}
            {data.rows.map((row, rowIndex) => <button ref={rowIndex === 0 ? firstRowRef : undefined} type="button" key={row.index} disabled={saving} className={selected?.index === row.index ? "active" : ""} aria-pressed={selected?.index === row.index} onClick={() => { if (selected?.index === row.index || !canLeave()) return; setSelected(row); setValues([...row.values]); setError(""); setMessage(""); }}><b>{row.values[data.headers.indexOf("tag")]}</b><span>{row.values[data.headers.indexOf("zh")] || row.values[data.headers.indexOf("notes")] || row.values[data.headers.indexOf("aliases")] || "—"}</span></button>)}
          </div>
        </section>
        <section key={selected ? selected.index ?? "new" : "empty"} className="local-data-detail" aria-label="编辑条目">
          {!selected ? <div className="local-data-placeholder">从左侧选择条目进行编辑，或点击“新增条目”。</div> : <form onSubmit={event => { event.preventDefault(); void save(); }}>
            <div className="local-data-detail-heading"><h3>{selected.index === null ? "新增条目" : "编辑条目"}</h3><span>{rowDirty ? "未保存" : "已保存"}</span></div>
            {selected.index === null && data.headers.includes("count") && <p>新条目按 count 从大到小插入；相同 count 排在已有条目之后。count 请填写非负整数，留空按 0 排序。</p>}
            {data.headers.map((header, index) => <label key={header}><span>{LABELS[header] || header} <small>{header}</small></span>{source === "general" && (header === "category_l1" || header === "category_l2") ? renderCategorySelect(header, index) : source === "character" && header === "series" ? <SeriesSelect key={selected.index ?? "new"} value={values[index]} options={data.series ?? []} disabled={saving} onChange={value => setValues(previous => previous.map((old, i) => i === index ? value : old))} /> : <textarea rows={header === "notes" || header === "aliases" ? 3 : 2} value={values[index]} disabled={saving} required={header === "tag"} onChange={event => setValues(previous => previous.map((value, i) => i === index ? event.target.value : value))} />}</label>)}
            <div className="local-data-actions"><Button type="submit" variant="primary" disabled={!rowDirty || saving || !values[data.headers.indexOf("tag")]?.trim()}>{saving ? "正在保存…" : selected.index === null ? "保存新增" : "保存修改"}</Button><Button type="button" disabled={!rowDirty || saving} onClick={() => { if (canLeave()) { if (selected.index === null) setSelected(null); else setValues([...selected.values]); } }}>{selected.index === null ? "取消新增" : "撤销本次修改"}</Button>
              {selected.index !== null && <Button type="button" variant="danger" disabled={saving} onClick={() => void deleteEntry()}>删除条目</Button>}
            </div>
          </form>}
        </section>
      </div>
    </>}
  </main>;
}
