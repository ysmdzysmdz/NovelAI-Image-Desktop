"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.externalPromptSources = externalPromptSources;
exports.validateExternalPromptSources = validateExternalPromptSources;
function externalPromptSources(settings) {
    if (Array.isArray(settings?.externalPromptSources))
        return settings.externalPromptSources;
    if (!settings?.tagServerUrl?.trim() && !settings?.tagServerCommand?.trim())
        return [];
    return [{ id: "legacy-tag-service", name: "Tag / MCP", type: settings.tagServerType === "sse" ? "http" : settings.tagServerType ?? "rest",
            url: settings.tagServerUrl ?? "", apiKey: settings.tagServerApiKey ?? "", command: settings.tagServerCommand ?? "",
            args: settings.tagServerArgs ?? "", tool: settings.tagServerTool || "search_tags",
            proxyEnabled: settings.proxyForMcp !== false, autocomplete: true, capsules: true }];
}
function validateExternalPromptSources(value) {
    if (!Array.isArray(value))
        throw new Error("Invalid external data sources");
    const ids = new Set();
    for (const item of value) {
        if (!item || typeof item !== "object" || !["rest", "http", "stdio"].includes(item.type)
            || !["id", "name", "url", "apiKey", "command", "args", "tool"].every(key => typeof item[key] === "string")
            || !["proxyEnabled", "autocomplete", "capsules"].every(key => typeof item[key] === "boolean")
            || !item.id || ids.has(item.id))
            throw new Error("Invalid external data source");
        ids.add(item.id);
    }
}
//# sourceMappingURL=external-prompt-sources.js.map