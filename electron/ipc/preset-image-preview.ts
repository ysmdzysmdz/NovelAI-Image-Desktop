import { BrowserWindow, ipcMain } from "electron";
import path from "node:path";
import type { AppLanguage } from "../../src/shared/types";
import type { PresetImagePreviewData, PresetImagePreviewRequest } from "../../src/shared/images/preset-image-preview";
import { localMediaUrlToPath } from "./local-media-protocol";

export function registerPresetImagePreview(options: {
  getParent: () => BrowserWindow | null;
  getLanguage: () => AppLanguage;
  preloadPath: string;
  rendererPath: string;
  devServerUrl?: string;
}) {
  let preview: BrowserWindow | null = null;
  let data: PresetImagePreviewData | null = null;
  let closed: Promise<void> | null = null;

  ipcMain.handle("presetImagePreview:open", (event, request: PresetImagePreviewRequest) => {
    const parent = options.getParent();
    if (!parent || parent.isDestroyed() || event.sender !== parent.webContents) return;
    if (preview && !preview.isDestroyed()) {
      preview.focus();
      return closed;
    }
    if (!request || !Array.isArray(request.images) || request.images.length < 1
      || request.images.length > 3 || !Number.isInteger(request.index)
      || request.index < 0 || request.index >= request.images.length) {
      throw new Error("Invalid preset image preview request");
    }
    const images = request.images.map(image => {
      const src = typeof image?.src === "string" ? image.src : "";
      const isRasterDataUrl = /^data:image\/(?:png|jpeg|webp|gif|bmp|avif);base64,[A-Za-z0-9+/]+={0,2}$/i.test(src);
      const filePath = isRasterDataUrl ? null : localMediaUrlToPath(src);
      if (!isRasterDataUrl && (!filePath || !/^\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i.test(path.extname(filePath)))) {
        throw new Error("Preset preview requires an exposed local image or raster image data");
      }
      return { src, alt: typeof image.alt === "string" ? image.alt.slice(0, 500) : "" };
    });
    data = { images, index: request.index, language: options.getLanguage() };
    // The parent keeps its native caption controls and Windows Snap state.
    // Only this modal viewer is frameless, covering the parent's whole window.
    const win = new BrowserWindow({
      ...parent.getBounds(),
      parent,
      modal: true,
      frame: false,
      thickFrame: false,
      show: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      skipTaskbar: true,
      backgroundColor: "#111318",
      title: "Image preview",
      webPreferences: {
        preload: options.preloadPath,
        backgroundThrottling: false,
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
      },
    });
    preview = win;
    const timeout = setTimeout(() => { if (!win.isDestroyed()) win.destroy(); }, 15_000);
    timeout.unref();
    const closeWithParent = () => { if (!win.isDestroyed()) win.destroy(); };
    parent.once("closed", closeWithParent);
    closed = new Promise<void>(resolve => {
      win.once("closed", () => {
        clearTimeout(timeout);
        parent.removeListener("closed", closeWithParent);
        preview = null;
        data = null;
        closed = null;
        if (!parent.isDestroyed()) parent.focus();
        resolve();
      });
    });
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", event => event.preventDefault());
    win.webContents.once("render-process-gone", closeWithParent);
    win.webContents.once("did-fail-load", closeWithParent);
    // Keep geometry changes before page loading. Resizing immediately before
    // show can expose the old compositor surface along the right/bottom edges.
    win.setBounds(parent.getBounds());
    let showing = false;
    const ready = async (_event: Electron.IpcMainEvent) => {
      if (_event.sender !== win.webContents || win.isDestroyed() || showing) return;
      showing = true;
      try {
        // Flush the fully decoded image/layout to a surface while still hidden.
        await win.webContents.capturePage(undefined, { stayHidden: true });
        if (win.isDestroyed()) return;
        clearTimeout(timeout);
        win.show();
      } catch {
        closeWithParent();
      }
    };
    ipcMain.on("presetImagePreview:ready", ready);
    win.once("closed", () => ipcMain.removeListener("presetImagePreview:ready", ready));
    const loading = options.devServerUrl
      ? win.loadURL(new URL("preset-image-preview.html", options.devServerUrl).toString())
      : win.loadFile(options.rendererPath);
    void loading.catch(closeWithParent);
    return closed;
  });

  ipcMain.handle("presetImagePreview:getData", event => {
    if (!preview || preview.isDestroyed() || event.sender !== preview.webContents) return null;
    return data;
  });
  ipcMain.handle("presetImagePreview:close", event => {
    if (preview && !preview.isDestroyed() && event.sender === preview.webContents) preview.close();
  });
}
