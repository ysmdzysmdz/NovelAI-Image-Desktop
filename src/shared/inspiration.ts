export const DEFAULT_INSPIRATION_REPOSITORY = "https://github.com/ysmdzysmdz/inspiration.git";
export const INSPIRATION_SOURCES = ["artist", "general", "character"] as const;
export type InspirationSource = typeof INSPIRATION_SOURCES[number];
export interface InspirationEntry {
  tag: string;
  fields: Record<string, string>;
}
export interface InspirationSearchRequest {
  query: string;
  sources: InspirationSource[];
  advancedSearch?: boolean;
  pages?: Partial<Record<InspirationSource, number>>;
  /** null matches empty fields; undefined or an empty string leaves the field unrestricted. */
  categoryL1?: string | null;
  categoryL2?: string | null;
  series?: string | null;
}
export interface InspirationSearchGroup {
  source: InspirationSource;
  total: number;
  page: number;
  entries: InspirationEntry[];
}
export interface InspirationSearchResult {
  groups: InspirationSearchGroup[];
  pageSize: number;
}

export const DEFAULT_PROMPT_DATA_SOURCES: InspirationSource[] = ["artist", "general", "character"];
export function promptDataSources(value: unknown): InspirationSource[] {
  return Array.isArray(value)
    ? INSPIRATION_SOURCES.filter(source => value.includes(source))
    : DEFAULT_PROMPT_DATA_SOURCES;
}
