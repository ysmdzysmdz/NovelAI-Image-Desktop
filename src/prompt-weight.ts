// Numeric prompt weights; legacy braces are read for compatibility.

export interface WeightedTag {
  /** The tag text without its weight wrapper. */
  core: string;
  /** Explicit multiplier; unweighted tags default to 1. */
  weight: number;
  /** Raw original segment (used to preserve anything we don't understand). */
  raw: string;
}

const PER_BRACE = 1.05;

/** Keep physical editor lines and source offsets, including skipped blank lines. */
export function groupPromptTagsByLine(prompt: string) {
  return [...prompt.matchAll(/[^\r\n]*(?:\r\n|\r|\n|$)/g)]
    .map((match, index) => {
      const text = match[0].replace(/[\r\n]+$/, "");
      return {
        lineNumber: index + 1,
        from: match.index!,
        text,
        tags: splitPromptTags(text).map(parseWeightedTag),
      };
    })
    .filter(line => line.tags.length > 0);
}

/** Split a prompt into comma-separated segments, keeping non-empty ones. */
export function splitPromptTags(prompt: string): string[] {
  return prompt
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/** Read numeric weights and legacy brace weights. */
export function parseWeightedTag(raw: string): WeightedTag {
  let s = raw.trim();
  let level = 0;
  // Peel matching outer braces/brackets one layer at a time.
  for (;;) {
    if (s.length >= 2 && s.startsWith("{") && s.endsWith("}")) {
      s = s.slice(1, -1).trim();
      level += 1;
    } else if (s.length >= 2 && s.startsWith("[") && s.endsWith("]")) {
      s = s.slice(1, -1).trim();
      level -= 1;
    } else {
      break;
    }
  }
  const numeric = s.match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))::([\s\S]*)::$/);
  const weight = Math.pow(PER_BRACE, level) * (numeric ? Number(numeric[1]) : 1);
  return { core: numeric ? numeric[2].trim() : s, weight, raw: raw.trim() };
}

/** Serialize numeric weights without floating-point tails. */
export function serializeWeightedTag(core: string, weight: number): string {
  const c = core.trim();
  if (!c) return "";
  const rounded = Number(weight.toFixed(2));
  return rounded === 1 ? c : `${rounded}::${c}::`;
}

export function formatMultiplier(weight: number): string {
  return `×${weight.toFixed(2)}`;
}

/**
 * Replace only the selected tag in the original prompt. `index` refers to the
 * position within splitPromptTags(prompt). Preserves whitespace and all other tags.
 */
export function setTagWeightInPrompt(prompt: string, index: number, weight: number): string {
  if (!Number.isInteger(index) || index < 0 || !Number.isFinite(weight)) return prompt;
  // Match the same non-empty comma segments as splitPromptTags, but retain
  // source offsets. Joining trimmed tags used to erase newlines and spacing.
  const segments = [...prompt.matchAll(/[^,]+/g)].filter(match => match[0].trim());
  const segment = segments[index];
  if (!segment) return prompt;
  const raw = segment[0];
  const from = segment.index! + raw.length - raw.trimStart().length;
  const to = segment.index! + raw.trimEnd().length;
  const { core } = parseWeightedTag(raw);
  return prompt.slice(0, from) + serializeWeightedTag(core, weight) + prompt.slice(to);
}
