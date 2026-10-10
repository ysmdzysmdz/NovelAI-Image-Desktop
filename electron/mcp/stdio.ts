import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { MCP_TOOLS, validateMcpCall, type McpToolResult } from "../../src/shared/mcp";
import { APP_VERSION } from "../../src/shared/types";
import type { McpConnection } from "./control-server";

export function defaultMcpConnectionFile() {
  const appData = process.platform === "win32" ? process.env.APPDATA ?? path.join(os.homedir(), "AppData", "Roaming")
    : process.platform === "darwin" ? path.join(os.homedir(), "Library", "Application Support")
    : process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), ".config");
  return path.join(appData, "novelai-image-desktop", "mcp-connection.json");
}

export async function callDesktop(name: string, args: Record<string, unknown>, connectionFile: string): Promise<McpToolResult> {
  let connection: McpConnection;
  try { connection = JSON.parse(await fs.readFile(connectionFile, "utf8")) as McpConnection; }
  catch { throw new Error("Desktop MCP connection not found. Build and launch NovelAI Image Desktop first, or set NAI_DESKTOP_MCP_CONNECTION for a custom profile."); }
  const url = new URL(connection.url);
  // The discovery file cannot turn this adapter into a credential-forwarding proxy.
  if (connection.version !== 1 || url.protocol !== "http:" || url.hostname !== "127.0.0.1" || url.pathname !== "/call" || url.username || url.password || url.search || url.hash || !/^[a-f0-9]{64}$/.test(connection.token)) throw new Error("Invalid local desktop connection file.");
  const body = JSON.stringify({ name, arguments: args });
  return new Promise((resolve, reject) => {
    const req = http.request(url, {
      method: "POST", headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body), Authorization: `Bearer ${connection.token}` },
    }, res => {
      const chunks: Buffer[] = [];
      let bytes = 0;
      res.on("data", (chunk: Buffer) => {
        bytes += chunk.length;
        if (bytes > 8 * 1024 * 1024) { req.destroy(new Error("Desktop MCP response is too large.")); return; }
        chunks.push(chunk);
      });
      res.on("error", reject);
      res.on("end", () => {
        try {
          const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          if (res.statusCode !== 200 || !value.result) reject(new Error(value.error ?? "Desktop MCP request failed."));
          else resolve(value.result as McpToolResult);
        } catch { reject(new Error("Invalid response from the desktop app.")); }
      });
    });
    req.setTimeout(55_000, () => req.destroy(new Error("Desktop request timed out. Reuse the same requestId when checking an enqueue submission.")));
    req.on("error", error => reject(new Error(`Cannot reach the desktop app. Ensure it is running with MCP enabled. ${error.message}`)));
    req.end(body);
  });
}

export async function runMcpStdio() {
  const server = new Server({ name: "novelai-image-desktop", version: APP_VERSION }, { capabilities: { tools: {} } });
  const connectionFile = process.env.NAI_DESKTOP_MCP_CONNECTION || defaultMcpConnectionFile();
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: MCP_TOOLS }));
  server.setRequestHandler(CallToolRequestSchema, async request => {
    try {
      const args = request.params.arguments ?? {};
      validateMcpCall(request.params.name, args);
      return await callDesktop(request.params.name, args, connectionFile);
    } catch (error) {
      return { content: [{ type: "text" as const, text: error instanceof Error ? error.message : "MCP operation failed." }], isError: true };
    }
  });
  const transport = new StdioServerTransport();
  transport.onclose = () => { void server.close(); };
  await server.connect(transport);
}

if (require.main === module) {
  void runMcpStdio().catch(() => { console.error("Unable to start NovelAI Image Desktop MCP."); process.exitCode = 1; });
}
