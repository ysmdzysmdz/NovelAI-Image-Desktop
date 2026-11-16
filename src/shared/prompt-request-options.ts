export const PROMPT_REQUEST_OPTION_KEYS = [
  "appendStyleNewline",
  "expandWildcards",
  "stripComments",
  "retryCharacterPrompts",
] as const;

export type PromptRequestOption = typeof PROMPT_REQUEST_OPTION_KEYS[number];
export type PromptRequestOptions = Record<PromptRequestOption | "normalizeTags", boolean>;

export function normalizePromptRequestOptions(value: unknown): Partial<PromptRequestOptions> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const input = value as Record<string, unknown>;
  const options: Partial<PromptRequestOptions> = {};
  for (const key of PROMPT_REQUEST_OPTION_KEYS) {
    if (typeof input[key] === "boolean") options[key] = input[key];
  }
  // The old deduplication switch was the editor's opt-out. Fall back to the
  // old spacing switch for saved options that never specified deduplication.
  const normalizeTags = [input.normalizeTags, input.deduplicateTags, input.normalizeTagSpacing]
    .find(value => typeof value === "boolean");
  if (typeof normalizeTags === "boolean") options.normalizeTags = normalizeTags;
  if (options.stripComments !== undefined) options.stripComments = true;
  return Object.keys(options).length > 0 ? options : undefined;
}

export function resolvePromptRequestOptions(params: {
  preservePromptText?: boolean;
  promptRequestOptions?: Partial<PromptRequestOptions>;
}, defaultStyleNewline = true): PromptRequestOptions {
  const normalize = params.preservePromptText !== true;
  return {
    normalizeTags: normalize,
    appendStyleNewline: defaultStyleNewline,
    expandWildcards: normalize,
    retryCharacterPrompts: true,
    ...normalizePromptRequestOptions(params.promptRequestOptions),
    stripComments: true,
  };
}
