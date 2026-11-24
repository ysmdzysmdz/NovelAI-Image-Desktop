import { readFile } from "node:fs/promises";
import path from "node:path";
import type { LocalPortrait } from "../../src/shared/local-portrait";
import { toLocalMediaUrl } from "./local-media-protocol";

type PortraitRow = {
  id: string; 分区: string; 发长: string; 发型名称: string; 标题: string;
  宽: number; 高: number; 检索: string; 缩略图: string; 原图: string;
};

export async function loadLocalPortraits(directory: string): Promise<LocalPortrait[]> {
  const manifest = await readFile(path.join(directory, "data", "portrait-zh.json"), "utf8");
  const rows: PortraitRow[] = JSON.parse(manifest);
  function mediaUrl(relative: string, folder: string) {
    const filename = path.posix.basename(relative);
    if (relative !== `${folder}/portrait/${filename}` || !/^[\w-]+\.webp$/i.test(filename)) {
      throw new Error("Invalid portrait media path");
    }
    return toLocalMediaUrl(path.join(directory, relative));
  }
  return rows.map(row => ({
    id: row.id, section: row.分区, length: row.发长, style: row.发型名称, title: row.标题,
    width: row.宽, height: row.高, search: [row.检索, row.标题, row.id, row.分区, row.发长, row.发型名称].join(" ").toLowerCase(),
    thumbnailUrl: mediaUrl(row.缩略图, "thumbs"), imageUrl: mediaUrl(row.原图, "img"),
  }));
}
