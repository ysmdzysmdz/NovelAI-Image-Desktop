export type PoseView = {
  id: string;
  angle: string;
  search: string;
  thumbnailUrl: string;
  imageUrl: string;
  depthThumbnailUrl: string;
  depthUrl: string;
};

export type LocalPose = {
  id: string;
  system: string;
  number: string;
  category: string;
  name: string;
  views: PoseView[];
};
