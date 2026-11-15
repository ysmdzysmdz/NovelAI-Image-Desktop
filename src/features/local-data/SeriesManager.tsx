import { useEffect, useState } from "react";
import { Button } from "../../components/ui";
import type { LocalSeriesUpdate } from "../../shared/local-data";

type Action = Omit<LocalSeriesUpdate, "revision">;
export default function SeriesManager({ series, disabled, onApply, onDirtyChange, onReload }: {
  series: { name: string; count: number }[]; disabled: boolean;
  onApply: (action: Action) => Promise<boolean>; onDirtyChange: (dirty: boolean) => void;
  onReload: () => void;
}) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [draft, setDraft] = useState<Action | null>(null);
  const [name, setName] = useState("");
  const dirty = !!draft && (draft.operation === "create" ? !!name : name !== draft.name);
  useEffect(() => { onDirtyChange(dirty); return () => onDirtyChange(false); }, [dirty, onDirtyChange]);
  const matches = series.filter(item => item.name.toLowerCase().includes(query.trim().toLowerCase()));
  const currentPage = Math.min(page, Math.max(0, Math.ceil(matches.length / 50) - 1));
  function canLeave() { return !disabled && (!dirty || window.confirm("放弃尚未保存的系列名称？")); }
  function edit(action: Action) { if (canLeave()) { setDraft(action); setName(action.operation === "create" ? "" : action.name); } }
  async function remove(item: { name: string; count: number }) {
    if (!canLeave() || !window.confirm(`确定删除空系列「${item.name}」？`)) return;
    if (await onApply({ operation: "delete", name: item.name })) setDraft(null);
  }
  return <section className="local-category-manager" aria-label="作品系列管理">
    <div className="local-category-heading"><p>共 {series.length} 个系列。重命名会更新所有关联角色；有角色使用的系列不能删除。</p><div className="local-data-actions"><Button disabled={disabled} onClick={onReload}>重新加载系列</Button><Button disabled={disabled} onClick={() => edit({ operation: "create", name: "" })}>新增系列</Button></div></div>
    {draft && <form className="local-category-form" onSubmit={async event => {
      event.preventDefault();
      if (await onApply({ ...draft, ...(draft.operation === "create" ? { name } : { newName: name }) })) setDraft(null);
    }}><label><span>{draft.operation === "create" ? "新增作品系列" : `重命名 · ${draft.name}`}</span><input autoFocus aria-label="系列名称" disabled={disabled} value={name} onChange={event => setName(event.target.value)} /></label>
      <Button type="submit" variant="primary" disabled={disabled || !name.trim() || (draft.operation === "rename" && name.trim() === draft.name)}>保存系列</Button>
      <Button type="button" disabled={disabled} onClick={() => { if (canLeave()) setDraft(null); }}>取消</Button>
    </form>}
    <div className="local-data-search"><input aria-label="搜索系列" placeholder="搜索作品系列…" value={query} onChange={event => { setQuery(event.target.value); setPage(0); }} /></div>
    <div className="local-data-pagination"><span>匹配 {matches.length} 个 · 第 {currentPage + 1} / {Math.max(1, Math.ceil(matches.length / 50))} 页</span><Button disabled={disabled || currentPage === 0} onClick={() => setPage(currentPage - 1)}>上一页</Button><Button disabled={disabled || (currentPage + 1) * 50 >= matches.length} onClick={() => setPage(currentPage + 1)}>下一页</Button></div>
    {!matches.length && <p>没有匹配的作品系列。</p>}
    {matches.slice(currentPage * 50, (currentPage + 1) * 50).map(item => <div className="local-category-row" key={item.name}><b>{item.name}</b><span>{item.count} 个角色</span><Button disabled={disabled} onClick={() => edit({ operation: "rename", name: item.name })}>重命名</Button><Button variant="danger" disabled={disabled || item.count > 0} title={item.count ? "仍有角色使用此系列，不能删除" : "删除空系列"} onClick={() => void remove(item)}>删除</Button></div>)}
  </section>;
}
