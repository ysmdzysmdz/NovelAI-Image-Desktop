import clsx from "clsx";
import { SelectMenu, Toggle } from "../../components/ui";
import { useAppStore } from "../../app/store";
import { desktopUiText } from "../../shared/i18n";
import {
  basePreciseReferenceType,
  NAI_PRECISE_REFERENCE_TYPES,
  normalizePreciseReferenceType,
  supportsNAIOutfitReference,
  type PreciseReferenceType,
} from "../../shared/types";

export function PreciseReferenceTypeControl({ model, type, onChange, className, showHelp = false }: {
  model: string;
  type: PreciseReferenceType;
  onChange: (type: PreciseReferenceType) => void;
  className?: string;
  showHelp?: boolean;
}) {
  const language = useAppStore((state) => state.settings?.language);
  const t = (key: string) => desktopUiText(language, key);
  const outfitSupported = supportsNAIOutfitReference(model);
  const baseType = basePreciseReferenceType(type);
  const options = NAI_PRECISE_REFERENCE_TYPES
    .filter((value) => outfitSupported || value !== "costume" || value === baseType)
    .map((value) => ({
      value,
      label: t(`reference.type.${value}`),
      disabled: value === "costume" && !outfitSupported,
    }));
  const characterOnly = baseType === "character";
  const preferSameOutfit = type === "character_mainoutfit" || type === "character&style";

  return (
    <div className={clsx("field", className)}>
      <span>{t("reference.type")}</span>
      <SelectMenu
        value={baseType}
        ariaLabel={t("reference.type")}
        options={options}
        onChange={(value) => onChange(normalizePreciseReferenceType(value))}
      />
      {outfitSupported && (characterOnly || baseType === "character&style") && (
        <Toggle
          label={t("reference.preferSameOutfit")}
          checked={preferSameOutfit}
          onChange={(prefer) => onChange(characterOnly
            ? (prefer ? "character_mainoutfit" : "character")
            : (prefer ? "character&style" : "character&style_anyoutfit"))}
        />
      )}
      {!outfitSupported && baseType === "costume" && <small>{t("reference.outfitUnsupported")}</small>}
      {showHelp && !outfitSupported && baseType !== "costume" && (
        <small className="reference-control-help">{t("reference.typeHelp")}</small>
      )}
    </div>
  );
}
