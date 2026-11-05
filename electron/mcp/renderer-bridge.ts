import { ipcMain, type BrowserWindow, type IpcMainEvent } from "electron";
import { randomUUID } from "node:crypto";
import type { McpResponse, McpToolResult } from "../../src/shared/mcp";

export function createMcpRendererBridge(getWindow: () => BrowserWindow | null) {
  let ready = false;
  const pending = new Map<string, { resolve: (result: McpToolResult) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  const trusted = (event: IpcMainEvent) => {
    const contents = getWindow()?.webContents;
    return contents && event.sender === contents && event.senderFrame === contents.mainFrame;
  };
  const onReady = (event: IpcMainEvent) => { if (trusted(event)) ready = true; };
  const onReply = (event: IpcMainEvent, response: McpResponse) => {
    if (!trusted(event) || !response || typeof response.id !== "string") return;
    const entry = pending.get(response.id);
    if (!entry) return;
    pending.delete(response.id);
    clearTimeout(entry.timer);
    if (response.result) entry.resolve(response.result);
    else entry.reject(new Error(response.error ?? "Desktop operation failed."));
  };
  ipcMain.on("mcp:ready", onReady);
  ipcMain.on("mcp:reply", onReply);
  return {
    reset() {
      ready = false;
      for (const entry of pending.values()) { clearTimeout(entry.timer); entry.reject(new Error("Desktop window reloaded. Job records were reset; inspect saved outputs before any new paid submission.")); }
      pending.clear();
    },
    request(name: string, args: Record<string, unknown>): Promise<McpToolResult> {
      const contents = getWindow()?.webContents;
      if (!ready || !contents || contents.isDestroyed()) return Promise.reject(new Error("Desktop window is not ready. Launch the app and wait for startup."));
      if (pending.size >= 16) return Promise.reject(new Error("Too many desktop MCP requests in flight."));
      const id = randomUUID();
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error("Desktop operation timed out. Reuse the same enqueue requestId when querying the submission."));
        }, 45_000);
        pending.set(id, { resolve, reject, timer });
        try { contents.send("mcp:request", { id, name, arguments: args }); }
        catch (error) { pending.delete(id); clearTimeout(timer); reject(error); }
      });
    },
    dispose() {
      this.reset();
      ipcMain.removeListener("mcp:ready", onReady);
      ipcMain.removeListener("mcp:reply", onReply);
    },
  };
}
