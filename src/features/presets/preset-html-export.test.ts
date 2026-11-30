import { describe, expect, it } from "vitest";
import { buildPresetHtml, portablePresetImage } from "./preset-html-export";
import type { AppSettings, StylePromptPreviewImage } from "../../shared/types";

const image: StylePromptPreviewImage = { id: "image", name: "example", createdAt: "", filePath: "C:\\refs\\preset\\image.png", fileUrl: "local-media://private" };
describe("offline preset HTML", () => {
  it("keeps portable subdirectories without embedding desktop paths or image URLs", () => {
    expect(portablePresetImage(image, "C:\\refs")).toEqual({ name: "example", path: "preset/image.png" });
    expect(portablePresetImage(image, "D:\\other").path).toBe("image.png");
  });
  it("exports both complete libraries and escapes script-breaking text losslessly", () => {
    const malicious = '</script><script>alert(1)</script>&"';
    const settings = {
      presetImageDir: "C:\\refs", presetGalleryDir: "C:\\works",
      stylePromptPresets: [{ id: "style", name: malicious, prompt: "style text", group: "group", rating: 5, createdAt: "", previewImages: [image] }],
      positivePromptPresets: [{ id: "prompt", name: "prompt", group: "Scenes", prompt: "positive", negativePrompt: "negative", stylePrompt: "style", createdAt: "", charCaptions: [{ prompt: "character", useCoords: true, x: 0.3, y: 0.7 }] }],
    } as AppSettings;
    const html = buildPresetHtml(settings, { style: { rows: [{ id: "row", name: "art", images: [{ ...image, filePath: "C:\\works\\style\\row\\image.png" }] }] } });
    const data = JSON.parse(html.match(/<script id="preset-data" type="application\/json">([\s\S]*?)<\/script>/)![1]);
    expect(data).toHaveLength(2);
    expect(data[0].name).toBe(malicious);
    expect(data[0].rating).toBe(3);
    expect(data[0].rows[0].images[0].path).toBe("style/row/image.png");
    expect(data[1].charCaptions[0].prompt).toBe("character");
    expect(data[1].group).toBe("Scenes");
    expect(data[1].negativePrompt).toBe("negative");
    expect(html).not.toContain(malicious);
    expect(html).not.toContain("local-media:");
    expect(html).not.toContain("C:\\");
    expect(html).not.toMatch(/<script[^>]+src=/);
    const runtime = html.match(/<script>\s*([\s\S]*?)<\/script>/)![1];
    expect(() => new Function(runtime)).not.toThrow();
  });
});
