import type { NaiDesktopApi } from "./types";
import type { PresetImagePreviewApi } from "./preset-image-preview";

declare global {
  interface Window {
    naiDesktop: NaiDesktopApi;
    naiImagePreview: PresetImagePreviewApi;
  }
}

export {};
