// Small pure text helpers shared by the prompt UI. Kept separate for testing.

/** Format a Danbooru post count compactly (1_900_000 -> "1.9M"). */
export function fmtCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}k`;
  return String(n);
}

// Word characters for autocomplete. Includes CJK so Chinese input (e.g. "蓝眼")
// triggers the 灵感胶囊 suggestions, plus latin word chars and hyphen.
const WORD_CHAR = /[\w㐀-鿿-]/;

/** The "word" immediately left of the cursor and where it starts. */
export function wordAtCursor(text: string, cursor: number): { word: string; start: number } {
  let s = cursor;
  while (s > 0 && WORD_CHAR.test(text[s - 1])) s--;
  return { word: text.slice(s, cursor), start: s };
}

/** Replace only the current token and its same-line separator, never line breaks. */
export function completePromptTag(text: string, cursor: number, tag: string) {
  const { start } = wordAtCursor(text, cursor);
  let end = cursor;
  while (end < text.length && WORD_CHAR.test(text[end])) end++;
  const after = text.slice(end).replace(/^[ \t]*,[ \t]*/, "");
  const insertion = `${tag}, `;
  return { value: text.slice(0, start) + insertion + after, cursor: start + insertion.length };
}

export function insertPromptTag(text: string, tag: string, selection?: { start: number; end: number }) {
  const start = Math.max(0, Math.min(text.length, selection?.start ?? text.length));
  const end = Math.max(start, Math.min(text.length, selection?.end ?? start));
  const before = text.slice(0, start);
  const after = text.slice(end);
  const separator = before && !/[,\r\n][ \t]*$/.test(before) ? ", " : "";
  const insertion = separator + tag + ", ";
  return { value: before + insertion + after, cursor: start + insertion.length };
}
