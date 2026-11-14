import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppSettings } from "../../src/shared/types";

const mocks = vi.hoisted(() => ({
  getSettings: vi.fn(), getToken: vi.fn(), mcpSearch: vi.fn(),
  get: vi.fn(), post: vi.fn(), sourceProxyConfig: vi.fn(),
}));
vi.mock("./store", () => ({
  getSettings: mocks.getSettings, getToken: mocks.getToken,
  addHistory: vi.fn(), ensureHistoryGroup: vi.fn(), getAccountSummary: vi.fn(),
  getHistoryGroups: vi.fn(), setAccountSummary: vi.fn(), setToken: vi.fn(), updateHistoryItem: vi.fn(),
}));
vi.mock("./mcp-client", () => ({ mcpSearch: mocks.mcpSearch }));
vi.mock("./proxy", () => ({ proxyConfig: () => ({}), sourceProxyConfig: mocks.sourceProxyConfig }));
vi.mock("axios", () => ({ default: { get: mocks.get, post: mocks.post } }));

import { suggestTags, testTagServer, searchExternalPromptSource } from "./nai";

function settings(overrides: Partial<AppSettings> = {}): AppSettings {
  return {
    autoComplete: true,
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
  mocks.mcpSearch.mockResolvedValue(remoteTags);
});

describe("independent external prompt sources", () => {
  const source = (id: string, overrides = {}) => ({id,name:id,type:"http" as const,url:`https://${id}.example/mcp`,apiKey:"",tool:"search_tags",command:"",args:"",proxyEnabled:true,autocomplete:true,capsules:false,...overrides});
  it("migrates the old service and ignores the removed master switch", async () => {
    mocks.getSettings.mockReturnValue(settings({autoComplete:false}));
    expect(await suggestTags("白发")).toMatchObject([{tag:"white_hair",source:"mcp"}]);
  });
  it("queries only autocomplete-enabled sources with their own proxy and credentials", async () => {
    mocks.getSettings.mockReturnValue(settings({externalPromptSources:[source("a",{proxyEnabled:false,apiKey:"key-a"}),source("b",{autocomplete:false}),source("c")]}));
    await suggestTags("hair");
    expect(mocks.mcpSearch).toHaveBeenCalledTimes(2);
    expect(mocks.mcpSearch.mock.calls.map(call=>call[0])).toMatchObject([{url:"https://a.example/mcp",apiKey:"key-a",proxyEnabled:false},{url:"https://c.example/mcp",proxyEnabled:true}]);
  });
  it("uses independent capsule and completion switches and rejects unknown sources", async () => {
    mocks.getSettings.mockReturnValue(settings({externalPromptSources:[source("a",{autocomplete:false,capsules:true})]}));
    expect(await searchExternalPromptSource("hair","a","autocomplete")).toEqual([]);
    expect(await searchExternalPromptSource("hair","missing","capsules")).toEqual([]);
    expect(await searchExternalPromptSource("hair","a","capsules")).toHaveLength(1);
    expect(mocks.mcpSearch).toHaveBeenCalledTimes(1);
    expect(mocks.mcpSearch.mock.calls[0][2]).toBe(60);
  });
  it("does not resurrect deleted sources from legacy settings", async () => {
    mocks.getSettings.mockReturnValue(settings({externalPromptSources:[]}));
    expect(await suggestTags("hair")).toEqual([]);
    expect(mocks.mcpSearch).not.toHaveBeenCalled();
  });
  it("isolates a failed server from healthy servers", async () => {
    mocks.getSettings.mockReturnValue(settings({externalPromptSources:[source("a"),source("b")]}));
    mocks.mcpSearch.mockRejectedValueOnce(new Error("offline"));
    expect(await suggestTags("hair")).toHaveLength(1);
  });
  it("tests a selected source even when both search switches are off", async () => {
    mocks.getSettings.mockReturnValue(settings({externalPromptSources:[source("a",{autocomplete:false,capsules:false})]}));
    expect(await testTagServer("hair","a")).toMatchObject({ok:true});
    expect(mocks.mcpSearch.mock.calls[0][0].url).toBe("https://a.example/mcp");
  });
  it("parses notes from a REST source and passes its proxy choice", async () => {
    mocks.getSettings.mockReturnValue(settings({externalPromptSources:[source("a",{type:"rest",proxyEnabled:false})]}));
    mocks.get.mockResolvedValue({data:[{tag:"blue_eyes",notes:"蓝眼睛"}]});
    expect(await suggestTags("blue")).toMatchObject([{tag:"blue_eyes",description:"蓝眼睛"}]);
    expect(mocks.sourceProxyConfig).toHaveBeenCalledWith(false,"https://a.example/mcp");
  });
});
