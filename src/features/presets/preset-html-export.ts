import template from "./preset-offline.html?raw";
import type { AppSettings, PresetGallery, StylePromptPreviewImage } from "../../shared/types";
import { normalizeStylePresetRatings } from "../../shared/style-preset-rating";

/** Keep directory-relative references only: no desktop URLs or image bytes. */
export function portablePresetImage(image: StylePromptPreviewImage, root: string) {
  const file = image.filePath.replace(/\\/g, "/");
  const prefix = root.replace(/\\/g, "/").replace(/\/$/, "") + "/";
  const relative = file.toLowerCase().startsWith(prefix.toLowerCase()) ? file.slice(prefix.length) : file.split("/").pop()!;
  return { name: image.name, path: relative };
}

export function buildPresetHtml(settings: Pick<AppSettings, "stylePromptPresets" | "positivePromptPresets" | "presetImageDir" | "presetGalleryDir">, galleries: Record<string, PresetGallery>) {
  const references = (images?: StylePromptPreviewImage[]) => (images ?? []).map(image => portablePresetImage(image, settings.presetImageDir));
  const data = [
    ...settings.stylePromptPresets.map(preset => ({
      kind: "style", name: preset.name, group: preset.group || "Default", ...normalizeStylePresetRatings(preset),
      stylePrompt: preset.prompt, prompt: "", negativePrompt: "", charCaptions: [],
      references: references(preset.previewImages),
      rows: (galleries[preset.id]?.rows ?? []).map(row => ({ name: row.name, images: row.images.map(image => portablePresetImage(image, settings.presetGalleryDir)) })),
    })),
    ...settings.positivePromptPresets.map(preset => ({
      kind: "prompt", name: preset.name, group: preset.group || "Default", stylePrompt: preset.stylePrompt ?? "", prompt: preset.prompt,
      negativePrompt: preset.negativePrompt ?? "", charCaptions: preset.charCaptions ?? [],
      references: references(preset.previewImages), rows: [],
    })),
  ];
  // Script raw-text elements do not honor HTML entities. Escape '<' in JSON.
  const json = JSON.stringify(data).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  return template.replace("/*PRESET_DATA*/[]", () => json);
}

export async function downloadPresetHtml(settings: AppSettings) {
  const galleries: Record<string, PresetGallery> = Object.create(null);
  // Bound IPC work for large libraries; export every preset, regardless of UI filters.
  for (const preset of settings.stylePromptPresets) {
    galleries[preset.id] = await window.naiDesktop.readPresetGallery(preset.id);
  }
  const url = URL.createObjectURL(new Blob([buildPresetHtml(settings, galleries)], { type: "text/html;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "预设离线浏览.html";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
