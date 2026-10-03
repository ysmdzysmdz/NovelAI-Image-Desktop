import { buildBinaryInpaintMask } from "./inpaint-mask";

self.onmessage = async (event: MessageEvent<{ id: number; bitmap: ImageBitmap }>) => {
  const { id, bitmap } = event.data;
  try {
    const { width, height } = bitmap;
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Cannot create mask canvas");
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const { rgba, any } = buildBinaryInpaintMask(ctx.getImageData(0, 0, width, height).data, width, height);
    let base64: string | null = null;
    if (any) {
      ctx.putImageData(new ImageData(rgba, width, height), 0, 0);
      const blob = await canvas.convertToBlob({ type: "image/png" });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const parts: string[] = [];
      for (let i = 0; i < bytes.length; i += 32768) {
        parts.push(String.fromCharCode(...bytes.subarray(i, i + 32768)));
      }
      base64 = btoa(parts.join(""));
    }
    self.postMessage({ id, width, height, rgba, base64 }, { transfer: [rgba.buffer] });
  } catch (error) {
    bitmap.close();
    self.postMessage({ id, error: String(error) });
  }
};
