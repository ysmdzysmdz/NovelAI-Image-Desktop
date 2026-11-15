import { useMemo, useState } from "react";
import { SelectMenu } from "../../components/ui";

export default function SeriesSelect({ value, options, disabled, onChange }: {
  value: string; options: string[]; disabled: boolean; onChange: (value: string) => void;
}) {
  const [query, setQuery] = useState("");
  const matches = useMemo(() => options.filter(name => name.toLowerCase().includes(query.trim().toLowerCase())), [options, query]);
  const visible = matches.slice(0, 100);
  if (value && !visible.includes(value)) visible.unshift(value);
  return <div className="local-series-select">
    <input aria-label="搜索作品系列" placeholder="搜索作品系列…" value={query} disabled={disabled} onChange={event => setQuery(event.target.value)} />
    <SelectMenu ariaLabel="作品系列" value={value} disabled={disabled}
      options={[{ value: "", label: "未指定作品系列" }, ...visible.map(name => ({ value: name, label: name }))]}
      onChange={next => { onChange(next); setQuery(""); }} />
    <small>{matches.length ? `匹配 ${matches.length} 个作品系列${matches.length > 100 ? "，显示前 100 个，可继续搜索" : ""}` : "未找到匹配的作品系列"}</small>
  </div>;
}
