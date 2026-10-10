import type { AppSettings, NaiDesktopApi, TagSuggestion } from "../../shared/types";

type CapsuleSearchSettings = Pick<AppSettings,
  "tagServerEnabled" | "mcpForCapsule" | "tagServerType" | "tagServerUrl" | "tagServerCommand"
>;
type CapsuleSearchApi = Pick<NaiDesktopApi, "danbooruStatus" | "danbooruSearch" | "searchTagServer">;

export interface CapsuleSearchState {
  items: TagSuggestion[];
  downloaded: boolean | null;
  loading: boolean;
}

function mergeTags(server: TagSuggestion[], local: TagSuggestion[]): TagSuggestion[] {
  const merged = new Map<string, TagSuggestion>();
  for (const item of [...server, ...local]) {
    const key = item.tag.trim().toLowerCase().replace(/[_\s]+/g, " ");
    if (!key) continue;
    const previous = merged.get(key);
    merged.set(key, previous ? {
      ...previous,
      count: previous.count || item.count,
      category: previous.category || item.category,
      description: previous.description || item.description,
    } : item);
  }
  return [...merged.values()].slice(0, 150);
}

/** Each effect owns a search; disposing it also ignores late IPC responses. */
export function startCapsuleSearch(
  query: string,
  settings: CapsuleSearchSettings | null,
  api: CapsuleSearchApi,
  onUpdate: (state: CapsuleSearchState) => void,
): () => void {
  const q = query.trim();
  const useServer = Boolean(settings?.tagServerEnabled && settings.mcpForCapsule && (
    settings.tagServerType === "stdio" ? settings.tagServerCommand.trim() : settings.tagServerUrl.trim()
  ));
  let active = true;
  let local: TagSuggestion[] = [];
  let server: TagSuggestion[] = [];
  let downloaded: boolean | null = null;
  let localPending = Boolean(q);
  let serverPending = Boolean(q) && useServer;
  const publish = () => {
    if (active) onUpdate({ items: mergeTags(server, local), downloaded, loading: localPending || serverPending });
  };
  publish();
  if (!q) return () => { active = false; };

  // Debounce both sources so typing a description does not flood the service.
  const timer = setTimeout(() => {
    void api.danbooruStatus().then((status) => {
      downloaded = /[㐀-鿿]/.test(q) ? status.bilingualDownloaded : status.downloaded;
      publish();
    }).catch(() => { /* Search results remain usable if library status fails. */ });
    void api.danbooruSearch(q, 150).then((items) => {
      local = items;
    }).catch(() => { /* The external service can work without a local library. */ }).finally(() => {
      localPending = false;
      publish();
    });
    if (useServer) {
      void api.searchTagServer(q, 150).then((items) => {
        server = items.map((item) => ({
          ...item,
          source: settings?.tagServerType === "rest" ? "tag-service" : "mcp",
        }));
      }).catch(() => { /* Keep local results when the service is unavailable. */ }).finally(() => {
        serverPending = false;
        publish();
      });
    }
  }, 250);
  return () => {
    active = false;
    clearTimeout(timer);
  };
}
