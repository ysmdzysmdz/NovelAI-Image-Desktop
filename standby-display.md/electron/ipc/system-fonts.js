"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.listSystemFonts = listSystemFonts;
const node_child_process_1 = require("node:child_process");
/** Enumerate installed font families without exposing shell execution to the renderer. */
async function listSystemFonts() {
    if (process.platform !== "win32")
        throw new Error("System font enumeration currently requires Windows.");
    const script = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Drawing
$fonts = New-Object System.Drawing.Text.InstalledFontCollection
try { ConvertTo-Json -Compress -InputObject @($fonts.Families | ForEach-Object { $_.Name }) }
finally { $fonts.Dispose() }
`;
    const output = await new Promise((resolve, reject) => {
        (0, node_child_process_1.execFile)("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { windowsHide: true, timeout: 15000, maxBuffer: 4 * 1024 * 1024, encoding: "utf8" }, (error, stdout) => error ? reject(error) : resolve(stdout));
    });
    const names = JSON.parse(output.replace(/^\uFEFF/, "").trim());
    if (!Array.isArray(names))
        throw new Error("Invalid system font list.");
    return [...new Set(names.filter((name) => typeof name === "string" && !!name.trim()))]
        .sort((a, b) => a.localeCompare(b));
}
//# sourceMappingURL=system-fonts.js.map