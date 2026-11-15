import { useEffect, useState } from "react";
import { Button, SelectMenu } from "../../components/ui";
import type { LocalCategoryUpdate, LocalDataCategory } from "../../shared/local-data";

type CategoryAction = Omit<LocalCategoryUpdate, "revision">;
export default function CategoryManager({ categories, disabled, onApply, onDirtyChange, onReload, categoryFilter, onCategoryFilterChange }: {
  categories: LocalDataCategory[]; disabled: boolean;
  onApply: (action: CategoryAction) => Promise<boolean>;
  onDirtyChange: (dirty: boolean) => void;
  onReload: () => void;
  categoryFilter: string;
  onCategoryFilterChange: (value: string) => void;
}) {
  const [draft, setDraft] = useState<CategoryAction | null>(null);
  const [name, setName] = useState("");
  const activeFilter = categories.some(item => item.name === categoryFilter) ? categoryFilter : "";
  const visibleCategories = activeFilter ? categories.filter(item => item.name === activeFilter) : categories;
  const dirty = !!draft && (draft.operation === "create" ? !!name : name !== draft.name);
  useEffect(() => { onDirtyChange(dirty); return () => onDirtyChange(false); }, [dirty, onDirtyChange]);
  function edit(action: CategoryAction) {
    if (dirty && !window.confirm("放弃尚未保存的分类名称？")) return;
    setDraft(action); setName(action.operation === "rename" ? action.name : "");
  }
  async function remove(action: CategoryAction) {
    if (dirty && !window.confirm("放弃尚未保存的分类名称？")) return;
    if (!window.confirm(`确定删除空分类「${action.name}」？${action.level === 1 ? "其下的空二级分类也会删除。" : ""}`)) return;
    if (await onApply(action)) { setDraft(null); setName(""); }
  }
  return <section className="local-category-manager" aria-label="分类管理">
    <div className="local-category-heading"><div><h3>分类管理</h3><p>选择一级分类查看其下的二级分类 · 数字为使用条目数。改名同步更新所有相关数据；仅空分类可删除，同级名称不能重复。</p></div>
      <div className="local-data-actions"><Button disabled={disabled} onClick={onReload}>重新加载分类</Button><Button disabled={disabled} onClick={() => edit({ operation: "create", level: 1, name: "" })}>新增一级分类</Button></div>
    </div>
    <div className="local-category-filter">
      <SelectMenu ariaLabel="筛选一级分类" label="显示分类" value={activeFilter} disabled={disabled}
        options={[{ value: "", label: "全部分类" }, ...categories.map(item => ({ value: item.name, label: `${item.name}（${item.count} 条）` }))]}
        onChange={value => {
          if (dirty && !window.confirm("切换分类将放弃未保存的分类名称，是否继续？")) return;
          setDraft(null); setName(""); onCategoryFilterChange(value);
        }} />
    </div>
    {draft && <form className="local-category-form" onSubmit={async event => {
      event.preventDefault();
      if (await onApply({ ...draft, ...(draft.operation === "create" ? { name } : { newName: name }) })) { setDraft(null); setName(""); }
    }}>
      <label><span>{draft.operation === "create" ? "新增" : "编辑"}{draft.level === 1 ? "一级分类" : `二级分类 · ${draft.parent}`}{draft.operation === "rename" ? ` · ${draft.name}` : ""}</span><input autoFocus aria-label="分类名称" value={name} disabled={disabled} placeholder="输入分类名称" onChange={event => setName(event.target.value)} /></label>
      <Button type="submit" variant="primary" disabled={disabled || !name.trim() || (draft.operation === "rename" && name.trim() === draft.name)}>保存分类</Button>
      <Button type="button" disabled={disabled} onClick={() => { if (!dirty || window.confirm("放弃尚未保存的分类名称？")) setDraft(null); }}>取消</Button>
    </form>}
    <div className="local-category-tree">
      {!categories.length && <p>暂无分类，可先新增一级分类。</p>}
      {visibleCategories.map(parent => <article key={parent.name}>
        <div className="local-category-row"><b>{parent.name}</b><span>{parent.count} 条</span>
          <Button disabled={disabled} onClick={() => edit({ operation: "create", level: 2, parent: parent.name, name: "" })}>新增二级</Button>
          <Button disabled={disabled} onClick={() => edit({ operation: "rename", level: 1, name: parent.name })}>改名</Button>
          <Button variant="danger" disabled={disabled || parent.count > 0} title={parent.count ? "仍有数据使用此分类，不能删除" : "删除空分类及其空子分类"} onClick={() => void remove({ operation: "delete", level: 1, name: parent.name })}>删除</Button>
        </div>
        {parent.children.map(child => <div className="local-category-row local-category-child" key={child.name}><span>{child.name}</span><span>{child.count} 条</span>
          <Button disabled={disabled} onClick={() => edit({ operation: "rename", level: 2, parent: parent.name, name: child.name })}>改名</Button>
          <Button variant="danger" disabled={disabled || child.count > 0} title={child.count ? "仍有数据使用此分类，不能删除" : "删除空分类"} onClick={() => void remove({ operation: "delete", level: 2, parent: parent.name, name: child.name })}>删除</Button>
        </div>)}
      </article>)}
    </div>
  </section>;
}
