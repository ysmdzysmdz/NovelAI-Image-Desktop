import type { ProxyConfig } from "electron";
import type { AppSettings } from "../../src/shared/types";

export const TRANSLATION_PARTITION = "persist:google-translate";
type TranslationProxySettings = Pick<AppSettings, "proxyMode" | "proxyUrl" | "proxyForTranslate">;

export function translationProxyConfig(settings: TranslationProxySettings): ProxyConfig {
  if (settings.proxyForTranslate === false || settings.proxyMode === "direct") return { mode: "direct" };
  // Chromium resolves the actual translation page and all its resources using
  // the system/PAC rules, instead of reusing the translation API's Node agent.
  if (settings.proxyMode === "auto") return { mode: "system" };
  const value = settings.proxyUrl.trim();
  if (!value) return { mode: "direct" };
  const proxyRules = (/^[a-z\d]+:\/\//i.test(value) ? value : `http://${value}`)
    .replace(/^socks5h?:\/\//i, "socks5://");
  return { mode: "fixed_servers", proxyRules };
}

export function createTranslationProxySync(target: {
  setProxy: (config: ProxyConfig) => Promise<void>;
  closeAllConnections: () => Promise<void>;
}) {
  let pending = Promise.resolve();
  return (settings: TranslationProxySettings) => {
    const config = translationProxyConfig(settings);
    const operation = pending.then(async () => {
      await target.setProxy(config);
      // Do not let pooled connections keep using the previous proxy.
      await target.closeAllConnections();
    });
    pending = operation.catch(() => {});
    return operation;
  };
}
