import type { GenerationPreviewEvent } from "../shared/types";

export function OutputGenerationFrame({ preview, label }: {
  preview: GenerationPreviewEvent | null;
  label: string;
}) {
  return <span className="output-generation-frame" aria-busy="true">
    {preview?.imageDataUrl
      ? <img src={preview.imageDataUrl} alt="" draggable={false} />
      : <span className="spinner" aria-hidden="true" />}
    {preview && <progress max={1} value={preview.progress} aria-label={label} />}
  </span>;
}
