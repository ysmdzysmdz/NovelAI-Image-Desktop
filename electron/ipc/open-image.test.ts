import { beforeEach, describe, expect, it, vi } from "vitest";
import path from "node:path";
import { pathToFileURL } from "node:url";
const mocks = vi.hoisted(() => ({ openPath: vi.fn(), realpath: vi.fn(), stat: vi.fn() }));
vi.mock("electron", () => ({ shell: { openPath: mocks.openPath } }));
vi.mock("node:fs/promises", () => ({ default: { realpath: mocks.realpath, stat: mocks.stat } }));
import { openImage } from "./open-image";
import { toLocalMediaUrl } from "./local-media-protocol";

describe("open image in default app", () => {
  const target = path.resolve("test images/人物 #1.png");
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.realpath.mockImplementation(async value => value);
    mocks.stat.mockResolvedValue({ isFile: () => true });
    mocks.openPath.mockResolvedValue("");
  });
  it("opens a registered preview URL with spaces and Unicode as a local file", async () => {
    expect(await openImage(toLocalMediaUrl(target))).toEqual({ ok: true });
    expect(mocks.openPath).toHaveBeenCalledWith(target);
  });
  it("supports file URLs", async () => {
    expect(await openImage(pathToFileURL(target).href)).toEqual({ ok: true });
    expect(mocks.openPath).toHaveBeenCalledWith(target);
  });
  it.each(["https://example.com/image.png", "relative.png", path.resolve("program.exe")])("rejects non-image or non-local inputs: %s", async input => {
    expect((await openImage(input)).ok).toBe(false);
    expect(mocks.openPath).not.toHaveBeenCalled();
  });
  it("does not open missing files or image paths resolving to executable files", async () => {
    mocks.realpath.mockRejectedValueOnce(new Error("File missing"));
    expect((await openImage(target)).ok).toBe(false);
    mocks.realpath.mockResolvedValueOnce(path.resolve("program.exe"));
    expect((await openImage(target)).ok).toBe(false);
    expect(mocks.openPath).not.toHaveBeenCalled();
  });
  it("returns the default application's failure message", async () => {
    mocks.openPath.mockResolvedValue("No associated application");
    expect(await openImage(target)).toEqual({ ok: false, message: "No associated application" });
  });
});
