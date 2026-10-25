import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GenerationLogRecord } from "../../src/shared/types";

const settings = vi.hoisted(() => ({ logDir: "", loggingEnabled: true }));
vi.mock("./store", () => ({ getSettings: () => settings }));
vi.mock("electron", () => ({ app: { getPath: () => settings.logDir }, dialog: {}, shell: {} }));
import { logGeneration, readRecentGenerationLogs } from "./logger";
import { generationAnlasSpent, parseGenerationLogLine } from "./generation-log";

function record(index: number): GenerationLogRecord {
  return {
    id: String(index), timestamp: "2026-10-25T12:00:00.000Z", status: index % 2 ? "success" : "failure",
    seed: index, stylePrompt: "artist:test\n风格提示词", model: "nai-diffusion-4-5-full",
    width: 832, height: 1216, steps: 28, durationMs: 1234, anlasSpent: index % 2 ? 6 : null,
    imagePaths: index % 2 ? ["C:\\作品\\image.png"] : [], message: index % 2 ? "saved" : "timeout",
  };
}

describe("structured text-to-image logs", () => {
  it("distinguishes zero actual spend from unavailable or increased balances", () => {
    expect(generationAnlasSpent(100, 94)).toBe(6);
    expect(generationAnlasSpent(100, 100)).toBe(0);
    expect(generationAnlasSpent(undefined, 100)).toBeNull();
    expect(generationAnlasSpent(100, undefined)).toBeNull();
    expect(generationAnlasSpent(100, 101)).toBeNull();
    expect(generationAnlasSpent(NaN, 100)).toBeNull();
  });

  beforeEach(async () => {
    settings.logDir = await fs.mkdtemp(path.join(os.tmpdir(), "nai-generation-log-"));
    settings.loggingEnabled = true;
  });
  afterEach(async () => { await fs.rm(settings.logDir, { recursive: true, force: true }); });

  it("stores multiline prompts and full filenames in app.log and reads only the newest ten attempts", async () => {
    for (let index = 0; index < 15; index++) logGeneration(record(index));
    await fs.appendFile(path.join(settings.logDir, "app.log"), "[old] [INFO] legacy generate\n[date] [GENERATION] {incomplete");
    const rows = await readRecentGenerationLogs();
    expect(rows.map((row) => row.id)).toEqual([14, 13, 12, 11, 10, 9, 8, 7, 6, 5].map(String));
    expect(rows[1]).toEqual(record(13));
    expect((await fs.readFile(path.join(settings.logDir, "app.log"), "utf8")).split("\n")).toHaveLength(17);
  });

  it("reads past large diagnostics and across UTF-8 chunk boundaries", async () => {
    const huge = { ...record(1), stylePrompt: "金羽".repeat(40_000) };
    logGeneration(huge);
    await fs.appendFile(path.join(settings.logDir, "app.log"), "[now] [ERROR] " + "x".repeat(300_000) + "\n");
    logGeneration(record(2));
    expect(await readRecentGenerationLogs()).toEqual([record(2), huge]);
  });

  it("does not invent statuses for legacy or malformed lines", () => {
    expect(parseGenerationLogLine("[now] [INFO] generate: seed=10")).toBeNull();
    expect(parseGenerationLogLine('[now] [GENERATION] {"status":"success"}')).toBeNull();
    expect(parseGenerationLogLine(`[now] [GENERATION] ${JSON.stringify({ ...record(1), status: "running" })}`)).toBeNull();
  });

  it("honors disabled logging and handles a missing log file", async () => {
    settings.loggingEnabled = false;
    logGeneration(record(1));
    expect(await readRecentGenerationLogs()).toEqual([]);
  });
});
