"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TRANSLATION_PARTITION = void 0;
exports.translationProxyConfig = translationProxyConfig;
exports.createTranslationProxySync = createTranslationProxySync;
exports.TRANSLATION_PARTITION = "persist:google-translate";
function translationProxyConfig(settings) {
    if (settings.proxyForTranslate === false || settings.proxyMode === "direct")
        return { mode: "direct" };
    // Chromium resolves the actual translation page and all its resources using
    // the system/PAC rules, instead of reusing the translation API's Node agent.
    if (settings.proxyMode === "auto")
        return { mode: "system" };
    const value = settings.proxyUrl.trim();
    if (!value)
        return { mode: "direct" };
    const proxyRules = (/^[a-z\d]+:\/\//i.test(value) ? value : `http://${value}`)
        .replace(/^socks5h?:\/\//i, "socks5://");
    return { mode: "fixed_servers", proxyRules };
}
function createTranslationProxySync(target) {
    let pending = Promise.resolve();
    return (settings) => {
        const config = translationProxyConfig(settings);
        const operation = pending.then(async () => {
            await target.setProxy(config);
            // Do not let pooled connections keep using the previous proxy.
            await target.closeAllConnections();
        });
        pending = operation.catch(() => { });
        return operation;
    };
}
//# sourceMappingURL=translation-session-proxy.js.map