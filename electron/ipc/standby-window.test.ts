import { EventEmitter } from "node:events";
import type { BrowserWindow } from "electron";
import { describe, expect, it, vi } from "vitest";
const dialogs = vi.hoisted(() => ({ open: vi.fn(), save: vi.fn() }));
vi.mock("electron", () => ({ dialog: { showOpenDialog: dialogs.open, showSaveDialog: dialogs.save } }));
import { standbyDialog, hasNativeDialog } from "./standby-dialog";
import { attachStandbyWindow } from "./standby-window";
const settleFocus = () => new Promise<void>(resolve => setImmediate(resolve));
function fixture(internalFocus = () => false) {
  const contents = Object.assign(new EventEmitter(), { send: vi.fn(), isDestroyed: () => false, getBackgroundThrottling: () => true, setBackgroundThrottling: vi.fn(), invalidate: vi.fn() });
  const win = Object.assign(new EventEmitter(), { webContents: contents, hookWindowMessage: vi.fn(), minimize: vi.fn(), isDestroyed: () => false });
  const state = attachStandbyWindow(win as unknown as BrowserWindow, "win32", internalFocus);
  return { win, contents, state };
}
describe("native standby lifecycle", () => {
  it("ignores focus moving into an owned image preview, but detects leaving it", async () => {
    let internal = false;
    const { win, state, contents } = fixture(() => internal);
    win.emit("blur");
    internal = true; // Child focus arrives after the parent's blur.
    await settleFocus();
    expect(state.isActive()).toBe(false);
    expect(contents.send).not.toHaveBeenCalled();
    internal = false;
    state.checkBlur(); // Preview loses focus to an external app.
    await settleFocus();
    expect(state.isActive()).toBe(true);
  });
  it.each(["showOpenDialog", "showSaveDialog"] as const)("suppresses %s blur and releases suppression after cancellation", async method => {
    let close!: (value: { canceled: boolean; filePaths: string[] }) => void;
    const native = method === "showOpenDialog" ? dialogs.open : dialogs.save;
    native.mockImplementationOnce(() => new Promise(resolve => { close = resolve; }));
    const { win, state } = fixture();
    const result = standbyDialog[method]({});
    expect(hasNativeDialog()).toBe(true);
    win.emit("blur"); await settleFocus();
    expect(state.isActive()).toBe(false);
    close({ canceled: true, filePaths: [] }); await result;
    expect(hasNativeDialog()).toBe(false);
    win.emit("blur"); await settleFocus();
    expect(state.isActive()).toBe(true);
  });
  it("releases suppression on dialog failure and never suppresses minimizing", async () => {
    const { win, state } = fixture(() => true);
    dialogs.open.mockImplementationOnce(async () => {
      win.emit("minimize");
      expect(state.isActive()).toBe(true);
      throw new Error("dialog failed");
    });
    await expect(standbyDialog.showOpenDialog({})).rejects.toThrow("dialog failed");
    expect(hasNativeDialog()).toBe(false);
  });

  it("minimizes without waiting for renderer frames or changing background throttling", () => {
    const { win, contents, state } = fixture();
    state.minimize();
    expect(state.isActive()).toBe(true);
    expect(win.minimize).toHaveBeenCalledOnce();
    expect(contents.send.mock.invocationCallOrder[0]).toBeLessThan(win.minimize.mock.invocationCallOrder[0]);
    expect(contents.setBackgroundThrottling).not.toHaveBeenCalled();
  });

  it.each(["minimize", "blur", "hide"])("latches %s and resends after restore, focus and renderer reload", async event => {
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
