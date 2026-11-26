"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
// The preview can read its own image list and close itself; it has no main-window API.
const api = {
    getData: () => electron_1.ipcRenderer.invoke("presetImagePreview:getData"),
    ready: () => electron_1.ipcRenderer.send("presetImagePreview:ready"),
    close: () => electron_1.ipcRenderer.invoke("presetImagePreview:close"),
};
electron_1.contextBridge.exposeInMainWorld("naiImagePreview", api);
//# sourceMappingURL=preset-image-preview-preload.js.map