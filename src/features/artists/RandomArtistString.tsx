import { useMemo, useState } from "react";
import { MdStarBorder, MdOutlineDarkMode, MdOutlineWbSunny } from "react-icons/md";
import type { ArtistKeyword } from "../../shared/types";
import { useAppStore } from "../../app/store";
import { Button, SelectMenuCompat } from "../../components/ui";
import { matchingArtistPresets, validArtistGroupDefaults, validWeightRange, type Comparison, type GroupRule, type RatingKey } from "./random-artist-string";
import { useRandomArtistSession, rollCurrentArtistString, artistRollNotice, defaultArtistKeywords, emptyArtistKeyword, defaultArtistGroupRule } from "./random-artist-session";
import "./random-artist-string.css";

const dimensions = [
  { key: "rating" as RatingKey, label: "画风拟合程度", Icon: MdStarBorder, color: "#FF7A7A" },
  { key: "aestheticRating" as RatingKey, label: "画风审美", Icon: MdOutlineDarkMode, color: "#7A7AFF" },
  { key: "sunRating" as RatingKey, label: "太阳评分", Icon: MdOutlineWbSunny, color: "#E6A23C" },
];

export default function RandomArtistString(_props: { onBack: () => void }) {
  const settings = useAppStore(state => state.settings);
  const config = useRandomArtistSession();
  const [savingDefault, setSavingDefault] = useState(false);
  const setNotice = (toast: string) => useAppStore.setState({ toast });
  const groups = useMemo(() => [...new Set([...(settings?.stylePromptPresetGroups ?? []), "Default",
    ...(settings?.stylePromptPresets ?? []).map(p => p.group || "Default")])], [settings]);
  const rows = useMemo(() => groups.map(group => {
    const rule = Object.hasOwn(config.rules, group) ? config.rules[group] : defaultArtistGroupRule(settings, group);
    return { group, rule, matches: matchingArtistPresets(settings?.stylePromptPresets ?? [], group, rule).length };
  }), [groups, config.rules, settings]);
  const update = useRandomArtistSession.setState;
  const keywords = config.keywords ?? defaultArtistKeywords(settings);
  const updateKeyword = (index: number, patch: Partial<ArtistKeyword>) =>
    update({ keywords: keywords.map((row, i) => i === index ? { ...row, ...patch } : row) });
  const updateRule = (group: string, patch: Partial<GroupRule>) => {
    update({ rules: { ...config.rules, [group]: { ...(Object.hasOwn(config.rules, group) ? config.rules[group] : defaultArtistGroupRule(settings, group)), ...patch } } });
  };
  const roll = () => {
    try {
      const result = rollCurrentArtistString(settings);
      update({ output: result.prompt });
      setNotice(artistRollNotice(result));
    } catch (error) { setNotice(error instanceof Error ? error.message : String(error)); }
  };

  return <main className="tools-hub random-artist-tool">
    <div className="random-artist-scroll">
    <section className="tools-hero"><div><span className="eyebrow">STYLE PRESETS</span><h2>随机画师串</h2>
      <p>从风格预设中按组随机抽取，赋予权重后打乱拼接。</p></div></section>
    <section className="random-artist-group" aria-label="随机权重关键词">
      <header><strong>随机权重关键词</strong><span>多个关键词用逗号分隔，重复时以首次出现的设置为准。</span></header>
      {keywords.map((keyword, row) => <div className="random-artist-extra" key={row}>
        <input type="text" aria-label={`随机权重关键词 ${row + 1}`} placeholder="输入关键词，留空则忽略" value={keyword.text}
          onChange={event => updateKeyword(row, { text: event.target.value })} />
        <div className="random-artist-ranges"><div>
          <span>权重范围</span>{(["weightMin", "weightMax"] as const).map((key, index) => <label key={key}>
            {index === 1 && <span>—</span>}<input type="number" aria-label={`随机权重关键词 ${row + 1} · 权重范围${index ? "上限" : "下限"}`}
              min={index && Number.isFinite(keyword.weightMin) ? keyword.weightMin : undefined} step={0.01}
              value={Number.isNaN(keyword[key]) ? "" : keyword[key]} onChange={event => updateKeyword(row, { [key]: event.target.valueAsNumber })} />
          </label>)}
        </div></div>
        <SelectMenuCompat aria-label={`随机权重关键词 ${row + 1} · 位置`} value={keyword.position}
          onChange={event => updateKeyword(row, { position: event.target.value as ArtistKeyword["position"] })}>
          <option value="start">放于开头</option><option value="end">放于末尾</option>
        </SelectMenuCompat>
        <Button aria-label={`删除随机权重关键词 ${row + 1}`} onClick={() =>
          update({ keywords: keywords.length === 1 ? [emptyArtistKeyword()] : keywords.filter((_, i) => i !== row) })}>−</Button>
      </div>)}
      <div className="random-artist-group-heading">
        <Button onClick={() => update({ keywords: [...keywords, emptyArtistKeyword()] })}>＋ 添加随机权重关键词</Button>
        <Button disabled={savingDefault} onClick={async () => {
          const invalid = keywords.findIndex(row => !validWeightRange(row));
          if (invalid !== -1) {
            setNotice(`随机权重关键词 ${invalid + 1}：请填写有效权重，上限不能小于下限。`);
            return;
          }
          setSavingDefault(true);
          try {
            await window.naiDesktop.setSetting("randomArtistKeywordDefault", keywords);
            await useAppStore.getState().refreshSettings();
            setNotice("已将关键词、权重范围和位置保存为默认。");
          } catch (error) { setNotice(error instanceof Error ? error.message : String(error)); }
          finally { setSavingDefault(false); }
        }}>保存为默认</Button>
      </div>
    </section>
    <div className="random-artist-actions"><Button onClick={() => update({ rules: Object.fromEntries(rows.map(({ group, rule }) => [group, { ...rule, enabled: true }])) })}>全选分组</Button>
      <Button onClick={() => update({ rules: Object.fromEntries(rows.map(({ group, rule }) => [group, { ...rule, enabled: false }])) })}>取消全选</Button></div>
    {rows.map(({ group, rule, matches }) => {
      const name = group === "Default" ? "默认分组" : group;
      return <section key={group} className={`random-artist-group${rule.enabled ? " is-enabled" : ""}`} aria-label={name}>
        <header><div className="random-artist-group-heading"><label><input type="checkbox" checked={rule.enabled} onChange={event => updateRule(group, { enabled: event.target.checked })} />{name}</label>
          <Button className={`stream-preview-toggle random-artist-default-toggle${settings?.randomArtistDefaultGroups?.includes(group) ? " active" : ""}`}
            role="switch" aria-checked={settings?.randomArtistDefaultGroups?.includes(group) ?? false} aria-label={`${name} · 默认勾选`} disabled={savingDefault}
            onClick={async () => {
              setSavingDefault(true);
              // Changing startup preferences must not change this session's selection.
              updateRule(group, { enabled: rule.enabled });
              try {
                const defaults = useAppStore.getState().settings?.randomArtistDefaultGroups ?? [];
                await window.naiDesktop.setSetting("randomArtistDefaultGroups", defaults.includes(group) ? defaults.filter(item => item !== group) : [...defaults, group]);
                await useAppStore.getState().refreshSettings();
              } catch (error) { setNotice(error instanceof Error ? error.message : String(error)); }
              finally { setSavingDefault(false); }
            }}>默认勾选<span className="stream-preview-state" aria-hidden="true"><i /></span></Button>
          </div>
          <span>符合条件：<b>{matches}</b> 个预设</span></header>
        <div className="random-artist-ratings">{dimensions.map(({ key, label, Icon, color }) => <div key={key} className="preset-manager-rating-filter" title={label}>
          <Icon className="ui-icon" style={{ color }} aria-hidden="true" />
          <SelectMenuCompat aria-label={`${name} · ${label}比较方式`} value={rule.ratings[key].comparison} onChange={event => updateRule(group, { ratings: { ...rule.ratings, [key]: { ...rule.ratings[key], comparison: event.target.value as Comparison } } })}>
            {["≥", "≤", "="].map(value => <option key={value}>{value}</option>)}
          </SelectMenuCompat>
          <SelectMenuCompat aria-label={`${name} · ${label}分数`} value={rule.ratings[key].value} onChange={event => updateRule(group, { ratings: { ...rule.ratings, [key]: { ...rule.ratings[key], value: Number(event.target.value) } } })}>
            {[0, 1, 2, 3].map(value => <option key={value}>{value}</option>)}
          </SelectMenuCompat>
        </div>)}</div>
        <div className="random-artist-keywords">{rule.keywords.map((keyword, index) => <div className="random-artist-keyword" key={index}>
          <span>关键词</span><SelectMenuCompat aria-label={`${name} · 关键词 ${index + 1} 条件`} value={keyword.mode} onChange={event => updateRule(group, { keywords: rule.keywords.map((item, i) => i === index ? { ...item, mode: event.target.value as "include" | "exclude" } : item) })}>
            <option value="include">包含</option><option value="exclude">不包含</option>
          </SelectMenuCompat>
          <input aria-label={`${name} · 关键词 ${index + 1}`} placeholder="输入关键词，留空则忽略" value={keyword.text} onChange={event => updateRule(group, { keywords: rule.keywords.map((item, i) => i === index ? { ...item, text: event.target.value } : item) })} />
          <Button aria-label={`删除关键词 ${index + 1}`} onClick={() => updateRule(group, { keywords: rule.keywords.filter((_, i) => i !== index) })}>−</Button>
        </div>)}<Button onClick={() => updateRule(group, { keywords: [...rule.keywords, { mode: "include", text: "" }] })}>＋ 添加关键词</Button></div>
        <div className="random-artist-ranges">{([{ label: "数量", min: "countMin", max: "countMax" }, { label: "权重范围", min: "weightMin", max: "weightMax" }] as const).map(range => <div key={range.min}>
          <span>{range.label}</span>{([range.min, range.max] as const).map((key, index) => <label key={key}>
            {index === 1 && <span>—</span>}<input type="number" aria-label={`${name} · ${range.label}${index ? "上限" : "下限"}`} min={index ? rule[range.min] : range.min === "countMin" ? 0 : undefined}
              step={range.min === "countMin" ? 1 : 0.01} value={Number.isNaN(rule[key]) ? "" : rule[key]}
              onChange={event => updateRule(group, { [key]: event.target.value === "" ? NaN : Number(event.target.value) })} />
          </label>)}</div>)}</div>
        <div className="random-artist-save-default"><Button disabled={savingDefault} onClick={async () => {
          if (!validArtistGroupDefaults(rule)) {
            setNotice("请填写有效条件：数量须为非负整数，上限不能小于下限，权重须为有效数字。");
            return;
          }
          setSavingDefault(true);
          try {
            const { ratings, keywords, countMin, countMax, weightMin, weightMax } = rule;
            const saved = structuredClone({ ratings, keywords, countMin, countMax, weightMin, weightMax });
            await window.naiDesktop.setSetting("randomArtistGroupDefaults", {
              ...useAppStore.getState().settings?.randomArtistGroupDefaults, [group]: saved,
            });
            await useAppStore.getState().refreshSettings();
            setNotice(`已将“${name}”的当前条件保存为默认。`);
          } catch (error) { setNotice(error instanceof Error ? error.message : String(error)); }
          finally { setSavingDefault(false); }
        }}>保存为默认</Button></div>
      </section>;
    })}
    </div>
    <section className="random-artist-roll"><div className="random-artist-roll-row">
      <Button variant="primary" onClick={() => {
        update({ keywords: defaultArtistKeywords(settings), rules: Object.fromEntries(rows.map(({ group }) => [group, defaultArtistGroupRule(settings, group)])) });
        setNotice("");
      }}>重置为默认</Button>
      <Button variant="primary" onClick={roll}>🎲 Roll · 生成画师串</Button>
      <input type="text" aria-label="生成的画师串" value={config.output} onChange={event => update({ output: event.target.value })} placeholder="勾选分组并点击 Roll，结果会显示在这里" />
      </div>
    </section>
  </main>;
}
