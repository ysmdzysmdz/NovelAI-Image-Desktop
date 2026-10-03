import type { NaiDesktopApi } from "./shared/types";
import type { PresetImagePreviewApi } from "./shared/images/preset-image-preview";

declare global {
  interface Window {
    naiDesktop: NaiDesktopApi;
    naiImagePreview: PresetImagePreviewApi;
  }
}

export {};
