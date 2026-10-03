/** Positive delta moves right in the strip, which displays history in reverse. */
export function adjacentPreviewImage<T extends { id: string }>(list: T[], currentId: string | undefined, delta: number): T | undefined {
  const index = list.findIndex((item) => item.id === currentId);
  return index < 0 ? list[list.length - 1] : list[index - delta];
}

/** The session list is oldest/lowest name first; preview positions run backwards. */
export function movePreviewImage<T>(list: T[], from: number, to: number): T[] {
  if (from < 0 || to < 0 || from >= list.length || to >= list.length || from === to) return list;
  const next = [...list];
  const [item] = next.splice(list.length - 1 - from, 1);
  next.splice(list.length - 1 - to, 0, item);
  return next;
}
