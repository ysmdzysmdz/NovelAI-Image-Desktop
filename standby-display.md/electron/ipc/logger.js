"use strict";
// Lightweight file logger so users can inspect error details.
//
// The log directory is user-configurable (settings.logDir); default is
// <userData>/logs. Everything is best-effort — logging must never throw into the
// app. Captures: explicit logError() calls, console.error/console.warn, and
// uncaught exceptions / unhandled rejections in the main process.
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.appendLog = appendLog;
exports.logError = logError;
exports.logInfo = logInfo;
exports.logGeneration = logGeneration;
exports.readRecentGenerationLogs = readRecentGenerationLogs;
exports.installGlobalLogging = installGlobalLogging;
exports.getLogInfo = getLogInfo;
exports.selectLogDir = selectLogDir;
exports.openLogFile = openLogFile;
exports.openLogDir = openLogDir;
exports.readRecentLog = readRecentLog;
const fs_1 = __importDefault(require("fs"));
const promises_1 = __importDefault(require("fs/promises"));
const path_1 = __importDefault(require("path"));
const electron_1 = require("electron");
const standby_dialog_1 = require("./standby-dialog");
const store_1 = require("./store");
const generation_log_1 = require("./generation-log");
const LOG_FILE = "app.log";
const MAX_READ_BYTES = 256 * 1024; // tail size for in-app viewing
function logDir() {
    const configured = (0, store_1.getSettings)().logDir?.trim();
    return configured || path_1.default.join(electron_1.app.getPath("userData"), "logs");
}
function logFilePath() {
    return path_1.default.join(logDir(), LOG_FILE);
}
function ensureDirSync(dir) {
    try {
        fs_1.default.mkdirSync(dir, { recursive: true });
    }
    catch {
        /* ignore */
    }
}
function format(level, message) {
    return `[${new Date().toISOString()}] [${level}] ${message}\n`;
}
/** Append a line. Best-effort, synchronous so it survives a crash on exit. */
function appendLog(level, message) {
    try {
        if ((0, store_1.getSettings)().loggingEnabled === false)
            return; // logging turned off
        const dir = logDir();
        ensureDirSync(dir);
        fs_1.default.appendFileSync(path_1.default.join(dir, LOG_FILE), format(level, message));
    }
    catch {
        /* never throw from logging */
    }
}
function logError(context, error) {
    const detail = error instanceof Error ? error.stack || `${error.name}: ${error.message}` : String(error);
    appendLog("ERROR", `${context} | ${detail}`);
}
function logInfo(message) {
    appendLog("INFO", message);
}
function logGeneration(record) {
    appendLog("GENERATION", JSON.stringify(record));
}
/** Scan backwards so large prompts or unrelated errors cannot hide the last 10 attempts. */
async function readRecentGenerationLogs() {
    let handle;
    try {
        handle = await promises_1.default.open(logFilePath(), "r");
    }
    catch (error) {
        if (error?.code === "ENOENT")
            return [];
        throw error;
    }
    try {
        let position = (await handle.stat()).size;
        let remainder = Buffer.alloc(0);
        const records = [];
        const add = (line) => {
            const record = (0, generation_log_1.parseGenerationLogLine)(line.toString("utf8").replace(/\r$/, ""));
            if (record)
                records.push(record);
        };
        while (position > 0 && records.length < 10) {
            const length = Math.min(position, 64 * 1024);
            position -= length;
            const chunk = Buffer.alloc(length);
            const { bytesRead } = await handle.read(chunk, 0, length, position);
            const data = Buffer.concat([chunk.subarray(0, bytesRead), remainder]);
            let end = data.length;
            for (let index = data.length - 1; index >= 0 && records.length < 10; index--) {
                if (data[index] !== 10)
                    continue;
                add(data.subarray(index + 1, end));
                end = index;
            }
            remainder = data.subarray(0, end);
        }
        if (position === 0 && records.length < 10)
            add(remainder);
        return records;
    }
    finally {
        await handle.close();
    }
}
let installed = false;
function installGlobalLogging() {
    if (installed)
        return;
    installed = true;
    process.on("uncaughtException", (err) => logError("uncaughtException", err));
    process.on("unhandledRejection", (reason) => logError("unhandledRejection", reason));
    // Mirror console.error / console.warn into the log file without losing the
    // normal console output.
    const origError = console.error.bind(console);
    const origWarn = console.warn.bind(console);
    console.error = (...args) => {
        appendLog("ERROR", args.map(stringifyArg).join(" "));
        origError(...args);
    };
    console.warn = (...args) => {
        appendLog("WARN", args.map(stringifyArg).join(" "));
        origWarn(...args);
    };
    appendLog("INFO", `=== app started v${electron_1.app.getVersion?.() ?? "?"} ===`);
}
function stringifyArg(arg) {
    if (arg instanceof Error)
        return arg.stack || `${arg.name}: ${arg.message}`;
    if (typeof arg === "string")
        return arg;
    try {
        return JSON.stringify(arg);
    }
    catch {
        return String(arg);
    }
}
// ── IPC-facing helpers ────────────────────────────────────────────────────────
async function getLogInfo() {
    const file = logFilePath();
    let exists = false;
    let sizeBytes = 0;
    try {
        const stat = await promises_1.default.stat(file);
        exists = true;
        sizeBytes = stat.size;
    }
    catch {
        /* not created yet */
    }
    return { path: file, dir: logDir(), exists, sizeBytes };
}
/** Open a folder picker for the log directory; returns the chosen path (or null). */
async function selectLogDir() {
    const result = await standby_dialog_1.standbyDialog.showOpenDialog({
        title: "选择日志存放文件夹",
        properties: ["openDirectory", "createDirectory"],
        defaultPath: logDir(),
    });
    if (result.canceled || result.filePaths.length === 0)
        return null;
    const chosen = result.filePaths[0];
    ensureDirSync(chosen);
    return chosen;
}
async function openLogFile() {
    const file = logFilePath();
    try {
        await promises_1.default.access(file);
    }
    catch {
        return { ok: false, message: "日志文件还不存在（暂无记录）。" };
    }
    const err = await electron_1.shell.openPath(file);
    return err ? { ok: false, message: err } : { ok: true };
}
async function openLogDir() {
    const dir = logDir();
    ensureDirSync(dir);
    const err = await electron_1.shell.openPath(dir);
    return err ? { ok: false, message: err } : { ok: true };
}
/** Return the tail of the log file (up to MAX_READ_BYTES) for in-app viewing. */
async function readRecentLog() {
    const file = logFilePath();
    try {
        const stat = await promises_1.default.stat(file);
        const start = Math.max(0, stat.size - MAX_READ_BYTES);
        const handle = await promises_1.default.open(file, "r");
        try {
            const length = stat.size - start;
            const buf = Buffer.alloc(length);
            await handle.read(buf, 0, length, start);
            return buf.toString("utf8");
        }
        finally {
            await handle.close();
        }
    }
    catch {
        return "";
    }
}
//# sourceMappingURL=logger.js.map