"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.attachStandbyWindow = attachStandbyWindow;
const standby_task_view_1 = require("./standby-task-view");
/** Latch standby across hidden renderer frames and renderer reloads. */
function attachStandbyWindow(win, platform = process.platform, isEnabled = () => true, taskViewEnabled = () => true, observeTaskView = standby_task_view_1.watchTaskView) {
    let active = false;
    const notify = () => {
        if (active && !win.webContents.isDestroyed())
            win.webContents.send("window:standby");
    };
    const originalThrottling = win.webContents.getBackgroundThrottling();
    const enter = () => {
        if (win.isDestroyed() || win.webContents.isDestroyed())
            return;
        if (!active)
            win.webContents.setBackgroundThrottling(false);
        active = true;
        notify();
    };
    const autoEnter = () => { if (isEnabled())
        enter(); };
    win.on("minimize", autoEnter);
    win.on("restore", notify);
    win.on("show", notify);
    win.on("focus", notify);
    win.webContents.on("did-finish-load", notify);
    // WM_SYSCOMMAND / SC_MINIMIZE: catch native title-bar and taskbar minimize
    // commands before Windows hides the window. The regular events remain fallbacks.
    if (platform === "win32") {
        try {
            const stop = observeTaskView(() => { if (taskViewEnabled())
                enter(); });
            win.once("closed", stop);
        }
        catch (error) {
            console.error("Task View standby unavailable:", error);
        }
        win.hookWindowMessage(0x0112, wParam => {
            if (wParam.length >= 4 && (wParam.readUInt32LE(0) & 0xfff0) === 0xf020)
                autoEnter();
        });
    }
    const minimize = () => { autoEnter(); if (!win.isDestroyed())
        win.minimize(); };
    return { enter, minimize, isActive: () => active, dismiss: () => { active = false; if (!win.webContents.isDestroyed())
            win.webContents.setBackgroundThrottling(originalThrottling); } };
}
//# sourceMappingURL=standby-window.js.map