import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { validateMcpCall, type McpToolResult } from "../../src/shared/mcp";

export interface McpConnection { version: 1; url: string; token: string; pid: number }
const MAX_BODY = 256 * 1024;

/** Private application API. The separate stdio process supplies the MCP transport. */
export async function startMcpControlServer(options: {
  connectionFile: string;
  call: (name: string, args: Record<string, unknown>) => Promise<McpToolResult>;
}) {
  const token = randomBytes(32).toString("hex");
  const server = http.createServer(async (req, res) => {
    const reply = (status: number, payload: unknown) => {
      res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify(payload));
    };
    const supplied = Buffer.from(String(req.headers.authorization ?? ""));
    const expected = Buffer.from(`Bearer ${token}`);
    if (req.headers.origin || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      req.resume();
      reply(403, { error: "Local MCP authorization failed." });
      return;
    }
    if (req.url !== "/call" || req.method !== "POST") {
      req.resume();
      reply(404, { error: "Unknown local control endpoint." });
      return;
    }
    if (!req.headers["content-type"]?.startsWith("application/json")) {
      req.resume();
      reply(415, { error: "Use application/json." });
      return;
    }
    let bytes = 0;
    const chunks: Buffer[] = [];
    try {
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > MAX_BODY) {
          reply(413, { error: "Control request is too large." });
          return;
        }
        chunks.push(Buffer.from(chunk));
      }
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as { name: string; arguments?: unknown };
      if (!body || typeof body.name !== "string") throw new Error("A tool name is required.");
      const args = body.arguments ?? {};
      validateMcpCall(body.name, args);
      const result = await options.call(body.name, args);
      reply(200, { result });
    } catch (error) {
      if (!res.headersSent) reply(400, { error: error instanceof Error ? error.message : "Local control operation failed." });
    }
  });
  server.requestTimeout = 60_000;
  server.headersTimeout = 10_000;
  server.maxConnections = 16;
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => { server.removeListener("error", reject); resolve(); });
  });
  // Later socket errors must not become an unhandled error event.
  server.on("error", () => undefined);
  const port = (server.address() as { port: number }).port;
  const connection: McpConnection = { version: 1, url: `http://127.0.0.1:${port}/call`, token, pid: process.pid };
  try {
    await fs.mkdir(path.dirname(options.connectionFile), { recursive: true, mode: 0o700 });
    const temporary = `${options.connectionFile}.${process.pid}.tmp`;
    await fs.writeFile(temporary, JSON.stringify(connection), { mode: 0o600 });
    await fs.rename(temporary, options.connectionFile);
  } catch (error) {
    server.close();
    throw error;
  }
  return {
    connection,
    async close() {
      server.closeAllConnections();
      await new Promise<void>(resolve => server.close(() => resolve()));
      try {
        const current = JSON.parse(await fs.readFile(options.connectionFile, "utf8")) as McpConnection;
        if (current.token === token) await fs.unlink(options.connectionFile);
      } catch { /* Already removed or replaced by a newer app process. */ }
    },
  };
}
