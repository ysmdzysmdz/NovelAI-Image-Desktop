import type {CharCaption} from '../../shared/types';

/** Keep text and zero-valued coordinates exactly; repair only invalid storage data. */
export function normalizeCharacterCaptions(value: unknown): CharCaption[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const coordinate = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.5;
  return value.filter(v => v && typeof v === 'object').slice(0, 32).map(v => {
    const id = typeof v.id === 'string' && v.id && !seen.has(v.id) ? v.id : crypto.randomUUID();
    seen.add(id);
    return {id, prompt: typeof v.prompt === 'string' ? v.prompt : '',
      negativePrompt: typeof v.negativePrompt === 'string' ? v.negativePrompt : '',
      useCoords: v.useCoords === true, x: coordinate(v.x), y: coordinate(v.y)};
  });
}
