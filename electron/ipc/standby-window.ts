import { hasNativeDialog } from "./standby-dialog";
import type { BrowserWindow } from "electron";

/** Latch standby across hidden renderer frames and renderer reloads. */
export function attachStandbyWindow(win: BrowserWindow, platform = process.platform, hasInternalFocus: () => boolean = () => false) {
  let active = false;
  const notify = () => {
    if (active && !win.webContents.isDestroyed()) win.webContents.send("window:standby");
  };
  const enter = () => { active = true; notify(); };
  let pendingBlur: ReturnType<typeof setImmediate> | undefined;
  const checkBlur = () => {
    if (hasNativeDialog()) return;
    if (pendingBlur) clearImmediate(pendingBlur);
    // Native blur precedes the new focused BrowserWindow. Check after that
    // transition so a modal image viewer is recognized as part of this app.
    pendingBlur = setImmediate(() => {
      pendingBlur = undefined;
      if (!win.isDestroyed() && !hasNativeDialog() && !hasInternalFocus()) enter();
    });
  };
  win.once("closed", () => { if (pendingBlur) clearImmediate(pendingBlur); });
  win.on("blur", checkBlur);
  win.on("minimize", enter);
  win.on("hide", enter);
  win.on("restore", notify);
  win.on("show", notify);
  win.on("focus", notify);
  win.webContents.on("did-finish-load", notify);
  // WM_SYSCOMMAND / SC_MINIMIZE: catch native title-bar and taskbar minimize
  // commands before Windows hides the window. The regular events remain fallbacks.
  if (platform === "win32") {
    win.hookWindowMessage(0x0112, wParam => {
      if (wParam.length >= 4 && (wParam.readUInt32LE(0) & 0xfff0) === 0xf020) enter();
    });
  }
  const minimize = () => { enter(); if (!win.isDestroyed()) win.minimize(); };
  return { enter, minimize, checkBlur, isActive: () => active, dismiss: () => { active = false; } };
}
