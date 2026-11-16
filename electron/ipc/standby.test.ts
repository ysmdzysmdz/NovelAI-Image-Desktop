import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
const mock = vi.hoisted(() => ({ directory: "", saved: "", pick: vi.fn(), image: vi.fn() }));
vi.mock("electron", () => ({ app: { getPath: () => mock.directory }, dialog: { showOpenDialog: mock.pick }, nativeImage: { createFromPath: mock.image } }));
vi.mock("./store", () => ({ getSetting: () => mock.saved, setSetting: (_key: string, value: string) => { mock.saved = value; } }));
vi.mock("./local-media-protocol", () => ({ toLocalMediaUrl: (file: string) => `media:${file}` }));
import { getStandbyBackground, selectStandbyBackground } from "./standby";

describe("standby background persistence", () => {
  beforeEach(async () => { mock.directory = await fs.mkdtemp(path.join(os.tmpdir(), "nai-standby-")); mock.saved = ""; vi.clearAllMocks(); });
  afterEach(async () => { await fs.rm(mock.directory, { recursive: true, force: true }); });
  it("keeps the current image when selection is cancelled", async () => {
    mock.saved = "previous";
    mock.pick.mockResolvedValue({ canceled: true, filePaths: [] });
    expect(await selectStandbyBackground({} as never)).toBeNull();
    expect(mock.saved).toBe("previous");
  });
  it("falls back for unset or missing images", async () => {
    expect(await getStandbyBackground()).toBe("");
    mock.saved = path.join(mock.directory, "missing.png");
    expect(await getStandbyBackground()).toBe("");
  });
  it("stores decoded image data independently of the original file", async () => {
    mock.pick.mockResolvedValue({ canceled: false, filePaths: ["original.png"] });
    mock.image.mockReturnValue({ isEmpty: () => false, getSize: () => ({ width: 1200, height: 800 }), toPNG: () => Buffer.from("png") });
    const url = await selectStandbyBackground({} as never);
    expect(path.dirname(mock.saved)).toBe(path.join(mock.directory, "standby"));
    expect(await fs.readFile(mock.saved, "utf8")).toBe("png");
    expect(await getStandbyBackground()).toBe(url);
  });
  it("rejects invalid images without replacing the old background", async () => {
    mock.saved = "previous";
    mock.pick.mockResolvedValue({ canceled: false, filePaths: ["broken.png"] });
    mock.image.mockReturnValue({ isEmpty: () => true });
    await expect(selectStandbyBackground({} as never)).rejects.toThrow();
    expect(mock.saved).toBe("previous");
  });
});
