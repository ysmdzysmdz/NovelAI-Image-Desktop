import type { HistoryItem } from "../types";

const outputNameOrder = new Intl.Collator("zh-CN", { numeric: true, sensitivity: "base" });
const outputPathOrder = new Intl.Collator("zh-CN", { numeric: true });

function outputStem(filePath: string) {
  const name = filePath.slice(Math.max(filePath.lastIndexOf("/"), filePath.lastIndexOf("\\")) + 1);
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}

export function compareOutputFilenames(a: { filePath: string }, b: { filePath: string }) {
  return outputNameOrder.compare(outputStem(a.filePath), outputStem(b.filePath))
    || outputPathOrder.compare(a.filePath, b.filePath);
}

/** Store order runs backwards from the displayed strip. Anchor a batch at its
 * first saved image so a later repair cannot move the batch to the front. */
export function sortHistoryImages(items: HistoryItem[]): HistoryItem[] {
  const batches = new Map<string, HistoryItem[]>();
  const blocks: { anchor: HistoryItem; images: HistoryItem[] }[] = [];
  for (const item of items) {
    if (!item.historyBatch) {
      blocks.push({ anchor: item, images: [item] });
      continue;
    }
    const id = item.historyBatch.jobId;
    const batch = batches.get(id);
    if (batch) batch.push(item);
    else batches.set(id, [item]);
  }
  for (const images of batches.values()) {
    const anchor = images.reduce((first, next) =>
      next.createdAt < first.createdAt || (next.createdAt === first.createdAt && compareOutputFilenames(next, first) < 0) ? next : first);
    images.sort((a, b) => b.historyBatch!.position - a.historyBatch!.position || compareOutputFilenames(a, b));
    blocks.push({ anchor, images });
  }
  return blocks.sort((a, b) => compareOutputFilenames(a.anchor, b.anchor)).flatMap(block => block.images);
}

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
