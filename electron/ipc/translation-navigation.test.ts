import { describe, expect, it } from "vitest";
import { isTranslationNavigation } from "./translation-navigation";

describe("translation navigation", () => {
  it.each([
    "https://accounts.google.com/ServiceLogin?continue=https%3A%2F%2Ftranslate.google.com",
    "https://accounts.google.com/v3/signin/identifier",
    "https://consent.google.com/m",
    "https://translate.google.com/?sl=auto&tl=en",
  ])("allows Google account and return navigation: %s", (url) => {
    expect(isTranslationNavigation(url)).toBe(true);
  });
  it.each([
    "http://accounts.google.com", "https://accounts.google.com.evil.test",
    "https://evil.test/?next=https://accounts.google.com", "file:///C:/secret",
    "javascript:alert(1)", "https://user:password@accounts.google.com",
  ])("blocks unrelated or privileged navigation: %s", (url) => {
    expect(isTranslationNavigation(url)).toBe(false);
  });
});
