"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.lockedCredentials = lockedCredentials;
exports.applyRecoveredCredentials = applyRecoveredCredentials;
exports.recoverLegacyCredentials = recoverLegacyCredentials;
const electron_1 = require("electron");
const node_child_process_1 = require("node:child_process");
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const user_data_migration_1 = require("../user-data-migration");
const credential_vault_1 = require("./credential-vault");
function lockedCredentials(data, decrypt) {
    return ["token", ...credential_vault_1.SENSITIVE_SETTING_KEYS].flatMap(key => {
        const value = key === "token" ? data.token : data.settings?.[key];
        if (typeof value !== "string" || !value.startsWith(credential_vault_1.CREDENTIAL_PREFIX))
            return [];
        try {
            decrypt(value);
            return [];
        }
        catch {
            return [{ key, value }];
        }
    });
}
function applyRecoveredCredentials(data, original, plain, encrypt) {
    const next = { ...data, settings: { ...data.settings } };
    let recovered = 0;
    original.forEach(({ key, value }, index) => {
        const target = key === "token" ? next : next.settings;
        if (target[key] !== value || !plain[index] || plain[index].startsWith(credential_vault_1.CREDENTIAL_PREFIX))
            return;
        target[key] = encrypt(plain[index]);
        recovered++;
    });
    return { data: next, recovered };
}
async function decryptInLegacyContext(localState, values) {
    const temporary = node_fs_1.default.mkdtempSync(node_path_1.default.join(electron_1.app.getPath("temp"), "novelai-image-desktop-credential-"));
    try {
        node_fs_1.default.copyFileSync(localState, node_path_1.default.join(temporary, "Local State"));
        node_fs_1.default.writeFileSync(node_path_1.default.join(temporary, "request.json"), JSON.stringify(values));
        return await new Promise((resolve) => {
            const env = { ...process.env, NAI_DESKTOP_CREDENTIAL_HELPER: "1", NAI_DESKTOP_CREDENTIAL_PROFILE: temporary };
            delete env.ELECTRON_RUN_AS_NODE;
            const child = (0, node_child_process_1.spawn)(process.execPath, electron_1.app.isPackaged ? [] : [electron_1.app.getAppPath()], { env, windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
            let output = "", settled = false;
            const done = (result) => { if (!settled) {
                settled = true;
                clearTimeout(timer);
                resolve(result);
            } };
            const timer = setTimeout(() => { child.kill(); done([]); }, 18_000);
            child.on("error", () => done([]));
            child.stdin.on("error", () => undefined);
            child.stdout.setEncoding("utf8");
            child.stdout.on("data", (chunk) => {
                output += chunk;
                if (Buffer.byteLength(output) > 128 * 1024) {
                    child.kill();
                    done([]);
                }
            });
            child.on("close", (code) => {
                try {
                    const parsed = JSON.parse(output.trim());
                    done(code === 0 && Array.isArray(parsed) && parsed.length === values.length
                        && parsed.every(v => v === null || typeof v === "string") ? parsed : []);
                }
                catch {
                    done([]);
                }
            });
            child.stdin.end();
        });
    }
    finally {
        // mkdtemp-created directory only; never remove an existing app profile.
        if (node_path_1.default.dirname(temporary) === node_path_1.default.resolve(electron_1.app.getPath("temp"))
            && node_path_1.default.basename(temporary).startsWith("novelai-image-desktop-credential-")) {
            try {
                node_fs_1.default.rmSync(temporary, { recursive: true, force: true, maxRetries: 3 });
            }
            catch { /* next OS temp cleanup */ }
        }
    }
}
/** Windows releases previously changed userData after Chromium initialized its
 * encryption key. Recover only this app's known legacy contexts, then rewrite
 * recovered fields under the stable context. Never guess/substitute an API key. */
async function recoverLegacyCredentials() {
    if (!electron_1.safeStorage.isEncryptionAvailable())
        return;
    const stable = electron_1.app.getPath("userData");
    if (node_path_1.default.basename(stable).toLowerCase() !== user_data_migration_1.STABLE_USER_DATA_DIR)
        return;
    const file = node_path_1.default.join(stable, user_data_migration_1.STORE_FILE_NAME);
    if (!node_fs_1.default.existsSync(file))
        return;
    const decrypt = (v) => electron_1.safeStorage.decryptString(Buffer.from(v.slice(credential_vault_1.CREDENTIAL_PREFIX.length), "base64"));
    const encrypt = (v) => credential_vault_1.CREDENTIAL_PREFIX + electron_1.safeStorage.encryptString(v).toString("base64");
    for (const name of user_data_migration_1.LEGACY_USER_DATA_DIRS) {
        const localState = node_path_1.default.join(electron_1.app.getPath("appData"), name, "Local State");
        if (!node_fs_1.default.existsSync(localState))
            continue;
        const beforeText = node_fs_1.default.readFileSync(file, "utf8");
        const before = JSON.parse(beforeText);
        const pending = lockedCredentials(before, decrypt);
        if (!pending.length)
            return;
        const recovered = await decryptInLegacyContext(localState, pending.map(p => p.value));
        if (!recovered.some(Boolean))
            continue;
        // Re-read after the async helper, so unrelated changes are never overwritten.
        const currentText = node_fs_1.default.readFileSync(file, "utf8");
        const patched = applyRecoveredCredentials(JSON.parse(currentText), pending, recovered, encrypt);
        if (!patched.recovered)
            continue;
        const { atomicWriteFileSync } = await import("./store.js");
        const backup = `${file}.before-credential-recovery`;
        if (!node_fs_1.default.existsSync(backup))
            node_fs_1.default.copyFileSync(file, backup, node_fs_1.default.constants.COPYFILE_EXCL);
        atomicWriteFileSync(file, JSON.stringify(patched.data, null, 2));
    }
}
//# sourceMappingURL=credential-recovery.js.map