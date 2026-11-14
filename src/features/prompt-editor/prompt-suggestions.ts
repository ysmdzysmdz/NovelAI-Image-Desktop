import type { InspirationSearchResult } from "../../shared/inspiration";
import type { TagSuggestion } from "../../shared/types";

export function localPromptSuggestions(result: InspirationSearchResult): TagSuggestion[] {
  return result.groups.flatMap(group => group.entries.map(entry => ({
    tag: entry.tag, description: entry.fields.notes ?? "", count: 0,
    category: group.source === "artist" ? 1 : group.source === "character" ? 4 : 0,
  })));
}

/** Keep local notes when a remote service returns the same tag. */
export function mergePromptSuggestions(local: TagSuggestion[], external: TagSuggestion[]): TagSuggestion[] {
  const seen = new Set<string>();
  return [...local, ...external].filter(item => {
    const key = item.tag.toLowerCase().replace(/_/g, " ");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
