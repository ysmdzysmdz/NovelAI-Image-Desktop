import { create } from "zustand";
import type { AppSettings } from "../../shared/types";
import { defaultGroupRule, rollArtistString, validArtistGroupDefaults, type GroupRule } from "./random-artist-string";

// Shared by the tool, main prompt button and MCP; never persisted or backed up.
export const useRandomArtistSession = create(() => ({
  rules: {} as Record<string, GroupRule>, fixed: undefined as string | undefined, position: undefined as "start" | "end" | undefined, output: "", rollBeforeGeneration: false,
}));

export function defaultArtistFixedPrompt(settings: AppSettings | null | undefined) {
  const saved = settings?.randomArtistFixedDefault;
  return { fixed: typeof saved?.fixed === "string" ? saved.fixed : "",
    position: saved?.position === "end" ? "end" as const : "start" as const };
}

export function currentArtistFixedPrompt(settings: AppSettings | null | undefined, config = useRandomArtistSession.getState()) {
  const defaults = defaultArtistFixedPrompt(settings);
  return { fixed: config.fixed ?? defaults.fixed, position: config.position ?? defaults.position };
}

export function defaultArtistGroupRule(settings: AppSettings | null | undefined, group: string): GroupRule {
  const defaults = settings?.randomArtistGroupDefaults;
  const saved = defaults && Object.hasOwn(defaults, group) ? defaults[group] : undefined;
  return { ...(validArtistGroupDefaults(saved) ? structuredClone(saved) : defaultGroupRule()), enabled: settings?.randomArtistDefaultGroups?.includes(group) ?? false };
}

export function rollCurrentArtistString(settings: AppSettings | null | undefined) {
  const config = useRandomArtistSession.getState();
  const fixedPrompt = currentArtistFixedPrompt(settings, config);
  const presets = settings?.stylePromptPresets ?? [];
  const groups = [...new Set([...(settings?.stylePromptPresetGroups ?? []), "Default", ...presets.map(p => p.group || "Default")])];
  return rollArtistString(presets, groups.map(group => ({ group,
    rule: Object.hasOwn(config.rules, group) ? config.rules[group] : defaultArtistGroupRule(settings, group),
  })), fixedPrompt.fixed, fixedPrompt.position);
}

export function artistRollNotice(result: ReturnType<typeof rollCurrentArtistString>) {
  return result.shortages.length ? `以下分组候选不足，已取全部：${result.shortages.join("、")}。`
    : !result.prompt ? "没有可生成的画师串，请在随机画师串工具中勾选分组并检查筛选条件。" : "";
}
