"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.runCredentialHelper = runCredentialHelper;
const electron_1 = require("electron");
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const credential_vault_1 = require("./ipc/credential-vault");
// One-shot local migration process. No windows, network, store writes or logs.
// Input contains ciphertext only; plaintext output uses an anonymous pipe.
// No secret is placed in argv, logs, or a plaintext file.
function runCredentialHelper() {
    const profile = process.env.NAI_DESKTOP_CREDENTIAL_PROFILE ?? "";
    const root = node_path_1.default.resolve(electron_1.app.getPath("temp"));
    if (node_path_1.default.dirname(node_path_1.default.resolve(profile)) !== root
        || !node_path_1.default.basename(profile).startsWith("novelai-image-desktop-credential-")
        || !node_fs_1.default.existsSync(node_path_1.default.join(profile, "Local State"))) {
        process.stdout.write(JSON.stringify({ error: "profile path" }), () => electron_1.app.exit(2));
        return;
    }
    electron_1.app.setPath("userData", profile);
    electron_1.app.disableHardwareAcceleration();
    const timeout = setTimeout(() => electron_1.app.exit(124), 15_000);
    void electron_1.app.whenReady().then(() => {
        const requestFile = node_path_1.default.join(profile, "request.json");
        if (node_fs_1.default.statSync(requestFile).size > 128 * 1024)
            throw new Error("invalid request");
        const input = node_fs_1.default.readFileSync(requestFile, "utf8");
        const request = JSON.parse(input);
        if (!Array.isArray(request) || request.length > 16)
            throw new Error("invalid request");
        const result = request.map((value) => {
            if (typeof value !== "string" || !value.startsWith(credential_vault_1.CREDENTIAL_PREFIX))
                return null;
            try {
                return electron_1.safeStorage.decryptString(Buffer.from(value.slice(credential_vault_1.CREDENTIAL_PREFIX.length), "base64"));
            }
            catch {
                return null;
            }
        });
        process.stdout.write(JSON.stringify(result), () => { clearTimeout(timeout); electron_1.app.exit(0); });
    }).catch(() => { clearTimeout(timeout); electron_1.app.exit(2); });
}
//# sourceMappingURL=credential-helper.js.map