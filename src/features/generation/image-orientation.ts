import { fitNAIImageSize, NAI_DIMENSION_STEP, snapNAIDimension, type NAIImageSize } from "./nai-dimensions";

export const IMAGE_ORIENTATIONS = ["landscape", "portrait", "square"] as const;
export type ImageOrientation = typeof IMAGE_ORIENTATIONS[number];

export const IMAGE_SIZE_PRESET_GROUPS: readonly {
  landscape: NAIImageSize;
  portrait: NAIImageSize;
  square: NAIImageSize | null;
}[] = [
  { landscape: { width: 768, height: 512 }, portrait: { width: 512, height: 768 }, square: { width: 640, height: 640 } },
  { landscape: { width: 1216, height: 832 }, portrait: { width: 832, height: 1216 }, square: { width: 1024, height: 1024 } },
  { landscape: { width: 1536, height: 1024 }, portrait: { width: 1024, height: 1536 }, square: { width: 1216, height: 1216 } },
  { landscape: { width: 1344, height: 768 }, portrait: { width: 768, height: 1344 }, square: null },
  { landscape: { width: 1920, height: 1088 }, portrait: { width: 1088, height: 1920 }, square: { width: 1472, height: 1472 } },
];

export const IMAGE_SIZE_PRESETS = IMAGE_SIZE_PRESET_GROUPS.flatMap((group) =>
  IMAGE_ORIENTATIONS.map((orientation) => group[orientation]),
);

export function imageOrientation({ width, height }: NAIImageSize): ImageOrientation {
  return width === height ? "square" : width > height ? "landscape" : "portrait";
}

export function imageSizeForOrientation(size: NAIImageSize, orientation: ImageOrientation): NAIImageSize {
  const current = fitNAIImageSize(size.width, size.height);
  if (imageOrientation(current) === orientation) return current;

  const presetGroup = IMAGE_SIZE_PRESET_GROUPS.find((group) =>
    IMAGE_ORIENTATIONS.some((key) => group[key]?.width === current.width && group[key]?.height === current.height),
  );
  const preset = presetGroup?.[orientation];
  if (preset) return { ...preset };

  if (current.width !== current.height && orientation !== "square") {
    return { width: current.height, height: current.width };
  }

  const area = current.width * current.height;
  if (orientation === "square") {
    const side = snapNAIDimension(Math.sqrt(area));
    return fitNAIImageSize(side, side);
  }

  const shortSide = snapNAIDimension(Math.sqrt(area * 2 / 3));
  const longSide = Math.max(shortSide + NAI_DIMENSION_STEP, snapNAIDimension(Math.sqrt(area * 3 / 2)));
  return orientation === "portrait"
    ? fitNAIImageSize(shortSide, longSide)
    : fitNAIImageSize(longSide, shortSide);
}
