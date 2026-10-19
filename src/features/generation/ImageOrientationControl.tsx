import clsx from "clsx";
import { useAppStore } from "../../app/store";
import { desktopUiText } from "../../shared/i18n";
import { adaptiveNAIImageSize } from "./nai-dimensions";
import { IMAGE_ORIENTATIONS, imageOrientation, imageSizeForOrientation } from "./image-orientation";

export function ImageOrientationControl({ imageToImage = false }: { imageToImage?: boolean }) {
  const width = useAppStore((state) => state.params.width);
  const height = useAppStore((state) => state.params.height);
  const sourceImage = useAppStore((state) => state.workbenchImage);
  const i2iSizeMode = useAppStore((state) => state.i2iSizeMode);
  const applyParams = useAppStore((state) => state.applyParams);
  const setI2ISizeMode = useAppStore((state) => state.setI2ISizeMode);
  const language = useAppStore((state) => state.settings?.language);
  const t = (key: string) => desktopUiText(language, key);
  const size = imageToImage && i2iSizeMode === "adaptive" && sourceImage
    ? adaptiveNAIImageSize(sourceImage.width, sourceImage.height, { width, height })
    : { width, height };
  const selected = imageOrientation(size);

  return (
    <div className="image-orientation-control" role="group" aria-label={t("size.orientation")}>
      {IMAGE_ORIENTATIONS.map((orientation) => {
        const nextSize = imageSizeForOrientation(size, orientation);
        const label = t(`size.${orientation}`);
        return (
          <button key={orientation} type="button" className={clsx(selected === orientation && "active")}
            aria-pressed={selected === orientation} aria-label={label}
            title={`${label} · ${nextSize.width}×${nextSize.height}`}
            onClick={() => {
              if (imageToImage) setI2ISizeMode("custom");
              applyParams(nextSize);
            }}>
            <span className={`image-orientation-shape ${orientation}`} aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}
