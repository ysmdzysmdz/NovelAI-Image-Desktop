"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createTaskViewKeyTracker = createTaskViewKeyTracker;
exports.isTaskViewWindow = isTaskViewWindow;
exports.watchTaskView = watchTaskView;
/** Observe Win+Tab without registering/stealing the Windows shortcut. */
function createTaskViewKeyTracker(onTaskView) {
    const down = new Set();
    return (key, pressed) => {
        const repeated = down.has(key);
        if (pressed)
            down.add(key);
        else
            down.delete(key);
        if (pressed && !repeated && key === 0x09 && (down.has(0x5b) || down.has(0x5c))
            && ![0x10, 0xa0, 0xa1, 0x11, 0xa2, 0xa3, 0x12, 0xa4, 0xa5].some(value => down.has(value)))
            onTaskView();
    };
}
// Generic XAML host classes also belong to other shell surfaces. Require the
// Task View title as well; never interpret an arbitrary shell focus as standby.
function isTaskViewWindow(className, title) {
    return className === "MultitaskingViewFrame"
        || (["XamlExplorerHostIslandWindow", "XamlExplorerHostIslandWindow_WASDK", "Windows.UI.Core.CoreWindow"].includes(className)
            && ["Task View", "任务视图", "工作檢視"].includes(title));
}
function watchTaskView(onTaskView) {
    const koffi = require("koffi");
    const user = koffi.load("user32.dll");
    const proc = koffi.proto("intptr_t __stdcall NaiTaskViewKeyboardProc(int code, uintptr_t message, void *data)");
    const install = user.func("void * __stdcall SetWindowsHookExW(int id, void *callback, void *module, uint32_t thread)");
    const remove = user.func("int __stdcall UnhookWindowsHookEx(void *hook)");
    const next = user.func("intptr_t __stdcall CallNextHookEx(void *hook, int code, uintptr_t message, void *data)");
    const foreground = user.func("void * __stdcall GetForegroundWindow()");
    const className = user.func("int __stdcall GetClassNameW(void *hwnd, _Out_ void *text, int size)");
    const title = user.func("int __stdcall GetWindowTextW(void *hwnd, _Out_ void *text, int size)");
    const keyState = user.func("int16_t __stdcall GetAsyncKeyState(int key)");
    const track = createTaskViewKeyTracker(onTaskView);
    for (const key of [0x5b, 0x5c, 0xa0, 0xa1, 0xa2, 0xa3, 0xa4, 0xa5]) {
        if (keyState(key) & 0x8000)
            track(key, true);
    }
    let disposed = false;
    const callback = koffi.register((code, message, data) => {
        try {
            if (!disposed && code === 0) {
                const key = koffi.decode(data, "uint32_t");
                track(key, Number(message) === 0x100 || Number(message) === 0x104);
            }
        }
        catch (error) {
            console.error("Task View shortcut observation failed:", error);
        }
        // Never consume, delay, or synthesize keyboard input.
        return next(null, code, message, data);
    }, koffi.pointer(proc));
    const hook = install(13, callback, null, 0);
    if (!hook) {
        koffi.unregister(callback);
        throw new Error("Task View keyboard hook could not be installed");
    }
    let wasTaskView = false;
    const timer = setInterval(() => {
        const hwnd = foreground();
        const nameBuffer = Buffer.alloc(512), titleBuffer = Buffer.alloc(512);
        const nameLength = className(hwnd, nameBuffer, 256);
        const titleLength = title(hwnd, titleBuffer, 256);
        const active = isTaskViewWindow(nameBuffer.toString("utf16le", 0, nameLength * 2), titleBuffer.toString("utf16le", 0, titleLength * 2));
        if (active && !wasTaskView)
            onTaskView();
        wasTaskView = active;
    }, 100);
    timer.unref();
    return () => {
        if (disposed)
            return;
        disposed = true;
        clearInterval(timer);
        // Keep the callback alive if Windows unexpectedly refuses to unhook it.
        if (remove(hook))
            koffi.unregister(callback);
    };
}
//# sourceMappingURL=standby-task-view.js.map