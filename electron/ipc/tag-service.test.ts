import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppSettings } from "../../src/shared/types";

const mocks = vi.hoisted(() => ({
  getSettings: vi.fn(), getToken: vi.fn(), mcpSearch: vi.fn(),
  searchDanbooru: vi.fn(), get: vi.fn(), post: vi.fn(),
}));
vi.mock("./store", () => ({
  getSettings: mocks.getSettings, getToken: mocks.getToken,
  addHistory: vi.fn(), ensureHistoryGroup: vi.fn(), getAccountSummary: vi.fn(),
  getHistoryGroups: vi.fn(), setAccountSummary: vi.fn(), setToken: vi.fn(), updateHistoryItem: vi.fn(),
}));
vi.mock("./mcp-client", () => ({ mcpSearch: mocks.mcpSearch }));
vi.mock("./danbooru-tags", () => ({ searchDanbooru: mocks.searchDanbooru }));
vi.mock("./proxy", () => ({ proxyConfig: () => ({}) }));
vi.mock("axios", () => ({ default: { get: mocks.get, post: mocks.post } }));

import { searchTagServer, suggestTags, testTagServer } from "./nai";

function settings(overrides: Partial<AppSettings> = {}): AppSettings {
  return {
    tagServerEnabled: true, mcpForAutocomplete: true, mcpForCapsule: true,
    tagServerType: "http", tagServerUrl: "https://tags.example/mcp", tagServerApiKey: "",
    tagServerTool: "search_tags", tagServerCommand: "", tagServerArgs: "",
    apiBaseUrl: "https://api.novelai.net", ...overrides,
  } as AppSettings;
}
const remoteTags = JSON.stringify({ results: [{ tag: "white_hair", cn_name: "白发,银发" }] });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getSettings.mockReturnValue(settings());
  mocks.getToken.mockReturnValue("");
  mocks.searchDanbooru.mockResolvedValue([]);
  mocks.mcpSearch.mockResolvedValue(remoteTags);
});

describe("independent tag-service consumers", () => {
  it("allows capsule searches while external autocomplete is disabled and retains Chinese labels", async () => {
    mocks.getSettings.mockReturnValue(settings({ mcpForAutocomplete: false }));
    await suggestTags("test-model", "白发");
    expect(mocks.mcpSearch).not.toHaveBeenCalled();
    expect(await searchTagServer("蓝眼 白发 少女", 150)).toEqual([
      { tag: "white_hair", count: 0, category: 0, description: "白发,银发", source: "mcp" },
    ]);
    expect(mocks.mcpSearch).toHaveBeenCalledWith(expect.anything(), "蓝眼 白发 少女", 150);
  });

  it("allows external autocomplete while the capsule consumer is disabled", async () => {
    mocks.getSettings.mockReturnValue(settings({ mcpForCapsule: false }));
    expect(await searchTagServer("白发")).toEqual([]);
    expect(mocks.mcpSearch).not.toHaveBeenCalled();
    expect(await suggestTags("test-model", "白发")).toMatchObject([{ tag: "white_hair", source: "mcp" }]);
    expect(mocks.mcpSearch).toHaveBeenCalledOnce();
  });

  it("blocks both consumers when the master switch is off", async () => {
    mocks.getSettings.mockReturnValue(settings({ tagServerEnabled: false }));
    await suggestTags("test-model", "白发");
    expect(await searchTagServer("白发")).toEqual([]);
    expect(mocks.mcpSearch).not.toHaveBeenCalled();
  });

  it("keeps local and NovelAI autocomplete working when external autocomplete is off", async () => {
    mocks.getSettings.mockReturnValue(settings({ mcpForAutocomplete: false }));
    const local = [{ tag: "white_hair", count: 100, category: 0 }];
    mocks.searchDanbooru.mockResolvedValueOnce(local);
    expect(await suggestTags("test-model", "白发")).toEqual(local);
    mocks.getToken.mockReturnValue("test-token");
    mocks.get.mockResolvedValue({ data: { tags: [{ tag: "blue_eyes", count: 50, category: 0 }] } });
    expect(await suggestTags("test-model", "blue")).toMatchObject([{ tag: "blue_eyes" }]);
    expect(mocks.get).toHaveBeenCalledWith("https://api.novelai.net/ai/generate-image/suggest-tags", expect.anything());
    expect(mocks.mcpSearch).not.toHaveBeenCalled();
  });

  it("retains autocomplete behavior for older settings without the new consumer flag", async () => {
    const legacy = settings();
    delete (legacy as Partial<AppSettings>).mcpForAutocomplete;
    mocks.getSettings.mockReturnValue(legacy);
    expect(await suggestTags("test-model", "白发")).toMatchObject([{ tag: "white_hair" }]);
  });

  it("keeps local-dictionary suggestions if the external service is unavailable", async () => {
    mocks.mcpSearch.mockRejectedValue(new Error("offline"));
    expect(await suggestTags("test-model", "白发")).toEqual(expect.arrayContaining([
      expect.objectContaining({ tag: "white hair" }),
    ]));
    expect(await searchTagServer("白发")).toEqual([]);
  });

  it("can detect the service independently of either consumer switch", async () => {
    mocks.getSettings.mockReturnValue(settings({ mcpForAutocomplete: false, mcpForCapsule: false }));
    expect(await testTagServer(" ")).toMatchObject({ ok: true, tags: [{ tag: "white_hair", description: "白发,银发" }] });
    expect(mocks.mcpSearch).toHaveBeenCalledWith(expect.anything(), "蓝眼 白发 少女", 12);
  });
});
