/** Move only the dragged preset; filtered-out presets keep their relative order. */
export function movePreset<T extends { id: string }>(
  presets: T[], id: string, targetId: string, edge: "before" | "after",
): T[] {
  const from = presets.findIndex(preset => preset.id === id);
  if (from < 0 || id === targetId || !presets.some(preset => preset.id === targetId)) return presets;
  const next = [...presets];
  const [preset] = next.splice(from, 1);
  const to = next.findIndex(preset => preset.id === targetId) + (edge === "after" ? 1 : 0);
  next.splice(to, 0, preset);
  return next.every((preset, index) => preset === presets[index]) ? presets : next;
}
