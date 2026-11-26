"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.copyPngToWindowsClipboard = copyPngToWindowsClipboard;
const node_child_process_1 = require("node:child_process");
// Electron's writeImage re-encodes pixels, and writeBuffer replaces the other
// formats. Write both formats together so PNG consumers receive the source
// bytes while bitmap-only applications can still paste the picture.
const SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$bytes = [Convert]::FromBase64String([Console]::In.ReadToEnd())
$stream = [IO.MemoryStream]::new($bytes, 0, $bytes.Length, $false, $true)
$image = $null
try {
  $image = [Drawing.Image]::FromStream($stream)
  $data = [Windows.Forms.DataObject]::new()
  $data.SetImage($image)
  $data.SetData('PNG', $false, $stream)
  [Windows.Forms.Clipboard]::SetDataObject($data, $true, 5, 40)
} finally {
  if ($null -ne $image) { $image.Dispose() }
  $stream.Dispose()
}
`;
function copyPngToWindowsClipboard(bytes) {
    return new Promise((resolve, reject) => {
        const child = (0, node_child_process_1.execFile)("powershell.exe", ["-NoProfile", "-NonInteractive", "-STA", "-Command", SCRIPT], { windowsHide: true, timeout: 15_000, maxBuffer: 64 * 1024 }, error => { if (error)
            reject(new Error("无法复制图片，请重试。", { cause: error }));
        else
            resolve(); });
        child.stdin?.on("error", () => { });
        child.stdin?.end(bytes.toString("base64"));
    });
}
//# sourceMappingURL=windows-png-clipboard.js.map