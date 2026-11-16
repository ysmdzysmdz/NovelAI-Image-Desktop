import { EventEmitter } from "node:events";
import type { BrowserWindow } from "electron";
import { describe, expect, it, vi } from "vitest";
const native = vi.hoisted(() => ({ createFromPath: vi.fn(() => ({ isEmpty: () => true })) }));
vi.mock("electron", () => ({ nativeImage: native }));
import { attachStandbyPreview, standbyPixels, type DwmBindings } from "./standby-preview";
function fixture(enabled = () => true) {
  const hooks = new Map<number, (w: Buffer, l: Buffer) => void>();
  const handle = Buffer.alloc(8); handle.writeBigUInt64LE(123n);
  const win = Object.assign(new EventEmitter(), {
    getNativeWindowHandle: () => handle, isDestroyed: () => false, isMinimized: vi.fn(() => false), getNormalBounds: () => ({ width: 800, height: 600 }), setContentProtection: vi.fn(),
    hookWindowMessage: (id: number, hook: (w: Buffer, l: Buffer) => void) => hooks.set(id, hook),
  });
  const api = { attribute: vi.fn(), invalidate: vi.fn(), clientSize: vi.fn(() => ({ width: 800, height: 600 })), bitmap: vi.fn() } satisfies DwmBindings;
  let background = "";
  const preview = attachStandbyPreview(win as unknown as BrowserWindow, () => background, api, enabled);
  return { win, hooks, api, preview, setBackground: (value: string) => { background = value; } };
}
describe("Windows standby previews", () => {
  it("disables native overrides and can re-enable them without restarting", () => {
    let enabled = false;
    const { preview, api, hooks, win } = fixture(() => enabled);
    expect(preview.status().mode).toBe("disabled");
    hooks.get(0x0326)!(Buffer.alloc(8), Buffer.alloc(8));
    expect(api.bitmap).not.toHaveBeenCalled();
    enabled = true; preview.refresh();
    expect(preview.status().mode).toBe("background");
    hooks.get(0x0326)!(Buffer.alloc(8), Buffer.alloc(8));
    expect(api.bitmap).toHaveBeenCalledOnce();
    enabled = false; preview.refresh();
    expect(api.attribute.mock.calls.slice(-2)).toEqual([[123n, 7, false], [123n, 10, false]]);
    expect(win.setContentProtection).toHaveBeenLastCalledWith(false);
    hooks.get(0x0326)!(Buffer.alloc(8), Buffer.alloc(8));
    expect(api.bitmap).toHaveBeenCalledOnce();
  });
  it("preserves the last visible aspect ratio through minimized resize and refresh", () => {
    const { win, api, hooks, preview } = fixture();
    api.clientSize.mockReturnValue({ width: 1600, height: 900 });
    win.emit("maximize");
    win.isMinimized.mockReturnValue(true);
    api.clientSize.mockReturnValue({ width: 160, height: 28 });
    api.clientSize.mockClear();
    win.emit("resize");
    preview.refresh();
    const bounds = Buffer.alloc(8); bounds.writeUInt32LE((320 << 16) | 240);
    hooks.get(0x0323)!(Buffer.alloc(8), bounds);
    expect(api.bitmap.mock.calls[0].slice(1, 3)).toEqual([320, 180]);
    hooks.get(0x0326)!(Buffer.alloc(8), Buffer.alloc(8));
    expect(api.bitmap.mock.calls[1].slice(1, 3)).toEqual([1600, 900]);
    expect(api.clientSize).not.toHaveBeenCalled();
    win.isMinimized.mockReturnValue(false);
    api.clientSize.mockReturnValue({ width: 900, height: 600 });
    win.emit("restore");
    hooks.get(0x0323)!(Buffer.alloc(8), bounds);
    expect(api.bitmap.mock.calls[2].slice(1, 3)).toEqual([320, 213]);
  });

  it("owns system previews immediately, independent of standby/focus events", () => {
    const { api, hooks, preview } = fixture();
    expect(api.attribute.mock.calls).toEqual([[123n, 7, true], [123n, 10, true]]);
    const bounds = Buffer.alloc(8); bounds.writeUInt32LE((240 << 16) | 160);
    hooks.get(0x0323)!(Buffer.alloc(8), bounds);
    const [, width, height, pixels, live] = api.bitmap.mock.calls[0];
    expect(width).toBeLessThanOrEqual(240); expect(height).toBeLessThanOrEqual(160);
    expect(pixels.length).toBe(width * height * 4); expect(live).toBe(false);
    expect([...pixels.subarray(0, 4)]).toEqual([36, 39, 32, 255]);
    hooks.get(0x0326)!(Buffer.alloc(8), Buffer.alloc(8));
    expect(api.bitmap.mock.calls[1][4]).toBe(true);
    expect(preview.diagnostics()).toEqual({ thumbnailCount: 1, liveCount: 1 });
  });
  it("invalidates cached bitmaps after replacing or clearing background", () => {
    const { preview, api, setBackground } = fixture();
    setBackground("replacement.png"); preview.refresh();
    expect(native.createFromPath).toHaveBeenCalledWith("replacement.png");
    setBackground(""); preview.refresh();
    expect(api.invalidate).toHaveBeenCalledTimes(3);
  });
  it("uses the largest thumbnail DWM accepts when the advertised bounds are too large", () => {
    const { api, hooks, preview } = fixture();
    api.clientSize.mockReturnValue({ width: 784, height: 521 });
    const accepted: number[][] = [];
    api.bitmap.mockImplementation((_hwnd, width, height) => {
      if (width > 200 || height > 108) throw new Error("DwmSetIconicThumbnail: 0x80070057");
      accepted.push([width, height]);
    });
    const bounds = Buffer.alloc(8); bounds.writeUInt32LE((250 << 16) | 134);
    hooks.get(0x0323)!(Buffer.alloc(8), bounds);
    expect(api.bitmap.mock.calls[0].slice(1, 3)).toEqual([201, 134]);
    expect(accepted.at(-1)).toEqual([163, 108]);
    expect(preview.diagnostics().thumbnailCount).toBe(1);
    expect(preview.status().mode).toBe("background");
  });
  it("hides previews on native failure instead of showing cached workspace pixels", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { api, hooks, win, preview } = fixture();
    api.bitmap.mockImplementation(() => { throw new Error("native failure"); });
    hooks.get(0x0326)!(Buffer.alloc(8), Buffer.alloc(8));
    expect(win.setContentProtection).toHaveBeenCalledWith(true);
    expect(preview.status().mode).toBe("hidden");
    log.mockRestore();
  });
  it("uses an opaque solid fallback for missing images", () => {
    expect(standbyPixels(null, 2, 1)).toEqual(Buffer.from([36,39,32,255,36,39,32,255]));
  });
});
