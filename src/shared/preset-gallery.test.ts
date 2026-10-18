import { expect, it } from "vitest";
import { defaultPresetGalleryLink, validatePresetGalleryLink } from "./preset-gallery";

it("uses the first artist token and stops at whitespace, preserving Danbooru punctuation", () => {
  expect(defaultPresetGalleryLink("soft light\nartist:mushiro_(nijie728995) artist:other"))
    .toBe("https://danbooru.donmai.us/posts?tags=mushiro_(nijie728995)");
  expect(defaultPresetGalleryLink("artist:画师\nartist:second"))
    .toBe(`https://danbooru.donmai.us/posts?tags=${encodeURIComponent("画师")}`);
  expect(defaultPresetGalleryLink("soft lighting")).toBe("https://danbooru.donmai.us/posts?tags=");
});

it("accepts edited web links and rejects executable or local URLs", () => {
  expect(validatePresetGalleryLink(" https://example.com/artist?a=1 ")).toBe("https://example.com/artist?a=1");
  for (const value of ["javascript:alert(1)", "file:///C:/private", "", "relative/path"])
    expect(() => validatePresetGalleryLink(value)).toThrow();
});
