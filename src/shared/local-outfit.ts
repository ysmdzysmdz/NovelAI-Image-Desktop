export const OUTFIT_COLLECTIONS = ["realistic", "shisei", "charadb", "gia-anime"] as const;
export type OutfitCollection = typeof OUTFIT_COLLECTIONS[number];

export type OutfitView = { id: string; imageUrl: string };
export type LocalOutfit = {
  id: string;
  category: string;
  name: string;
  tags: string[];
  prompt: string;
  searchText: string;
  thumbnailUrl: string;
  imageUrl: string;
  views: OutfitView[];
};
