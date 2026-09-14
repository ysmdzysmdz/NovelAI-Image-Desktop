import { execFile } from "node:child_process";

/** Enumerate installed font families without exposing shell execution to the renderer. */
export async function listSystemFonts(): Promise<string[]> {
  if (process.platform !== "win32") throw new Error("System font enumeration currently requires Windows.");
  const script = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Drawing
$fonts = New-Object System.Drawing.Text.InstalledFontCollection
try { ConvertTo-Json -Compress -InputObject @($fonts.Families | ForEach-Object { $_.Name }) }
finally { $fonts.Dispose() }
`;
  const output = await new Promise<string>((resolve, reject) => {
    execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script],
      { windowsHide: true, timeout: 15000, maxBuffer: 4 * 1024 * 1024, encoding: "utf8" },
      (error, stdout) => error ? reject(error) : resolve(stdout));
  });
  const names: unknown = JSON.parse(output.replace(/^\uFEFF/, "").trim());
  if (!Array.isArray(names)) throw new Error("Invalid system font list.");
  return [...new Set(names.filter((name): name is string => typeof name === "string" && !!name.trim()))]
    .sort((a, b) => a.localeCompare(b));
}
