import { create } from "zustand";

export type PresetKind = "style" | "prompt";
export type RatingComparison = "=" | "≥" | "≤";

export interface StylePresetFilters {
  ratingComparison: RatingComparison;
  ratingFilter: string;
  aestheticComparison: RatingComparison;
  aestheticFilter: string;
  sunComparison: RatingComparison;
  sunFilter: string;
}

export interface PresetManagerTabNavigation {
  expandedGroups: string[];
  filteredGroupExpansion: Record<string, boolean>;
  initialized: boolean;
  selectedId: string | null;
  query: string;
  filterKey: string;
  scrollTop: number;
  filteredScrollTop: number;
  filterAnchorId: string | null;
  reveal: { id: string; focus: boolean; version: number } | null;
}

type Update<T> = T | ((previous: T) => T);

interface PresetManagerNavigation {
  activeManagerId: string | null;
  tabs: Record<PresetKind, PresetManagerTabNavigation>;
  styleFilters: StylePresetFilters;
  openManager: (id: string) => void;
  closeManager: (id: string) => void;
  initialize: (kind: PresetKind, id: string | null, group?: string) => void;
  select: (kind: PresetKind, id: string | null, options?: { reveal?: boolean; focus?: boolean }) => void;
  clearSelection: (kind: PresetKind) => void;
  requestReveal: (kind: PresetKind, id: string, focus?: boolean) => void;
  finishReveal: (kind: PresetKind, version: number) => void;
  setQuery: (kind: PresetKind, query: string) => void;
  setStyleFilters: (patch: Partial<StylePresetFilters>) => void;
  setFilterKey: (kind: PresetKind, key: string) => void;
  rememberScroll: (kind: PresetKind, filtered: boolean, top: number) => void;
  setExpandedGroups: (kind: PresetKind, value: Update<string[]>) => void;
  setFilteredGroupExpansion: (kind: PresetKind, value: Update<Record<string, boolean>>) => void;
}

const newTab = (): PresetManagerTabNavigation => ({
  expandedGroups: [],
  filteredGroupExpansion: {},
  initialized: false,
  selectedId: null,
  query: "",
  filterKey: "",
  scrollTop: 0,
  filteredScrollTop: 0,
  filterAnchorId: null,
  reveal: null,
});

/** Session navigation is shared by every manager entry point and survives
 * prompt-panel unmounts. Preset data remains in the application settings. */
export const usePresetManagerNavigation = create<PresetManagerNavigation>((set, get) => {
  let revealVersion = 0;
  const reveal = (id: string, focus = false) => ({ id, focus, version: ++revealVersion });
  return {
    activeManagerId: null,
    tabs: { style: newTab(), prompt: newTab() },
    styleFilters: {
      ratingComparison: "≥", ratingFilter: "0",
      aestheticComparison: "≥", aestheticFilter: "0",
      sunComparison: "≥", sunFilter: "0",
    },
    openManager(id) {
      set(state => state.activeManagerId === id ? state : { activeManagerId: id });
    },
    closeManager(id) {
      set(state => state.activeManagerId === id ? { activeManagerId: null } : state);
    },
    initialize(kind, id, group) {
      set(state => {
        const tab = state.tabs[kind];
        if (tab.initialized) return state;
        return {
          tabs: { ...state.tabs, [kind]: { ...tab, initialized: true, selectedId: id,
            expandedGroups: id && group ? [...new Set([...tab.expandedGroups, group])] : tab.expandedGroups,
          } },
        };
      });
    },
    select(kind, id, options) {
      set(state => {
        const tab = state.tabs[kind];
        const filterAnchorId = id !== null && tab.filterKey ? id : null;
        const nextReveal = id === null ? null : options?.reveal ? reveal(id, options.focus) : tab.reveal;
        if (tab.initialized && tab.selectedId === id && tab.filterAnchorId === filterAnchorId && tab.reveal === nextReveal) return state;
        return { tabs: { ...state.tabs, [kind]: {
          ...tab, initialized: true, selectedId: id, filterAnchorId,
          reveal: id !== tab.selectedId && !options?.reveal ? null : nextReveal,
        } } };
      });
    },
    clearSelection(kind) {
      get().select(kind, null);
    },
    requestReveal(kind, id, focus = false) {
      set(state => ({ tabs: { ...state.tabs, [kind]: { ...state.tabs[kind], reveal: reveal(id, focus) } } }));
    },
    finishReveal(kind, version) {
      set(state => state.tabs[kind].reveal?.version === version
        ? { tabs: { ...state.tabs, [kind]: { ...state.tabs[kind], reveal: null } } } : state);
    },
    setQuery(kind, query) {
      set(state => state.tabs[kind].query === query ? state
        : { tabs: { ...state.tabs, [kind]: { ...state.tabs[kind], query } } });
    },
    setStyleFilters(patch) {
      set(state => Object.entries(patch).every(([key, value]) => state.styleFilters[key as keyof StylePresetFilters] === value)
        ? state : { styleFilters: { ...state.styleFilters, ...patch } });
    },
    setFilterKey(kind, key) {
      set(state => {
        const tab = state.tabs[kind];
        if (tab.filterKey === key) return state;
        const leavingFilter = Boolean(tab.filterKey) && !key;
        const anchor = leavingFilter && tab.filterAnchorId === tab.selectedId ? tab.filterAnchorId : null;
        return {
          tabs: { ...state.tabs, [kind]: {
            ...tab, filterKey: key, filteredScrollTop: 0, filteredGroupExpansion: {},
            filterAnchorId: leavingFilter ? null : tab.filterAnchorId,
            reveal: anchor ? reveal(anchor) : null,
          } },
        };
      });
    },
    rememberScroll(kind, filtered, top) {
      const key = filtered ? "filteredScrollTop" : "scrollTop";
      const value = Number.isFinite(top) ? Math.max(0, top) : 0;
      set(state => state.tabs[kind][key] === value ? state
        : { tabs: { ...state.tabs, [kind]: { ...state.tabs[kind], [key]: value } } });
    },
    setExpandedGroups(kind, value) {
      set(state => {
        const next = [...new Set(typeof value === "function" ? value(state.tabs[kind].expandedGroups) : value)];
        return next.length === state.tabs[kind].expandedGroups.length && next.every((group, index) => group === state.tabs[kind].expandedGroups[index])
          ? state : { tabs: { ...state.tabs, [kind]: { ...state.tabs[kind], expandedGroups: next } } };
      });
    },
    setFilteredGroupExpansion(kind, value) {
      set(state => {
        const next = typeof value === "function" ? value(state.tabs[kind].filteredGroupExpansion) : value;
        const current = state.tabs[kind].filteredGroupExpansion;
        return Object.keys(next).length === Object.keys(current).length
          && Object.keys(next).every(group => Object.hasOwn(current, group) && next[group] === current[group])
          ? state : { tabs: { ...state.tabs, [kind]: { ...state.tabs[kind], filteredGroupExpansion: next } } };
      });
    },
  };
});
