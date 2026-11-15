import { describe, expect, it } from "vitest";
import fs from "node:fs";
import { ONLINE_GALLERY_SOURCES, onlineGallerySourceInfo } from "../online-gallery/online-gallery";
import { ACTIVE_TABS } from "../../app/navigation";
import { SUPPORTED_APP_LANGUAGES } from "../../shared/i18n";
import labels from "../../../shared/quicktag-ui.json";

describe("QuickTagCloud source labels", () => {
  it("keeps QuickTagCloud in the existing gallery, not a new main tab", () => {
    expect(ONLINE_GALLERY_SOURCES.filter(source => source.id === "quicktag")).toHaveLength(1);
    expect(onlineGallerySourceInfo("quicktag").label).toBe("QuickTagCloud");
    expect(onlineGallerySourceInfo("quicktag").siteUrl).toBe("https://novelai.quicktagcloud.com");
    expect([...ACTIVE_TABS]).not.toContain("quicktag");
  });
  it("identifies QuickTag collections in every language", () => {
    for (const { code } of SUPPORTED_APP_LANGUAGES) {
      expect(labels[code].hint).toContain("QuickTagCloud");
    }
    expect(labels["zh-CN"].catalog).toBe("全部资料库");
    expect(labels["en-US"].catalog).toBe("All collections");
  });
  it("uses the adapter's name without the misleading Codex suffix", () => {
    const source = fs.readFileSync(new URL("./AitagGallery.tsx", import.meta.url), "utf8");
    expect(source).not.toContain('QuickTagCloud ·');
    expect(source).toContain('return onlineGallerySourceInfo(source).label;');
    expect(source).toContain('<span>{onlineGallerySourceInfo(item.source).label}</span>');
  });
});
