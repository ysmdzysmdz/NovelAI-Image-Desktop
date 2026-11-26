"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.startMcpControlServer = startMcpControlServer;
const node_http_1 = __importDefault(require("node:http"));
const promises_1 = __importDefault(require("node:fs/promises"));
const node_path_1 = __importDefault(require("node:path"));
const node_crypto_1 = require("node:crypto");
const mcp_1 = require("../../src/shared/mcp");
const MAX_BODY = 256 * 1024;
/** Private application API. The separate stdio process supplies the MCP transport. */
async function startMcpControlServer(options) {
    const token = (0, node_crypto_1.randomBytes)(32).toString("hex");
    const server = node_http_1.default.createServer(async (req, res) => {
        const reply = (status, payload) => {
            res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
            res.end(JSON.stringify(payload));
        };
        const supplied = Buffer.from(String(req.headers.authorization ?? ""));
        const expected = Buffer.from(`Bearer ${token}`);
        if (req.headers.origin || supplied.length !== expected.length || !(0, node_crypto_1.timingSafeEqual)(supplied, expected)) {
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
        const chunks = [];
        try {
            for await (const chunk of req) {
                bytes += chunk.length;
                if (bytes > MAX_BODY) {
                    reply(413, { error: "Control request is too large." });
                    return;
                }
                chunks.push(Buffer.from(chunk));
            }
            const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
            if (!body || typeof body.name !== "string")
                throw new Error("A tool name is required.");
            const args = body.arguments ?? {};
            (0, mcp_1.validateMcpCall)(body.name, args);
            const result = await options.call(body.name, args);
            reply(200, { result });
        }
        catch (error) {
            if (!res.headersSent)
                reply(400, { error: error instanceof Error ? error.message : "Local control operation failed." });
        }
    });
    server.requestTimeout = 60_000;
    server.headersTimeout = 10_000;
    server.maxConnections = 16;
    await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", () => { server.removeListener("error", reject); resolve(); });
    });
    // Later socket errors must not become an unhandled error event.
    server.on("error", () => undefined);
    const port = server.address().port;
    const connection = { version: 1, url: `http://127.0.0.1:${port}/call`, token, pid: process.pid };
    try {
        await promises_1.default.mkdir(node_path_1.default.dirname(options.connectionFile), { recursive: true, mode: 0o700 });
        const temporary = `${options.connectionFile}.${process.pid}.tmp`;
        await promises_1.default.writeFile(temporary, JSON.stringify(connection), { mode: 0o600 });
        await promises_1.default.rename(temporary, options.connectionFile);
    }
    catch (error) {
        server.close();
        throw error;
    }
    return {
        connection,
        async close() {
            server.closeAllConnections();
            await new Promise(resolve => server.close(() => resolve()));
            try {
                const current = JSON.parse(await promises_1.default.readFile(options.connectionFile, "utf8"));
                if (current.token === token)
                    await promises_1.default.unlink(options.connectionFile);
            }
            catch { /* Already removed or replaced by a newer app process. */ }
        },
    };
}
//# sourceMappingURL=control-server.js.map