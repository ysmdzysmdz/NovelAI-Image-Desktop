import type { AppLanguage } from "../types";

export interface PresetImagePreviewRequest {
  images: { src: string; alt: string }[];
  index: number;
}

export interface PresetImagePreviewData extends PresetImagePreviewRequest {
  language: AppLanguage;
}

export interface PresetImagePreviewApi {
  getData: () => Promise<PresetImagePreviewData>;
  ready: () => void;
  close: () => Promise<void>;
}
