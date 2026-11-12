import type { StylePromptPreset } from "../../shared/types";
import { normalizeStylePresetRatings } from "../../shared/style-preset-rating";

export type Comparison = "≥" | "≤" | "=";
export type RatingKey = "rating" | "aestheticRating" | "sunRating";
export interface GroupRule {
  enabled: boolean;
  ratings: Record<RatingKey, { comparison: Comparison; value: number }>;
  keywords: { mode: "include" | "exclude"; text: string }[];
  countMin: number;
  countMax: number;
  weightMin: number;
  weightMax: number;
}
export function defaultGroupRule(): GroupRule {
  return { enabled: false, ratings: {
    rating: { comparison: "≥", value: 2 }, aestheticRating: { comparison: "≥", value: 2 }, sunRating: { comparison: "≥", value: 2 },
  }, keywords: [{ mode: "include", text: "" }], countMin: 1, countMax: 3, weightMin: 0.2, weightMax: 1.2 };
}

export function validArtistGroupDefaults(value: unknown): value is Omit<GroupRule, "enabled"> {
  if (!value || typeof value !== "object") return false;
  const rule = value as GroupRule;
  return [rule.countMin, rule.countMax].every(n => Number.isSafeInteger(n) && n >= 0) && rule.countMax >= rule.countMin
    && [rule.weightMin, rule.weightMax, rule.weightMax - rule.weightMin].every(Number.isFinite) && rule.weightMax >= rule.weightMin
    && (["rating", "aestheticRating", "sunRating"] as const).every(key => {
      const rating = rule.ratings?.[key];
      return rating && ["≥", "≤", "="].includes(rating.comparison) && [0, 1, 2, 3].includes(rating.value);
    }) && Array.isArray(rule.keywords) && rule.keywords.every(item => item && ["include", "exclude"].includes(item.mode) && typeof item.text === "string");
}

export function cleanArtistPrompt(prompt: string): string {
  return prompt.split(/\r\n|[\r\n\u2028\u2029]/)
    .filter(line => !/^\s*\/\//.test(line)).join(",")
    .replace(/(^|::|[,，])\s*year\s+\d{4}\s*(?=[,，]|::|$)/gi, (_match, boundary: string) => boundary === "::" ? "::" : "")
    .replace(/[,，]\s*(?=::)/g, "")
    // Preserve structural punctuation (parentheses, braces and :: weights).
    .replace(/^[\s,，、;；.!！?？'"“”‘’]+|[\s,，、;；.!！?？'"“”‘’]+$/g, "")
    .replace(/(?:\s*[,，]\s*)+/g, ", ");
}

export function matchingArtistPresets(presets: readonly StylePromptPreset[], group: string, rule: GroupRule) {
  return presets.filter(preset => {
    if ((preset.group || "Default") !== group || !cleanArtistPrompt(preset.prompt)) return false;
    const ratings = normalizeStylePresetRatings(preset);
    if (!(Object.keys(rule.ratings) as RatingKey[]).every(key => {
      const { comparison, value } = rule.ratings[key];
      return comparison === "≥" ? ratings[key] >= value : comparison === "≤" ? ratings[key] <= value : ratings[key] === value;
    })) return false;
    const haystack = `${preset.name}\n${preset.prompt}`.toLocaleLowerCase();
    return rule.keywords.every(({ mode, text }) => !text.trim() ||
      haystack.includes(text.trim().toLocaleLowerCase()) === (mode === "include"));
  });
}

function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function rollArtistString(
  presets: readonly StylePromptPreset[], rules: readonly { group: string; rule: GroupRule }[],
  fixed: string, position: "start" | "end", random = Math.random,
) {
  const fragments: string[] = [];
  const shortages: string[] = [];
  for (const { group, rule } of rules) {
    if (!rule.enabled) continue;
    if (![rule.countMin, rule.countMax].every(n => Number.isSafeInteger(n) && n >= 0) || rule.countMax < rule.countMin ||
      ![rule.weightMin, rule.weightMax, rule.weightMax - rule.weightMin].every(Number.isFinite) || rule.weightMax < rule.weightMin) {
      throw new Error(`${group}：请填写有效范围，数量须为非负整数，上限不能小于下限。`);
    }
    const candidates = matchingArtistPresets(presets, group, rule);
    const count = rule.countMin + Math.floor(random() * (rule.countMax - rule.countMin + 1));
    if (count > candidates.length) shortages.push(group);
    for (const preset of shuffle(candidates, random).slice(0, count)) {
      const weight = Number((rule.weightMin + random() * (rule.weightMax - rule.weightMin)).toFixed(2));
      const prompt = cleanArtistPrompt(preset.prompt);
      fragments.push(weight === 1 ? prompt : `${weight}::${prompt}::`);
    }
  }
  const parts = shuffle(fragments, random);
  const fixedPrompt = fixed.trim().replace(/^[,，\s]+|[,，\s]+$/g, "");
  if (fixedPrompt) position === "start" ? parts.unshift(fixedPrompt) : parts.push(fixedPrompt);
  return { prompt: parts.join(", "), count: fragments.length, shortages };
}
