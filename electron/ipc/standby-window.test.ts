import { EventEmitter } from "node:events";
import type { BrowserWindow } from "electron";
import { describe, expect, it, vi } from "vitest";
const dialogs = vi.hoisted(() => ({ open: vi.fn(), save: vi.fn() }));
vi.mock("electron", () => ({ dialog: { showOpenDialog: dialogs.open, showSaveDialog: dialogs.save } }));
import { attachStandbyWindow } from "./standby-window";
const settleFocus = () => new Promise<void>(resolve => setImmediate(resolve));
function fixture(enabled = () => true, taskViewEnabled = () => true) {
  const contents = Object.assign(new EventEmitter(), { send: vi.fn(), isDestroyed: () => false, getBackgroundThrottling: () => true, setBackgroundThrottling: vi.fn(), invalidate: vi.fn() });
  const win = Object.assign(new EventEmitter(), { webContents: contents, hookWindowMessage: vi.fn(), minimize: vi.fn(), isDestroyed: () => false });
  let taskView!: () => void;
  const stop = vi.fn();
  const state = attachStandbyWindow(win as unknown as BrowserWindow, "win32", enabled, taskViewEnabled, callback => { taskView = callback; return stop; });
  return { win, contents, state, taskView, stop };
}
describe("native standby lifecycle", () => {
  it("latches Task View separately from ordinary blur and restores throttling on dismiss", () => {
    let enabled = false;
    const { state, taskView, win, contents, stop } = fixture(() => false, () => enabled);
    taskView(); expect(state.isActive()).toBe(false);
    enabled = true; taskView(); expect(state.isActive()).toBe(true);
    expect(contents.setBackgroundThrottling).toHaveBeenCalledWith(false);
    win.emit("focus"); expect(state.isActive()).toBe(true);
    state.dismiss(); expect(contents.setBackgroundThrottling).toHaveBeenLastCalledWith(true);
    win.emit("blur"); expect(state.isActive()).toBe(false);
    win.emit("closed"); expect(stop).toHaveBeenCalledOnce();
  });
  it.each(["blur", "hide"])("does not enter standby on %s", async event => {
    const { win, state, contents } = fixture();
    win.emit(event); await settleFocus();
    expect(state.isActive()).toBe(false);
    expect(contents.send).not.toHaveBeenCalled();
  });
  it("honors the minimize setting immediately and preserves manual entry", () => {
    let enabled = false;
    const { win, state } = fixture(() => enabled);
    win.emit("minimize"); state.minimize();
    const command = Buffer.alloc(8); command.writeUInt32LE(0xf020);
    win.hookWindowMessage.mock.calls[0][1](command);
    expect(state.isActive()).toBe(false);
    expect(win.minimize).toHaveBeenCalledOnce();
    state.enter(); expect(state.isActive()).toBe(true);
    state.dismiss(); enabled = true;
    win.emit("minimize"); expect(state.isActive()).toBe(true);
  });

  it("minimizes without waiting for renderer frames", () => {
    const { win, contents, state } = fixture();
    state.minimize();
    expect(state.isActive()).toBe(true);
    expect(win.minimize).toHaveBeenCalledOnce();
    expect(contents.send.mock.invocationCallOrder[0]).toBeLessThan(win.minimize.mock.invocationCallOrder[0]);
    expect(contents.setBackgroundThrottling).toHaveBeenCalledWith(false);
  });

  it.each(["minimize"])("latches %s and resends after restore, focus and renderer reload", async event => {
    const { win, contents, state } = fixture();
    expect(state.isActive()).toBe(false);
    win.emit(event);
    await settleFocus();
    expect(state.isActive()).toBe(true);
    contents.send.mockClear();
    win.emit("restore"); win.emit("focus"); contents.emit("did-finish-load");
    expect(contents.send).toHaveBeenCalledTimes(3);
    expect(contents.send).toHaveBeenCalledWith("window:standby");
    state.dismiss(); contents.send.mockClear(); win.emit("focus");
    expect(state.isActive()).toBe(false);
    expect(contents.send).not.toHaveBeenCalled();
  });
  it("handles native minimize commands before the minimize event", () => {
    const { win, state, contents } = fixture();
    const [message, handler] = win.hookWindowMessage.mock.calls[0];
    expect(message).toBe(0x0112);
    const command = Buffer.alloc(8);
    command.writeUInt32LE(0xf023);
    handler(command);
    expect(state.isActive()).toBe(true);
    expect(contents.send).toHaveBeenCalledWith("window:standby");
    state.dismiss(); command.writeUInt32LE(0xf030); handler(command);
    expect(state.isActive()).toBe(false);
  });
});
