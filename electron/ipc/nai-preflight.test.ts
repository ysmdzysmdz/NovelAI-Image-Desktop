import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_PARAMS } from "../../src/shared/types";
import { calculateFeatureAnlasQuote } from "../../src/features/generation/anlas";

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), setAccount: vi.fn() }));
vi.mock("axios", () => ({ default: { get: mocks.get, post: mocks.post } }));
vi.mock("./store", () => ({
  getToken: () => "test-token",
  getSettings: () => ({ imageBaseUrl: "https://image.novelai.net", proxyUrl: "" }),
  getAccountSummary: () => ({ hasToken: true, anlasBalance: 99, tierLevel: 1 }),
  setAccountSummary: mocks.setAccount,
  addHistory: vi.fn(), ensureHistoryGroup: vi.fn(), getHistoryGroups: () => [],
  setToken: vi.fn(), updateHistoryItem: vi.fn(),
}));
vi.mock("./proxy", () => ({ proxyConfig: () => ({}) }));
import { prepareExtras, quoteAnlasCost } from "./nai";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}
const params = { ...DEFAULT_PARAMS, positivePrompt: "1girl" };
const accountResponse = { data: { subscription: { tier: 3, active: true, trainingStepsLeft: 7 } } };

describe("generation preflight", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it.each(["account", "price"])("starts both requests immediately and waits for both (%s first)", async (first) => {
    const account = deferred<any>();
    const price = deferred<any>();
    mocks.get.mockReturnValue(account.promise);
    mocks.post.mockReturnValue(price.promise);
    let finished = false;
    const pending = quoteAnlasCost({
      feature: "generate", params, batchCount: 2, refreshAccount: true,
      account: { hasToken: true, anlasBalance: 999 },
    }).then((result) => { finished = true; return result; });
    expect(mocks.get).toHaveBeenCalledWith(expect.stringContaining("/user/data"), expect.anything());
    expect(mocks.post).toHaveBeenCalledWith(expect.stringContaining("/request-price"), expect.anything(), expect.anything());
    if (first === "account") account.resolve(accountResponse);
    else price.resolve({ data: { price: 5 } });
    await Promise.resolve();
    expect(finished).toBe(false);
    account.resolve(accountResponse);
    price.resolve({ data: { price: 5 } });
    expect(await pending).toMatchObject({
      ok: true, source: "official-api", amount: 10, balance: 7, insufficient: true,
      account: { hasToken: true, anlasBalance: 7, tierLevel: 3 },
    });
  });

  it("uses the refreshed subscription for local fallback when pricing fails", async () => {
    mocks.get.mockResolvedValue(accountResponse);
    mocks.post.mockRejectedValue(new Error("unavailable"));
    const result = await quoteAnlasCost({ feature: "generate", params, refreshAccount: true });
    const expected = calculateFeatureAnlasQuote({ feature: "generate", params, account: result.account });
    expect(result).toMatchObject(expected);
    expect(result.account).toMatchObject({ anlasBalance: 7, tierLevel: 3 });
  });

  it("does not request official prices or encode paid references during vibe preflight", async () => {
    mocks.get.mockResolvedValue(accountResponse);
    await quoteAnlasCost({
      feature: "generate", params: { ...params, model: "nai-diffusion-4-5-full" }, refreshAccount: true,
      extras: { vibeImages: [{ base64: "", infoExtracted: 1, strength: 1 }], charCaptions: [] },
    });
    expect(mocks.get).toHaveBeenCalledTimes(1);
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it("rejects mixed references before pricing or preparing reference images", async () => {
    const input = { ...params, model: "nai-diffusion-4-5-full" } as const;
    const extras = {
      charCaptions: [],
      vibeImages: [{ base64: "vibe", infoExtracted: 1, strength: 1 }],
      preciseReferences: [{ base64: "precise", type: "character" as const, strength: 1, fidelity: 1 }],
    };
    const quote = await quoteAnlasCost({ feature: "generate", params: input, extras, refreshAccount: true });
    expect(quote).toMatchObject({ ok: false, reason: "reference-conflict" });
    await expect(prepareExtras(input, extras)).rejects.toThrow(quote.message);
    expect(mocks.get).not.toHaveBeenCalled();
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it("preserves cached-account fallback if the balance request fails", async () => {
    mocks.get.mockRejectedValue(new Error("offline"));
    mocks.post.mockResolvedValue({ data: { price: 5 } });
    const result = await quoteAnlasCost({ feature: "generate", params, refreshAccount: true });
    expect(result).toMatchObject({ amount: 5, balance: 99, account: { stale: true } });
  });
});
