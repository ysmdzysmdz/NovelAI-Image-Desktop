import { useSyncExternalStore } from "react";

let version = 0;
let unsubscribe: (() => void) | undefined;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  unsubscribe ??= window.naiDesktop?.onInspirationDatabaseChanged?.(() => {
    version++;
    for (const notify of listeners) notify();
  });
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      unsubscribe?.();
      unsubscribe = undefined;
    }
  };
}

export function useInspirationDatabaseVersion() {
  return useSyncExternalStore(subscribe, () => version);
}
