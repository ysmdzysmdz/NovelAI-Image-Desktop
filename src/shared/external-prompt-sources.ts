import type { AppSettings, TagServerType } from "./types";
export interface ExternalPromptSource {
  id: string; name: string; type: TagServerType; url: string; apiKey: string;
  command: string; args: string; tool: string;
  proxyEnabled: boolean; autocomplete: boolean; capsules: boolean;
}
export function externalPromptSources(settings?: Partial<AppSettings> | null): ExternalPromptSource[] {
  if (Array.isArray(settings?.externalPromptSources)) return settings.externalPromptSources;
  if (!settings?.tagServerUrl?.trim() && !settings?.tagServerCommand?.trim()) return [];
  return [{id:"legacy-tag-service",name:"Tag / MCP",type:(settings.tagServerType as string) === "sse" ? "http" : settings.tagServerType ?? "rest",
    url:settings.tagServerUrl ?? "",apiKey:settings.tagServerApiKey ?? "",command:settings.tagServerCommand ?? "",
    args:settings.tagServerArgs ?? "",tool:settings.tagServerTool || "search_tags",
    proxyEnabled:settings.proxyForMcp !== false,autocomplete:true,capsules:true}];
}
export function validateExternalPromptSources(value: unknown): asserts value is ExternalPromptSource[] {
  if (!Array.isArray(value)) throw new Error("Invalid external data sources");
  const ids = new Set<string>();
  for (const item of value) {
    if (!item || typeof item !== "object" || !["rest","http","stdio"].includes(item.type)
      || !["id","name","url","apiKey","command","args","tool"].every(key => typeof item[key] === "string")
      || !["proxyEnabled","autocomplete","capsules"].every(key => typeof item[key] === "boolean")
      || !item.id || ids.has(item.id)) throw new Error("Invalid external data source");
    ids.add(item.id);
  }
}
