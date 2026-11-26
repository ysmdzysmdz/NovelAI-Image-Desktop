"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CredentialVault = exports.SENSITIVE_SETTING_KEYS = exports.CREDENTIAL_PREFIX = void 0;
exports.CREDENTIAL_PREFIX = "enc:v1:";
exports.SENSITIVE_SETTING_KEYS = [
    "tagServerApiKey",
];
class CredentialVault {
    crypto;
    locked = new Map();
    constructor(crypto) {
        this.crypto = crypto;
    }
    issues() { return [...this.locked.keys()]; }
    forget(key) { this.locked.delete(key); }
    reset() { this.locked.clear(); }
    decode(key, value) {
        if (typeof value !== "string" || !value.startsWith(exports.CREDENTIAL_PREFIX))
            return value;
        try {
            if (!this.crypto.isEncryptionAvailable())
                throw new Error("locked");
            const result = this.crypto.decryptString(Buffer.from(value.slice(exports.CREDENTIAL_PREFIX.length), "base64"));
            this.locked.delete(key);
            return result;
        }
        catch {
            this.locked.set(key, value);
            // Never send ciphertext to a provider or expose it as an editable key.
            return "";
        }
    }
    encode(key, value) {
        // An unrelated settings/history save must preserve an unrecovered secret.
        if ((value == null || value === "") && this.locked.has(key))
            return this.locked.get(key);
        if (typeof value !== "string" || !value || value.startsWith(exports.CREDENTIAL_PREFIX))
            return value;
        if (!this.crypto.isEncryptionAvailable())
            throw new Error("本地凭据加密暂不可用，请稍后重试。");
        return exports.CREDENTIAL_PREFIX + this.crypto.encryptString(value).toString("base64");
    }
}
exports.CredentialVault = CredentialVault;
//# sourceMappingURL=credential-vault.js.map