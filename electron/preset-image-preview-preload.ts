import { contextBridge, ipcRenderer } from "electron";
import type { PresetImagePreviewApi } from "../src/shared/images/preset-image-preview";

// The preview can read its own image list and close itself; it has no main-window API.
const api: PresetImagePreviewApi = {
  getData: () => ipcRenderer.invoke("presetImagePreview:getData"),
  ready: () => ipcRenderer.send("presetImagePreview:ready"),
  close: () => ipcRenderer.invoke("presetImagePreview:close"),
};
contextBridge.exposeInMainWorld("naiImagePreview", api);
