"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.defaultMcpConnectionFile = defaultMcpConnectionFile;
exports.callDesktop = callDesktop;
exports.runMcpStdio = runMcpStdio;
const index_js_1 = require("@modelcontextprotocol/sdk/server/index.js");
const stdio_js_1 = require("@modelcontextprotocol/sdk/server/stdio.js");
const types_js_1 = require("@modelcontextprotocol/sdk/types.js");
const node_http_1 = __importDefault(require("node:http"));
const promises_1 = __importDefault(require("node:fs/promises"));
const node_path_1 = __importDefault(require("node:path"));
const node_os_1 = __importDefault(require("node:os"));
const mcp_1 = require("../../src/shared/mcp");
const types_1 = require("../../src/shared/types");
function defaultMcpConnectionFile() {
    const appData = process.platform === "win32" ? process.env.APPDATA ?? node_path_1.default.join(node_os_1.default.homedir(), "AppData", "Roaming")
        : process.platform === "darwin" ? node_path_1.default.join(node_os_1.default.homedir(), "Library", "Application Support")
            : process.env.XDG_CONFIG_HOME ?? node_path_1.default.join(node_os_1.default.homedir(), ".config");
    return node_path_1.default.join(appData, "novelai-image-desktop", "mcp-connection.json");
}
async function callDesktop(name, args, connectionFile) {
    let connection;
    try {
        connection = JSON.parse(await promises_1.default.readFile(connectionFile, "utf8"));
    }
    catch {
        throw new Error("Desktop MCP connection not found. Build and launch NovelAI Image Desktop first, or set NAI_DESKTOP_MCP_CONNECTION for a custom profile.");
    }
    const url = new URL(connection.url);
    // The discovery file cannot turn this adapter into a credential-forwarding proxy.
    if (connection.version !== 1 || url.protocol !== "http:" || url.hostname !== "127.0.0.1" || url.pathname !== "/call" || url.username || url.password || url.search || url.hash || !/^[a-f0-9]{64}$/.test(connection.token))
        throw new Error("Invalid local desktop connection file.");
    const body = JSON.stringify({ name, arguments: args });
    return new Promise((resolve, reject) => {
        const req = node_http_1.default.request(url, {
            method: "POST", headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body), Authorization: `Bearer ${connection.token}` },
        }, res => {
            const chunks = [];
            let bytes = 0;
            res.on("data", (chunk) => {
                bytes += chunk.length;
                if (bytes > 8 * 1024 * 1024) {
                    req.destroy(new Error("Desktop MCP response is too large."));
                    return;
                }
                chunks.push(chunk);
            });
            res.on("error", reject);
            res.on("end", () => {
                try {
                    const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
                    if (res.statusCode !== 200 || !value.result)
                        reject(new Error(value.error ?? "Desktop MCP request failed."));
                    else
                        resolve(value.result);
                }
                catch {
                    reject(new Error("Invalid response from the desktop app."));
                }
            });
        });
        req.setTimeout(55_000, () => req.destroy(new Error("Desktop request timed out. Reuse the same requestId when checking an enqueue submission.")));
        req.on("error", error => reject(new Error(`Cannot reach the desktop app. Ensure it is running with MCP enabled. ${error.message}`)));
        req.end(body);
    });
}
async function runMcpStdio() {
    const server = new index_js_1.Server({ name: "novelai-image-desktop", version: types_1.APP_VERSION }, { capabilities: { tools: {} } });
    const connectionFile = process.env.NAI_DESKTOP_MCP_CONNECTION || defaultMcpConnectionFile();
    server.setRequestHandler(types_js_1.ListToolsRequestSchema, async () => ({ tools: mcp_1.MCP_TOOLS }));
    server.setRequestHandler(types_js_1.CallToolRequestSchema, async (request) => {
        try {
            const args = request.params.arguments ?? {};
            (0, mcp_1.validateMcpCall)(request.params.name, args);
            return await callDesktop(request.params.name, args, connectionFile);
        }
        catch (error) {
            return { content: [{ type: "text", text: error instanceof Error ? error.message : "MCP operation failed." }], isError: true };
        }
    });
    const transport = new stdio_js_1.StdioServerTransport();
    transport.onclose = () => { void server.close(); };
    await server.connect(transport);
}
if (require.main === module) {
    void runMcpStdio().catch(() => { console.error("Unable to start NovelAI Image Desktop MCP."); process.exitCode = 1; });
}
//# sourceMappingURL=stdio.js.map