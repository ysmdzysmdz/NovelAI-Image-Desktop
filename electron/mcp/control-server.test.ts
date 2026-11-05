import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import http from "node:http";
import sharp from "sharp";
import { startMcpControlServer } from "./control-server";
import { callDesktop } from "./stdio";
import { callMcpOutputTool } from "./output-tools";
import { DEFAULT_PARAMS, type HistoryItem } from "../../src/shared/types";
import { mcpResult } from "../../src/shared/mcp";

let service: Awaited<ReturnType<typeof startMcpControlServer>> | undefined;
const directories: string[] = [];
async function fixture() { const dir = await fs.mkdtemp(path.join(os.tmpdir(), "nai-mcp-test-")); directories.push(dir); return dir; }
afterEach(async () => { await service?.close(); service = undefined; for (const dir of directories.splice(0)) await fs.rm(dir, { recursive: true, force: true }); });

describe("private desktop control transport and previews", () => {
  it("publishes loopback discovery, supports the adapter and removes the discovery file on shutdown", async () => {
    const file = path.join(await fixture(), "connection.json");
    const call = vi.fn(async () => mcpResult({ ready: true }));
    service = await startMcpControlServer({ connectionFile: file, call });
    expect(service.connection.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/call$/);
    expect((await callDesktop("get_state", {}, file)).structuredContent).toEqual({ ready: true });
    expect(call).toHaveBeenCalledWith("get_state", {});
    await service.close(); service = undefined;
    await expect(fs.stat(file)).rejects.toThrow();
  });

  it("rejects unauthenticated, cross-origin and malformed calls before dispatch", async () => {
    const file = path.join(await fixture(), "connection.json");
    const call = vi.fn(async () => mcpResult({}));
    service = await startMcpControlServer({ connectionFile: file, call });
    const request = (headers: Record<string, string>, body: string) => new Promise<number>(resolve => {
      const req = http.request(service!.connection.url, { method: "POST", headers: { "Content-Type": "application/json", ...headers } }, res => { res.resume(); res.on("end", () => resolve(res.statusCode!)); });
      req.end(body);
    });
    const authorization = `Bearer ${service.connection.token}`;
    expect(await request({}, '{"name":"get_state"}')).toBe(403);
    expect(await request({ authorization, origin: "https://attacker.example" }, '{"name":"get_state"}')).toBe(403);
    expect(await request({ authorization }, '{"name":"enqueue_generation","arguments":{"count":2}}')).toBe(400);
    expect(await request({ authorization }, '{"name":"read_file","arguments":{"path":"C:/secret"}}')).toBe(400);
    expect(await request({ authorization }, '{broken')).toBe(400);
    expect(call).not.toHaveBeenCalled();
  });

  it("refuses discovery files pointing outside loopback without making a request", async () => {
    const file = path.join(await fixture(), "connection.json");
    await fs.writeFile(file, JSON.stringify({ version: 1, url: "https://example.com/call", token: "a".repeat(64) }));
    await expect(callDesktop("get_state", {}, file)).rejects.toThrow("Invalid local");
  });

  it("returns actual thumbnail image content by history ID and refuses arbitrary file paths", async () => {
    const file = path.join(await fixture(), "image.png");
    await sharp({ create: { width: 1600, height: 800, channels: 4, background: "#5e81ac" } }).png().toFile(file);
    const item: HistoryItem = { id: "output-1", filePath: file, fileUrl: "", date: "2026-10-10", createdAt: "2026-10-10T10:00:00Z", params: DEFAULT_PARAMS, actualSeed: 42, model: DEFAULT_PARAMS.model, width: 1600, height: 800 };
    const getHistory = () => [item];
    const preview = await callMcpOutputTool("get_output_preview", { outputId: item.id, maxSize: 256 }, getHistory);
    const image = preview.content.find(content => content.type === "image")!;
    if (image.type !== "image") throw new Error("Expected image");
    const info = await sharp(Buffer.from(image.data, "base64")).metadata();
    expect(info).toMatchObject({ width: 256, height: 128, format: "png" });
    await expect(callMcpOutputTool("get_output_preview", { outputId: file }, getHistory)).rejects.toThrow("Output not found");
    expect((await callMcpOutputTool("list_outputs", {}, getHistory)).structuredContent?.total).toBe(1);
  });
});
