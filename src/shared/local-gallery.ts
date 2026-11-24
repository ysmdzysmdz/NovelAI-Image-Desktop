export const DEFAULT_LOCAL_GALLERY_REPOSITORY = "https://github.com/ysmdzysmdz/ai-pose-gallery-ysmdz.git";
export const LOCAL_GALLERY_FOLDER = "ai-pose-gallery-zh";

export type LocalGalleryProgress = { loaded: number; total?: number };

export type LocalGalleryStatus = {
  databaseDirectory: string | null;
  progress: LocalGalleryProgress | null;
};
