

export interface ArtistTagRecord {
  id: number;
  name: string;
  postCount: number;
  deprecated: boolean;
}

export type ArtistCatalogMode = "random" | "ranked";
export interface ArtistCatalogInfo { total:number; savedAt:number; source:"bundled"|"downloaded"; }
export interface ArtistCatalogSelection extends ArtistPoolSnapshot {
  catalog:ArtistCatalogInfo; mode:ArtistCatalogMode; seed:number;
}

export interface ArtistPoolSnapshot {
  items: ArtistTagRecord[];
  source: "network" | "cache" | "empty";
  requested: number | "all";
  rankedCount: number;
  savedAt: number | null;
  issue: "network" | "timeout" | "invalid-response" | "empty-response" | "repeated-page" | "cancelled" | null;
  httpStatus?: number;
  complete?: boolean;
  startedAt?: number;
  pages?: number;
}

export interface ArtistPoolSyncProgress {
  requestId: string;
  loaded: number;
  pages: number;
  state: "loading" | "retrying";
  retryAfterMs?: number;
}

export interface ArtistPoolTotal {
  total: number | null;
  checkedAt: number | null;
  lowerBound: boolean;
  issue: "network" | "invalid-response" | null;
}

export interface ArtistRankingSnapshot {
  items: ArtistTagRecord[];
  savedAt: number;
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
  query: string;
}

export interface ArtistWeightedTag {
  name: string;
  weight: number;
}

/** Deterministic candidate planning keeps the preview queue identical to the generated round. */
export function createArtistLabRandom(seed: number): () => number {
  let state = (Math.floor(seed) >>> 0) || 0x6d2b79f5;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}
