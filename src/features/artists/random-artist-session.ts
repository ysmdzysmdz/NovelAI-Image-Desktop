import { create } from "zustand";
import type { ArtistKeyword, AppSettings } from "../../shared/types";
import { defaultGroupRule, rollArtistString, validArtistGroupDefaults, validWeightRange, type GroupRule } from "./random-artist-string";

// Shared by the tool, main prompt button and MCP; never persisted or backed up.
export const useRandomArtistSession = create(() => ({
  keywords: undefined as ArtistKeyword[] | undefined,
  rules: {} as Record<string, GroupRule>, output: "", rollBeforeGeneration: false,
}));

export function emptyArtistKeyword(): ArtistKeyword {
  return { text: "", position: "end", weightMin: 0.2, weightMax: 1.2 };
}

export function defaultArtistKeywords(settings: AppSettings | null | undefined): ArtistKeyword[] {
  const saved = settings?.randomArtistKeywordDefault;
  const rows = (Array.isArray(saved) ? saved : saved ? [saved] : []).filter(row =>
    row && typeof row.text === "string" && (row.position === "start" || row.position === "end") && validWeightRange(row));
  return rows.length ? rows.map(row => ({ ...row })) : [emptyArtistKeyword()];
}

export function defaultArtistGroupRule(settings: AppSettings | null | undefined, group: string): GroupRule {
  const defaults = settings?.randomArtistGroupDefaults;
  const saved = defaults && Object.hasOwn(defaults, group) ? defaults[group] : undefined;
  return { ...(validArtistGroupDefaults(saved) ? structuredClone(saved) : defaultGroupRule()), enabled: settings?.randomArtistDefaultGroups?.includes(group) ?? false };
}

export function rollCurrentArtistString(settings: AppSettings | null | undefined) {
  const config = useRandomArtistSession.getState();
  const presets = settings?.stylePromptPresets ?? [];
  const groups = [...new Set([...(settings?.stylePromptPresetGroups ?? []), "Default", ...presets.map(p => p.group || "Default")])];
  return rollArtistString(presets, groups.map(group => ({ group,
    rule: Object.hasOwn(config.rules, group) ? config.rules[group] : defaultArtistGroupRule(settings, group),
  })), config.keywords ?? defaultArtistKeywords(settings));
}

export function artistRollNotice(result: ReturnType<typeof rollCurrentArtistString>) {
  return result.shortages.length ? `以下分组候选不足，已取全部：${result.shortages.join("、")}。`
    : !result.prompt ? "没有可生成的画师串，请在随机画师串工具中勾选分组并检查筛选条件。" : "";
}
