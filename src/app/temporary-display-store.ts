import { create } from "zustand";
import type { HistoryItem } from "../shared/types";

type Entry = { key: string; id: string };

export const useTemporaryDisplay = create<{
  entries: Entry[];
  focusId: string | null;
  lastBrowsedId: string | null;
}>(() => ({ entries: [], focusId: null, lastBrowsedId: null }));

export function addToTemporaryDisplay(id: string) {
  const entry = { id, key: crypto.randomUUID() };
  useTemporaryDisplay.setState(state => ({ entries: [entry, ...state.entries] }));
}

export function prependGeneratedImages(images: readonly HistoryItem[]) {
  const entries = images.map(image => ({ id: image.id, key: crypto.randomUUID() })).reverse();
  useTemporaryDisplay.setState(state => ({ entries: [...entries, ...state.entries] }));
}
