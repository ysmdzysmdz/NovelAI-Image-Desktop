/** All rating dimensions use 0 (unrated) through 3 (excellent). */
export function normalizeStylePresetRating(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(3, Math.max(0, Math.round(value)))
    : 0;
}

/** Versioning prevents a saved three-star score from being migrated again. */
export function normalizeStylePresetRatings(preset: { rating?: unknown; aestheticRating?: unknown; sunRating?: unknown; ratingVersion?: unknown }) {
  const legacy = typeof preset.rating === "number" && Number.isFinite(preset.rating)
    ? Math.min(5, Math.max(0, Math.round(preset.rating))) : 0;
  return {
    rating: preset.ratingVersion === 2 ? normalizeStylePresetRating(preset.rating)
      : legacy === 5 ? 3 : legacy === 4 ? 2 : legacy > 0 ? 1 : 0,
    aestheticRating: normalizeStylePresetRating(preset.aestheticRating),
    sunRating: normalizeStylePresetRating(preset.sunRating),
    ratingVersion: 2 as const,
  };
}
