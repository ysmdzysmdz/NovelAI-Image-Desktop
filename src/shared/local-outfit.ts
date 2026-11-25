export const OUTFIT_COLLECTIONS = ["realistic", "shisei", "charadb", "gia-anime"] as const;
export type OutfitCollection = typeof OUTFIT_COLLECTIONS[number];
export const ANCIENT_CHINESE_OUTFIT_COLLECTION = "shisei";

export const OUTFIT_MANIFESTS: Record<OutfitCollection, string> = {
  realistic: "costume-zh.json",
  shisei: "costume-shisei-zh.json",
  charadb: "costume-anime-zh.json",
  "gia-anime": "costume-gia-anime-zh.json",
};

export type OutfitAliasSettingKey = `localOutfitAlias.${OutfitCollection}`;
export type OutfitButtonVisibilityKey = `localOutfitButtonVisible.${OutfitCollection}`;

export function outfitAliasSettingKey(collection: OutfitCollection): OutfitAliasSettingKey {
  return `localOutfitAlias.${collection}`;
}

export function outfitButtonVisibilityKey(collection: OutfitCollection): OutfitButtonVisibilityKey {
  return `localOutfitButtonVisible.${collection}`;
}

export function outfitCollectionLabel(collection: OutfitCollection, alias?: string): string {
  return (typeof alias === "string" && alias.trim()) || OUTFIT_MANIFESTS[collection];
}

export type OutfitView = { id: string; imageUrl: string };
export type LocalOutfit = {
  id: string;
  collection: OutfitCollection;
  category: string;
  name: string;
  tags: string[];
  prompt: string;
  searchText: string;
  thumbnailUrl: string;
  imageUrl: string;
  views: OutfitView[];
};
