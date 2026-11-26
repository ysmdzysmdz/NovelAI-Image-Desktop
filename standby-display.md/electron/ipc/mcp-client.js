"use strict";
// Minimal MCP (Model Context Protocol) client used to drive tag-search servers
// such as DanbooruSearchOnline. Supports two transports:
//   - "http"  : Streamable HTTP (the modern transport; what DanbooruSearchOnline
//               exposes at /mcp/mcp). One endpoint, JSON-RPC over POST, replies
//               as application/json OR text/event-stream, session via header.
//   - "stdio" : Spawn a local server and speak newline-delimited JSON-RPC.
//
// We perform the standard handshake (initialize -> notifications/initialized),
// discover the tool's argument schema via tools/list, then tools/call. The tool
// result's text content is returned to the caller for tag parsing.
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.mcpSearch = mcpSearch;
const axios_1 = __importDefault(require("axios"));
const child_process_1 = require("child_process");
const proxy_1 = require("./proxy");
const CLIENT_INFO = { name: "novelai-image-desktop", version: "2.2.9" };
const PROTOCOL_VERSION = "2024-11-05";
function rpc(method, params, id) {
    const msg = { jsonrpc: "2.0", method };
    if (id !== undefined)
        msg.id = id;
    if (params !== undefined)
        msg.params = params;
    return msg;
}
/** Parse a body that may be plain JSON or SSE-framed (`data: {...}`). */
function parseBody(raw) {
    const text = (raw ?? "").trim();
    if (!text)
        return null;
    if (text.startsWith("{") || text.startsWith("[")) {
        try {
            return JSON.parse(text);
        }
        catch {
            /* fall through to SSE parsing */
        }
    }
    let last = null;
    for (const line of text.split(/\r?\n/)) {
        const m = line.match(/^data:\s?(.*)$/);
        if (!m)
            continue;
        try {
            last = JSON.parse(m[1]);
        }
        catch {
            /* ignore keep-alive / non-JSON frames */
        }
    }
    return last;
}
/** Build a tools/call arguments object from the tool's inputSchema. */
function buildArgs(inputSchema, query, limit) {
    const props = inputSchema?.properties;
    if (!props || typeof props !== "object")
        return { query };
    const args = {};
    let stringSet = false;
    for (const [key, def] of Object.entries(props)) {
        const type = def?.type;
        const isString = type === "string" || (Array.isArray(type) && type.includes("string"));
        const isNumber = type === "integer" || type === "number";
        if (!stringSet && isString) {
            args[key] = query;
            stringSet = true;
        }
        else if (isNumber && /limit|top|count|num|size|\bk\b/i.test(key)) {
            args[key] = limit;
        }
    }
    if (!stringSet)
        args.query = query;
    return args;
}
/** Join an MCP tool result's content blocks into a single text string. */
function resultToText(result) {
    if (!result)
        return "";
    const content = result.content;
    if (Array.isArray(content)) {
        const text = content
            .map((c) => (typeof c === "string" ? c : typeof c?.text === "string" ? c.text : ""))
            .filter(Boolean)
            .join("\n")
            .trim();
        if (text)
            return text;
    }
    if (result.structuredContent)
        return JSON.stringify(result.structuredContent);
    return "";
}
const httpSessions = new Map();
const SESSION_TTL_MS = 5 * 60 * 1000;
function makePost(url, headers, getSid, setSid, px) {
    return async (body) => {
        const h = { ...headers };
        const sid = getSid();
        if (sid)
            h["Mcp-Session-Id"] = sid;
        const resp = await axios_1.default.post(url, body, {
            headers: h,
            timeout: 20_000,
            responseType: "text",
            transformResponse: (d) => d,
            validateStatus: () => true,
            ...px,
        });
        const newSid = resp.headers["mcp-session-id"];
        if (newSid)
            setSid(String(newSid));
        const data = typeof resp.data === "string" ? resp.data : JSON.stringify(resp.data);
        return parseBody(data);
    };
}
async function callHttp(endpoint, apiKey, tool, query, limit, proxyEnabled) {
    const url = endpoint.replace(/\/+$/, "");
    const headers = {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
    };
    if (apiKey)
        headers.Authorization = `Bearer ${apiKey}`;
    const cacheKey = `${url}|${tool}|${apiKey}|${proxyEnabled}`;
    let sessionId = "";
    const post = makePost(url, headers, () => sessionId, (s) => { sessionId = s; }, await (0, proxy_1.sourceProxyConfig)(proxyEnabled, url));
    // Fast path: reuse a warm session and skip initialize + tools/list.
    const cached = httpSessions.get(cacheKey);
    if (cached && Date.now() - cached.ts < SESSION_TTL_MS) {
        sessionId = cached.sessionId;
        try {
            const call = await post(rpc("tools/call", { name: tool, arguments: buildArgs(cached.argSchema, query, limit) }, 3));
            if (call?.error)
                throw new Error(call.error.message || "MCP tools/call 失败");
            cached.ts = Date.now();
            cached.sessionId = sessionId;
            return resultToText(call?.result);
        }
        catch {
            httpSessions.delete(cacheKey); // stale session — fall through to full handshake
            sessionId = "";
        }
    }
    await post(rpc("initialize", { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: CLIENT_INFO }, 1));
    try {
        await post(rpc("notifications/initialized"));
    }
    catch {
        /* notification failures are non-fatal */
    }
    let argSchema = null;
    try {
        const list = await post(rpc("tools/list", {}, 2));
        const tools = list?.result?.tools ?? [];
        const found = tools.find((t) => t?.name === tool) ?? tools[0];
        argSchema = found?.inputSchema ?? null;
    }
    catch {
        /* tools/list optional; fall back to a default arg name */
    }
    const call = await post(rpc("tools/call", { name: tool, arguments: buildArgs(argSchema, query, limit) }, 3));
    if (call?.error)
        throw new Error(call.error.message || "MCP tools/call 失败");
    httpSessions.set(cacheKey, { sessionId, argSchema, ts: Date.now() });
    return resultToText(call?.result);
}
// ── stdio transport ────────────────────────────────────────────────────────────
async function callStdio(command, argv, tool, query, limit) {
    return new Promise((resolve, reject) => {
        const child = (0, child_process_1.spawn)(command, argv, {
            shell: true,
            stdio: ["pipe", "pipe", "pipe"],
        });
        let stdout = "";
        let settled = false;
        const pending = new Map();
        const cleanup = () => {
            try {
                child.kill();
            }
            catch {
                /* ignore */
            }
        };
        const fail = (err) => {
            if (settled)
                return;
            settled = true;
            cleanup();
            reject(err);
        };
        const done = (text) => {
            if (settled)
                return;
            settled = true;
            cleanup();
            resolve(text);
        };
        const overall = setTimeout(() => fail(new Error("stdio MCP 在 25s 内无响应")), 25_000);
        child.on("error", (e) => {
            clearTimeout(overall);
            fail(new Error(`无法启动 MCP 进程：${e.message}`));
        });
        child.stdout.on("data", (chunk) => {
            stdout += chunk.toString("utf8");
            const lines = stdout.split(/\r?\n/);
            stdout = lines.pop() ?? "";
            for (const line of lines) {
                const t = line.trim();
                if (!t)
                    continue;
                try {
                    const msg = JSON.parse(t);
                    if (typeof msg.id === "number" && pending.has(msg.id)) {
                        pending.get(msg.id)(msg);
                        pending.delete(msg.id);
                    }
                }
                catch {
                    /* ignore log noise on stdout */
                }
            }
        });
        const write = (body) => child.stdin.write(JSON.stringify(body) + "\n");
        const request = (body, id) => new Promise((res, rej) => {
            const t = setTimeout(() => {
                pending.delete(id);
                rej(new Error("stdio MCP 响应超时"));
            }, 20_000);
            pending.set(id, (msg) => {
                clearTimeout(t);
                res(msg);
            });
            write(body);
        });
        (async () => {
            try {
                await request(rpc("initialize", { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: CLIENT_INFO }, 1), 1);
                write(rpc("notifications/initialized"));
                let argSchema = null;
                try {
                    const list = await request(rpc("tools/list", {}, 2), 2);
                    const tools = list?.result?.tools ?? [];
                    const found = tools.find((tt) => tt?.name === tool) ?? tools[0];
                    argSchema = found?.inputSchema ?? null;
                }
                catch {
                    /* optional */
                }
                const call = await request(rpc("tools/call", { name: tool, arguments: buildArgs(argSchema, query, limit) }, 3), 3);
                clearTimeout(overall);
                if (call?.error)
                    return fail(new Error(call.error.message || "MCP tools/call 失败"));
                done(resultToText(call?.result));
            }
            catch (e) {
                clearTimeout(overall);
                fail(e instanceof Error ? e : new Error(String(e)));
            }
        })();
    });
}
/**
 * Run a tag search against the configured MCP server. Returns the joined text
 * content of the tool result (the caller parses it into tag suggestions).
 */
async function mcpSearch(config, query, limit) {
    const tool = config.tool.trim() || "search_tags";
    if (config.type === "stdio") {
        if (!config.command.trim())
            throw new Error("stdio 模式需要填写启动命令。");
        const argv = config.args.trim() ? config.args.trim().split(/\s+/) : [];
        return callStdio(config.command.trim(), argv, tool, query, limit);
    }
    if (!config.url.trim())
        throw new Error("请填写 MCP 服务地址。");
    return callHttp(config.url.trim(), config.apiKey.trim(), tool, query, limit, config.proxyEnabled !== false);
}
//# sourceMappingURL=mcp-client.js.map