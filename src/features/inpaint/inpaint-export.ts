let pending: Promise<void> | null = null;

export function trackInpaintExport(task: Promise<void>) {
  pending = task;
  void task.finally(() => { if (pending === task) pending = null; }).catch(() => {});
}

/** Generation must use the latest completed stroke, even after rapid input. */
export async function waitForInpaintExport() {
  while (pending) await pending;
}

type ExportResult = { width: number; height: number; rgba: Uint8ClampedArray<ArrayBuffer>; base64: string | null };
let worker: Worker | null = null;
let nextId = 0;
const requests = new Map<number, { resolve: (result: ExportResult) => void; reject: (error: Error) => void }>();

export async function exportInpaintCanvas(canvas: HTMLCanvasElement): Promise<ExportResult> {
  // Snapshot before yielding so later strokes cannot mutate this export.
  const bitmap = await createImageBitmap(canvas);
  if (!worker) {
    worker = new Worker(new URL("./inpaint-export.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (event: MessageEvent<ExportResult & { id: number; error?: string }>) => {
      const request = requests.get(event.data.id);
      requests.delete(event.data.id);
      if (event.data.error) request?.reject(new Error(event.data.error));
      else request?.resolve(event.data);
    };
    worker.onerror = event => {
      for (const request of requests.values()) request.reject(new Error(event.message));
      requests.clear();
      worker?.terminate();
      worker = null;
    };
  }
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    requests.set(id, { resolve, reject });
    try { worker!.postMessage({ id, bitmap }, [bitmap]); }
    catch (error) { requests.delete(id); bitmap.close(); reject(error); }
  });
}
