import { SelectMenu } from "../../components/ui";
import type { LocalDataFilters as Filters, LocalDataPage } from "../../shared/local-data";

const EMPTY = "\0empty";

function FilterSelect({ label, value, onChange, options, total, empty, emptyLabel, disabled }: {
  label: string;
  value: string | null | undefined;
  onChange: (value: string | null | undefined) => void;
  options: { name: string; count: number }[];
  total: number;
  empty: number;
  emptyLabel: string;
  disabled: boolean;
}) {
  const choices = [
    { value: "", label: `全部 (${total})` },
    { value: EMPTY, label: `${emptyLabel} (${empty})` },
    ...options.filter(item => item.name.trim()).map(item => ({ value: item.name, label: `${item.name} (${item.count})` })),
  ];
  if (value && !choices.some(item => item.value === value)) choices.push({ value, label: `${value} (0)` });
  return <label>
    <span>{label}</span>
    <SelectMenu ariaLabel={`筛选${label}`} value={value === null ? EMPTY : value ?? ""} disabled={disabled} options={choices}
      onChange={next => onChange(next === EMPTY ? null : next || undefined)} />
  </label>;
}

export default function LocalDataFilters({ data, filters, disabled, onChange }: {
  data: LocalDataPage;
  filters: Filters;
  disabled: boolean;
  onChange: (filters: Filters) => void;
}) {
  if (data.source === "artist") return null;
  const counts = data.filterCounts;
  const parent = data.categories?.find(item => item.name === filters.categoryL1);
  const childCounts = filters.categoryL1 === undefined
    ? { total: counts.total, empty: counts.emptyCategoryL2 }
    : counts.categoryL2ByParent.find(item => item.name === (filters.categoryL1?.trim() ?? ""));

  return <div className="local-data-filters" role="group" aria-label="筛选数据">
    {data.source === "general" ? <>
      <FilterSelect label="一级分类" value={filters.categoryL1} options={data.categories ?? []}
        total={counts.total} empty={counts.emptyCategoryL1} emptyLabel="未分类" disabled={disabled}
        onChange={categoryL1 => {
          if (categoryL1 !== filters.categoryL1) onChange({ categoryL1 });
        }} />
      <FilterSelect label="二级分类" value={filters.categoryL2} options={parent?.children ?? []}
        total={childCounts?.total ?? 0} empty={childCounts?.empty ?? 0} emptyLabel="未分类" disabled={disabled}
        onChange={categoryL2 => onChange({ categoryL1: filters.categoryL1, categoryL2 })} />
    </> : <FilterSelect label="作品" value={filters.series} options={data.seriesDetails ?? []}
      total={counts.total} empty={counts.emptySeries} emptyLabel="无作品系列" disabled={disabled}
      onChange={series => onChange({ series })} />}
  </div>;
}
