import type { GenerateResult } from "../shared/types";

export type GenerationQueueEvent =
  | { type: "started"; id: string }
  | { type: "result"; id: string; result: GenerateResult }
  | { type: "cancelled"; id: string; reason: string };
const listeners = new Set<(event: GenerationQueueEvent) => void>();

export function subscribeGenerationQueue(listener: (event: GenerationQueueEvent) => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function emitGenerationQueueEvent(event: GenerationQueueEvent): void {
  for (const listener of listeners) {
    try { listener(event); } catch (error) { console.error("[generation observer]", error); }
  }
}
