import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const outputDirectory = path.resolve(projectRoot, "dist-electron");
if (path.dirname(outputDirectory) !== projectRoot || path.basename(outputDirectory) !== "dist-electron") {
  throw new Error("Unexpected Electron build directory.");
}
// TypeScript does not remove outputs for deleted sources. Always build into a
// clean directory so retired IPC modules cannot enter the packaged application.
fs.rmSync(outputDirectory, { recursive: true, force: true });
