import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { APP_VERSION } from "../shared/types";

const root = process.cwd();

function read(relativePath: string): string {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

describe("release version consistency", () => {
  it("keeps Windows user-facing versions aligned with package.json", () => {
    const packageVersion = JSON.parse(read("package.json")).version as string;
    const mcpClient = read("electron/ipc/mcp-client.ts");

    expect(APP_VERSION).toBe(packageVersion);
    expect(mcpClient).toContain(`version: "${packageVersion}"`);
  });

  it("derives the desktop display version instead of hard-coding it", () => {
    const desktopVersionSource = read("src/shared/types.ts");

    expect(desktopVersionSource).toContain(
      'import { version as packageVersion } from "../../package.json";',
    );
    expect(desktopVersionSource).toContain(
      "export const APP_VERSION = packageVersion;",
    );
  });

  it("keeps the release notes on the current version", () => {
    const packageVersion = JSON.parse(read("package.json")).version as string;
    const releaseNotes = read("docs/RELEASE_NOTES.md");

    expect(releaseNotes).toContain(`### v${packageVersion} 更新内容`);
    expect(releaseNotes).toContain(
      `NovelAI-Image-Desktop-${packageVersion}.exe`,
    );
    expect(releaseNotes.match(/^### v\d+\.\d+\.\d+ 更新内容$/gm)).toEqual([
      `### v${packageVersion} 更新内容`,
    ]);
  });
});
