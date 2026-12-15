import type { ArtistKeyword, StylePromptPreset } from "../../shared/types";
import { normalizeStylePresetRatings } from "../../shared/style-preset-rating";

type WeightRange = Pick<ArtistKeyword, "weightMin" | "weightMax">;

export function validWeightRange({ weightMin, weightMax }: WeightRange) {
  return [weightMin, weightMax, weightMax - weightMin].every(Number.isFinite) && weightMax >= weightMin;
}

function weighted(prompt: string, { weightMin, weightMax }: WeightRange, random: () => number) {
  const weight = Number((weightMin + random() * (weightMax - weightMin)).toFixed(2));
  return weight === 1 ? prompt : `${weight}::${prompt}::`;
}

const tagKey = (text: string) => text.replace(/\\_/g, "_").replace(/[_\s]+/g, " ").replace(/\s*:\s*/g, ":").trim().toLowerCase();

// Remove matching tags without breaking weights that span multiple comma-separated tags.
function withoutKeywords(prompt: string, keywords: ReadonlyMap<string, ArtistKeyword>) {
  if (!keywords.size) return prompt;
  const stack = [{ open: "", tags: [] as string[] }];
  let changed = false;
  for (const raw of prompt.split(/[,，]/)) {
    let tag = raw.trim();
    for (let open; (open = tag.match(/^(?:[\[{]|[+-]?(?:\d+\.?\d*|\.\d+)::)/));) {
      stack.push({ open: open[0], tags: [] });
      tag = tag.slice(open[0].length).trimStart();
    }
    const close = tag.match(/(?:[\]}]|::|\s)+$/)?.[0] ?? "";
    tag = tag.slice(0, tag.length - close.length).trim();
    if (keywords.has(tagKey(tag))) changed = true;
    else if (tag) stack.at(-1)!.tags.push(tag);
    for (const token of close.match(/[\]}]|::/g) ?? []) {
      if (stack.length === 1) return prompt;
      const scope = stack.pop()!;
      if (scope.tags.length) stack.at(-1)!.tags.push(scope.open + scope.tags.join(", ") + token);
    }
  }
  return changed && stack.length === 1 ? stack[0].tags.join(", ") : prompt;
}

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
    && validWeightRange(rule)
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
  keywords: readonly ArtistKeyword[] = [], random = Math.random,
) {
  const extra = new Map<string, ArtistKeyword>();
  for (const [index, keyword] of keywords.entries()) {
    if (!keyword.text.trim()) continue;
    if (!validWeightRange(keyword)) throw new Error(`随机权重关键词 ${index + 1}：请填写有效权重，上限不能小于下限。`);
    for (const raw of keyword.text.split(/[,，]/)) {
      const tag = raw.replace(/^(?:\s*(?:[\[{]|[+-]?(?:\d+\.?\d*|\.\d+)::))+|(?:[\]}]|::|\s)+$/g, "").trim();
      const key = tagKey(tag);
      if (key && !extra.has(key)) extra.set(key, { ...keyword, text: tag });
    }
  }
  const fragments: string[] = [];
  const shortages: string[] = [];
  for (const { group, rule } of rules) {
    if (!rule.enabled) continue;
    if (![rule.countMin, rule.countMax].every(n => Number.isSafeInteger(n) && n >= 0) || rule.countMax < rule.countMin ||
      !validWeightRange(rule)) {
      throw new Error(`${group}：请填写有效范围，数量须为非负整数，上限不能小于下限。`);
    }
    const candidates = matchingArtistPresets(presets, group, rule);
    const count = rule.countMin + Math.floor(random() * (rule.countMax - rule.countMin + 1));
    if (count > candidates.length) shortages.push(group);
    for (const preset of shuffle(candidates, random).slice(0, count)) {
      const prompt = withoutKeywords(cleanArtistPrompt(preset.prompt), extra);
      if (prompt) fragments.push(weighted(prompt, rule, random));
    }
  }
  const parts = shuffle(fragments, random);
  const start: string[] = [];
  for (const keyword of extra.values()) {
    const target = keyword.position === "start" ? start : parts;
    target.push(weighted(keyword.text, keyword, random));
  }
  return { prompt: [...start, ...parts].join(", "), count: fragments.length, shortages };
}
