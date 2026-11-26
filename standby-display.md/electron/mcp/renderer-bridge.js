"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createMcpRendererBridge = createMcpRendererBridge;
const electron_1 = require("electron");
const node_crypto_1 = require("node:crypto");
function createMcpRendererBridge(getWindow) {
    let ready = false;
    const pending = new Map();
    const trusted = (event) => {
        const contents = getWindow()?.webContents;
        return contents && event.sender === contents && event.senderFrame === contents.mainFrame;
    };
    const onReady = (event) => { if (trusted(event))
        ready = true; };
    const onReply = (event, response) => {
        if (!trusted(event) || !response || typeof response.id !== "string")
            return;
        const entry = pending.get(response.id);
        if (!entry)
            return;
        pending.delete(response.id);
        clearTimeout(entry.timer);
        if (response.result)
            entry.resolve(response.result);
        else
            entry.reject(new Error(response.error ?? "Desktop operation failed."));
    };
    electron_1.ipcMain.on("mcp:ready", onReady);
    electron_1.ipcMain.on("mcp:reply", onReply);
    return {
        reset() {
            ready = false;
            for (const entry of pending.values()) {
                clearTimeout(entry.timer);
                entry.reject(new Error("Desktop window reloaded. Job records were reset; inspect saved outputs before any new paid submission."));
            }
            pending.clear();
        },
        request(name, args) {
            const contents = getWindow()?.webContents;
            if (!ready || !contents || contents.isDestroyed())
                return Promise.reject(new Error("Desktop window is not ready. Launch the app and wait for startup."));
            if (pending.size >= 16)
                return Promise.reject(new Error("Too many desktop MCP requests in flight."));
            const id = (0, node_crypto_1.randomUUID)();
            return new Promise((resolve, reject) => {
                const timer = setTimeout(() => {
                    pending.delete(id);
                    reject(new Error("Desktop operation timed out. Reuse the same enqueue requestId when querying the submission."));
                }, 45_000);
                pending.set(id, { resolve, reject, timer });
                try {
                    contents.send("mcp:request", { id, name, arguments: args });
                }
                catch (error) {
                    pending.delete(id);
                    clearTimeout(timer);
                    reject(error);
                }
            });
        },
        dispose() {
            this.reset();
            electron_1.ipcMain.removeListener("mcp:ready", onReady);
            electron_1.ipcMain.removeListener("mcp:reply", onReply);
        },
    };
}
//# sourceMappingURL=renderer-bridge.js.map