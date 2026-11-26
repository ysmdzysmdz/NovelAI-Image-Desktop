"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createDwmBindings = createDwmBindings;
exports.standbyPixels = standbyPixels;
exports.attachStandbyPreview = attachStandbyPreview;
const electron_1 = require("electron");
/** All native pointers stay in the main process; no arbitrary DLL/FFI IPC. */
function createDwmBindings() {
    const koffi = require("koffi");
    const dwm = koffi.load("dwmapi.dll");
    const gdi = koffi.load("gdi32.dll");
    const user = koffi.load("user32.dll");
    const attribute = dwm.func("int32_t __stdcall DwmSetWindowAttribute(void *hwnd, uint32_t attr, const void *value, uint32_t size)");
    const invalidate = dwm.func("int32_t __stdcall DwmInvalidateIconicBitmaps(void *hwnd)");
    const thumbnail = dwm.func("int32_t __stdcall DwmSetIconicThumbnail(void *hwnd, void *bitmap, uint32_t flags)");
    const livePreview = dwm.func("int32_t __stdcall DwmSetIconicLivePreviewBitmap(void *hwnd, void *bitmap, const void *point, uint32_t flags)");
    const create = gdi.func("void * __stdcall CreateDIBSection(void *dc, const void *info, uint32_t usage, _Out_ void **bits, void *section, uint32_t offset)");
    const destroy = gdi.func("int __stdcall DeleteObject(void *object)");
    const clientRect = user.func("int __stdcall GetClientRect(void *hwnd, _Out_ void *rect)");
    const check = (code, name) => { if (code < 0)
        throw new Error(`${name}: 0x${(code >>> 0).toString(16)}`); };
    return {
        attribute(hwnd, attr, enabled) { const value = Buffer.alloc(4); value.writeInt32LE(enabled ? 1 : 0); check(attribute(hwnd, attr, value, 4), "DwmSetWindowAttribute"); },
        invalidate(hwnd) { check(invalidate(hwnd), "DwmInvalidateIconicBitmaps"); },
        clientSize(hwnd) {
            const rect = Buffer.alloc(16);
            if (!clientRect(hwnd, rect))
                throw new Error("GetClientRect failed");
            return { width: Math.max(1, rect.readInt32LE(8)), height: Math.max(1, rect.readInt32LE(12)) };
        },
        bitmap(hwnd, width, height, pixels, live) {
            if (pixels.length !== width * height * 4)
                throw new Error("Invalid standby bitmap size");
            // Top-down, opaque BGRA DIB. Negative height preserves Chromium's row order.
            const info = Buffer.alloc(44);
            info.writeUInt32LE(40, 0);
            info.writeInt32LE(width, 4);
            info.writeInt32LE(-height, 8);
            info.writeUInt16LE(1, 12);
            info.writeUInt16LE(32, 14);
            const bits = [null];
            const bitmap = create(null, info, 0, bits, null, 0);
            if (!bitmap || !bits[0]) {
                if (bitmap)
                    destroy(bitmap);
                throw new Error("CreateDIBSection failed");
            }
            try {
                koffi.encode(bits[0], "uint8_t", pixels, pixels.length);
                check(live ? livePreview(hwnd, bitmap, Buffer.alloc(8), 0) : thumbnail(hwnd, bitmap, 0), live ? "DwmSetIconicLivePreviewBitmap" : "DwmSetIconicThumbnail");
            }
            finally {
                destroy(bitmap);
            }
        },
    };
}
/** Same centered cover treatment as the in-app standby image; never capture app UI. */
function standbyPixels(source, width, height) {
    if (!source || source.isEmpty())
        return Buffer.alloc(width * height * 4, Buffer.from([0x24, 0x27, 0x20, 255]));
    const size = source.getSize();
    // Crop before resizing: very wide/tall images must not create a huge
    // intermediate bitmap just to fill a small system thumbnail.
    const cropWidth = Math.max(1, Math.min(size.width, Math.round(size.height * width / height)));
    const cropHeight = Math.max(1, Math.min(size.height, Math.round(size.width * height / width)));
    const pixels = source.crop({ x: Math.floor((size.width - cropWidth) / 2), y: Math.floor((size.height - cropHeight) / 2), width: cropWidth, height: cropHeight })
        .resize({ width, height, quality: "best" }).toBitmap({ scaleFactor: 1 });
    // Chromium nativeImage bitmap channels are premultiplied BGRA on Windows.
    for (let i = 0; i < pixels.length; i += 4) {
        const remainder = (255 - pixels[i + 3]) / 255;
        pixels[i] += Math.round(0x24 * remainder);
        pixels[i + 1] += Math.round(0x27 * remainder);
        pixels[i + 2] += Math.round(0x20 * remainder);
        pixels[i + 3] = 255;
    }
    return pixels;
}
/** Always own system previews, including while the app is active. This removes
 * the minimize/Task View snapshot race entirely. Actual app content stays live. */
function attachStandbyPreview(win, getBackground, bindings, isEnabled = () => true) {
    let status = { mode: process.platform === "win32" || bindings ? "background" : "unsupported" };
    let thumbnailCount = 0;
    let liveCount = 0;
    if (process.platform !== "win32" && !bindings)
        return { refresh() { }, status: () => status, diagnostics: () => ({ thumbnailCount, liveCount }) };
    let api;
    const handle = win.getNativeWindowHandle();
    const hwnd = handle.length === 8 ? handle.readBigUInt64LE() : BigInt(handle.readUInt32LE());
    let image = null;
    let lastVisibleSize;
    const previewSize = () => {
        // GetClientRect on an iconic window describes its minimized representation,
        // not its former workspace. Never let that overwrite the preview aspect.
        if (!win.isMinimized()) {
            const size = api.clientSize(hwnd);
            if (size.width > 1 && size.height > 1)
                lastVisibleSize = size;
        }
        if (!lastVisibleSize) {
            const bounds = win.getNormalBounds();
            lastVisibleSize = { width: Math.max(1, bounds.width), height: Math.max(1, bounds.height) };
        }
        return lastVisibleSize;
    };
    const cache = new Map();
    const fallback = (error) => {
        status = { mode: "hidden", error: String(error) };
        // A broken native bridge must not silently expose the original app thumbnail.
        if (!win.isDestroyed())
            win.setContentProtection(true);
        console.error("Standby system preview unavailable:", error);
    };
    const loadImage = () => {
        const file = getBackground();
        try {
            image = file ? electron_1.nativeImage.createFromPath(file) : null;
        }
        catch {
            image = null;
        }
        cache.clear();
    };
    const provide = (live, maxWidth, maxHeight) => {
        if (win.isDestroyed() || status.mode !== "background")
            return;
        try {
            const size = previewSize();
            const scale = Math.min(1, (maxWidth || size.width) / size.width, (maxHeight || size.height) / size.height, 4096 / size.width, 4096 / size.height);
            const targetWidth = Math.max(1, Math.floor(size.width * scale));
            const targetHeight = Math.max(1, Math.floor(size.height * scale));
            const targetEdge = Math.max(targetWidth, targetHeight);
            // The shell can request more pixels than DWM accepts. Try the full size
            // first, then find the largest accepted thumbnail with the same aspect.
            let acceptedEdge = 0;
            let upperEdge = targetEdge;
            let edge = targetEdge;
            let rejection;
            while (acceptedEdge < upperEdge) {
                const width = Math.max(1, Math.floor(targetWidth * edge / targetEdge));
                const height = Math.max(1, Math.floor(targetHeight * edge / targetEdge));
                const key = `${width}:${height}`;
                let pixels = cache.get(key);
                if (!pixels) {
                    pixels = standbyPixels(image, width, height);
                    const cacheBytes = [...cache.values()].reduce((total, buffer) => total + buffer.length, 0);
                    if (cache.size >= 4 || cacheBytes + pixels.length > 32 * 1024 * 1024)
                        cache.clear();
                    if (pixels.length <= 32 * 1024 * 1024)
                        cache.set(key, pixels);
                }
                try {
                    api.bitmap(hwnd, width, height, pixels, live);
                    acceptedEdge = edge;
                }
                catch (error) {
                    if (live || !String(error).includes("0x80070057"))
                        throw error;
                    rejection = error;
                    upperEdge = edge - 1;
                }
                edge = Math.ceil((acceptedEdge + upperEdge) / 2);
            }
            if (!acceptedEdge)
                throw rejection;
            if (live)
                liveCount++;
            else
                thumbnailCount++;
        }
        catch (error) {
            fallback(error);
        }
    };
    const refresh = () => {
        if (win.isDestroyed())
            return;
        try {
            if (!isEnabled()) {
                if (api) {
                    api.attribute(hwnd, 7, false);
                    api.attribute(hwnd, 10, false);
                }
                win.setContentProtection(false);
                status = { mode: "disabled" };
                cache.clear();
                image = null;
                return;
            }
            api ??= bindings ?? createDwmBindings();
            api.attribute(hwnd, 7, true);
            api.attribute(hwnd, 10, true);
            loadImage();
            status = { mode: "background" };
            api.invalidate(hwnd);
            win.setContentProtection(false);
        }
        catch (error) {
            fallback(error);
        }
    };
    try {
        win.hookWindowMessage(0x0323, (_wParam, lParam) => {
            const requested = lParam.readUInt32LE();
            provide(false, requested >>> 16, requested & 0xffff);
        });
        win.hookWindowMessage(0x0326, () => provide(true));
        refresh();
        const geometryChanged = () => {
            if (win.isDestroyed() || status.mode !== "background")
                return;
            try {
                previewSize();
                api.invalidate(hwnd);
            }
            catch (error) {
                fallback(error);
            }
        };
        win.on("resize", geometryChanged);
        win.on("restore", geometryChanged);
        win.on("maximize", geometryChanged);
        win.on("unmaximize", geometryChanged);
        win.once("closed", () => { cache.clear(); image = null; });
    }
    catch (error) {
        fallback(error);
    }
    return { refresh, status: () => ({ ...status }), diagnostics: () => ({ thumbnailCount, liveCount }) };
}
//# sourceMappingURL=standby-preview.js.map