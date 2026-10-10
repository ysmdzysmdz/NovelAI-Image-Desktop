import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startCapsuleSearch, type CapsuleSearchState } from "./capsule-search";
import type { AppSettings, NaiDesktopApi, TagSuggestion } from "../../shared/types";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}
const tag = (name: string, description?: string): TagSuggestion => ({ tag: name, count: 0, category: 0, description });
const settings = {
  tagServerEnabled: true, mcpForCapsule: true, tagServerType: "http",
  tagServerUrl: "https://tags.example/mcp", tagServerCommand: "",
} satisfies Pick<AppSettings, "tagServerEnabled" | "mcpForCapsule" | "tagServerType" | "tagServerUrl" | "tagServerCommand">;

function fixture() {
  const api = {
    danbooruStatus: vi.fn<NaiDesktopApi["danbooruStatus"]>().mockResolvedValue({
      downloaded: false, sizeBytes: 0, count: 0, catalogDownloaded: false,
      bilingualDownloaded: false, bilingualCount: 0,
    }),
    danbooruSearch: vi.fn<NaiDesktopApi["danbooruSearch"]>().mockResolvedValue([]),
    searchTagServer: vi.fn<NaiDesktopApi["searchTagServer"]>().mockResolvedValue([]),
  };
  const updates: CapsuleSearchState[] = [];
  return { api, updates, onUpdate: (state: CapsuleSearchState) => { updates.push(state); } };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("inspiration capsule search", () => {
  it("shows external results without a downloaded local library and sends the full Chinese query", async () => {
    const f = fixture();
    f.api.searchTagServer.mockResolvedValue([tag("white_hair", "白发"), tag("blue_eyes", "蓝眼")]);
    startCapsuleSearch(" 蓝眼 白发 少女 ", settings, f.api, f.onUpdate);
    expect(f.api.searchTagServer).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(250);
    expect(f.api.searchTagServer).toHaveBeenCalledWith("蓝眼 白发 少女", 150);
    expect(f.updates.at(-1)).toMatchObject({ downloaded: false, loading: false, items: [tag("white_hair", "白发"), tag("blue_eyes", "蓝眼")] });
  });

  it("keeps local results visible while waiting for the server and merges equivalent spellings", async () => {
    const f = fixture();
    const remote = deferred<TagSuggestion[]>();
    f.api.searchTagServer.mockReturnValue(remote.promise);
    f.api.danbooruSearch.mockResolvedValue([{ ...tag("white hair", "白发"), count: 1200 }, tag("long_hair", "长发")]);
    startCapsuleSearch("白发", settings, f.api, f.onUpdate);
    await vi.advanceTimersByTimeAsync(250);
    expect(f.updates.at(-1)).toMatchObject({ loading: true, items: [{ tag: "white hair" }, { tag: "long_hair" }] });
    remote.resolve([tag("white_hair"), tag("blue_eyes", "蓝眼")]);
    await vi.advanceTimersByTimeAsync(0);
    expect(f.updates.at(-1)).toMatchObject({ loading: false, items: [
      { tag: "white_hair", count: 1200, description: "白发", source: "mcp" },
      { tag: "blue_eyes", source: "mcp" }, { tag: "long_hair" },
    ] });
  });

  it.each([
    { tagServerEnabled: false }, { mcpForCapsule: false }, { tagServerUrl: "" },
  ])("uses only the local library when the capsule service is disabled or unconfigured: %j", async (overrides) => {
    const f = fixture();
    f.api.danbooruSearch.mockResolvedValue([tag("white_hair")]);
    startCapsuleSearch("白发", { ...settings, ...overrides }, f.api, f.onUpdate);
    await vi.advanceTimersByTimeAsync(250);
    expect(f.api.searchTagServer).not.toHaveBeenCalled();
    expect(f.updates.at(-1)).toMatchObject({ loading: false, items: [tag("white_hair")] });
  });

  it("supports configured local stdio services without a URL", async () => {
    const f = fixture();
    startCapsuleSearch("白发", { ...settings, tagServerType: "stdio", tagServerUrl: "", tagServerCommand: "tag-server" }, f.api, f.onUpdate);
    await vi.advanceTimersByTimeAsync(250);
    expect(f.api.searchTagServer).toHaveBeenCalledOnce();
  });

  it("retains local matches and finishes loading if the service rejects", async () => {
    const f = fixture();
    f.api.searchTagServer.mockRejectedValue(new Error("offline"));
    f.api.danbooruStatus.mockRejectedValue(new Error("status unavailable"));
    f.api.danbooruSearch.mockResolvedValue([tag("white_hair")]);
    startCapsuleSearch("白发", settings, f.api, f.onUpdate);
    await vi.advanceTimersByTimeAsync(250);
    expect(f.updates.at(-1)).toMatchObject({ loading: false, items: [tag("white_hair")] });
  });

  it("can show server results when the local library search fails", async () => {
    const f = fixture();
    f.api.danbooruSearch.mockRejectedValue(new Error("missing database"));
    f.api.searchTagServer.mockResolvedValue([tag("white_hair")]);
    startCapsuleSearch("白发", settings, f.api, f.onUpdate);
    await vi.advanceTimersByTimeAsync(250);
    expect(f.updates.at(-1)).toMatchObject({ loading: false, items: [tag("white_hair")] });
  });

  it("cancels searches before the debounce and ignores responses from a disposed search", async () => {
    const f = fixture();
    const cancelQueued = startCapsuleSearch("旧查询", settings, f.api, f.onUpdate);
    cancelQueued();
    await vi.advanceTimersByTimeAsync(250);
    expect(f.api.danbooruSearch).not.toHaveBeenCalled();
    const remote = deferred<TagSuggestion[]>();
    f.api.searchTagServer.mockReturnValueOnce(remote.promise);
    const cancelOld = startCapsuleSearch("白发", settings, f.api, f.onUpdate);
    await vi.advanceTimersByTimeAsync(250);
    cancelOld();
    f.api.searchTagServer.mockResolvedValue([tag("blue_eyes")]);
    startCapsuleSearch("蓝眼", settings, f.api, f.onUpdate);
    await vi.advanceTimersByTimeAsync(250);
    const updateCount = f.updates.length;
    remote.resolve([tag("white_hair")]);
    await vi.advanceTimersByTimeAsync(0);
    expect(f.updates).toHaveLength(updateCount);
    expect(f.updates.at(-1)?.items).toEqual([{ ...tag("blue_eyes"), source: "mcp" }]);
  });

  it("does not request either source for a cleared search", async () => {
    const f = fixture();
    startCapsuleSearch("  ", settings, f.api, f.onUpdate);
    await vi.advanceTimersByTimeAsync(250);
    expect(f.api.danbooruStatus).not.toHaveBeenCalled();
    expect(f.api.danbooruSearch).not.toHaveBeenCalled();
    expect(f.api.searchTagServer).not.toHaveBeenCalled();
    expect(f.updates.at(-1)).toEqual({ items: [], downloaded: null, loading: false });
  });
});
