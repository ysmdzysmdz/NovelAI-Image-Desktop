"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerPresetImagePreview = registerPresetImagePreview;
const electron_1 = require("electron");
const node_path_1 = __importDefault(require("node:path"));
const local_media_protocol_1 = require("./local-media-protocol");
function registerPresetImagePreview(options) {
    let preview = null;
    let data = null;
    let closed = null;
    electron_1.ipcMain.handle("presetImagePreview:open", (event, request) => {
        const parent = options.getParent();
        if (!parent || parent.isDestroyed() || event.sender !== parent.webContents)
            return;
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
            const filePath = image && typeof image.src === "string" ? (0, local_media_protocol_1.localMediaUrlToPath)(image.src) : null;
            if (!filePath || !/^\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i.test(node_path_1.default.extname(filePath))) {
                throw new Error("Preset preview requires an exposed local image");
            }
            return { src: image.src, alt: typeof image.alt === "string" ? image.alt.slice(0, 500) : "" };
        });
        data = { images, index: request.index, language: options.getLanguage() };
        // The parent keeps its native caption controls and Windows Snap state.
        // Only this modal viewer is frameless, covering the parent's whole window.
        const win = new electron_1.BrowserWindow({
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
        const timeout = setTimeout(() => { if (!win.isDestroyed())
            win.destroy(); }, 15_000);
        timeout.unref();
        const closeWithParent = () => { if (!win.isDestroyed())
            win.destroy(); };
        parent.once("closed", closeWithParent);
        closed = new Promise(resolve => {
            win.once("closed", () => {
                clearTimeout(timeout);
                parent.removeListener("closed", closeWithParent);
                preview = null;
                data = null;
                closed = null;
                if (!parent.isDestroyed())
                    parent.focus();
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
        const ready = async (_event) => {
            if (_event.sender !== win.webContents || win.isDestroyed() || showing)
                return;
            showing = true;
            try {
                // Flush the fully decoded image/layout to a surface while still hidden.
                await win.webContents.capturePage(undefined, { stayHidden: true });
                if (win.isDestroyed())
                    return;
                clearTimeout(timeout);
                win.show();
            }
            catch {
                closeWithParent();
            }
        };
        electron_1.ipcMain.on("presetImagePreview:ready", ready);
        win.once("closed", () => electron_1.ipcMain.removeListener("presetImagePreview:ready", ready));
        const loading = options.devServerUrl
            ? win.loadURL(new URL("preset-image-preview.html", options.devServerUrl).toString())
            : win.loadFile(options.rendererPath);
        void loading.catch(closeWithParent);
        return closed;
    });
    electron_1.ipcMain.handle("presetImagePreview:getData", event => {
        if (!preview || preview.isDestroyed() || event.sender !== preview.webContents)
            return null;
        return data;
    });
    electron_1.ipcMain.handle("presetImagePreview:close", event => {
        if (preview && !preview.isDestroyed() && event.sender === preview.webContents)
            preview.close();
    });
}
//# sourceMappingURL=preset-image-preview.js.map