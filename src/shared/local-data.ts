import type { InspirationSource } from "./inspiration";

export interface LocalDataFilterCounts {
  total: number;
  emptyCategoryL1: number;
  emptyCategoryL2: number;
  emptySeries: number;
  categoryL2ByParent: { name: string; total: number; empty: number }[];
}

export interface LocalDataPage {
  filterCounts: LocalDataFilterCounts;
  source: InspirationSource;
  headers: string[];
  rows: { index: number; values: string[] }[];
  total: number;
  page: number;
  pageSize: number;
  revision: string;
  filePath: string;
  categories?: LocalDataCategory[];
  series?: string[];
  seriesDetails?: { name: string; count: number }[];
}
export interface LocalDataFilters {
  /** null matches blank fields; undefined or an empty string matches all values. */
  categoryL1?: string | null;
  categoryL2?: string | null;
  series?: string | null;
}
export interface LocalDataQuery extends LocalDataFilters { source: InspirationSource; query: string; page: number }
export type LocalDataUpdate = { source: InspirationSource; revision: string } & (
  | { operation?: "update"; index: number; values: string[] }
  | { operation: "create"; values: string[] }
  | { operation: "delete"; index: number }
);

export interface LocalDataCategory {
  name: string;
  count: number;
  children: { name: string; count: number }[];
}
export type CategoryDefinition = { name: string; children: string[] };
export interface LocalCategoryUpdate {
  operation: "create" | "rename" | "delete";
  level: 1 | 2;
  parent?: string;
  name: string;
  newName?: string;
  revision: string;
}

export type LocalSeriesUpdate = Omit<LocalCategoryUpdate, "level" | "parent">;
