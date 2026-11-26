"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.isPortableBuild = isPortableBuild;
exports.installedAppDir = installedAppDir;
const electron_1 = require("electron");
const path_1 = __importDefault(require("path"));
/**
 * True when running as the electron-builder "portable" Windows target.
 * electron-builder's portable target self-extracts to a temp dir at runtime
 * and sets this env var to the folder containing the ORIGINAL portable exe —
 * it's the standard way to detect "portable" vs. a real (NSIS) install.
 */
function isPortableBuild() {
    return Boolean(process.env.PORTABLE_EXECUTABLE_DIR);
}
/**
 * Directory containing the installed executable. Only meaningful for a real
 * (non-portable) install — for the portable target, app.getPath("exe") points
 * into the temp self-extraction dir, not the original exe's location.
 */
function installedAppDir() {
    return path_1.default.dirname(electron_1.app.getPath("exe"));
}
//# sourceMappingURL=app-mode.js.map