import { useAppStore } from "../../app/store";
import type { StylePromptPreviewImage } from "../types";

export async function openPresetImagePreview(images: Pick<StylePromptPreviewImage, "fileUrl" | "name">[], index: number) {
  try {
    await window.naiDesktop.openPresetImagePreview({
      images: images.map(image => ({ src: image.fileUrl, alt: image.name })),
      index,
    });
  } catch (error) {
    console.error("[preset-image-preview]", error);
    useAppStore.getState().setToast(String(error));
  }
}
