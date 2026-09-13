import { describe, expect, it, vi } from "vitest";
import { createTranslationProxySync, translationProxyConfig } from "./translation-session-proxy";

const settings = { proxyMode: "auto" as const, proxyUrl: "http://127.0.0.1:7890", proxyForTranslate: true };

describe("translation webview proxy", () => {
  it("follows system/PAC settings in auto mode regardless of a stale manual URL", () => {
    expect(translationProxyConfig(settings)).toEqual({ mode: "system" });
  });
  it("honors direct mode and the translation opt-out", () => {
    expect(translationProxyConfig({ ...settings, proxyMode: "direct" })).toEqual({ mode: "direct" });
    expect(translationProxyConfig({ ...settings, proxyForTranslate: false })).toEqual({ mode: "direct" });
  });
  it.each([
    ["127.0.0.1:7890", "http://127.0.0.1:7890"],
    ["http://localhost:8080", "http://localhost:8080"],
    ["socks5h://127.0.0.1:1080", "socks5://127.0.0.1:1080"],
  ])("uses the configured manual proxy %s", (proxyUrl, proxyRules) => {
    expect(translationProxyConfig({ ...settings, proxyMode: "custom", proxyUrl })).toEqual({ mode: "fixed_servers", proxyRules });
  });
  it("clears manual proxy rules when the URL is empty", () => {
    expect(translationProxyConfig({ ...settings, proxyMode: "http", proxyUrl: " " })).toEqual({ mode: "direct" });
  });
  it("serializes setting changes and closes old connections after each application", async () => {
    const calls: string[] = [];
    const sync = createTranslationProxySync({
      setProxy: async (config) => { calls.push(`set:${config.mode}`); },
      closeAllConnections: async () => { calls.push("close"); },
    });
    await Promise.all([sync(settings), sync({ ...settings, proxyMode: "direct" })]);
    expect(calls).toEqual(["set:system", "close", "set:direct", "close"]);
  });
  it("allows retry after a failed update", async () => {
    const target = { setProxy: vi.fn().mockRejectedValueOnce(new Error("failed")).mockResolvedValue(undefined), closeAllConnections: vi.fn().mockResolvedValue(undefined) };
    const sync = createTranslationProxySync(target);
    await expect(sync(settings)).rejects.toThrow("failed");
    await sync(settings);
    expect(target.closeAllConnections).toHaveBeenCalledTimes(1);
  });
});
