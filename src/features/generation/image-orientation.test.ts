import { describe, expect, it } from "vitest";
import { IMAGE_SIZE_PRESETS, imageOrientation, imageSizeForOrientation } from "./image-orientation";
import { isNAIImageSize } from "./nai-dimensions";

describe("image orientation shortcuts", () => {
  it("keeps the two 1344×768 orientations in a separate three-column row", () => {
    const rowStart = IMAGE_SIZE_PRESETS.findIndex((size) => size?.width === 1344 && size.height === 768);
    expect(rowStart).toBeGreaterThanOrEqual(0);
    expect(rowStart % 3).toBe(0);
    expect(IMAGE_SIZE_PRESETS.slice(rowStart, rowStart + 4)).toEqual([
      { width: 1344, height: 768 },
      { width: 768, height: 1344 },
      null,
      { width: 1920, height: 1088 },
    ]);
  });

  it.each([
    [768, 512, 640],
    [1216, 832, 1024],
    [1536, 1024, 1216],
    [1920, 1088, 1472],
  ])("switches the %i×%i preset through all three shapes", (long, short, squareSide) => {
    const landscape = { width: long, height: short };
    const portrait = { width: short, height: long };
    const square = { width: squareSide, height: squareSide };
    expect(imageSizeForOrientation(landscape, "portrait")).toEqual(portrait);
    expect(imageSizeForOrientation(portrait, "landscape")).toEqual(landscape);
    expect(imageSizeForOrientation(landscape, "square")).toEqual(square);
    expect(imageSizeForOrientation(portrait, "square")).toEqual(square);
    expect(imageSizeForOrientation(square, "portrait")).toEqual(portrait);
    expect(imageSizeForOrientation(square, "landscape")).toEqual(landscape);
  });

  it("highlights by width and height, including custom sizes", () => {
    expect(imageOrientation({ width: 1216, height: 832 })).toBe("landscape");
    expect(imageOrientation({ width: 960, height: 1344 })).toBe("portrait");
    expect(imageOrientation({ width: 1280, height: 1280 })).toBe("square");
  });

  it("preserves custom dimensions when swapping portrait and landscape", () => {
    const original = { width: 1344, height: 960 };
    const portrait = imageSizeForOrientation(original, "portrait");
    expect(portrait).toEqual({ width: 960, height: 1344 });
    expect(imageSizeForOrientation(portrait, "landscape")).toEqual(original);
    expect(imageSizeForOrientation(original, "landscape")).toEqual(original);
  });

  it("uses a nearby valid pixel area for a custom square", () => {
    expect(imageSizeForOrientation({ width: 1344, height: 960 }, "square"))
      .toEqual({ width: 1152, height: 1152 });
  });

  it("fits custom orientations within the dimension and pixel limits", () => {
    for (const size of [{ width: 64, height: 64 }, { width: 1728, height: 1728 }, { width: 4096, height: 768 }]) {
      for (const orientation of ["landscape", "portrait", "square"] as const) {
        const result = imageSizeForOrientation(size, orientation);
        expect(imageOrientation(result)).toBe(orientation);
        expect(isNAIImageSize(result)).toBe(true);
      }
    }
  });
});
