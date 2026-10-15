/** Older presets have no rating. Only whole-star scores from 0 to 5 are stored. */
export function normalizeStylePresetRating(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(5, Math.max(0, Math.round(value)))
    : 0;
}
