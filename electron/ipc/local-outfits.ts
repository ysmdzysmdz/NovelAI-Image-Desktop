import { readFile } from "node:fs/promises";
import path from "node:path";
import { OUTFIT_COLLECTIONS, type LocalOutfit, type OutfitCollection } from "../../src/shared/local-outfit";
import { toLocalMediaUrl } from "./local-media-protocol";

const manifests: Record<OutfitCollection, string> = {
  realistic: "costume-zh.json",
  shisei: "costume-shisei-zh.json",
  charadb: "costume-anime-zh.json",
  "gia-anime": "costume-gia-anime-zh.json",
};

type OutfitRow = {
  id: string; 分类: string; 服装名称: string; 标签: string[]; 关键词: string;
  检索?: string; 缩略图: string; 原图: string; views?: { id: string; 原图: string }[];
};

export async function loadLocalOutfits(directory: string, collection: OutfitCollection): Promise<LocalOutfit[]> {
  if (!OUTFIT_COLLECTIONS.includes(collection)) throw new Error("Unknown outfit collection");
  const rows: OutfitRow[] = JSON.parse(await readFile(path.join(directory, "data", manifests[collection]), "utf8"));
  function mediaUrl(relative: string, folder: "thumbs" | "img") {
    const filename = path.posix.basename(relative);
    if (relative !== `${folder}/costumes/${collection}/${filename}` || !/^[\w-]+\.(webp|jpg|png)$/i.test(filename)) {
      throw new Error("Invalid outfit media path");
    }
    return toLocalMediaUrl(path.join(directory, relative));
  }

  return rows.map(row => ({
    id: row.id, category: row.分类, name: row.服装名称, tags: row.标签, prompt: row.关键词,
    searchText: [row.id, row.分类, row.服装名称, ...row.标签, row.关键词, row.检索].join(" ").normalize("NFKC").toLowerCase(),
    thumbnailUrl: mediaUrl(row.缩略图, "thumbs"), imageUrl: mediaUrl(row.原图, "img"),
    views: (row.views ?? []).map(view => ({ id: view.id, imageUrl: mediaUrl(view.原图, "img") })),
  }));
}
