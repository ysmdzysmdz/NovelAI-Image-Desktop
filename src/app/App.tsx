import { TemporaryDisplayBox, useTemporaryDisplay, addToTemporaryDisplay } from "../components/TemporaryDisplay";
import { OutputGenerationFrame } from "../components/OutputGenerationFrame";
import { StandbyDisplay } from "./StandbyDisplay";
import { StandbySettings } from "../features/settings/StandbySettings";
import { ExternalPromptSources } from "../features/settings/ExternalPromptSources";
import { isNAIMediumModel } from "../shared/types";
import { WeightStepButton } from "../features/prompt-editor/WeightStepButton";
import { GenerationTagBlockSettings } from "../features/prompt-editor/GenerationTagBlockSettings";
import { PromptColorSettings } from "../features/settings/PromptColorSettings";
import { applyPromptColors } from "../features/prompt-editor/prompt-colors";
import { PROMPT_REQUEST_OPTION_KEYS, resolvePromptRequestOptions } from "../shared/prompt-request-options";
import { TranslationPreview } from "../components/PreviewSidebar";
import { WorkspaceResizer } from "../components/WorkspaceResizer";
import { TypographySettings } from "../features/settings/TypographySettings";
import { ImageOrientationControl } from "../features/generation/ImageOrientationControl";
import { IMAGE_SIZE_PRESETS } from "../features/generation/image-orientation";
import { PresetImageDirectorySettings } from "../features/settings/PresetImageDirectorySettings";
import { ImageToTextPromptSettings } from "../features/settings/ImageToTextPromptSettings";
import { LocalGallerySettings } from "../features/settings/LocalGallerySettings";
import { InspirationDatabaseSettings } from "../features/settings/InspirationDatabaseSettings";
import { SettingsNavigation, SettingsPageHeader, SettingsSection, settingsSectionFromQuery, type SettingsSectionId } from "../features/settings/SettingsLayout";
import { settingsLayoutText } from "../features/settings/settings-layout-text";
import { applyTypography } from "../features/settings/appearance";
import { adjacentPreviewImage, compareOutputFilenames, sortHistoryImages } from "../shared/images/image-order";
import {zoomImageAt, type ImageView} from '../shared/images/image-zoom';
import { credentialIssueMessage } from "../shared/credential-status";
import { StorageDirectoryInput } from "../components/StorageDirectoryInput";
import { wallpaperText } from "../shared/wallpaper";
import { SettingsTextInput } from "../features/settings/SettingsTextInput";
import { useCommittedText } from "../components/useCommittedText";
import { ImageSaveFeedback } from "../components/ImageSaveFeedback";
import { ImageContextMenu } from "../components/ImageContextMenu";
import { imageActionText } from "../shared/images/image-actions";
import { openPresetImagePreview } from "../shared/images/open-preset-image-preview";
import { Fragment, lazy, Suspense, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useShallow } from "zustand/react/shallow";
import clsx from "clsx";
// Keep Tools in deferred chunks. The hub itself is warmed with the other
// top-level screens; its larger children are evaluated progressively during
// idle time instead of all competing with first paint.
import { enqueueBatchGeneration } from "./batch-generation-queue";
import type { BatchGenerationOptions } from "../features/batch-generation/BatchGeneration";
const loadToolsHub = () => import("./ToolsHub");
const ToolsHub = lazy(loadToolsHub);
const loadOnlineGalleryPage = () => import("../features/online-gallery/OnlineGalleryPage");
const loadInpaintCanvas = () => import("../features/inpaint/InpaintCanvas").then((m) => ({ default: m.InpaintCanvas }));
const loadMetadataInspector = () => import("../features/metadata/MetadataInspector");
const OnlineGalleryPage = lazy(loadOnlineGalleryPage);
const InpaintCanvas = lazy(loadInpaintCanvas);
const MetadataInspector = lazy(loadMetadataInspector);
import { selectedOutputThumbnailId, selectGenerationReferences, selectWorkbenchSource, useAppStore, type I2IRunOverrides, type PromptGenerationFeature } from "./store";
import { INPAINT_BRUSH_SLIDER_MAX, INPAINT_BRUSH_SLIDER_MIN } from "../features/inpaint/inpaint-brush";
import { droppedImagePath, hasDraggedFiles } from "../shared/images/drag-drop";
import { compactRemoteErrorText } from "../shared/utils/error-message";
import { BackupRestoreSettings } from "../features/settings/DataBackupSettings";
import { CONFIGURATION_PREFERENCES_RESTORED_EVENT, AITAG_CACHE_RETENTION_STORAGE_KEY } from "../shared/backup-configuration";
import { groupPromptTagsByLine, formatMultiplier, setTagWeightInPrompt } from "../features/prompt-editor/prompt-weight";
import {
  normalizePrompt,
  DEFAULT_NORMALIZE_OPTIONS,
  NORMALIZE_LABELS,
  type NormalizeOptions,
} from "../features/prompt-editor/prompt-normalize";
import { Button, IconText, AppPortal, Toggle, NumberInput, CommittedNumberInput, SliderInput, SecretInput, SelectMenuCompat } from "../components/ui";
import { AppErrorBoundary } from "../components/AppErrorBoundary";
import { Icon, type IconName } from "../components/icons";
import { AppTitleBar } from "./AppChrome";
import AppTabBar from "./AppTabBar";
import { isActiveTab, isGenerationTab, isWorkbenchTab } from "./navigation";
import { PositivePromptPresetControl } from "../features/presets/PositivePromptPresets";
import { PreciseReferenceTypeControl } from "../features/presets/PreciseReferenceTypeControl";
import { rollCurrentArtistString, artistRollNotice, useRandomArtistSession } from "../features/artists/random-artist-session";
import ReferencePresetManager, {
  ReferencePresetQuickSaveDialog,
  referencePresetTextFor,
  type QuickPresetSource,
} from "../features/presets/ReferencePresetManager";
import { desktopUiFormat, desktopUiText, getGeneratePanelText, getLocalizedTabItems, getSettingsSectionText, getSettingsShellText, getTokenGuideText, localizedDesktopOptionLabel, SUPPORTED_APP_LANGUAGES } from "../shared/i18n";
import { PromptTextarea } from "../features/prompt-editor/PromptTextarea";
import { INSPIRATION_SOURCES, promptDataSources } from "../shared/inspiration";
import {
  APP_NAME,
  DIRECTOR_TOOLS,
  EMOTION_OPTIONS,
  MAX_NAI_DIRECTOR_INPUT_PIXELS,
  MAX_NAI_PRECISE_REFERENCE_STRENGTH,
  MAX_NAI_SEED,
  MAX_NAI_UPSCALE_INPUT_PIXELS,
  MAX_NAI_UPSCALE_OUTPUT_DIMENSION,
  NAI_INPAINT_MODELS,
  NAI_MODELS,
  NAI_SAMPLERS,
  NAI_UC_PRESETS,
  DEFAULT_MODEL_FOR_MODE,
  supportsNAIModelMode,
  isNAIV4PlusModel,
  isNAIV5Model,
  maxNAICharacterPrompts,
  supportsNAICharacterPrompts,
  supportsNAINoiseScheduleControl,
  supportsNAIPreciseReference,
  supportsNAIVibeTransfer,
  supportsNAIVariety,
  type AnlasQuoteFeature,
  type AnlasQuoteResult,
  type ModelMode,
  type AppSettings,
  type GenerateParams,
  type StylePromptPreset,
  type ReferencePresetKind,
  type TokenStatus,
} from "../shared/types";
import {
  adaptiveNAIImageSize,
  maxNAIDimensionFor,
  NAI_MIN_DIMENSION,
  NAI_DIMENSION_STEP,
  NAI_MAX_PIXEL_AREA,
  resolveNAIEnhanceOutputSize,
  snapNAIDimensionWithinArea,
} from "../features/generation/nai-dimensions";

const novelAiImageUrl = "https://novelai.net/image";
const appIconUrl = "./icon.png";
const projectGithubUrl = "https://github.com/2786886095/novelai-image-desktop";
const forkGithubUrl = "https://github.com/ysmdzysmdz/novelai-image-desktop";

function fitSizeWithinPixels(width: number, height: number, maxPixels: number) {
  const pixels = width * height;
  if (!width || !height || pixels <= maxPixels) return { width, height, resized: false };
  const ratio = Math.sqrt(maxPixels / pixels);
  return {
    width: Math.max(1, Math.floor(width * ratio)),
    height: Math.max(1, Math.floor(height * ratio)),
    resized: true,
  };
}

// CodeMirror prompt editors share the existing bilingual tag menu.
// ── Shared UI primitives ──────────────────────────────────────────────────────
// ── Splash ────────────────────────────────────────────────────────────────────
function SplashPage() {
  // Show a custom entrance image when public/splash.png exists; otherwise fall
  // back to the built-in animated orbs. The <img> hides itself on load error.
  const [hasCustom, setHasCustom] = useState(true);
  const language = useAppStore((state) => state.settings?.language);
  const bootError = useAppStore((state) => state.bootError);
  const load = useAppStore((state) => state.load);
  return (
    <div className="splash-page splash-animate">
      {hasCustom && (
        <img
          className="splash-custom"
          src="./splash.png"
          alt=""
          onError={() => setHasCustom(false)}
        />
      )}
      {!hasCustom && (
        <div className="splash-art">
          <div className="splash-orb splash-orb-a" />
          <div className="splash-orb splash-orb-b" />
          <div className="splash-logo-mark">
            <div className="logo-gem" />
            <div className="logo-ring" />
          </div>
        </div>
      )}
      <div className="splash-title">
        {bootError && (
          <>
            <p className="splash-sub" style={{ color: "var(--danger)" }}>
              {bootError}
            </p>
            <Button variant="primary" onClick={() => void load()}>
              {desktopUiText(language, "splash.retry")}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

// ── Title bar ─────────────────────────────────────────────────────────────────

// ── Inline generation parameters ─────────────────────────────────────────────
function GenerationParameters() {
  const params = useAppStore((state) => state.params);
  const setParam = useAppStore((state) => state.setParam);
  const settings = useAppStore((state) => state.settings);
  const t = useCallback((key: string) => desktopUiText(settings?.language, key), [settings?.language]);

  return (
    <div className="generation-parameters">
        <div className="generation-parameters-grid">
          <NumberInput disabled={isNAIMediumModel(params.model)} label={t("advanced.steps")} value={params.steps} min={isNAIMediumModel(params.model) ? 14 : 1} max={isNAIMediumModel(params.model) ? 14 : 50} onChange={(v) => setParam("steps", v)} />
          <NumberInput label={t("advanced.cfgScale")} value={params.cfgScale} min={1} max={10} step={0.1} onChange={(v) => setParam("cfgScale", Math.min(10, Math.max(1, v)))} />
          {!isNAIMediumModel(params.model) && <NumberInput label={t("advanced.cfgRescale")} value={params.cfgRescale} min={0} max={1} step={0.01} onChange={(v) => setParam("cfgRescale", v)} />}
          <label className="field">
            <span>{t("advanced.sampler")}</span>
            <SelectMenuCompat disabled={isNAIMediumModel(params.model)} value={params.sampler} onChange={(e) => setParam("sampler", e.target.value as GenerateParams["sampler"])}>
              {NAI_SAMPLERS.map((s) => (
                <option value={s.value} key={s.value}>{localizedDesktopOptionLabel(settings?.language, s.value, s.label)}</option>
              ))}
            </SelectMenuCompat>
          </label>
          <label className="field">
            <span>{t("quality.label")}</span>
            <SelectMenuCompat
              value={!isNAIV5Model(params.model) && params.qualityPreset === "light" ? "standard" : params.qualityPreset}
              onChange={(e) => setParam("qualityPreset", e.target.value as GenerateParams["qualityPreset"])}
            >
              <option value="standard">{t("quality.standardShort")}</option>
              <option value="light" disabled={!isNAIV5Model(params.model)}>{t("quality.lightShort")}</option>
              <option value="none">{t("quality.noneShort")}</option>
            </SelectMenuCompat>
          </label>
          <label className="field">
            <span>{t("advanced.ucPreset")}</span>
            <SelectMenuCompat disabled={isNAIMediumModel(params.model)} value={params.ucPreset} onChange={(e) => setParam("ucPreset", Number(e.target.value) as GenerateParams["ucPreset"])}>
              {NAI_UC_PRESETS.map((p) => (
                <option value={p.value} key={p.value}>{localizedDesktopOptionLabel(settings?.language, p.value, p.label)}</option>
              ))}
            </SelectMenuCompat>
          </label>
        </div>
        {supportsNAINoiseScheduleControl(params.model) && (
          <label className="field">
            <span>{t("advanced.noiseSchedule")}</span>
            <SelectMenuCompat value={params.noiseSchedule} onChange={(e) => setParam("noiseSchedule", e.target.value)}>
              <option value="native">{localizedDesktopOptionLabel(settings?.language, "native", "Native")}</option>
              <option value="karras">{localizedDesktopOptionLabel(settings?.language, "karras", "Karras")}</option>
              <option value="exponential">{localizedDesktopOptionLabel(settings?.language, "exponential", "Exponential")}</option>
            </SelectMenuCompat>
          </label>
        )}
        {isNAIV5Model(params.model) && (
          <Toggle checked={params.transparentBackground} onChange={(v) => setParam("transparentBackground", v)} label={t("quality.transparent")} description={t("quality.transparentDesc")} />
        )}
          {/* SMEA / SMEA Dyn only exist on V3-era models; V4/V4.5/V5 ignore them, so
              we hide the toggles there instead of showing a control with no effect. */}
          {!isNAIV4PlusModel(params.model) && (
            <>
              <Toggle checked={params.smea} onChange={(v) => setParam("smea", v)} label={t("advanced.smea")} description={t("advanced.smeaDesc")} />
              <Toggle checked={params.smeaDyn} onChange={(v) => setParam("smeaDyn", v)} label={t("advanced.smeaDyn")} description={t("advanced.smeaDynDesc")} />
            </>
          )}
    </div>
  );
}

// ── Reference image dialogs ──────────────────────────────────────────────────
// The three official precise-reference sizes. Given a source image, recommend the
// one whose aspect ratio is closest (which the main process will scale+pad to),
// and estimate how much black bar that leaves — so the user can pre-resize to
// the recommended size to avoid padding entirely.
const PRECISE_REF_SIZES = [
  { width: 1024, height: 1536 },
  { width: 1472, height: 1472 },
  { width: 1536, height: 1024 },
];
function recommendPreciseSize(w?: number, h?: number) {
  if (!w || !h) return null;
  const aspect = w / h;
  const target = PRECISE_REF_SIZES.reduce(
    (best, c) =>
      Math.abs(c.width / c.height - aspect) < Math.abs(best.width / best.height - aspect) ? c : best,
    PRECISE_REF_SIZES[0],
  );
  const exact = w === target.width && h === target.height;
  const scale = Math.min(target.width / w, target.height / h);
  const padPercent = Math.round((1 - (Math.round(w * scale) * Math.round(h * scale)) / (target.width * target.height)) * 100);
  return { target, exact, padPercent };
}

function useEscapeToClose(surfaceRef: React.RefObject<HTMLDivElement | null>, onClose: () => void) {
  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing || event.repeat) return;
      const surface = surfaceRef.current;
      if (!surface?.getClientRects().length || surface.closest('[aria-hidden="true"]')) return;

      const topModal = Array.from(document.querySelectorAll('.modal-backdrop, [aria-modal="true"]'))
        .filter((modal) => modal.getClientRects().length && !modal.closest('[aria-hidden="true"]'))
        .at(-1);
      if (topModal ? !surface.contains(topModal) : !surface.matches(":popover-open")) return;

      event.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [surfaceRef, onClose]);
}

function ReferenceImagePreview({ image, label, onEnabledChange }: {
  image: { previewUrl: string; enabled?: boolean };
  label: string;
  onEnabledChange: (enabled: boolean) => void;
}) {
  const enabled = image.enabled !== false;
  const language = useAppStore((state) => state.settings?.language);
  const imageName = desktopUiText(language, "reference.thumbAlt");
  const previewLabel = desktopUiText(language, "normalize.preview");
  return (
    <div className="reference-image-preview">
      <button
        type="button"
        className="reference-image-preview-button"
        aria-label={`${previewLabel} ${imageName}`}
        title={previewLabel}
        onClick={() => void openPresetImagePreview([{ fileUrl: image.previewUrl, name: imageName }], 0)}
      >
        <img src={image.previewUrl} className="vibe-thumb" alt="" />
      </button>
      <button
        type="button"
        className="reference-image-switch"
        role="switch"
        aria-checked={enabled}
        aria-label={label}
        onClick={() => onEnabledChange(!enabled)}
      >
        <span className="reference-image-switch-track" aria-hidden="true" />
        {enabled ? "enable" : "disable"}
      </button>
    </div>
  );
}

function ReferenceImageModal({ kind, onClose }: { kind: ReferencePresetKind; onClose: () => void }) {
  const backdropRef = useRef<HTMLDivElement>(null);
  useEscapeToClose(backdropRef, onClose);
  const language = useAppStore((state) => state.settings?.language);
  const vibeImages = useAppStore((state) => state.vibeImages);
  const addVibeImage = useAppStore((state) => state.addVibeImage);
  const removeVibeImage = useAppStore((state) => state.removeVibeImage);
  const updateVibeImage = useAppStore((state) => state.updateVibeImage);
  const clearVibeImages = useAppStore((state) => state.clearVibeImages);
  const preciseReferences = useAppStore((state) => state.preciseReferences);
  const addPreciseReference = useAppStore((state) => state.addPreciseReference);
  const removePreciseReference = useAppStore((state) => state.removePreciseReference);
  const updatePreciseReference = useAppStore((state) => state.updatePreciseReference);
  const clearPreciseReferences = useAppStore((state) => state.clearPreciseReferences);
  const setToast = useAppStore((state) => state.setToast);
  const setParam = useAppStore((state) => state.setParam);
  const model = useAppStore((state) => state.params.model);
  const precise = kind === "precise";
  const supported = precise ? supportsNAIPreciseReference(model) : supportsNAIVibeTransfer(model);
  const isEmpty = precise ? preciseReferences.length === 0 : vibeImages.length === 0;
  const { prompt } = getGeneratePanelText(language);
  const kindLabel = precise ? prompt.preciseReference : prompt.vibeTransfer;
  const v5 = isNAIV5Model(model);
  const strengthMax = v5 ? MAX_NAI_PRECISE_REFERENCE_STRENGTH : 1;
  const presetText = referencePresetTextFor(language);
  const titleId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [showPresetLibrary, setShowPresetLibrary] = useState(false);
  const [quickSaveSource, setQuickSaveSource] = useState<QuickPresetSource | null>(null);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("uiPresetPicker") === "1") {
      setShowPresetLibrary(true);
    }
  }, []);

  const switchToV45 = () => {
    setParam(
      "model",
      model.includes("curated")
        ? "nai-diffusion-4-5-curated"
        : "nai-diffusion-4-5-full",
    );
  };

  function handleVibeFile(file: File) {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      const base64 = dataUrl.split(",")[1] ?? "";
      addVibeImage({ id: crypto.randomUUID(), previewUrl: dataUrl, base64, infoExtracted: 1, strength: 1 });
    };
    reader.readAsDataURL(file);
  }

  function handlePreciseFile(file: File) {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      // The main process prepares the image for the selected model.
      const probe = new Image();
      probe.onload = () => {
        const base64 = dataUrl.split(",")[1] ?? "";
        addPreciseReference({
          id: crypto.randomUUID(),
          previewUrl: dataUrl,
          base64,
          // Default to character-only: "character&style" copies the reference's
          // rendering style (a prime cause of unwanted texture/halftone bleed when
          // the art style is meant to come from the prompt's artist tags instead).
          type: "character",
          strength: 1,
          fidelity: 1,
          informationExtracted: 1,
          srcWidth: probe.naturalWidth,
          srcHeight: probe.naturalHeight,
        });
      };
      probe.onerror = () => setToast(t("reference.preciseReadFailed"));
      probe.src = dataUrl;
    };
    reader.onerror = () => setToast(t("reference.preciseLoadFailed"));
    reader.readAsDataURL(file);
  }

  return (
    <AppPortal>
      <div className="modal-backdrop" ref={backdropRef}>
      <div className="modal vibe-modal" role="dialog" aria-modal="true" aria-labelledby={titleId} data-image-input-area>
        <header>
          <h2 id={titleId}>{t(precise ? "reference.preciseTitle" : "reference.vibeTitle")}</h2>
          <div className="vibe-header-actions">
            <Button className="vibe-open-presets" disabled={!supported} onClick={() => setShowPresetLibrary(true)}>{presetText.open}</Button>
            <button aria-label={t("common.close")} onClick={onClose}><Icon name="close" /></button>
          </div>
        </header>
        <div className="vibe-body">
          {!supported && (
            <>
              <p className="vibe-hint">{t(precise ? "reference.preciseUnsupported" : "reference.vibeUnsupportedV5")}</p>
              <Button onClick={switchToV45}>{t("reference.switchV45")}</Button>
            </>
          )}
          {precise && supported && <p className="vibe-hint">{t(v5 ? "reference.preciseHintV5" : "reference.preciseHint")}</p>}
          {isEmpty && <p className="vibe-empty">{t(precise ? "reference.emptyPrecise" : "reference.emptyVibe")}</p>}
          {!precise && vibeImages.map((img, index) => (
            <div className="vibe-row" key={img.id}>
              <ReferenceImagePreview
                image={img}
                label={f("reference.useInGeneration", { kind: kindLabel, index: index + 1 })}
                onEnabledChange={(enabled) => updateVibeImage(img.id, { enabled })}
              />
              <div className="vibe-row-sliders">
                {img.note && <p className="reference-preset-note">{img.note}</p>}
                <div className="reference-control">
                  <SliderInput
                    label={t("reference.infoExtracted")}
                    value={img.infoExtracted}
                    min={0}
                    max={1}
                    step={0.01}
                    onChange={(v) => updateVibeImage(img.id, { infoExtracted: v })}
                  />
                  <p>{t("reference.infoExtractedHelp")}</p>
                </div>
                <div className="reference-control">
                  <SliderInput
                    label={t("reference.strength")}
                    value={img.strength}
                    min={0}
                    max={1}
                    step={0.01}
                    onChange={(v) => updateVibeImage(img.id, { strength: v })}
                  />
                  <p>{t("reference.vibeStrengthHelp")}</p>
                </div>
              </div>
              <button className="vibe-save-preset" title={presetText.quickSave} onClick={() => setQuickSaveSource({ kind: "vibe", previewUrl: img.previewUrl, base64: img.base64, infoExtracted: img.infoExtracted, strength: img.strength })}>
                <Icon name="star" />
              </button>
              <button className="vibe-remove" title={t("reference.remove")} onClick={() => removeVibeImage(img.id)}>
                <Icon name="close" />
              </button>
            </div>
          ))}

          {precise && preciseReferences.map((ref, index) => (
            <div className="vibe-row" key={ref.id}>
              <ReferenceImagePreview
                image={ref}
                label={f("reference.useInGeneration", { kind: kindLabel, index: index + 1 })}
                onEnabledChange={(enabled) => updatePreciseReference(ref.id, { enabled })}
              />
              <div className="vibe-row-sliders">
                {ref.note && <p className="reference-preset-note">{ref.note}</p>}
                <PreciseReferenceTypeControl model={model} type={ref.type} showHelp
                  onChange={(type) => updatePreciseReference(ref.id, { type })} />
                <div className="reference-control">
                  <SliderInput
                    label={t("reference.preciseStrength")}
                    value={Math.min(ref.strength, strengthMax)}
                    min={0}
                    max={strengthMax}
                    step={v5 ? 0.05 : 0.01}
                    onChange={(v) => updatePreciseReference(ref.id, { strength: v })}
                  />
                  <p>{t("reference.preciseStrengthHelp")}</p>
                </div>
                {!v5 && (
                  <div className="reference-control">
                    <SliderInput
                      label={t("reference.fidelity")}
                      value={ref.fidelity}
                      min={0}
                      max={1}
                      step={0.01}
                      onChange={(v) => updatePreciseReference(ref.id, { fidelity: v })}
                    />
                    <p>{t("reference.fidelityHelp")}</p>
                  </div>
                )}
                {!v5 && (() => {
                  const rec = recommendPreciseSize(ref.srcWidth, ref.srcHeight);
                  if (!rec) return null;
                  return (
                    <p className={clsx("precise-size-hint", rec.exact && "ok")}>
                      {f("reference.recommendedSize", {
                        source: `${ref.srcWidth}×${ref.srcHeight}`,
                        target: `${rec.target.width}×${rec.target.height}`,
                      })}
                      {rec.exact
                        ? t("reference.sizeExact")
                        : f("reference.sizePadded", { pad: rec.padPercent })}
                    </p>
                  );
                })()}
              </div>
              <button className="vibe-save-preset" title={presetText.quickSave} onClick={() => setQuickSaveSource({ kind: "precise", previewUrl: ref.previewUrl, base64: ref.base64, preciseType: ref.type, strength: ref.strength, fidelity: ref.fidelity, informationExtracted: ref.informationExtracted ?? 1, width: ref.srcWidth, height: ref.srcHeight })}>
                <Icon name="star" />
              </button>
              <button className="vibe-remove" title={t("reference.remove")} onClick={() => removePreciseReference(ref.id)}>
                <Icon name="close" />
              </button>
            </div>
          ))}

          <Button className="vibe-add-btn" disabled={!supported} onClick={() => fileInput.current?.click()}>
            <IconText icon="+">{t(precise ? "reference.addPrecise" : "reference.addVibe")}</IconText>
          </Button>
          <input
            ref={fileInput}
            type="file"
            hidden
            accept="image/png,image/jpeg,image/webp"
            disabled={!supported}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) {
                if (precise) handlePreciseFile(file);
                else handleVibeFile(file);
              }
              event.target.value = "";
            }}
          />
        </div>
        <footer>
          <Button disabled={isEmpty} onClick={precise ? clearPreciseReferences : clearVibeImages}>
            <IconText icon="⌧">{t("reference.clearImages")}</IconText>
          </Button>
          <Button variant="primary" onClick={onClose}>
            <IconText icon="✓">{t("reference.done")}</IconText>
          </Button>
        </footer>
      </div>
      </div>
      {showPresetLibrary && (
        <ReferencePresetManager
          modal
          allowedKinds={[kind]}
          onBack={() => setShowPresetLibrary(false)}
          onApplied={() => setShowPresetLibrary(false)}
        />
      )}
      {quickSaveSource && (
        <ReferencePresetQuickSaveDialog
          source={quickSaveSource}
          onClose={() => setQuickSaveSource(null)}
        />
      )}
    </AppPortal>
  );
}

// Character editor shared by every generation prompt panel.
function PromptTools({ promptValue, setPromptValue, positiveValue, negativeValue, onApplyPreset, showPreset = true }: {
  promptValue: string;
  setPromptValue: (value: string) => void;
  positiveValue: string;
  negativeValue: string;
  onApplyPreset: (positive: string, negative: string) => void;
  showPreset?: boolean;
}) {
  const language = useAppStore((state) => state.settings?.language);
  const setToast = useAppStore((state) => state.setToast);
  const generateText = getGeneratePanelText(language);
  const t = (key: string) => desktopUiText(language, key);
  const [showWeights, setShowWeights] = useState(false);
  useEffect(() => {
    if (!showWeights) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setShowWeights(false); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [showWeights]);
  const [showNormalize, setShowNormalize] = useState(false);
  const weightLines = useMemo(() => groupPromptTagsByLine(promptValue), [promptValue]);
  const weightTagCount = weightLines.reduce((count, line) => count + line.tags.length, 0);
  function bumpWeight(line: (typeof weightLines)[number], index: number, delta: number) {
    const tag = line.tags[index];
    if (!tag) return;
    const updated = setTagWeightInPrompt(line.text, index, tag.weight + delta * 0.05);
    setPromptValue(promptValue.slice(0, line.from) + updated + promptValue.slice(line.from + line.text.length));
  }

  return <>
    <div className={clsx("prompt-actions-row", !showPreset && "without-preset")}>
      {showPreset && <PositivePromptPresetControl value={positiveValue} negativeValue={negativeValue} onApply={onApplyPreset} />}
        <button type="button" className="prompt-tool-btn weight-tool-btn" onClick={() => setShowWeights(true)} aria-haspopup="dialog" disabled={weightTagCount === 0}>
          <Icon name="sliders" />
          <span>{generateText.prompt.weightAdjust}{weightTagCount ? ` (${weightTagCount})` : ""}</span>
        </button>
        <button type="button" className="prompt-tool-btn" onClick={() => setShowNormalize(true)}>
          <Icon name="sparkles" /> {generateText.prompt.normalize}
        </button>
    </div>
      {showWeights && (
        <AppPortal>
          <div className="modal-backdrop" onMouseDown={() => setShowWeights(false)}>
            <div className="modal prompt-weight-modal" role="dialog" aria-modal="true" aria-label={generateText.prompt.weightAdjust} onMouseDown={(event) => event.stopPropagation()}>
              <header><h2>{generateText.prompt.weightAdjust}</h2><button autoFocus aria-label={t("common.close")} onClick={() => setShowWeights(false)}><Icon name="close" /></button></header>
        <div className="weight-editor">
          <div className="weight-editor-hint">{generateText.prompt.weightHint}</div>
          <div className="weight-line-list">
            {weightLines.map(line => (
              <section key={line.lineNumber} className={`weight-line-card cm-prompt-line-tone-${(line.lineNumber - 1) % 4}`}>
                <div className="weight-tag-list">
            {line.tags.map((wt, i) => (
              <div key={`${wt.core}-${i}`} className={clsx("weight-tag", wt.weight > 1 && "up", wt.weight < 1 && "down")}>
                <WeightStepButton direction="decrease" title={generateText.prompt.decreaseWeight} onStep={() => bumpWeight(line, i, -1)} />
                <WeightStepButton direction="increase" title={generateText.prompt.increaseWeight} onStep={() => bumpWeight(line, i, 1)} />
                <span className="weight-tag-core" title={wt.raw}>
                  <span className="weight-tag-text">{wt.core || generateText.prompt.emptyTag}</span>
                  <em>{formatMultiplier(wt.weight)}</em>
                </span>
              </div>
            ))}
                </div>
              </section>
            ))}
          </div>
        </div>
            </div>
          </div>
        </AppPortal>
      )}
      {showNormalize && (
        <PromptNormalizeModal
          value={promptValue}
          onApply={(next) => {
            setPromptValue(next);
            setShowNormalize(false);
            setToast(t("prompt.normalizedToast"));
          }}
          onClose={() => setShowNormalize(false)}
        />
      )}  </>;
}

function CharCaptionsPanel() {
  const language = useAppStore((state) => state.settings?.language);
  const charCaptions = useAppStore((state) => state.charCaptions);
  const params = useAppStore((state) => state.params);
  const addCharCaption = useAppStore((state) => state.addCharCaption);
  const removeCharCaption = useAppStore((state) => state.removeCharCaption);
  const moveCharCaption = useAppStore((state) => state.moveCharCaption);
  const updateCharCaption = useAppStore((state) => state.updateCharCaption);
  const supportsCharacters = supportsNAICharacterPrompts(params.model);
  const maxCharacters = maxNAICharacterPrompts(params.model);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);
  const [characterTab, setCharacterTab] = useState(() => charCaptions[0]?.id ?? "");
  useEffect(() => {
    if (supportsCharacters && useAppStore.getState().charCaptions.length === 0) addCharCaption();
  }, [supportsCharacters, addCharCaption]);
  const activeCharacterTab = characterTab === "position" || charCaptions.some((cc) => cc.id === characterTab)
    ? characterTab : (charCaptions[0]?.id ?? "position");
  function addCharacterTab() {
    addCharCaption();
    const captions = useAppStore.getState().charCaptions;
    const added = captions[captions.length - 1];
    if (added) setCharacterTab(added.id);
  }
  const customPositions = charCaptions.some((caption) => caption.useCoords);
  const setPositionMode = useCallback((custom: boolean) => {
    for (const caption of charCaptions) {
      updateCharCaption(caption.id, { useCoords: custom });
    }
  }, [charCaptions, updateCharCaption]);

  return (
    <section className="char-body char-panel" aria-label={t("character.title")}>
          <div className="character-tabs" role="group" aria-label={t("character.tabs")}>
            <button type="button" className={clsx(activeCharacterTab === "position" && "active")} onClick={() => setCharacterTab("position")}>{t("character.positionMode")}</button>
            {charCaptions.map((cc, index) => <button type="button" key={cc.id}
              className={clsx(activeCharacterTab === cc.id && "active")}
              onClick={() => setCharacterTab(cc.id)}>{f("character.label", { index: index + 1 })}</button>)}
            <button type="button" className="character-add-tab" aria-label={t("character.add")} onClick={addCharacterTab} disabled={!supportsCharacters || charCaptions.length >= maxCharacters}>+</button>
          </div>
          {!supportsCharacters && (
            <div className="status-box bad">
              {t("character.unsupported")}
            </div>
          )}
          {activeCharacterTab === "position" && supportsCharacters && charCaptions.length > 0 && (
            <section className="char-position-section" aria-label={t("character.positionMode")}>
              <div className="char-position-toolbar">
                <div>
                  <strong>{t("character.positionMode")}</strong>
                  <small>{t("character.positionHint")}</small>
                </div>
                <div className="char-position-mode" role="group" aria-label={t("character.positionMode")}>
                  <button
                    type="button"
                    className={clsx(!customPositions && "active")}
                    aria-pressed={!customPositions}
                    onClick={() => setPositionMode(false)}
                  >
                    {t("character.aiChoice")}
                  </button>
                  <button
                    type="button"
                    className={clsx(customPositions && "active")}
                    aria-pressed={customPositions}
                    onClick={() => setPositionMode(true)}
                  >
                    {t("character.customPosition")}
                  </button>
                </div>
              </div>
              {customPositions && (
                <div className="char-position-stage-wrap">
                  <div
                    className="char-position-stage"
                    style={{
                      aspectRatio: `${Math.max(1, params.width)} / ${Math.max(1, params.height)}`,
                      width: `min(100%, ${Math.min(560, 390 * (Math.max(1, params.width) / Math.max(1, params.height)))}px)`,
                    }}
                    aria-label={t("character.positionCanvas")}
                  >
                    <div className="char-position-grid" aria-hidden="true" />
                    {charCaptions.map((caption, index) => (
                      <button
                        key={caption.id}
                        type="button"
                        className="char-position-marker"
                        style={{
                          left: `${(caption.useCoords ? caption.x : 0.5) * 100}%`,
                          top: `${(caption.useCoords ? caption.y : 0.5) * 100}%`,
                        }}
                        aria-label={f("character.markerLabel", { index: index + 1 })}
                        title={`${f("character.label", { index: index + 1 })} · X ${caption.x.toFixed(2)} · Y ${caption.y.toFixed(2)}`}
                        onPointerDown={(event) => {
                          event.currentTarget.setPointerCapture(event.pointerId);
                          const stage = event.currentTarget.parentElement;
                          if (!stage) return;
                          const rect = stage.getBoundingClientRect();
                          updateCharCaption(caption.id, {
                            useCoords: true,
                            x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
                            y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)),
                          });
                        }}
                        onPointerMove={(event) => {
                          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
                          const stage = event.currentTarget.parentElement;
                          if (!stage) return;
                          const rect = stage.getBoundingClientRect();
                          updateCharCaption(caption.id, {
                            useCoords: true,
                            x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
                            y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)),
                          });
                        }}
                        onKeyDown={(event) => {
                          const step = event.shiftKey ? 0.05 : 0.01;
                          const patch: { x?: number; y?: number } = {};
                          if (event.key === "ArrowLeft") patch.x = Math.max(0, caption.x - step);
                          if (event.key === "ArrowRight") patch.x = Math.min(1, caption.x + step);
                          if (event.key === "ArrowUp") patch.y = Math.max(0, caption.y - step);
                          if (event.key === "ArrowDown") patch.y = Math.min(1, caption.y + step);
                          if (patch.x == null && patch.y == null) return;
                          event.preventDefault();
                          updateCharCaption(caption.id, { ...patch, useCoords: true });
                        }}
                      >
                        {index + 1}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}
          {charCaptions.map((cc, idx) => {
            if (activeCharacterTab !== cc.id) return null;
            const contentId = `character-content-${cc.id}`;
            return (
            <Fragment key={cc.id}>
              <div className="char-row-head">
                <div className="char-row-title">
                  <strong>{f("character.label", { index: idx + 1 })}</strong>
                  <span className="char-row-position-summary">
                    {cc.useCoords
                      ? `${t("character.customPosition")} · X ${cc.x.toFixed(2)} · Y ${cc.y.toFixed(2)}`
                      : `(${t("character.aiChoice")})`}
                  </span>
                </div>
                <div className="char-row-reorder">
                  <PositivePromptPresetControl value={cc.prompt} negativeValue={cc.negativePrompt ?? ""}
                    onApply={(prompt, negativePrompt) => updateCharCaption(cc.id, { prompt, negativePrompt })} />
                  <Button disabled={idx === 0} onClick={() => moveCharCaption(cc.id, -1)}>{t("character.moveUp")}</Button>
                  <Button disabled={idx === charCaptions.length - 1} onClick={() => moveCharCaption(cc.id, 1)}>{t("character.moveDown")}</Button>
                </div>
                <div className="char-row-actions">
                  <Button variant="ghost" disabled={charCaptions.length === 1} onClick={() => removeCharCaption(cc.id)}>
                    <IconText icon="✕">{t("character.delete")}</IconText>
                  </Button>
                </div>
              </div>
              <div className="char-row-content" id={contentId}>
                <PromptTextarea
                  value={cc.prompt}
                  capsuleTarget={`${useAppStore.getState().activeCanvasSurface}:character:${cc.id}:positive`}
                  model={params.model}
                  placeholder={t("character.placeholder")}
                  className="char-prompt expandable-prompt"
                  onChange={(prompt) => updateCharCaption(cc.id, { prompt })}
                />
                <PromptTools showPreset={false}
                  promptValue={cc.prompt}
                  setPromptValue={(value) => updateCharCaption(cc.id, { prompt: value })}
                  positiveValue={cc.prompt}
                  negativeValue={cc.negativePrompt ?? ""}
                  onApplyPreset={(prompt, negativePrompt) => updateCharCaption(cc.id, { prompt, negativePrompt })}
                />
                {!isNAIMediumModel(params.model) && <><label className="field basic-prompt-field">
                  <span>{t("character.negative")}</span>
                  <PromptTextarea
                    value={cc.negativePrompt ?? ""}
                    capsuleTarget={`${useAppStore.getState().activeCanvasSurface}:character:${cc.id}:negative`}
                    model={params.model}
                    placeholder={t("character.negativePlaceholder")}
                    className="char-prompt expandable-prompt"
                    onChange={(negativePrompt) => updateCharCaption(cc.id, { negativePrompt })}
                  />
                </label>
                <PromptTools showPreset={false}
                  promptValue={cc.negativePrompt ?? ""}
                  setPromptValue={(value) => updateCharCaption(cc.id, { negativePrompt: value })}
                  positiveValue={cc.prompt}
                  negativeValue={cc.negativePrompt ?? ""}
                  onApplyPreset={(prompt, negativePrompt) => updateCharCaption(cc.id, { prompt, negativePrompt })}
                />
                </>}
                {cc.useCoords && (
                  <div className="char-coords" aria-label={t("character.exactPosition")}>
                    <NumberInput
                      label={t("character.x")}
                      value={cc.x}
                      min={0}
                      max={1}
                      step={0.01}
                      onChange={(v) => updateCharCaption(cc.id, { x: v })}
                    />
                    <NumberInput
                      label={t("character.y")}
                      value={cc.y}
                      min={0}
                      max={1}
                      step={0.01}
                      onChange={(v) => updateCharCaption(cc.id, { y: v })}
                    />
                  </div>
                )}
              </div>
            </Fragment>
            );
          })}
    </section>
  );
}

function SeedModeControl() {
  const seedMode = useAppStore((state) => state.params.seedMode);
  const seed = useAppStore((state) => state.params.seed);
  const setParam = useAppStore((state) => state.setParam);
  const language = useAppStore((state) => state.settings?.language);
  const { prompt: text } = getGeneratePanelText(language);

  return (
    <div className="seed-mode-switch">
      <button type="button" className={clsx(seedMode === "random" && "active")}
        aria-pressed={seedMode === "random"} onClick={() => setParam("seedMode", "random")}>
        <Icon name="dice" /> {text.randomSeed}
      </button>
      <div className={clsx("fixed-seed-control", seedMode === "fixed" && "active")}>
        <button type="button" className="fixed-seed-select" aria-pressed={seedMode === "fixed"}
          onClick={() => setParam("seedMode", "fixed")}>
          <Icon name="pin" /> {text.fixedSeed}
        </button>
        <div className="fixed-seed-input-row">
          <input type="number" aria-label={text.fixedSeedValue} value={seed}
            min={0} max={MAX_NAI_SEED} step={1}
            onChange={(event) => setParam("seed", Math.min(MAX_NAI_SEED, Math.max(0, Math.trunc(Number(event.target.value) || 0))))} />
          <button type="button" className="seed-randomize-button" aria-label={text.randomizeSeedTitle}
            title={text.randomizeSeedTitle}
            onClick={() => setParam("seed", Math.floor(Math.random() * MAX_NAI_SEED) + 1)}>
            <Icon name="swap" />
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Prompt + Params ───────────────────────────────────────────────────────────
function WorkbenchPrompts({ promptOverride }: {
  // Inpaint keeps its positive prompt separate from the other workbench modes.
  promptOverride?: { value: string; onChange: (value: string) => void; placeholder: string };
}) {
  const rollBeforeGeneration = useRandomArtistSession(state => state.rollBeforeGeneration);
  const params = useAppStore((state) => state.params);
  const setParam = useAppStore((state) => state.setParam);
  const charCaptions = useAppStore((state) => state.charCaptions);
  const settings = useAppStore((state) => state.settings);
  const refreshSettings = useAppStore((state) => state.refreshSettings);
  const populatedCharacterCount = charCaptions.filter((character) => character.prompt.trim() || character.negativePrompt?.trim()).length;
  const styleInputId = useId();
  const positiveInputId = useId();
  const [promptSection, setPromptSection] = useState<"basic" | "characters">("basic");
  const effectivePositivePrompt = promptOverride ? promptOverride.value : params.positivePrompt;
  function setPositivePromptValue(value: string) {
    if (promptOverride) promptOverride.onChange(value);
    else setParam("positivePrompt", value);
  }
  const stylePromptPresets: StylePromptPreset[] = settings?.stylePromptPresets ?? [];
  const stylePreviewRecoverySignature = stylePromptPresets
    .map((preset) => `${preset.id}:${(preset.previewImages ?? []).map((image) => image.id).join(",")}`)
    .join("|");
  const attemptedStylePreviewRecoveryRef = useRef("");
  const generateText = useMemo(() => getGeneratePanelText(settings?.language), [settings?.language]);
  const t = useCallback((key: string) => desktopUiText(settings?.language, key), [settings?.language]);

  // Recover every style preset as soon as the generate panel loads.  Recovery
  // must not depend on opening the image manager: otherwise the picker keeps
  // showing 0/3 after an older build lost only the previewImages metadata even
  // though the copied image files are still present on disk.
  useEffect(() => {
    if (stylePromptPresets.length === 0) return;
    if (attemptedStylePreviewRecoveryRef.current === stylePreviewRecoverySignature) return;
    attemptedStylePreviewRecoveryRef.current = stylePreviewRecoverySignature;
    let cancelled = false;
    void Promise.all(
      stylePromptPresets.map((preset) =>
        window.naiDesktop.reconcileStylePromptPresetImages(
          preset.id,
          preset.previewImages ?? [],
        ),
      ),
    ).then(async (restoredByPreset) => {
      if (cancelled) return;
      let changed = false;
      const restoredPresets = stylePromptPresets.map((preset, index) => {
        const current = preset.previewImages ?? [];
        const restored = restoredByPreset[index] ?? [];
        const currentIds = current.map((image) => image.id).join("|");
        const restoredIds = restored.map((image) => image.id).join("|");
        if (currentIds === restoredIds) return preset;
        changed = true;
        return { ...preset, previewImages: restored };
      });
      if (!changed) return;
      await window.naiDesktop.setSetting("stylePromptPresets", restoredPresets);
      if (!cancelled) await refreshSettings();
    });
    return () => { cancelled = true; };
  }, [stylePreviewRecoverySignature]);

  return (
    <div className="prompt-section-card">
      <div className="prompt-tabs prompt-section-tabs">
        <button type="button" className={clsx(promptSection === "basic" && "active")} onClick={() => setPromptSection("basic")}>{t("prompt.sectionBasic")}</button>
        <button type="button" className={clsx(promptSection === "characters" && "active")} onClick={() => setPromptSection("characters")}>{t("prompt.sectionCharacters")}{populatedCharacterCount > 0 ? ` · ${populatedCharacterCount}` : ""}</button>
      </div>
      <div className={clsx("prompt-section-content", promptSection === "basic" && "basic-prompt-content")}>
        {promptSection === "characters" && <CharCaptionsPanel />}
        {promptSection === "basic" && <>
          <div className="field">
            <span className="field-label-row prompt-field-heading">
              <label htmlFor={styleInputId}>{generateText.prompt.stylePrompt}</label>
              <PositivePromptPresetControl includeCharacters initialTab="style" variant="field" value={effectivePositivePrompt} negativeValue={params.negativePrompt}
                onApply={(positive, negative) => { setPositivePromptValue(positive); setParam("negativePrompt", negative); }} />
              <span className="style-roll-actions">
                <Button title="按随机画师串工具的当前条件生成风格提示词" onClick={() => {
                  try {
                    const result = rollCurrentArtistString(useAppStore.getState().settings);
                    if (result.prompt) setParam("stylePrompt", result.prompt);
                    useAppStore.setState({ toast: artistRollNotice(result) });
                  } catch (error) { useAppStore.setState({ toast: error instanceof Error ? error.message : String(error) }); }
                }}>🎲 Roll</Button>
                <Button className={`stream-preview-toggle${rollBeforeGeneration ? " active" : ""}`} role="switch" aria-checked={rollBeforeGeneration}
                  onClick={() => useRandomArtistSession.setState({ rollBeforeGeneration: !rollBeforeGeneration })}>
                  每次生图roll<span className="stream-preview-state" aria-hidden="true"><i /></span>
                </Button>
              </span>
            </span>
            <PromptTextarea
              id={styleInputId}
              className="main-style-prompt expandable-prompt"
              value={params.stylePrompt}
              placeholder={generateText.prompt.stylePlaceholder}
              onChange={(value) => setParam("stylePrompt", value)}
            />
          </div>
          <div className="field basic-prompt-field" onFocusCapture={() => useAppStore.getState().setPromptTab("positive")} >
            <span className="prompt-field-heading">
              <label htmlFor={positiveInputId}>{generateText.prompt.positivePrompt}</label>
            <PositivePromptPresetControl includeCharacters variant="field" value={effectivePositivePrompt} negativeValue={params.negativePrompt}
              onApply={(positive, negative) => { setPositivePromptValue(positive); setParam("negativePrompt", negative); }} />
            </span>
            <PromptTextarea className="expandable-prompt" id={positiveInputId} value={effectivePositivePrompt} capsuleTarget={`${useAppStore.getState().activeCanvasSurface}:positivePrompt`}
              onChange={(value) => { setPositivePromptValue(value); }} model={params.model}
              placeholder={promptOverride?.placeholder ?? generateText.prompt.positivePlaceholder} />
          </div>
          <PromptTools showPreset={false} promptValue={effectivePositivePrompt} setPromptValue={(value) => { setPositivePromptValue(value); }}
            positiveValue={effectivePositivePrompt} negativeValue={params.negativePrompt}
            onApplyPreset={(positive, negative) => { setPositivePromptValue(positive); setParam("negativePrompt", negative); }} />
          {!isNAIMediumModel(params.model) && <><label className="field basic-prompt-field" onFocusCapture={() => useAppStore.getState().setPromptTab("negative")} >
            <span>{generateText.prompt.negativePrompt}</span>
            <PromptTextarea className="expandable-prompt" value={params.negativePrompt} capsuleTarget={`${useAppStore.getState().activeCanvasSurface}:negativePrompt`}
              onChange={(value) => { setParam("negativePrompt", value); }} model={params.model}
              placeholder={generateText.prompt.negativePlaceholder} />
          </label>
          <PromptTools showPreset={false} promptValue={params.negativePrompt} setPromptValue={(value) => { setParam("negativePrompt", value); }}
            positiveValue={effectivePositivePrompt} negativeValue={params.negativePrompt}
            onApplyPreset={(positive, negative) => { setPositivePromptValue(positive); setParam("negativePrompt", negative); }} /></>}
        </>}
      </div>
    </div>
  );
}

type WorkbenchSettingsGroupOverride = {
  title: string;
  content: React.ReactNode;
};

function WorkbenchGenerationSettings({
  children,
  imageToImage = false,
  modelGroup,
  sizeGroup,
}: {
  children?: React.ReactNode;
  imageToImage?: boolean;
  modelGroup?: WorkbenchSettingsGroupOverride;
  sizeGroup?: WorkbenchSettingsGroupOverride | null;
}) {
  const params = useAppStore((state) => state.params);
  const setParam = useAppStore((state) => state.setParam);
  const applyParams = useAppStore((state) => state.applyParams);
  const workbenchImage = useAppStore((state) => state.workbenchImage);
  const i2iSizeMode = useAppStore((state) => state.i2iSizeMode);
  const setI2ISizeMode = useAppStore((state) => state.setI2ISizeMode);
  const settings = useAppStore((state) => state.settings);
  const setToast = useAppStore((state) => state.setToast);
  const refreshSettings = useAppStore((state) => state.refreshSettings);
  const generateText = getGeneratePanelText(settings?.language);
  const t = (key: string) => desktopUiText(settings?.language, key);
  const f = (key: string, values: Record<string, unknown>) => desktopUiFormat(settings?.language, key, values);
  const adaptiveI2ISize = workbenchImage
    ? adaptiveNAIImageSize(workbenchImage.width, workbenchImage.height, params)
    : { width: params.width, height: params.height };
  const modelMode: ModelMode = settings?.modelMode ?? "anime";
  async function switchModelMode(mode: ModelMode) {
    if (mode === modelMode) return;
    await window.naiDesktop.setSetting("modelMode", mode);
    await refreshSettings();
    // V4/V4.5/V5 are shared by Anime and Furry modes. Preserve the user's
    // selected modern model; only migrate when that model cannot serve the
    // newly selected mode (Anime V3 / dedicated Furry V3).
    if (!supportsNAIModelMode(params.model, mode)) {
      setParam("model", DEFAULT_MODEL_FOR_MODE[mode]);
    }
    setToast(mode === "furry" ? t("prompt.modeFurryToast") : t("prompt.modeAnimeToast"));
  }

  return (
    <div className="workbench-generation-settings">
      <section className="prompt-settings-group">
        <h3 className="prompt-group-heading">{modelGroup?.title ?? t("prompt.groupModel")}</h3>
        {modelGroup ? modelGroup.content : (
          <label className="field prompt-model-field">
            <SelectMenuCompat value={params.model} onChange={(e) => setParam("model", e.target.value as GenerateParams["model"])}>
              {NAI_MODELS.filter((m) => supportsNAIModelMode(m.value, modelMode)).map((m) => (
                <option value={m.value} key={m.value}>{localizedDesktopOptionLabel(settings?.language, m.value, m.label)}</option>
              ))}
            </SelectMenuCompat>
            <div className="model-mode-switch">
              <button type="button" className={clsx(modelMode === "anime" && "active")} onClick={() => void switchModelMode("anime")}>
                <Icon name="palette" /> {generateText.prompt.animeMode}
              </button>
              <button type="button" className={clsx(modelMode === "furry" && "active")} onClick={() => void switchModelMode("furry")}>
                <Icon name="paw" /> {generateText.prompt.furryMode}
              </button>
            </div>
          </label>
        )}
      </section>
      {sizeGroup !== null && (
        <section className="prompt-settings-group">
          <h3 className="prompt-group-heading">{sizeGroup?.title ?? t("prompt.groupSize")}</h3>
          {sizeGroup ? sizeGroup.content : (
            <>
              {imageToImage && workbenchImage && (
                <div className="i2i-size-control">
                  <div className="i2i-size-mode" role="group" aria-label={t("i2i.sizeMode")}>
                    <button
                      type="button"
                      className={clsx(i2iSizeMode === "adaptive" && "active")}
                      onClick={() => setI2ISizeMode("adaptive")}
                    >
                      {t("i2i.sizeAdaptive")}
                    </button>
                    <button
                      type="button"
                      className={clsx(i2iSizeMode === "custom" && "active")}
                      onClick={() => setI2ISizeMode("custom")}
                    >
                      {t("i2i.sizeCustom")}
                    </button>
                  </div>
                  <small>
                    {i2iSizeMode === "adaptive"
                      ? f("i2i.sizeAdaptivePath", {
                          source: `${workbenchImage.width}×${workbenchImage.height}`,
                          output: `${adaptiveI2ISize.width}×${adaptiveI2ISize.height}`,
                        })
                      : f("i2i.sizeCustomPath", { output: `${params.width}×${params.height}` })}
                  </small>
                </div>
              )}
              <div className="size-row">
                <CommittedNumberInput
                  label={generateText.prompt.width}
                  value={params.width}
                  min={NAI_MIN_DIMENSION}
                  max={maxNAIDimensionFor(params.height)}
                  step={NAI_DIMENSION_STEP}
                  normalize={(value) =>
                    snapNAIDimensionWithinArea(value, params.height, params.width)
                  }
                  onCommit={(value) => {
                    if (imageToImage) setI2ISizeMode("custom");
                    setParam("width", value);
                  }}
                />
                <span>×</span>
                <CommittedNumberInput
                  label={generateText.prompt.height}
                  value={params.height}
                  min={NAI_MIN_DIMENSION}
                  max={maxNAIDimensionFor(params.width)}
                  step={NAI_DIMENSION_STEP}
                  normalize={(value) =>
                    snapNAIDimensionWithinArea(value, params.width, params.height)
                  }
                  onCommit={(value) => {
                    if (imageToImage) setI2ISizeMode("custom");
                    setParam("height", value);
                  }}
                />
              </div>
              <small className="dimension-input-hint">{t("size.commitHint")}</small>
              <div className="preset-row">
                {IMAGE_SIZE_PRESETS.map((size) => {
                  if (!size) return <span key="size-placeholder" aria-hidden="true" />;
                  const { width, height } = size;
                  return (
                    <button
                      key={`${width}x${height}`}
                      onClick={() => {
                        if (imageToImage) setI2ISizeMode("custom");
                        applyParams(size);
                      }}
                    >
                      {width}×{height}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </section>
      )}
      {supportsNAIVariety(params.model) && (
        <label className="checkbox-line">
          <input type="checkbox" checked={params.variety} onChange={(e) => setParam("variety", e.target.checked)} />
          <span>{generateText.prompt.variety}</span>
        </label>
      )}
      <section className="prompt-settings-group">
        <h3 className="prompt-group-heading">{t("prompt.groupOutput")}</h3>
        <GenerationParameters />
        {children}
      </section>
    </div>
  );
}

// ── Prompt standardization modal ──────────────────────────────────────────────
function PromptNormalizeModal({
  value,
  onApply,
  onClose,
}: {
  value: string;
  onApply: (next: string) => void;
  onClose: () => void;
}) {
  const language = useAppStore((state) => state.settings?.language);
  const defaultStyleNewline = useAppStore((state) => state.settings?.autoNormalizeStylePrompt);
  const params = useAppStore((state) => state.params);
  const setParam = useAppStore((state) => state.setParam);
  const requestOptions = resolvePromptRequestOptions(params, defaultStyleNewline);
  const [opts, setOpts] = useState<NormalizeOptions>(DEFAULT_NORMALIZE_OPTIONS);
  const preview = useMemo(() => normalizePrompt(value, opts), [value, opts]);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  return (
    <AppPortal>
      <div className="modal-backdrop" onMouseDown={onClose}>
        <div className="modal normalize-modal normalize-settings-modal" onMouseDown={(e) => e.stopPropagation()}>
          <header>
            <h2>{t("normalize.title")}</h2>
            <button aria-label={t("common.close")} onClick={onClose}><Icon name="close" /></button>
          </header>
          <div className="normalize-columns">
            <section className="normalize-column">
              <h3 className="normalize-section-title">{t("normalize.automatic")}</h3>
              <small className="muted">{t("normalize.automaticHint")}</small>
              <div className="normalize-auto-options" role="group" aria-label={t("normalize.editorRules")}>
                <strong>{t("normalize.editorRules")}</strong>
                <label className="checkbox-line">
                  <input type="checkbox" checked={requestOptions.normalizeTags}
                    onChange={e => setParam("promptRequestOptions", { ...requestOptions, normalizeTags: e.target.checked })} />
                  <span>{t("normalize.normalizeTags")}</span>
                </label>
              </div>
              <div className="normalize-auto-options" role="group" aria-label={t("normalize.requestRules")}>
                <strong>{t("normalize.requestRules")}</strong>
                {PROMPT_REQUEST_OPTION_KEYS.map(key => (
                  <label key={key} className="checkbox-line">
                    <input type="checkbox" checked={requestOptions[key]} disabled={key === "stripComments"}
                      onChange={e => setParam("promptRequestOptions", { ...requestOptions, [key]: e.target.checked })} />
                    <span>{t(`normalize.request.${key}`)}</span>
                  </label>
                ))}
              </div>
              <GenerationTagBlockSettings />
            </section>
            <section className="normalize-column">
              <h3 className="normalize-section-title">{t("normalize.manual")}</h3>
              <div className="normalize-options">
                {NORMALIZE_LABELS.map(({ key, label }) => (
                  <label key={key} className="checkbox-line">
                    <input
                      type="checkbox"
                      checked={opts[key]}
                      onChange={(e) => setOpts((o) => ({ ...o, [key]: e.target.checked }))}
                    />
                    <span>{t(`normalize.option.${key}`) || label}</span>
                  </label>
                ))}
              </div>
              <div className="normalize-preview">
                <small>{t("normalize.preview")}</small>
                <div className="normalize-preview-box">{preview || t("normalize.empty")}</div>
              </div>
              <div className="normalize-manual-action">
                <Button variant="primary" disabled={!preview.trim()} onClick={() => onApply(preview)}>
                  {t("normalize.applyManual")}
                </Button>
              </div>
            </section>
          </div>
        </div>
      </div>
    </AppPortal>
  );
}

// ── Workbench image upload ────────────────────────────────────────────────────
function WorkbenchImageUpload({ allowWorkbenchSelection = false }: { allowWorkbenchSelection?: boolean }) {
  const language = useAppStore((state) => state.settings?.language);
  const workbenchImage = useAppStore(selectWorkbenchSource);
  const loadWorkbenchImage = useAppStore((state) => state.loadWorkbenchImage);
  const loadSelectedWorkbenchImage = useAppStore((state) => state.loadSelectedWorkbenchImage);
  const loadWorkbenchFromPath = useAppStore((state) => state.loadWorkbenchFromPath);
  const clearWorkbenchImage = useAppStore((state) => state.clearWorkbenchImage);
  const [dragging, setDragging] = useState(false);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);

  function handleDragOver(event: React.DragEvent<HTMLDivElement>) {
    if (!hasDraggedFiles(event.dataTransfer)) return;
    event.preventDefault();
    setDragging(true);
  }

  async function handleDrop(event: React.DragEvent<HTMLDivElement>) {
    if (!hasDraggedFiles(event.dataTransfer)) return;
    event.preventDefault();
    setDragging(false);
    const filePath = await droppedImagePath(event.dataTransfer);
    if (filePath) void loadWorkbenchFromPath(filePath);
  }

  return (
    <div
      className={clsx("wb-upload", dragging && "dragging")}
      onDragOver={handleDragOver}
      onDragLeave={() => setDragging(false)}
      data-image-paste="drop" tabIndex={0} onDrop={handleDrop}
    >
      {workbenchImage ? (
        <>
          <img src={workbenchImage.fileUrl} alt={t("workbench.loadedAlt")} className="wb-thumb" />
          <small>
            {workbenchImage.width || t("common.unknown")} × {workbenchImage.height || t("common.unknown")}
          </small>
        </>
      ) : null}
      <div className={clsx("row-actions tight", allowWorkbenchSelection && "wb-upload-actions", workbenchImage && "has-image")}>
        <Button className="full" onClick={loadWorkbenchImage}>
          {workbenchImage ? (
            <IconText icon="↻">{t("workbench.reload")}</IconText>
          ) : (
            <IconText icon={<Icon name="folderOpen" />}>{t("workbench.load")}</IconText>
          )}
        </Button>
        {allowWorkbenchSelection && (
          <Button onClick={() => void loadSelectedWorkbenchImage()}>
            <IconText icon={<Icon name="image" />}>{t("workbench.loadSelected")}</IconText>
          </Button>
        )}
        {workbenchImage && (
            <Button variant="ghost" onClick={() => void clearWorkbenchImage()}>
              <IconText icon="✕">{t("workbench.clear")}</IconText>
            </Button>
        )}
      </div>
      <small className="wb-drop-hint">{t("workbench.dropHint")}</small>
    </div>
  );
}

// ── Account + Run button ──────────────────────────────────────────────────────

type FeatureCostQuote = {
  feature: AnlasQuoteFeature;
  i2iOverrides?: I2IRunOverrides;
};

function FeatureCostCard({ label, feature, i2iOverrides, compact = false }: FeatureCostQuote & (
  { label: string; compact?: false } | { label?: never; compact: true }
)) {
  const account = useAppStore((state) => state.account);
  const language = useAppStore((state) => state.settings?.language);
  const params = useAppStore((state) => state.params);
  const batchCount = useAppStore((state) => state.batchCount);
  const i2iParams = useAppStore((state) => state.i2iParams);
  const i2iSizeMode = useAppStore((state) => state.i2iSizeMode);
  const inpaintStrength = useAppStore((state) => state.inpaintStrength);
  const inpaintModel = useAppStore((state) => state.inpaintModel);
  const inpaintMask = useAppStore((state) => state.inpaintMask);
  const upscaleScale = useAppStore((state) => state.upscaleScale);
  const directorTool = useAppStore((state) => state.directorTool);
  const workbenchImage = useAppStore(selectWorkbenchSource);
  const [vibeCount, preciseCount] = useAppStore(useShallow((state) => {
    if (feature !== "generate" && feature !== "i2i") return [0, 0];
    const { vibeImages, preciseReferences } = selectGenerationReferences(state);
    return [vibeImages.length, preciseReferences.length];
  }));
  const isGenerating = useAppStore((state) => state.isGenerating);
  const currentAnlasSpent = useAppStore((state) => state.currentAnlasSpent);
  const lastAnlasSpent = useAppStore((state) => state.lastAnlasSpent);
  const [quotedCost, setQuotedCost] = useState<{ key: string; result: AnlasQuoteResult } | null>(null);
  const [loading, setLoading] = useState(false);
  const balance = account.anlasBalance;
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);
  const quoteSize = i2iOverrides?.size ?? (
    feature === "inpaint" && workbenchImage
      ? { width: workbenchImage.width, height: workbenchImage.height }
      : feature === "i2i" && i2iSizeMode === "adaptive" && workbenchImage
        ? adaptiveNAIImageSize(workbenchImage.width, workbenchImage.height, params)
        : { width: params.width, height: params.height }
  );
  const i2iStrength = i2iOverrides?.strength ?? i2iParams.strength;
  const quoteKey = JSON.stringify({
    feature,
    model: params.model,
    width: quoteSize.width,
    height: quoteSize.height,
    steps: params.steps,
    smea: params.smea,
    smeaDyn: params.smeaDyn,
    batchCount,
    strength: i2iStrength,
    i2iSizeMode,
    inpaintStrength,
    inpaintModel,
    hasMask: Boolean(inpaintMask),
    upscaleScale,
    directorTool,
    workbenchPath: workbenchImage?.filePath ?? "",
    workbenchWidth: workbenchImage?.width ?? 0,
    workbenchHeight: workbenchImage?.height ?? 0,
    vibeCount,
    preciseCount,
    hasToken: account.hasToken,
    tierLevel: account.tierLevel,
    active: account.hasActiveSubscription,
    balance,
  });

  useEffect(() => {
    let cancelled = false;
    if (!account.hasToken) {
      setQuotedCost(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    const timer = window.setTimeout(() => {
      const quoteParams = {
        ...params,
        ...quoteSize,
        stylePrompt: "",
        positivePrompt: "quote",
        negativePrompt: "",
      };
      const extras = {
        vibeImages: Array.from({ length: vibeCount }, () => ({ base64: "", infoExtracted: 1, strength: 1 })),
        charCaptions: [],
        preciseReferences: Array.from({ length: preciseCount }, () => ({
          base64: "",
          type: "character" as const,
          strength: 1,
          fidelity: 1,
        })),
      };
      void window.naiDesktop
        .quoteAnlas({
          feature,
          params: quoteParams,
          extras,
          batchCount,
          i2iParams: { ...i2iParams, strength: i2iStrength, noise: 0 },
          inpaintStrength,
          inpaintNoise: 0,
          inpaintModel,
          maskBase64: inpaintMask,
          upscaleScale,
          directorTool,
          image: workbenchImage
            ? { width: workbenchImage.width, height: workbenchImage.height }
            : null,
          account,
        })
        .then((result) => {
          if (!cancelled) setQuotedCost({ key: quoteKey, result });
        })
        .catch(() => {
          if (!cancelled) setQuotedCost(null);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [quoteKey]);

  const quote = quotedCost?.result;
  const isEstimate = quote?.source === "estimate-formula" || quote?.source === "estimate-fixed";

  if (compact) {
    if (quotedCost?.key !== quoteKey || !quote?.ok || typeof quote.amount !== "number" || !Number.isFinite(quote.amount)) return null;
    return (
      <span className="workbench-settings-cost">
        {f(isEstimate ? "workbench.costEstimate" : "workbench.cost", { amount: quote.amount })}
      </span>
    );
  }

  const sourceLabel =
    quote?.source === "official-api"
      ? t("cost.official")
      : quote?.source === "estimate-formula"
        ? t("cost.estimateFormula")
        : quote?.source === "estimate-fixed"
          ? t("cost.estimateFixed")
          : "";
  const unavailableText =
    quote?.reason === "missing-token"
      ? t("cost.configureToken")
      : quote?.reason === "missing-image"
        ? t("cost.loadImageFirst")
        : quote?.reason === "missing-params"
          ? t("cost.invalidParams")
          : quote?.reason === "image-too-large"
            ? t("cost.imageTooLarge")
            : t("cost.unavailable");
  const primary =
    quote?.ok && typeof quote.amount === "number"
      ? quote.amount === 0
        ? t("cost.zero")
        : isEstimate
          ? f("cost.estimated", { amount: quote.amount })
          : f("cost.willSpend", { amount: quote.amount })
      : loading
        ? t("cost.loading")
        : unavailableText;
  const actualText = isGenerating
    ? currentAnlasSpent != null
      ? f("cost.currentSpent", { amount: currentAnlasSpent })
      : t("cost.waitingActual")
    : lastAnlasSpent != null
      ? f("cost.lastSpent", { amount: lastAnlasSpent })
      : t("cost.actualHint");

  return (
    <div
      className={clsx(
        "cost-row cost-card",
        isGenerating && "cost-live",
        quote?.amount === 0 && "cost-free",
        quote?.insufficient && "cost-warn",
        !loading && (!quote || !quote.ok) && "cost-card-unavailable",
      )}
    >
      <div>
        <span>{label}</span>
        <small>{sourceLabel || t("cost.readingHint")}</small>
      </div>
      <strong className="cost-primary">{primary}</strong>
      <small className="cost-balance">
        {f("cost.balance", { balance: balance ?? t("common.unknown") })}{account.stale ? t("cost.cached") : ""} · {actualText}
        {quote?.insufficient ? t("cost.insufficient") : ""}
      </small>
    </div>
  );
}

// Collapsible queue panel shown while a main-generate queue is running. Adapted
// to the app's compact left-footer style rather than a full-screen queue board.
function QueuePanel({waiting = false}: {waiting?: boolean} = {}) {
  const queue = useAppStore((state) => state.generationQueue);
  const collapsed = useAppStore((state) => state.queueCollapsed);
  const toggleCollapsed = useAppStore((state) => state.toggleQueueCollapsed);
  const removeJob = useAppStore((state) => state.removeQueueJob);
  const clearQueue = useAppStore((state) => state.clearQueue);
  const progress = useAppStore((state) => state.queueProgress);
  const queuePaused = useAppStore((state) => state.queuePaused);
  const language = useAppStore((state) => state.settings?.language);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);

  const done = !waiting && progress ? progress.done + progress.failed : 0;
  const total = waiting ? queue.length : progress?.total ?? 1 + queue.length;
  const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  // Everything not yet done and not the single running image is "queued" — this
  // includes both manually-enqueued jobs AND the remaining initial-batch images.
  const queued = waiting ? queue.length : Math.max(0, total - done - 1);
  // The initial-batch remainder has no per-item snapshot; show it as a summary.
  const batchPending = Math.max(0, queued - queue.length);

  return (
    <div className="queue-panel">
      <div className="queue-panel-head">
        <span className="queue-panel-title">
          {t("queue.title")}{queued > 0 ? f("queue.queued", { count: queued }) : ""}
        </span>
        <div className="queue-panel-actions">
          {queued > 0 && (
            <button type="button" className="queue-mini-btn" onClick={() => clearQueue()}>
              {t("queue.clear")}
            </button>
          )}
          <button
            type="button"
            className="queue-mini-btn queue-collapse-btn"
            onClick={toggleCollapsed}
            aria-label={collapsed ? t("queue.expand") : t("queue.collapse")}
          >
            <Icon name="chevronRight" className={clsx("disclosure-chevron", !collapsed && "open")} />
          </button>
        </div>
      </div>
      <div className="queue-progressbar">
        <div className="queue-progressbar-fill" style={{ width: `${pct}%` }} />
      </div>
      {!collapsed && (
        <ul className="queue-list">
          {!waiting && <li className="queue-item queue-item-running">
            <span className="queue-spinner" />
            <span className="queue-item-label">
              {queuePaused ? t("queue.paused") : t("queue.running")}
            </span>
          </li>}
          {queue.map((job) => (
            <li className="queue-item" key={job.id}>
              {job.quotePending ? <span className="queue-spinner" aria-hidden="true" /> : null}
              <span className="queue-item-label" title={job.label}>
                {job.label}{job.quotePending ? ` · ${t("queue.adding")}` : ""}
              </span>
              <span className="queue-item-time">
                {new Date(job.addedAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}
              </span>
              <button
                type="button"
                className="queue-item-remove"
                onClick={() => removeJob(job.id)}
                aria-label={t("queue.remove")}
                title={t("queue.remove")}
              >
                <Icon name="close" />
              </button>
            </li>
          ))}
          {batchPending > 0 && (
            <li className="queue-item queue-item-batch">
              <span className="queue-item-label">{f("queue.batchPending", { count: batchPending })}</span>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

// Settings section: configurable error-log path + open/view actions.
function LogSettingsSection({
  logDir,
  loggingEnabled,
  refreshSettings,
}: {
  logDir: string;
  loggingEnabled: boolean;
  refreshSettings: () => Promise<void>;
}) {
  const setToast = useAppStore((state) => state.setToast);
  const language = useAppStore((state) => state.settings?.language);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);
  const [info, setInfo] = useState<{ path: string; exists: boolean; sizeBytes: number } | null>(null);
  const refresh = useCallback(() => {
    void window.naiDesktop
      .getLogInfo()
      .then((i) => setInfo({ path: i.path, exists: i.exists, sizeBytes: i.sizeBytes }));
  }, []);
  useEffect(() => {
    refresh();
  }, [refresh, logDir]);

  const setDir = async (dir: string) => {
    try { await window.naiDesktop.setSetting("logDir", dir); await refreshSettings(); return true; }
    catch (error) { setToast(error instanceof Error ? error.message : String(error)); return false; }
  };
  const choose = async () => {
    try { const dir = await window.naiDesktop.selectLogDir(); if (dir && await setDir(dir)) setToast(t("log.updatedPath")); }
    catch (error) { setToast(error instanceof Error ? error.message : String(error)); }
  };
  const openFile = async () => {
    const r = await window.naiDesktop.openLogFile();
    if (!r.ok) setToast(r.message || t("log.openFileFailed"));
  };
  const openDir = async () => {
    const r = await window.naiDesktop.openLogDir();
    if (!r.ok) setToast(r.message || t("log.openDirFailed"));
  };

  const toggleEnabled = async (v: boolean) => {
    await window.naiDesktop.setSetting("loggingEnabled", v);
    await refreshSettings();
    setToast(v ? t("log.enabled") : t("log.disabled"));
  };

  return (
    <>
      <Toggle
        checked={loggingEnabled}
        onChange={(v) => void toggleEnabled(v)}
        label={t("log.label")}
        description={t("log.desc")}
      />
      <label className="field">
        <span>{t("log.path")}</span>
        <StorageDirectoryInput settingKey="logDir" value={logDir} placeholder={t("log.placeholder")} disabled={!loggingEnabled} />
      </label>
      <p className="field-hint">
        {info ? (
          info.exists
            ? f("log.currentWithSize", { path: info.path, size: Math.max(1, Math.round(info.sizeBytes / 1024)) })
            : f("log.currentEmpty", { path: info.path })
        ) : ""}
      </p>
      <div className="row-actions">
        <Button onClick={choose}>
          <IconText icon={<Icon name="folder" />}>{t("settings.changeDirectory")}</IconText>
        </Button>
        <Button onClick={openFile}>
          <IconText icon="↗">{t("log.openFile")}</IconText>
        </Button>
        <Button onClick={openDir}>
          <IconText icon="↗">{t("log.openDir")}</IconText>
        </Button>
        {logDir ? (
          <Button onClick={() => void setDir("")}>
            <IconText icon="↺">{t("log.reset")}</IconText>
          </Button>
        ) : null}
      </div>
    </>
  );
}

function AccountAndRunButton({
  label,
  onRun,
  openSettings,
  showSeedControl = false,
  orientationControl,
  allowQueue = false,
  disabled = false,
  disabledReason = "",
  tagBlockFeature,
}: {
  label: string;
  onRun: () => void;
  openSettings: () => void;
  model?: string;
  showSeedControl?: boolean;
  orientationControl?: "generate" | "i2i";
  allowQueue?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  tagBlockFeature?: PromptGenerationFeature;
}) {
  const account = useAppStore((state) => state.account);
  const language = useAppStore((state) => state.settings?.language);
  const isGenerating = useAppStore((state) => state.isGenerating);
  const cancel = useAppStore((state) => state.cancel);
  const togglePause = useAppStore((state) => state.togglePause);
  const queuePaused = useAppStore((state) => state.queuePaused);
  const generationQueueLength = useAppStore((state) => state.generationQueue.length);
  const queueAdding = useAppStore((state) => state.queueAdding);
  const enqueueGeneration = useAppStore((state) => state.enqueueGeneration);
  const currentAnlasSpent = useAppStore((state) => state.currentAnlasSpent);
  const blockedMessage = useAppStore(state => state.generationTagBlockNotice?.feature === tagBlockFeature
    ? state.generationTagBlockNotice?.message : undefined);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);
  return (
    <div className="left-footer">
      {showSeedControl && !isGenerating && <SeedModeControl />}
      {blockedMessage && <div className="generation-tag-block-notice" role="alert">{blockedMessage}</div>}
      {allowQueue && !isGenerating && generationQueueLength > 0 && <QueuePanel waiting />}
      {!account.hasToken ? (
        <Button variant="primary" className="full" onClick={openSettings}>
          <IconText icon={<Icon name="key" />}>{t("account.setupFirst")}</IconText>
        </Button>
      ) : (
        <div className="run-state-swap">
          <div
            className={clsx("run-state-pane", isGenerating && "active")}
            aria-hidden={!isGenerating}
            inert={!isGenerating}
          >
            <div className="run-state-pane-inner">
              {allowQueue && <QueuePanel />}
              <div className="anlas-spent">
                {currentAnlasSpent != null ? f("account.currentSpent", { amount: currentAnlasSpent }) : t("account.currentReading")}
              </div>
              {allowQueue ? (
                <Button
                  variant="primary"
                  className="full queue-add-button"
                  onClick={() => void enqueueGeneration()}
                  disabled={queueAdding}
                >
                  {queueAdding
                    ? t("account.addingQueueCost")
                    : generationQueueLength > 0
                      ? f("account.addQueueWaiting", { count: generationQueueLength })
                      : t("account.addQueue")}
                </Button>
              ) : null}
              <div className={clsx("run-button-row", !allowQueue && "single-action")}>
                {allowQueue ? (
                  <Button variant="secondary" className="run-row-btn" onClick={togglePause}>
                    {queuePaused ? t("account.resume") : t("account.pause")}
                  </Button>
                ) : null}
                <Button variant="danger" className="run-row-btn" onClick={() => void cancel()}>
                  {t("account.stop")}
                </Button>
              </div>
            </div>
          </div>
          <div
            className={clsx("run-state-pane", !isGenerating && "active")}
            aria-hidden={isGenerating}
            inert={isGenerating}
          >
            <div className="run-state-pane-inner">
              {disabled && disabledReason ? <div className="run-disabled-reason">{disabledReason}</div> : null}
              <div className="generation-run-row">
                {orientationControl && <ImageOrientationControl imageToImage={orientationControl === "i2i"} />}
                <Button variant="primary" className="full" onClick={allowQueue && generationQueueLength > 0 ? () => void useAppStore.getState().generate(true) : onRun} disabled={disabled}>
                  <IconText icon="▶">{allowQueue && generationQueueLength > 0 ? (language === "en-US" ? "Start queue" : "开始队列") + " (" + generationQueueLength + ")" : label}</IconText>
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function GenerationOutputFields({ showFileName = false }: { showFileName?: boolean }) {
  const language = useAppStore((state) => state.settings?.language);
  const batchCount = useAppStore((state) => state.batchCount);
  const setBatchCount = useAppStore((state) => state.setBatchCount);
  const batchIntervalSeconds = useAppStore((state) => state.batchIntervalSeconds);
  const setBatchIntervalSeconds = useAppStore((state) => state.setBatchIntervalSeconds);
  const fileNamePrefix = useAppStore((state) => state.params.fileNamePrefix);
  const setParam = useAppStore((state) => state.setParam);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  return (
    <>
      <CommittedNumberInput label={t("generate.batchCount")} value={batchCount} min={1} max={999} normalize={(value) => Math.max(1, Math.min(999, Math.round(value)))} onCommit={setBatchCount} />
      <CommittedNumberInput
        label={t("generate.batchInterval")}
        value={batchIntervalSeconds}
        min={0}
        max={3600}
        normalize={(value) => Math.max(0, Math.min(3600, Math.round(value)))}
        onCommit={setBatchIntervalSeconds}
      />
      <small className="field-hint">{t("generate.batchIntervalHint")}</small>
      {showFileName && (
        <label className="field">
          <span>{t("generate.fileNamePrefix")}</span>
          <input
            value={fileNamePrefix}
            placeholder={t("generate.fileNamePlaceholder")}
            onChange={(e) => setParam("fileNamePrefix", e.target.value)}
          />
        </label>
      )}
    </>
  );
}

// ── Generate panel (T2I) ──────────────────────────────────────────────────────
function GeneratePanel({ openSettings, settingsId }: WorkbenchPanelProps) {
  const language = useAppStore((state) => state.settings?.language);
  const generate = useAppStore((state) => state.generate);
  const batchCount = useAppStore((state) => state.batchCount);
  const model = useAppStore((state) => state.params.model);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);

  return (
    <>
      <div className="panel-scroll">
        <WorkbenchPrompts />
      </div>
      <WorkbenchSettingsCard id={settingsId} costQuote={{ feature: "generate" }} showReferences>
        <WorkbenchGenerationSettings>
          <GenerationOutputFields showFileName />
          <p className="wildcard-hint">
            <Icon name="bulb" /> {f("generate.wildcardHint", { example: "{red|blue|green} hair", tag: "{tag}" })}
          </p>
        </WorkbenchGenerationSettings>
      </WorkbenchSettingsCard>
      <AccountAndRunButton
        label={batchCount > 1 ? f("generate.batchRun", { count: batchCount }) : t("generate.run")}
        onRun={() => void generate()}
        openSettings={openSettings}
        model={model}
        showSeedControl
        orientationControl="generate"
        tagBlockFeature="generate"
        allowQueue
      />
    </>
  );
}

type WorkbenchPanelProps = {
  openSettings: () => void;
  settingsId: string;
};

function WorkbenchReferenceCard({ preciseSupported, vibeSupported, onOpen }: {
  preciseSupported: boolean;
  vibeSupported: boolean;
  onOpen: (kind: ReferencePresetKind) => void;
}) {
  const language = useAppStore((state) => state.settings?.language);
  const vibeImages = useAppStore((state) => state.vibeImages);
  const preciseReferences = useAppStore((state) => state.preciseReferences);
  const updateVibeImage = useAppStore((state) => state.updateVibeImage);
  const updatePreciseReference = useAppStore((state) => state.updatePreciseReference);
  const { prompt } = getGeneratePanelText(language);
  const headingId = useId();
  const groups = [
    { kind: "precise", supported: preciseSupported, label: prompt.preciseReference, icon: "◇", images: preciseReferences, update: updatePreciseReference },
    { kind: "vibe", supported: vibeSupported, label: prompt.vibeTransfer, icon: "◒", images: vibeImages, update: updateVibeImage },
  ] as const;

  return (
    <section className="workbench-reference-card" aria-labelledby={headingId}>
      <h3 id={headingId} className="prompt-group-heading">{desktopUiText(language, "prompt.groupReferences")}</h3>
      {groups.map(({ kind, supported, label, icon, images, update }) => supported && (
        <div className="workbench-reference-group" key={kind}>
          <Button onClick={() => onOpen(kind)}>
            <IconText icon={icon}>{label}{images.length > 0 ? ` · ${images.length}` : ""}</IconText>
          </Button>
          {images.length > 0 && (
            <ul className="workbench-reference-images">
              {images.map((image, index) => (
                <li key={image.id}>
                  <ReferenceImagePreview
                    image={image}
                    label={desktopUiFormat(language, "reference.useInGeneration", { kind: label, index: index + 1 })}
                    onEnabledChange={(enabled) => update(image.id, { enabled })}
                  />
                  {image.note && <p className="reference-preset-note">{image.note}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </section>
  );
}

function WorkbenchSettingsCard({ id, children, costQuote, showReferences = false }: {
  id: string;
  children: React.ReactNode;
  costQuote: FeatureCostQuote | null;
  showReferences?: boolean;
}) {
  const language = useAppStore((state) => state.settings?.language);
  const model = useAppStore((state) => state.params.model);
  const preciseSupported = showReferences && supportsNAIPreciseReference(model);
  const vibeSupported = showReferences && supportsNAIVibeTransfer(model);
  const hasReferences = preciseSupported || vibeSupported;
  const popoverRef = useRef<HTMLDivElement>(null);
  useEscapeToClose(popoverRef, () => popoverRef.current?.hidePopover());
  const [open, setOpen] = useState(false);
  const [referenceKind, setReferenceKind] = useState<ReferencePresetKind | null>(null);

  return (
    <>
      <div
        ref={popoverRef}
        id={id}
        popover="manual"
        className={clsx("workbench-settings-popover", hasReferences && "with-references")}
        onToggle={(event) => {
          if (event.target === event.currentTarget) setOpen(event.newState === "open");
        }}
      >
        <section className="workbench-settings-card" aria-labelledby={`${id}-toggle`}>
          <header className="workbench-settings-header">
            {open && costQuote && <FeatureCostCard {...costQuote} compact />}
            <Button
              type="button"
              variant="ghost"
              className="workbench-settings-close"
              popoverTarget={id}
              popoverTargetAction="hide"
              aria-label={desktopUiText(language, "common.close")}
            >
              <Icon name="close" />
            </Button>
          </header>
          {open && children}
        </section>
        {open && hasReferences && (
          <WorkbenchReferenceCard
            preciseSupported={preciseSupported}
            vibeSupported={vibeSupported}
            onOpen={setReferenceKind}
          />
        )}
      </div>
      {referenceKind && <ReferenceImageModal kind={referenceKind} onClose={() => setReferenceKind(null)} />}
    </>
  );
}

// ── I2I panel ─────────────────────────────────────────────────────────────────
function I2IPanel({ openSettings, settingsId }: WorkbenchPanelProps) {
  const language = useAppStore((state) => state.settings?.language);
  const i2iParams = useAppStore((state) => state.i2iParams);
  const batchCount = useAppStore((state) => state.batchCount);
  const model = useAppStore((state) => state.params.model);
  const setI2IParam = useAppStore((state) => state.setI2IParam);
  const i2iSourceMode = useAppStore((state) => state.i2iSourceMode);
  const setI2ISourceMode = useAppStore((state) => state.setI2ISourceMode);
  const generateI2I = useAppStore((state) => state.generateI2I);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);
  return (
    <>
      <WorkbenchSettingsCard id={settingsId} costQuote={{ feature: "i2i" }} showReferences>
        <WorkbenchImageUpload allowWorkbenchSelection />
        <div className="field">
          <span>{t("inpaint.nextSource")}</span>
          <div className="mode-buttons i2i-source-policy" role="group" aria-label={t("inpaint.nextSourceLabel")}>
            <Button variant={i2iSourceMode === "original" ? "primary" : "secondary"} onClick={() => setI2ISourceMode("original")}>{t("inpaint.sourceOriginal")}</Button>
            <Button variant={i2iSourceMode === "latest" ? "primary" : "secondary"} onClick={() => setI2ISourceMode("latest")}>{t("inpaint.sourceLatest")}</Button>
          </div>
          <small className="field-hint">{t("i2i.sourceHint")}</small>
        </div>
        <SliderInput label={t("i2i.strength")} value={i2iParams.strength} min={0} max={1} step={0.01} onChange={(v) => setI2IParam("strength", v)} />
        <NumberInput label={t("i2i.extraNoiseSeed")} value={i2iParams.extraNoiseSeed} min={0} onChange={(v) => setI2IParam("extraNoiseSeed", v)} />
        <WorkbenchGenerationSettings imageToImage>
          <GenerationOutputFields />
        </WorkbenchGenerationSettings>
      </WorkbenchSettingsCard>
      <div className="panel-scroll">
        <WorkbenchPrompts />
      </div>
      <AccountAndRunButton
        label={batchCount > 1 ? f("generate.batchRun", { count: batchCount }) : t("i2i.run")}
        onRun={() => void generateI2I()}
        openSettings={openSettings}
        model={model}
        showSeedControl
        orientationControl="i2i"
        tagBlockFeature="i2i"
      />
    </>
  );
}

// ── Inpaint panel ─────────────────────────────────────────────────────────────
function InpaintPanel({ openSettings, settingsId }: WorkbenchPanelProps) {
  const language = useAppStore((state) => state.settings?.language);
  const workbenchImage = useAppStore((state) => state.workbenchImage);
  const inpaintSourceMode = useAppStore((state) => state.inpaintSourceMode);
  const setInpaintSourceMode = useAppStore((state) => state.setInpaintSourceMode);
  const inpaintPositivePrompt = useAppStore((state) => state.inpaintPositivePrompt);
  const setInpaintPositivePrompt = useAppStore((state) => state.setInpaintPositivePrompt);
  const inpaintModel = useAppStore((state) => state.inpaintModel);
  const setInpaintModel = useAppStore((state) => state.setInpaintModel);
  const inpaintStrength = useAppStore((state) => state.inpaintStrength);
  const setInpaintStrength = useAppStore((state) => state.setInpaintStrength);
  const brushSize = useAppStore((state) => state.brushSize);
  const setBrushSize = useAppStore((state) => state.setBrushSize);
  const brushOpacity = useAppStore((state) => state.brushOpacity);
  const setBrushOpacity = useAppStore((state) => state.setBrushOpacity);
  const brushColor = useAppStore((state) => state.brushColor);
  const setBrushColor = useAppStore((state) => state.setBrushColor);
  const brushMode = useAppStore((state) => state.brushMode);
  const setBrushMode = useAppStore((state) => state.setBrushMode);
  const brushShape = useAppStore((state) => state.brushShape);
  const setBrushShape = useAppStore((state) => state.setBrushShape);
  const clearInpaintMask = useAppStore((state) => state.clearInpaintMask);
  const inpaint = useAppStore((state) => state.inpaint);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  return (
    <>
      <WorkbenchSettingsCard id={settingsId} costQuote={{ feature: "inpaint" }}>
        <WorkbenchImageUpload />
        <div className="field">
          <span>{t("inpaint.nextSource")}</span>
          <div className="mode-buttons i2i-source-policy" role="group" aria-label={t("inpaint.nextSourceLabel")}>
            <Button variant={inpaintSourceMode === "original" ? "primary" : "secondary"} onClick={() => void setInpaintSourceMode("original")}>{t("inpaint.sourceOriginal")}</Button>
            <Button variant={inpaintSourceMode === "latest" ? "primary" : "secondary"} onClick={() => void setInpaintSourceMode("latest")}>{t("inpaint.sourceLatest")}</Button>
          </div>
          <small className="field-hint">{t("inpaint.sourceHint")}</small>
        </div>
        <Button
          className="full"
          variant="ghost"
          onClick={() => {
            setInpaintModel("nai-diffusion-5-full-inpainting");
            setInpaintStrength(1);
            setBrushSize(4);
            setBrushOpacity(0.55);
            setBrushColor("#ffffff");
            setBrushMode("paint");
            setBrushShape("round");
          }}
        >
          <IconText icon={<Icon name="refresh" />}>{t("inpaint.restoreDefaults")}</IconText>
        </Button>
        <SliderInput label={t("inpaint.strength")} value={inpaintStrength} min={0.1} max={1} step={0.01} onChange={setInpaintStrength} />
        <small className={clsx(
          "field-hint inpaint-strength-hint",
          inpaintStrength < 0.6 && "warning",
        )}>
          {t(
            inpaintStrength < 0.6
              ? "inpaint.strengthLowHint"
              : inpaintStrength > 0.9
                ? "inpaint.strengthFullHint"
                : "inpaint.strengthHighHint",
          )}
        </small>
        <SliderInput
          label={t("inpaint.brushSize")}
          value={brushSize}
          min={INPAINT_BRUSH_SLIDER_MIN}
          max={INPAINT_BRUSH_SLIDER_MAX}
          step={1}
          onChange={setBrushSize}
        />
        <SliderInput label={t("inpaint.brushOpacity")} value={brushOpacity} min={0.05} max={1} step={0.01} onChange={setBrushOpacity} />
        <div className="field inpaint-color-field">
          <span>{t("inpaint.brushColor")}</span>
          <div className="inpaint-color-palette" role="group" aria-label={t("inpaint.brushColor")}>
            {["#ffffff", "#000000", "#ef4444", "#7c3aed", "#06b6d4", "#22c55e", "#f59e0b"].map((color) => <button key={color} type="button" className={brushColor === color ? "active" : ""} style={{ backgroundColor: color }} aria-label={`${t("inpaint.brushColor")} ${color}`} aria-pressed={brushColor === color} title={color} onClick={() => setBrushColor(color)} />)}
          </div>
        </div>
        <div className="mode-buttons">
          <Button variant={brushMode === "paint" ? "primary" : "secondary"} onClick={() => setBrushMode("paint")}>
            <IconText icon={<Icon name="brush" />}>{t("inpaint.paintBrush")}</IconText>
          </Button>
          <Button variant={brushMode === "erase" ? "primary" : "secondary"} onClick={() => setBrushMode("erase")}>
            <IconText icon={<Icon name="eraser" />}>{t("inpaint.eraser")}</IconText>
          </Button>
        </div>
        <div className="mode-buttons inpaint-shape-panel-buttons">
          <Button variant={brushShape === "round" ? "primary" : "secondary"} onClick={() => setBrushShape("round")}>
            <span className="inpaint-shape-button-label"><span className="inpaint-shape-swatch round" />{t("inpaint.roundBrush")}</span>
          </Button>
          <Button variant={brushShape === "square" ? "primary" : "secondary"} onClick={() => setBrushShape("square")}>
            <span className="inpaint-shape-button-label"><span className="inpaint-shape-swatch square" />{t("inpaint.squareBrush")}</span>
          </Button>
        </div>
        <small className="field-hint">{t("inpaint.precisionHint")}</small>
        <Button className="full" onClick={clearInpaintMask}>
          <IconText icon={<Icon name="clear" />}>{t("inpaint.clearMask")}</IconText>
        </Button>
        <WorkbenchGenerationSettings
          modelGroup={{
            title: t("inpaint.model"),
            content: (
              <div className="field prompt-model-field">
                <SelectMenuCompat aria-label={t("inpaint.model")} value={inpaintModel} onChange={(e) => setInpaintModel(e.target.value as typeof inpaintModel)}>
                  {NAI_INPAINT_MODELS.map((m) => (
                    <option value={m.value} key={m.value}>{localizedDesktopOptionLabel(language, m.value, m.label)}</option>
                  ))}
                </SelectMenuCompat>
              </div>
            ),
          }}
          sizeGroup={{
            title: t("prompt.groupSize"),
            content: (
              <div className="workbench-size-summary">
                <Icon name="image" />
                <span>{t("inpaint.sourceSizeLocked")}</span>
                {workbenchImage && <strong>{workbenchImage.width}×{workbenchImage.height}</strong>}
              </div>
            ),
          }}
        />
      </WorkbenchSettingsCard>
      <div className="panel-scroll">
        <WorkbenchPrompts
          promptOverride={{
            value: inpaintPositivePrompt,
            onChange: setInpaintPositivePrompt,
            placeholder: t("inpaint.positivePlaceholder"),
          }}
        />
      </div>
      <AccountAndRunButton label={t("inpaint.run")} onRun={() => void inpaint()} openSettings={openSettings} showSeedControl tagBlockFeature="inpaint" />
    </>
  );
}

// ── Upscale panel ─────────────────────────────────────────────────────────────
function UpscalePanel({ openSettings }: { openSettings: () => void }) {
  const language = useAppStore((state) => state.settings?.language);
  const workbenchImage = useAppStore(selectWorkbenchSource);
  const scale = useAppStore((state) => state.upscaleScale);
  const setScale = useAppStore((state) => state.setUpscaleScale);
  const upscale = useAppStore((state) => state.upscaleCurrentImage);
  const preparedSize = workbenchImage
    ? fitSizeWithinPixels(workbenchImage.width, workbenchImage.height, MAX_NAI_UPSCALE_INPUT_PIXELS)
    : null;
  const outputSize = preparedSize
    ? { width: preparedSize.width * scale, height: preparedSize.height * scale }
    : null;
  const outputTooLarge = Boolean(
    outputSize &&
      (outputSize.width > MAX_NAI_UPSCALE_OUTPUT_DIMENSION ||
        outputSize.height > MAX_NAI_UPSCALE_OUTPUT_DIMENSION),
  );
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);
  const outputLimitReason = outputTooLarge && outputSize
    ? f("upscale.outputLimit", { output: `${outputSize.width}×${outputSize.height}`, limit: `${MAX_NAI_UPSCALE_OUTPUT_DIMENSION}×${MAX_NAI_UPSCALE_OUTPUT_DIMENSION}` })
    : "";
  return (
    <>
      <div className="panel-scroll">
        <WorkbenchImageUpload />
        <small className="field-hint">{t("upscale.explain")}</small>
        <div className="scale-buttons">
          <Button variant={scale === 2 ? "primary" : "secondary"} onClick={() => setScale(2)}>2×</Button>
          <Button variant={scale === 4 ? "primary" : "secondary"} onClick={() => setScale(4)}>4×</Button>
        </div>
        {workbenchImage && (
          <div className={clsx("info-card", (preparedSize?.resized || outputTooLarge) && "limit-card")}>
            <strong>{t("upscale.sizeEstimate")}</strong>
            <span>
              {preparedSize?.resized
                ? `${workbenchImage.width}×${workbenchImage.height} → ${t("upscale.preResize")} ${preparedSize.width}×${preparedSize.height} → ${preparedSize.width * scale}×${preparedSize.height * scale}`
                : `${workbenchImage.width}×${workbenchImage.height} → ${workbenchImage.width * scale}×${workbenchImage.height * scale}`}
            </span>
            {preparedSize?.resized ? (
              <small>{t("upscale.resizeHint")}</small>
            ) : null}
            {outputTooLarge ? <small>{outputLimitReason}</small> : null}
          </div>
        )}
        <FeatureCostCard label={t("cost.beforeRun")} feature="upscale" />
      </div>
      <AccountAndRunButton
        label={f("upscale.run", { scale })}
        onRun={() => void upscale()}
        openSettings={openSettings}
        disabled={outputTooLarge}
        disabledReason={outputLimitReason}
      />
    </>
  );
}

const enhancePresets = [
  { strength: 0.2, noise: 0 },
  { strength: 0.4, noise: 0 },
  { strength: 0.5, noise: 0 },
  { strength: 0.6, noise: 0 },
  { strength: 0.7, noise: 0.1 },
];

function EnhancePanel({ openSettings, settingsId }: WorkbenchPanelProps) {
  const language = useAppStore((state) => state.settings?.language);
  const workbenchImage = useAppStore(selectWorkbenchSource);
  const params = useAppStore((state) => state.params);
  const batchCount = useAppStore((state) => state.batchCount);
  const generateI2I = useAppStore((state) => state.generateI2I);
  const [magnitude, setMagnitude] = useState(3);
  const [enhanceScale, setEnhanceScale] = useState<1 | 1.5 | "max">(1);
  const [advanced, setAdvanced] = useState(false);
  const [custom, setCustom] = useState(enhancePresets[2]);
  const preset = enhancePresets[magnitude - 1];
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);

  const requestedTarget = workbenchImage
    ? resolveNAIEnhanceOutputSize(workbenchImage.width, workbenchImage.height, enhanceScale, params)
    : null;
  const outputTooLarge = Boolean(enhanceScale === 1.5 && requestedTarget?.exceedsLimit);
  const target = workbenchImage && enhanceScale === 1
    ? adaptiveNAIImageSize(workbenchImage.width, workbenchImage.height, params)
    : requestedTarget;
  const outputLimitReason = outputTooLarge && target
    ? f("enhance.outputLimit", { size: `${target.width}×${target.height}`, pixels: (target.width * target.height).toLocaleString(), limit: NAI_MAX_PIXEL_AREA.toLocaleString() })
    : "";
  const enhancement = target && !outputTooLarge ? {
    size: { width: target.width, height: target.height },
    ...(advanced ? custom : preset),
  } : null;

  return (
    <>
      <div className="panel-scroll">
        <WorkbenchPrompts />
      </div>
      <WorkbenchSettingsCard id={settingsId} costQuote={enhancement && { feature: "i2i", i2iOverrides: enhancement }}>
        <WorkbenchImageUpload />
        {advanced ? (
          <>
            <SliderInput label="Strength" value={custom.strength} min={0} max={1} step={0.01} onChange={(strength) => setCustom({ ...custom, strength })} />
            <SliderInput label="Noise" value={custom.noise} min={0} max={1} step={0.01} onChange={(noise) => setCustom({ ...custom, noise })} />
          </>
        ) : (
          <SliderInput label={t("enhance.magnitude")} value={magnitude} min={1} max={5} step={1} onChange={(value) => {
            setMagnitude(value);
            setCustom(enhancePresets[value - 1]);
          }} />
        )}
        <small className="field-hint">{t("enhance.explain")}</small>
        <Button variant="secondary" aria-expanded={advanced} onClick={() => setAdvanced(!advanced)}>{t(advanced ? "enhance.hideAdvanced" : "enhance.showAdvanced")}</Button>
        <div className="field">
          <span>{t("enhance.scale")}</span>
          <div className="scale-buttons">
            {([1, 1.5, "max"] as const).map((scale) => (
              <Button key={scale} aria-pressed={enhanceScale === scale} variant={enhanceScale === scale ? "primary" : "secondary"} onClick={() => setEnhanceScale(scale)}>
                {scale === "max" ? "Max" : `${scale}×`}
              </Button>
            ))}
          </div>
        </div>
        <WorkbenchGenerationSettings
          sizeGroup={workbenchImage && target ? {
            title: t("enhance.outputSize"),
            content: (
              <>
                <div className="workbench-size-summary">
                  <Icon name="image" />
                  <strong>{workbenchImage.width}×{workbenchImage.height} → {target.width}×{target.height}</strong>
                </div>
                <small className={clsx("field-hint", outputTooLarge && "workbench-size-warning")}>
                  {outputTooLarge ? outputLimitReason : t("enhance.outputHint")}
                </small>
              </>
            ),
          } : null}
        >
          <GenerationOutputFields showFileName />
        </WorkbenchGenerationSettings>
      </WorkbenchSettingsCard>
      <AccountAndRunButton
        label={f(batchCount > 1 ? "enhance.batchRun" : "enhance.run", { scale: enhanceScale === "max" ? "Max" : `${enhanceScale}×`, count: batchCount })}
        onRun={() => void generateI2I(enhancement ?? undefined)}
        openSettings={openSettings}
        showSeedControl
        tagBlockFeature="i2i"
        disabled={outputTooLarge}
        disabledReason={outputLimitReason}
      />
    </>
  );
}

// ── Director Tools panel ──────────────────────────────────────────────────────
function DirectorPanel({ openSettings }: { openSettings: () => void }) {
  const language = useAppStore((state) => state.settings?.language);
  const workbenchImage = useAppStore(selectWorkbenchSource);
  const tool = useAppStore((state) => state.directorTool);
  const setTool = useAppStore((state) => state.setDirectorTool);
  const options = useAppStore((state) => state.augmentOptions);
  const setOption = useAppStore((state) => state.setAugmentOption);
  const run = useAppStore((state) => state.runDirectorTool);
  const preparedSize = workbenchImage
    ? fitSizeWithinPixels(workbenchImage.width, workbenchImage.height, MAX_NAI_DIRECTOR_INPUT_PIXELS)
    : null;
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);
  return (
    <>
      <div className="panel-scroll">
        <WorkbenchImageUpload />
        <div className="director-tools">
          {DIRECTOR_TOOLS.map((item) => (
            <button className={clsx(tool === item.value && "active")} key={item.value} onClick={() => setTool(item.value)}>
              {localizedDesktopOptionLabel(language, item.value, item.label)}
            </button>
          ))}
        </div>
        {tool === "colorize" && (
          <label className="field">
            <span>{t("director.colorizePrompt")}</span>
            <PromptTextarea value={options.colorizePrompt} placeholder={t("director.colorizePlaceholder")} onChange={(value) => setOption("colorizePrompt", value)} />
          </label>
        )}
        {tool === "emotion" && (
          <>
            <label className="field">
              <span>{t("director.emotion")}</span>
              <SelectMenuCompat value={options.emotion} onChange={(e) => setOption("emotion", e.target.value as typeof options.emotion)}>
                {EMOTION_OPTIONS.map((em) => (
                  <option value={em.value} key={em.value}>{localizedDesktopOptionLabel(language, em.value, em.label)}</option>
                ))}
              </SelectMenuCompat>
            </label>
            <SliderInput label={t("director.emotionLevel")} value={options.emotionLevel} min={0} max={5} step={1} onChange={(v) => setOption("emotionLevel", v)} />
          </>
        )}
        <SliderInput label={t("director.defry")} value={options.defry} min={0} max={5} step={1} onChange={(v) => setOption("defry", v)} />
        {workbenchImage && preparedSize?.resized ? (
          <div className="info-card limit-card">
            <strong>{t("director.sizeProtection")}</strong>
            <span>
              {f("director.sizeProtectionPath", {
                source: `${workbenchImage.width}×${workbenchImage.height}`,
                prepared: `${preparedSize.width}×${preparedSize.height}`,
              })}
            </span>
            <small>{t("director.sizeProtectionHint")}</small>
          </div>
        ) : null}
        <FeatureCostCard label={t("cost.beforeRun")} feature="director" />
      </div>
      <AccountAndRunButton label={t("director.run")} onRun={() => void run()} openSettings={openSettings} />
    </>
  );
}

function PostprocessPanel({ openSettings }: { openSettings: () => void }) {
  const [mode, setMode] = useState<"upscale" | "director">("upscale");
  const language = useAppStore((state) => state.settings?.language);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const setActiveCanvasSurface = useAppStore((state) => state.setActiveCanvasSurface);
  useEffect(() => {
    setActiveCanvasSurface(mode === "upscale" ? "postprocess:upscale" : "postprocess:director");
  }, [mode, setActiveCanvasSurface]);
  return (
    <>
      <div className="postprocess-mode-switcher" role="tablist" aria-label={t("postprocess.tools")}>
        <button className={clsx(mode === "upscale" && "active")} onClick={() => setMode("upscale")}>{t("postprocess.upscale")}</button>
        <button className={clsx(mode === "director" && "active")} onClick={() => setMode("director")}>{t("postprocess.director")}</button>
      </div>
      {mode === "upscale"
        ? <UpscalePanel openSettings={openSettings} />
        : <DirectorPanel openSettings={openSettings} />}
    </>
  );
}

// ── Left panel ────────────────────────────────────────────────────────────────
function LeftPanel({ openSettings }: { openSettings: () => void }) {
  const activeTab = useAppStore((state) => state.activeTab);
  const language = useAppStore((state) => state.settings?.language);
  const workbenchSettingsId = useId();
  const tabItems = useMemo(() => getLocalizedTabItems(language), [language]);
  const meta = tabItems.find((item) => item.value === activeTab) ?? tabItems[0];
  return (
    <aside className="left-panel">
      <div className="panel-head">
        <span aria-hidden="true"><Icon name={meta.icon} /></span>
        <div>
          <strong>{meta.title}</strong>
          <small>{meta.desc}</small>
        </div>
        {(isGenerationTab(activeTab) || activeTab === "inpaint") && (
          <button
            id={`${workbenchSettingsId}-toggle`}
            type="button"
            className="workbench-settings-toggle"
            popoverTarget={workbenchSettingsId}
          >
            {desktopUiFormat(language, "workbench.settingsToggle", { title: meta.title })}
          </button>
        )}
      </div>
      {activeTab === "generate" && <GeneratePanel openSettings={openSettings} settingsId={workbenchSettingsId} />}
      {activeTab === "i2i" && <I2IPanel openSettings={openSettings} settingsId={workbenchSettingsId} />}
      {activeTab === "inpaint" && <InpaintPanel openSettings={openSettings} settingsId={workbenchSettingsId} />}
      {activeTab === "enhance" && <EnhancePanel openSettings={openSettings} settingsId={workbenchSettingsId} />}
      {activeTab === "postprocess" && <PostprocessPanel openSettings={openSettings} />}
    </aside>
  );
}

// ── Image canvas (center) ─────────────────────────────────────────────────────
type ViewableImage = { id?: string; fileUrl: string; width: number; height: number };

function clampNumber(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

let sessionWheelScroll = false;
let sessionPixelClarity = false;

function ZoomableImageStage({
  image,
  compareBeforeImage,
  alt,
}: {
  image: ViewableImage;
  compareBeforeImage?: ViewableImage | null;
  alt: string;
}) {
  const shellRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const compareClipRef = useRef<HTMLDivElement>(null);
  const compareDividerRef = useRef<HTMLButtonElement>(null);
  const compareDragRef = useRef(false);
  const compareRectRef = useRef<DOMRect | null>(null);
  const comparePositionRef = useRef(50);
  const pendingComparePositionRef = useRef(50);
  const compareAnimationFrameRef = useRef<number | null>(null);
  const panStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const panMovedRef = useRef(false);
  const [{ zoom, pan }, setView] = useState<ImageView>({ zoom: 1, pan: { x: 0, y: 0 } });
  const [shellSize, setShellSize] = useState({ width: 0, height: 0 });
  const [intrinsicSize, setIntrinsicSize] = useState({ width: 0, height: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [scrollMode, setScrollMode] = useState(sessionWheelScroll);
  const [density, setDensity] = useState(() => window.devicePixelRatio || 1);
  useEffect(() => {
    const mq = matchMedia(`(resolution: ${density}dppx)`);
    const update = () => setDensity(window.devicePixelRatio || 1);
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, [density]);
  const [pixelClarity, setPixelClarity] = useState(sessionPixelClarity);
  const [compareEnabled, setCompareEnabled] = useState(Boolean(compareBeforeImage));
  const language = useAppStore((state) => state.settings?.language);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const canCompare = Boolean(compareBeforeImage?.fileUrl);
  const frameSize = useMemo(() => {
    const shellWidth = shellSize.width;
    const shellHeight = shellSize.height;
    const imageWidth = Math.max(1, intrinsicSize.width || image.width || 1);
    const imageHeight = Math.max(1, intrinsicSize.height || image.height || 1);
    if (shellWidth <= 0 || shellHeight <= 0) return undefined;
    const aspect = imageWidth / imageHeight;
    let width = shellWidth;
    let height = width / aspect;
    if (height > shellHeight) {
      height = shellHeight;
      width = height * aspect;
    }
    return { width, height };
  }, [image.height, image.width, intrinsicSize.height, intrinsicSize.width, shellSize.height, shellSize.width]);

  useEffect(() => {
    setView({ zoom: 1, pan: { x: 0, y: 0 } });
    comparePositionRef.current = 50;
    pendingComparePositionRef.current = 50;
    if (compareAnimationFrameRef.current !== null) {
      cancelAnimationFrame(compareAnimationFrameRef.current);
      compareAnimationFrameRef.current = null;
    }
    if (compareClipRef.current) compareClipRef.current.style.clipPath = "inset(0 0 0 50%)";
    if (compareDividerRef.current) compareDividerRef.current.style.left = "50%";
    setCompareEnabled(Boolean(compareBeforeImage));
    setIntrinsicSize({ width: 0, height: 0 });
  }, [image.fileUrl, compareBeforeImage?.fileUrl]);

  useEffect(() => {
    const element = shellRef.current;
    if (!element) return;
    const update = () => {
      const rect = element.getBoundingClientRect();
      setShellSize({ width: rect.width, height: rect.height });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => () => {
    if (compareAnimationFrameRef.current !== null) {
      cancelAnimationFrame(compareAnimationFrameRef.current);
    }
  }, []);

  function clampPanForZoom(nextPan: { x: number; y: number }, nextZoom: number) {
    if (!frameSize || shellSize.width <= 0 || shellSize.height <= 0) return nextPan;
    const baseLeft = (shellSize.width - frameSize.width) / 2;
    const baseTop = (shellSize.height - frameSize.height) / 2;
    const scaledWidth = frameSize.width * nextZoom;
    const scaledHeight = frameSize.height * nextZoom;
    const minX = Math.min(frameSize.width - scaledWidth, shellSize.width - baseLeft - scaledWidth);
    const maxX = Math.max(0, -baseLeft);
    const minY = Math.min(frameSize.height - scaledHeight, shellSize.height - baseTop - scaledHeight);
    const maxY = Math.max(0, -baseTop);
    return {
      x: clampNumber(nextPan.x, minX, maxX),
      y: clampNumber(nextPan.y, minY, maxY),
    };
  }

  function updateComparePosition(clientX: number) {
    const rect = compareRectRef.current ?? frameRef.current?.getBoundingClientRect();
    if (!rect) return;
    const next = ((clientX - rect.left) / Math.max(1, rect.width)) * 100;
    pendingComparePositionRef.current = clampNumber(next, 0, 100);
    if (compareAnimationFrameRef.current !== null) return;
    compareAnimationFrameRef.current = requestAnimationFrame(() => {
      const position = pendingComparePositionRef.current;
      comparePositionRef.current = position;
      if (compareClipRef.current) {
        compareClipRef.current.style.clipPath = `inset(0 0 0 ${position}%)`;
      }
      if (compareDividerRef.current) {
        compareDividerRef.current.style.left = `${position}%`;
      }
      compareAnimationFrameRef.current = null;
    });
  }

  function beginCompareDragging(event: React.PointerEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    compareDragRef.current = true;
    compareRectRef.current = frameRef.current?.getBoundingClientRect() ?? null;
    event.currentTarget.setPointerCapture(event.pointerId);
    updateComparePosition(event.clientX);
  }

  function moveCompareDivider(event: React.PointerEvent<HTMLButtonElement>) {
    if (compareDragRef.current) updateComparePosition(event.clientX);
  }

  function stopCompareDragging(event: React.PointerEvent<HTMLButtonElement>) {
    compareDragRef.current = false;
    compareRectRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  useEffect(() => {
    const element = shellRef.current;
    if (!element || !frameSize) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (scrollMode) {
        if (event.ctrlKey || event.metaKey) return;
        const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1;
        element.scrollTop += event.deltaY * unit;
        element.scrollLeft += event.deltaX * unit;
        return;
      }
      if (event.deltaY === 0) return;
      const shell = element.getBoundingClientRect();
      const anchor = {
        x: event.clientX - shell.left - (shellSize.width - frameSize.width) / 2,
        y: event.clientY - shell.top - (shellSize.height - frameSize.height) / 2,
      };
      const factor = event.deltaY < 0 ? 1.16 : 1 / 1.16;
      setView(view => zoomImageAt(view, anchor, factor));
    };
    // React's delegated wheel listener is passive and cannot cancel scrolling.
    element.addEventListener("wheel", handleWheel, { passive: false });
    return () => element.removeEventListener("wheel", handleWheel);
  }, [frameSize, shellSize.width, shellSize.height, scrollMode]);

  const nativeWidth = (intrinsicSize.width || image.width) / density;
  const nativeHeight = (intrinsicSize.height || image.height) / density;
  useEffect(() => {
    const shell = shellRef.current;
    if (shell) shell.scrollLeft = scrollMode ? (shell.scrollWidth - shell.clientWidth) / 2 : 0;
  }, [scrollMode, image.fileUrl, nativeWidth, shellSize.width]);
  useEffect(() => { if (shellRef.current) shellRef.current.scrollTop = 0; }, [scrollMode, image.fileUrl]);

  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    event.currentTarget.focus({preventScroll:true});
    panMovedRef.current = false;
    if (!scrollMode && zoom <= 1) return;
    if (event.button !== 0 && event.button !== 1) return;
    const target = event.target as HTMLElement;
    if (target.closest("button")) return;
    if (scrollMode && !frameRef.current?.contains(target)) return;
    panStartRef.current = {
      x: event.clientX, y: event.clientY,
      panX: scrollMode ? event.currentTarget.scrollLeft : pan.x,
      panY: scrollMode ? event.currentTarget.scrollTop : pan.y,
    };
  }

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!panStartRef.current) return;
    const start = panStartRef.current;
    if (!panMovedRef.current) {
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < 4) return;
      panMovedRef.current = true;
      setIsPanning(true);
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    event.preventDefault();
    if (scrollMode) {
      event.currentTarget.scrollLeft = start.panX + start.x - event.clientX;
      event.currentTarget.scrollTop = start.panY + start.y - event.clientY;
      return;
    }
    setView(view => ({ ...view, pan: clampPanForZoom({
      x: start.panX + event.clientX - start.x,
      y: start.panY + event.clientY - start.y,
    }, view.zoom) }));
  }

  function stopPanning(event: React.PointerEvent<HTMLDivElement>) {
    setIsPanning(false);
    panStartRef.current = null;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Pointer capture may already be released when the pointer leaves the app window.
    }
  }

  return (
    <div className={clsx("image-stage", canCompare && "has-compare-toolbar")}>
      <div className="image-viewer-toolbar">
          <button type="button" role="switch" className="reference-image-switch" aria-checked={pixelClarity} aria-label={t("viewer.pixelClarity")}
            onClick={() => { sessionPixelClarity = !pixelClarity; setPixelClarity(sessionPixelClarity); }}>
            <span className="viewer-switch-label">{t(pixelClarity ? "viewer.pixelClarity" : "viewer.pixelSmooth")}</span><span aria-hidden="true" className="reference-image-switch-track" />
          </button>
          <button type="button" role="switch" className="reference-image-switch" aria-checked={scrollMode} aria-label={t("viewer.wheelScroll")}
            onClick={() => { sessionWheelScroll = !scrollMode; setScrollMode(sessionWheelScroll); }}>
            <span className="viewer-switch-label">{t(scrollMode ? "viewer.wheelScroll" : "viewer.wheelZoom")}</span><span aria-hidden="true" className="reference-image-switch-track" />
          </button>
          {canCompare && <button
            type="button"
            className={clsx("btn btn-ghost btn-mini", compareEnabled && "active")}
            onClick={() => setCompareEnabled((value) => !value)}
          >
            {t("viewer.compare")}
          </button>}
        </div>
      <div
        ref={shellRef}
        tabIndex={0}
        aria-label={alt}
        onKeyDown={event=>{
          if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
          if ((event.target as HTMLElement).closest('input,textarea,button,[contenteditable="true"]')) return;
          const delta=event.key==='ArrowRight'||event.key==='ArrowDown'?1:event.key==='ArrowLeft'||event.key==='ArrowUp'?-1:0;
          if(!delta||!image.id)return;
          const state=useAppStore.getState();
          if(!state.history.some(item=>item.id===image.id))return;
          event.preventDefault();event.stopPropagation();
          const next=adjacentPreviewImage(state.history,image.id,delta);if(next)state.selectImage(next);
        }}
        className={clsx("zoom-frame-shell", scrollMode && "native-scroll", !scrollMode && zoom > 1 && "is-zoomed", isPanning && "is-panning")}
        onMouseDown={event => {
          if (!(event.target as HTMLElement).closest("button")) event.preventDefault();
        }}
        onDragStartCapture={event => {
          event.preventDefault();
          event.stopPropagation();
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={stopPanning}
        onPointerCancel={stopPanning}
        onLostPointerCapture={stopPanning}
        onPointerLeave={event => { if (!panMovedRef.current) stopPanning(event); }}
        onAuxClick={(event) => event.preventDefault()}
      >
        <div
          ref={frameRef}
          className={clsx("zoom-frame", pixelClarity && "is-pixel-clear", compareEnabled && canCompare && "is-comparing")}
          onDoubleClick={event => {
            if (event.button !== 0 || panMovedRef.current || (event.target as HTMLElement).closest("button")) return;
            event.preventDefault();
            event.stopPropagation();
            void window.naiDesktop.openImage(image.fileUrl).then(result => {
              if (!result.ok) useAppStore.getState().setToast(result.message || t("viewer.openFailed"));
            }).catch(error => useAppStore.getState().setToast(`${t("viewer.openFailed")} ${String(error)}`));
          }}
          title={t("viewer.openHint")}
          style={scrollMode ? { width: nativeWidth, height: nativeHeight } : { ...frameSize, transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
        >
          {compareEnabled && canCompare ? (
            <>
              <img className="zoom-image" src={compareBeforeImage!.fileUrl} alt={t("viewer.beforeAlt")} draggable={false} />
              <div ref={compareClipRef} className="compare-after-clip" style={{ clipPath: "inset(0 0 0 50%)" }}>
                <img
                  className="zoom-image zoom-image-absolute"
                  src={image.fileUrl}
                  alt={t("viewer.afterAlt")}
                  draggable={false}
                  onLoad={(event) => {
                    const { naturalWidth, naturalHeight } = event.currentTarget;
                    if (naturalWidth > 0 && naturalHeight > 0) setIntrinsicSize({ width: naturalWidth, height: naturalHeight });
                  }}
                  onError={() => {
                    if (image.id) void useAppStore.getState().dropMissingImage(image.id);
                  }}
                />
              </div>
              <button
                ref={compareDividerRef}
                type="button"
                className="compare-divider"
                style={{ left: "50%" }}
                onPointerDown={beginCompareDragging}
                onPointerMove={moveCompareDivider}
                onPointerUp={stopCompareDragging}
                onPointerCancel={stopCompareDragging}
                aria-label={t("viewer.compareDividerLabel")}
                title={t("viewer.compareDividerLabel")}
              >
                <span />
              </button>
            </>
          ) : (
            <img
              className="zoom-image"
              src={image.fileUrl}
              alt={alt}
              draggable={false}
              title={t("viewer.openHint")}
              onLoad={(event) => {
                const { naturalWidth, naturalHeight } = event.currentTarget;
                if (naturalWidth > 0 && naturalHeight > 0) setIntrinsicSize({ width: naturalWidth, height: naturalHeight });
              }}
              onError={() => {
                if (image.id) void useAppStore.getState().dropMissingImage(image.id);
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function ImageCanvas() {
  const currentImage = useAppStore(state => state.activeTab === "enhance" && !state.browsingEnhanceOutput ? state.enhanceImage : state.currentImage);
  const comparisonBeforeImage = useAppStore((state) => state.comparisonBeforeImage);
  const comparisonSurface = useAppStore((state) => state.comparisonSurface);
  const activeCanvasSurface = useAppStore((state) => state.activeCanvasSurface);
  const isGenerating = useAppStore((state) => state.isGenerating);
  const generationPreview = useAppStore((state) => state.generationPreview);
  const generationPhase = useAppStore((state) => state.generationPhase);
  const activeTab = useAppStore((state) => state.activeTab);
  const generate = useAppStore((state) => state.generate);
  const settings = useAppStore((state) => state.settings);
  const language = settings?.language;
  const loadWorkbenchFromPath = useAppStore((state) => state.loadWorkbenchFromPath);
  const [dropOver, setDropOver] = useState(false);
  const generationSlotId = useAppStore((state) => state.generationSlotId);
  const selectedGenerationSlotId = useAppStore((state) => state.selectedGenerationSlotId);
  const showGeneration = isGenerating && generationSlotId !== null && selectedGenerationSlotId === generationSlotId;
  const superDrop = settings?.superDrop ?? false;
  const dropEnabled = superDrop || isGenerationTab(activeTab) || activeTab === "postprocess";
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);
  const streamPreviewComplete = generationPhase === "saving" || (generationPreview?.progress ?? 0) >= 1;
  const visibleGenerationPreview = generationPreview;
  const previewComplete = streamPreviewComplete;
  const waitingCopy = generationPhase === "preparing"
    ? { title: t("canvas.preparingTitle"), hint: t("canvas.preparingHint") }
    : generationPhase === "requesting"
      ? { title: t("canvas.requestingTitle"), hint: t("canvas.requestingHint") }
      : generationPhase === "saving"
        ? { title: t("canvas.savingTitle"), hint: t("canvas.savingHint") }
        : { title: t("canvas.generatingTitle"), hint: t("canvas.generatingHint") };
  const comparisonBelongsToActiveTab =
    (isGenerationTab(activeTab) && comparisonSurface?.startsWith("generate:")) ||
    (activeTab === "inpaint" && comparisonSurface === "inpaint") ||
    (activeTab === "postprocess" && comparisonSurface?.startsWith("postprocess:"));

  function handleDragOver(e: React.DragEvent) {
    if (!dropEnabled || !hasDraggedFiles(e.dataTransfer)) return;
    e.preventDefault();
    setDropOver(true);
  }

  async function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDropOver(false);
    if (!dropEnabled) return;
    const filePath = await droppedImagePath(e.dataTransfer);
    if (filePath) {
      void loadWorkbenchFromPath(filePath);
    }
  }

  if (activeTab === "postprocess" && !currentImage && !showGeneration) {
    return (
      <main
        className="canvas-area"
        onDragOver={handleDragOver}
        onDragLeave={() => setDropOver(false)}
        data-image-paste="drop" tabIndex={0} onDrop={handleDrop}
      >
        {dropOver && (
          <div className="superdrop-overlay">
            <span>{t("canvas.dropToLoad")}</span>
          </div>
        )}
        <div className="coming-soon">
          <div className="coming-soon-icon"><Icon name="wand" /></div>
          <h2>{t("postprocess.emptyTitle")}</h2>
          <p>{t("postprocess.emptyHint")}</p>
        </div>
      </main>
    );
  }

  return (
    <main
      className="canvas-area"
      onDragOver={handleDragOver}
      onDragLeave={() => setDropOver(false)}
      data-image-paste="drop" tabIndex={0} onDrop={handleDrop}
    >
      {dropOver && (
        <div className="superdrop-overlay">
          <span>{t("canvas.dropToLoad")}</span>
        </div>
      )}
      {showGeneration && (
        <div
          className={clsx(
            "generating-overlay",
            visibleGenerationPreview?.imageDataUrl ? "has-stream-preview" : "is-waiting",
          )}
          aria-live="polite"
        >
          {visibleGenerationPreview?.imageDataUrl ? (
            <>
              <div className="generation-stream-frame">
                <img src={visibleGenerationPreview.imageDataUrl} alt={t("canvas.streamingTitle")} />
              </div>
              <div className="generation-stream-status">
                <strong>{previewComplete ? t("canvas.savingTitle") : t("canvas.streamingTitle")}</strong>
                <small>
                  {previewComplete
                    ? t("canvas.savingHint")
                    : f("canvas.streamingProgress", {
                        current: visibleGenerationPreview.currentStep ?? 0,
                        total: visibleGenerationPreview.totalSteps ?? 0,
                        percent: Math.round(visibleGenerationPreview.progress * 100),
                      })}
                </small>
                <span aria-hidden="true">
                  <i style={{ width: `${Math.round(visibleGenerationPreview.progress * 100)}%` }} />
                </span>
              </div>
            </>
          ) : (
            <div className="generation-wait-card">
              <div className="spinner" />
              <div className="generation-wait-copy">
                <strong>{waitingCopy.title}</strong>
                <small>{waitingCopy.hint}</small>
              </div>
              <span className="generation-wait-track" aria-hidden="true"><i /></span>
            </div>
          )}
        </div>
      )}
      {!currentImage && !showGeneration && activeTab !== "enhance" && (
        <button className="empty-canvas" disabled={isGenerating} onClick={() => void generate()}>
          <span className="empty-illustration" aria-hidden="true">
            <span className="empty-orb empty-orb-a" />
            <span className="empty-orb empty-orb-b" />
            <span className="empty-gem"><Icon name="sparkles" /></span>
          </span>
          <strong>{t("canvas.emptyTitle")}</strong>
          <span>{t("canvas.emptyHint")}</span>
          <span className="empty-shortcuts">
            <span>{t("canvas.shortcutAutocomplete")}</span>
            <span>{dropEnabled ? t("canvas.shortcutDrop") : t("canvas.shortcutApiOnly")}</span>
            <span>{t("canvas.shortcutReuse")}</span>
          </span>
        </button>
      )}
      {currentImage && !showGeneration && <ZoomableImageStage
        image={currentImage}
        compareBeforeImage={comparisonBelongsToActiveTab && comparisonSurface === activeCanvasSurface ? comparisonBeforeImage : null}
        alt={t("canvas.resultAlt")}
      />}
    </main>
  );
}

type ProxyPreset = "auto" | "custom" | "direct";

function proxyPresetFor(mode: AppSettings["proxyMode"], value: string): ProxyPreset {
  if (mode === "auto" || mode === "direct") return mode;
  if (mode === "http" || mode === "socks" || mode === "custom") return "custom";
  return value.trim() ? "custom" : "direct";
}

function ProxyPresetControl({ mode, value, onChange }: {
  mode: AppSettings["proxyMode"];
  value: string;
  onChange: (mode: AppSettings["proxyMode"], value: string) => void | Promise<void>;
}) {
  const [preset, setPreset] = useState<ProxyPreset>(() => proxyPresetFor(mode, value));
  const presetRequest = useRef(0);
  const presetPending = useRef(false);
  const custom = useCommittedText(value, next => onChange("custom", next), {
    onError: message => useAppStore.getState().setToast(message),
  });
  const customValue = custom.draft;
  const language = useAppStore((state) => state.settings?.language);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);

  useEffect(() => {
    if (!presetPending.current) setPreset(proxyPresetFor(mode, value));
  }, [mode, value]);

  async function selectPreset(next: ProxyPreset) {
    const request = ++presetRequest.current;
    presetPending.current = true;
    setPreset(next);
    const nextValue = next === "custom" ? customValue : "";
    try {
      await onChange(next, nextValue);
    } catch (reason) {
      useAppStore.getState().setToast(reason instanceof Error ? reason.message : String(reason));
    } finally {
      if (request === presetRequest.current) presetPending.current = false;
    }
  }

  return (
    <div className="proxy-preset-control">
      <label className="field">
        <span>{t("proxy.label")}</span>
        <SelectMenuCompat value={preset} onChange={(event) => void selectPreset(event.target.value as ProxyPreset)}>
          <option value="auto">{t("proxy.auto")}</option>
          <option value="custom">{t("proxy.custom")}</option>
          <option value="direct">{t("proxy.direct")}</option>
        </SelectMenuCompat>
      </label>
      {preset === "custom" && (
        <label className="field">
          <span>{t("proxy.customLabel")}</span>
          <input
            {...custom.inputProps}
            placeholder={t("proxy.placeholder")}
          />
        </label>
      )}
      <div className={clsx("proxy-current", (preset === "direct" || preset === "auto") && "direct")}>
        <strong>{preset === "auto" ? t("proxy.currentAuto") : preset === "direct" ? t("proxy.currentDirect") : t("proxy.currentProxy")}</strong>
        <code>{preset === "auto" ? t("proxy.autoValue") : preset === "direct" ? t("proxy.directValue") : (preset === "custom" ? customValue : value) || t("proxy.empty")}</code>
      </div>
    </div>
  );
}

function TokenGuideModal({ onClose }: { onClose: () => void }) {
  const [previewImage, setPreviewImage] = useState("");
  const language = useAppStore((state) => state.settings?.language);
  const text = getTokenGuideText(language);
  const steps = text.steps.map((step, index) => ({
    ...step,
    image: `./tutorial/token-step-${index + 1}.webp`,
  }));
  return (
    <AppPortal>
      <div className="modal-backdrop token-guide-backdrop">
        <div className="modal token-guide-modal">
          <header>
            <div>
              <h2>{text.title}</h2>
              <p>{text.subtitle}</p>
            </div>
            <button type="button" aria-label={text.close} onClick={onClose}><Icon name="close" /></button>
          </header>
          <div className="token-guide-body">
            {steps.map((item, index) => (
              <figure className="token-guide-step" key={item.image}>
                <figcaption>
                  <span className="token-guide-number">{index + 1}</span>
                  <div>
                    <strong>{item.title}</strong>
                    <p>{item.description}</p>
                  </div>
                </figcaption>
                <button type="button" className="token-guide-image-button" onClick={() => setPreviewImage(item.image)}>
                  <img src={item.image} alt={`${text.stepAltPrefix} ${text.stepAltSuffix} ${index + 1}: ${item.title}`} loading="lazy" draggable={false} />
                  <span>{text.zoom}</span>
                </button>
              </figure>
            ))}
            <div className="token-guide-warning">
              {text.warning}
            </div>
          </div>
          <footer>
            <Button onClick={() => window.naiDesktop.openExternal(novelAiImageUrl)}>{text.openNovelAi}</Button>
            <Button variant="primary" onClick={onClose}>{text.confirm}</Button>
          </footer>
        </div>
        {previewImage && (
          <div className="token-guide-preview" onMouseDown={() => setPreviewImage("")}>
            <button type="button" aria-label={text.close} onClick={() => setPreviewImage("")}><Icon name="close" /></button>
            <img src={previewImage} alt={text.previewAlt} onMouseDown={(event) => event.stopPropagation()} draggable={false} />
          </div>
        )}
      </div>
    </AppPortal>
  );
}

// ── History panel ─────────────────────────────────────────────────────────────
const OUTPUT_THUMBNAIL_STEP = 102;

function OutputImageStrip() {
  const followGeneratedThumbnail = useAppStore(state => state.followGeneratedThumbnail);
  const setFollowGeneratedThumbnail = useAppStore(state => state.setFollowGeneratedThumbnail);
  const imageList = useAppStore(state => state.history);
  const history = useMemo(() => [...imageList].reverse(), [imageList]);
  const currentImage = useAppStore(state => state.currentImage);
  const isGenerating = useAppStore(state => state.isGenerating);
  const generationSlotId = useAppStore(state => state.generationSlotId);
  const selectedGenerationSlotId = useAppStore(state => state.selectedGenerationSlotId);
  const generationPreview = useAppStore(state => state.generationPreview);
  const generationPhase = useAppStore(state => state.generationPhase);
  const language = useAppStore(state => state.settings?.language);
  const followLabel = desktopUiText(language, "canvas.followGeneratedThumbnail");
  const hasGenerationSlot = isGenerating && generationSlotId !== null;
  const generationSlotInTray = useAppStore(state => state.generationSlotInTray);
  const slotFilename = useAppStore(state => state.generationSlotFilename);
  const slotIndex = useMemo(() => {
    if (!hasGenerationSlot) return -1;
    const file = { filePath: slotFilename ?? "" };
    const index = history.findIndex(item => compareOutputFilenames(file, item) >= 0);
    return index < 0 ? history.length : index;
  }, [hasGenerationSlot, slotFilename, history]);
  const slotOffset = hasGenerationSlot ? 1 : 0;
  const slotSelected = hasGenerationSlot && selectedGenerationSlotId === generationSlotId;
  const slotTitle = desktopUiText(language, generationPhase === "preparing" ? "canvas.preparingTitle"
    : generationPhase === "requesting" ? "canvas.requestingTitle"
    : generationPhase === "saving" ? "canvas.savingTitle" : "canvas.streamingTitle");
  const selectImage = useAppStore(state => state.selectImage);
  const outputDir = useAppStore(state => state.settings?.outputDir);
  const bootDone = useAppStore(state => state.bootDone);
  const activeTab = useAppStore(state => state.activeTab);
  const boxRef = useRef<HTMLButtonElement>(null);
  const redrawBoxRef = useRef<HTMLButtonElement>(null);
  const [dropTarget, setDropTarget] = useState<"temporary" | "inpaint" | null>(null);
  const selectedOutputId = useAppStore(selectedOutputThumbnailId);
  const browsingInpaintOutput = useAppStore(state => state.browsingInpaintOutput);
  useEffect(() => {
    useTemporaryDisplay.setState({ entries: [], focusId: null, lastBrowsedId: null });
  }, [outputDir]);
  const stripRef = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [rename, setRename] = useState<{ id: string; name: string } | null>(null);
  const [renameError, setRenameError] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [dragPreview, setDragPreview] = useState<{ id: string; src: string; name: string; x: number; y: number; width: number; height: number } | null>(null);
  const drag = useRef<{ id: string; filePath: string; pointerId: number; src: string; name: string; x: number; y: number; startX: number; startY: number; offsetX: number; offsetY: number; width: number; height: number; active: boolean } | null>(null);
  const suppressClick = useRef(false);
  const pendingThumbnailFocus = useRef<string | null>(null);
  useEffect(() => { setMenu(null); setRename(null); }, [outputDir]);
  useEffect(() => {
    const close = () => setMenu(null);
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { setMenu(null); if (!renaming) setRename(null); } };
    window.addEventListener("click", close); window.addEventListener("blur", close); window.addEventListener("keydown", escape);
    return () => { window.removeEventListener("click", close); window.removeEventListener("blur", close); window.removeEventListener("keydown", escape); };
  }, [renaming]);
  useEffect(() => {
    const cancel = () => {
      if (drag.current) suppressClick.current = drag.current.active;
      drag.current = null;
      setDropTarget(null);
      setDragPreview(null);
    };
    const targetAt = (x: number, y: number) => {
      for (const [target, ref] of [["temporary", boxRef], ["inpaint", redrawBoxRef]] as const) {
        const bounds = ref.current?.getBoundingClientRect();
        if (bounds && x >= bounds.left && x < bounds.right && y >= bounds.top && y < bounds.bottom) return target;
      }
      return null;
    };
    const finish = (event: PointerEvent) => {
      const gesture = drag.current;
      if (!gesture || event.pointerId !== gesture.pointerId) return;
      if (gesture.active) {
        const target = targetAt(event.clientX, event.clientY);
        if (target === "temporary") addToTemporaryDisplay(gesture.id);
        if (target === "inpaint") void useAppStore.getState().loadWorkbenchFromPath(gesture.filePath, { restoreMetadata: false });
      }
      cancel();
    };
    const move = (event: PointerEvent) => {
      const gesture = drag.current;
      if (!gesture || event.pointerId !== gesture.pointerId) return;
      gesture.x = event.clientX;
      gesture.y = event.clientY;
      if (!gesture.active && Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) > 8) {
        gesture.active = true;
        setMenu(null);
      }
      if (gesture.active) {
        event.preventDefault();
        setDropTarget(targetAt(gesture.x, gesture.y));
        setDragPreview({ id: gesture.id, src: gesture.src, name: gesture.name, x: gesture.x - gesture.offsetX, y: gesture.y - gesture.offsetY, width: gesture.width, height: gesture.height });
      }
    };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") cancel(); };
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("blur", cancel);
    window.addEventListener("keydown", escape);
    return () => {
      cancel();
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("keydown", escape);
    };
  }, [outputDir, activeTab]);
  async function submitRename() {
    if (!rename || renaming) return;
    setRenaming(true); setRenameError("");
    try {
      const result = await window.naiDesktop.renameHistoryItem(rename.id, rename.name);
      if (!result.ok || !result.item) { setRenameError(result.message ?? "重命名失败"); return; }
      const item = result.item;
      useAppStore.setState(state => ({ history: sortHistoryImages(state.history.map(old => old.id === item.id ? item : old)), currentImage: state.currentImage?.id === item.id ? item : state.currentImage }));
      setRename(null);
    } catch (error) { setRenameError(String(error)); } finally { setRenaming(false); }
  }
  const virtualizer = useVirtualizer({ horizontal: true, count: history.length + slotOffset,
    getItemKey: index => index === slotIndex ? generationSlotId! : history[index - (slotIndex >= 0 && index > slotIndex ? 1 : 0)].id,
    getScrollElement: () => stripRef.current, estimateSize: () => OUTPUT_THUMBNAIL_STEP, overscan: 8 });
  const previousLayout = useRef({ history, slotIndex });
  useLayoutEffect(() => {
    const previous = previousLayout.current;
    previousLayout.current = { history, slotIndex };
    const strip = stripRef.current;
    if (!strip || (previous.slotIndex < 0 && slotIndex < 0)) return;
    if (previous.history === history && previous.slotIndex === slotIndex) return;

    // Keep the leftmost visible image at its pixel offset across slot insertion,
    // cancellation and replacement with the saved image.
    const first = Math.floor(strip.scrollLeft / OUTPUT_THUMBNAIL_STEP);
    const oldIndex = first + Number(first === previous.slotIndex);
    const imageIndex = oldIndex - Number(previous.slotIndex >= 0 && oldIndex > previous.slotIndex);
    const anchor = previous.history[imageIndex];
    if (!anchor) return;
    const next = history.findIndex(item => item.id === anchor.id);
    if (next < 0) return;
    const newIndex = next + Number(slotIndex >= 0 && next >= slotIndex);
    strip.scrollLeft += (newIndex - oldIndex) * OUTPUT_THUMBNAIL_STEP;
  }, [history, slotIndex]);
  useEffect(() => {
    if (!bootDone || !outputDir) return;
    useAppStore.setState({ history: [], currentImage: null, comparisonBeforeImage: null });
    void useAppStore.getState().refreshHistory(undefined, true).catch(() => {
      if (useAppStore.getState().settings?.outputDir === outputDir) useAppStore.setState({ history: [], currentImage: null, toast: "无法读取输出目录，请检查目录和访问权限。" });
    });
  }, [bootDone, outputDir]);
  const trayFocusId = useTemporaryDisplay(state => state.focusId);
  useEffect(() => {
    if (!trayFocusId) return;
    useTemporaryDisplay.setState({ focusId: null });
    const index = history.findIndex(item => item.id === trayFocusId);
    if (index < 0) return;
    pendingThumbnailFocus.current = trayFocusId;
    virtualizer.scrollToIndex(index + (slotIndex >= 0 && index >= slotIndex ? 1 : 0), { align: "auto" });
    const button = stripRef.current?.querySelector<HTMLButtonElement>('button[aria-current="true"]');
    if (button) {
      pendingThumbnailFocus.current = null;
      button.focus({ preventScroll: true });
    }
  }, [trayFocusId, history, slotIndex, virtualizer]);
  useEffect(() => {
    // Inserting a generation slot or refreshing history must not move focus.
    const selectedId = slotSelected ? generationSlotId : currentImage?.id;
    const shouldFocus = (selectedId != null && pendingThumbnailFocus.current === selectedId)
      || stripRef.current?.contains(document.activeElement);
    pendingThumbnailFocus.current = shouldFocus ? selectedId ?? null : null;
    const historyIndex = history.findIndex(item => item.id === currentImage?.id);
    const index = slotSelected ? slotIndex : historyIndex + (slotIndex >= 0 && historyIndex >= slotIndex ? 1 : 0);
    if (index >= 0 && !drag.current?.active) {
      virtualizer.scrollToIndex(index, { align: "auto" });
      const button = stripRef.current?.querySelector<HTMLButtonElement>('button[aria-current="true"]');
      if (shouldFocus && button) {
        pendingThumbnailFocus.current = null;
        button.focus({ preventScroll: true });
      }
    }
  }, [currentImage?.id, selectedGenerationSlotId]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (!isWorkbenchTab(activeTab)) return;
      if ((event.target as HTMLElement)?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"], [role="alertdialog"], .modal-overlay')) return;
      if (useAppStore.getState().showSettings || menu || rename) return;
      const delta = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
      if (!delta) return;
      const state = useAppStore.getState();
      const next = adjacentPreviewImage(state.history, state.currentImage?.id, delta);
      if (next) {
        event.preventDefault();
        const focused = document.activeElement;
        if (focused instanceof HTMLElement && stripRef.current?.contains(focused)) {
          pendingThumbnailFocus.current = next.id;
          focused.blur();
        }
        state.selectImage(next);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeTab, menu, rename]);
  async function refreshImages() {
    setMenu(null);
    try { await useAppStore.getState().refreshHistory(undefined, true); }
    catch { useAppStore.getState().setToast("无法读取输出目录，请检查目录和访问权限。"); }
  }
  const menuItem = history.find(item => item.id === menu?.id);
  const menuImage = menuItem ? { filePath: menuItem.filePath, name: menuItem.filePath.split(/[\\/]/).pop() ?? "图片" } : null;
  const hasSourceTray = activeTab === "inpaint" || activeTab === "enhance";
  const browsingEnhanceOutput = useAppStore(state => state.browsingEnhanceOutput);
  const redrawImage = useAppStore(state => state.activeTab === "enhance" ? state.enhanceImage : state.workbenchImage);
  const redrawMask = useAppStore(state => state.inpaintMask);
  const editing = hasSourceTray && !(activeTab === "enhance" ? browsingEnhanceOutput : browsingInpaintOutput);
  const selectGenerationSlot = () => {
    useAppStore.setState({ selectedGenerationSlotId: generationSlotId, browsingEnhanceOutput: activeTab === "enhance", browsingInpaintOutput: activeTab === "inpaint" });
  };
  return <><div className="output-image-strip-row" data-inpaint={hasSourceTray}>
    <TemporaryDisplayBox stripRef={stripRef} key={activeTab} buttonRef={boxRef} targeted={dropTarget === "temporary"}
      pending={hasGenerationSlot && generationSlotInTray
        ? { label: slotTitle, preview: generationPreview, selected: !editing && slotSelected, onSelect: selectGenerationSlot }
        : undefined} />
    {hasSourceTray && <button type="button" ref={redrawBoxRef} className="temporary-display-box inpaint-tray" data-targeted={dropTarget === "inpaint"}
      aria-pressed={editing}
      onClick={() => { useAppStore.setState(activeTab === "enhance" ? { browsingEnhanceOutput: false, selectedGenerationSlotId: null } : { browsingInpaintOutput: false }); }}>
      {redrawImage ? <span className="inpaint-tray-preview">
        <img src={redrawImage.fileUrl} alt="" draggable={false} />
        {activeTab === "inpaint" && redrawMask && <span style={{ maskImage: `url(data:image/png;base64,${redrawMask})` }} />}
      </span> : <Icon name={activeTab === "enhance" ? "sparkles" : "brush"} />}
      <span>{desktopUiText(language, activeTab === "enhance" ? "enhance.tray" : "inpaint.tray")}</span>
    </button>}
    <button type="button" className="output-image-follow-switch" role="switch"
      aria-checked={followGeneratedThumbnail} aria-label={followLabel} title={followLabel}
      onClick={() => setFollowGeneratedThumbnail(!followGeneratedThumbnail)} />
    <div onMouseDown={event => { if (event.button === 0) event.preventDefault(); }} onDragStartCapture={event => { event.preventDefault(); event.stopPropagation(); }} onContextMenu={event => { event.preventDefault(); setMenu({ id: "", x: event.clientX, y: event.clientY }); }} className="output-image-strip" ref={stripRef} aria-label="输出目录图片">
    {history.length + slotOffset ? <div style={{ width: virtualizer.getTotalSize(), height: "100%", position: "relative", flexShrink: 0 }}>{virtualizer.getVirtualItems().map(entry => {
      if (entry.index === slotIndex) return <button type="button" key={generationSlotId}
        className="output-generation-slot" tabIndex={slotSelected || !currentImage ? 0 : -1}
        style={{ position: "absolute", left: entry.start, width: 94, height: "100%" }}
        aria-current={!editing && slotSelected} aria-label={slotTitle} title={slotTitle}
        onContextMenu={event => { event.preventDefault(); event.stopPropagation(); }}
        onPointerDown={event => { if (event.button === 0) { event.preventDefault(); event.currentTarget.focus({ preventScroll: true }); } }}
        onClick={selectGenerationSlot}>
        <OutputGenerationFrame preview={generationPreview} label={slotTitle} />
        <span>{generationPreview && generationPhase === "streaming" ? `${Math.round(generationPreview.progress * 100)}%` : slotTitle}</span>
      </button>;
      const item = history[entry.index - (slotIndex >= 0 && entry.index > slotIndex ? 1 : 0)];
      const name = item.filePath.split(/[\\/]/).pop() ?? "图片";
      return <button type="button" key={item.id} data-thumbnail-id={item.id}
        className={clsx("output-image-thumbnail", dragPreview?.id === item.id && "is-dragging")}
        tabIndex={!slotSelected && item.id === currentImage?.id ? 0 : -1}
        ref={button => {
          if (button && pendingThumbnailFocus.current === item.id) {
            pendingThumbnailFocus.current = null;
            button.focus({ preventScroll: true });
          }
        }}
        style={{ position: "absolute", left: entry.start, width: 94, height: "100%" }} aria-current={item.id === selectedOutputId} title={name} draggable={false}
        onContextMenu={event => { event.preventDefault(); event.stopPropagation(); setMenu({ id: item.id, x: event.clientX, y: event.clientY }); }}
        onPointerDown={event => {
          if (event.button !== 0 || !event.isPrimary) return;
          event.preventDefault();
          event.currentTarget.focus({ preventScroll: true });
          window.getSelection()?.removeAllRanges();
          suppressClick.current = false;
          const bounds = event.currentTarget.getBoundingClientRect();
          drag.current = { id: item.id, filePath: item.filePath, pointerId: event.pointerId, src: item.fileUrl, name, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, offsetX: event.clientX - bounds.left, offsetY: event.clientY - bounds.top, width: bounds.width, height: bounds.height, active: false };
        }}
        onDoubleClick={() => { if (!suppressClick.current) { selectImage(item); useAppStore.setState({ metadataRequest: { filePath: item.filePath }, activeTab: "metadata" }); } }}
        onClick={() => { if (suppressClick.current) { suppressClick.current = false; return; } selectImage(item); }}>
        <img src={item.fileUrl} alt={name} loading="lazy" draggable={false} />
        <span>{name}</span>
      </button>;
    })}</div> : <span className="output-image-strip-empty">输出目录中暂无图片</span>}
    </div>
  </div>
    {dragPreview && <AppPortal><div className="output-image-drag-preview" aria-hidden="true" style={{ left: dragPreview.x, top: dragPreview.y, width: dragPreview.width, height: dragPreview.height }}>
      <img src={dragPreview.src} alt="" draggable={false} />
      <span>{dragPreview.name}</span>
    </div></AppPortal>}
    {menu && <ImageContextMenu image={menuImage} x={menu.x} y={menu.y} language={language} onClose={() => setMenu(null)}
      onAddToDisplay={menuItem ? () => addToTemporaryDisplay(menuItem.id) : undefined}
      onFavorite={() => window.naiDesktop.favoriteWallpaper(menu.id)}
      onRename={() => {
        if (menuItem && menuImage) {
          setRename({ id: menuItem.id, name: menuImage.name.replace(/\.[^.]+$/, "") });
          setRenameError("");
        }
      }}
      onDelete={async () => {
        if (menuItem && await useAppStore.getState().deleteHistory(menuItem.id)) {
          useTemporaryDisplay.setState(state => {
            const entries = state.entries.filter(entry => entry.id !== menuItem.id);
            return { entries };
          });
          useAppStore.getState().setToast(imageActionText(language).deleted);
        }
      }} onRefresh={refreshImages} />}
    {rename && <AppPortal><div className="output-rename-backdrop"><form className="output-rename-dialog" role="dialog" aria-modal="true" aria-label="重命名图片" onSubmit={event => { event.preventDefault(); void submitRename(); }}>
      <strong>重命名图片</strong><input autoFocus aria-label="图片名称（不含扩展名）" value={rename.name} disabled={renaming} onFocus={event => event.target.select()} onChange={event => setRename({ ...rename, name: event.target.value })} />
      <small>保留原扩展名，修改磁盘上的文件名，位置不变。</small>{renameError && <p role="alert">{renameError}</p>}
      <div><Button type="button" disabled={renaming} onClick={() => setRename(null)}>取消</Button><button type="submit" disabled={renaming || !rename.name.trim()}>{renaming ? "保存中…" : "保存"}</button></div>
    </form></div></AppPortal>}
  </>;
}

// ── Settings modal ────────────────────────────────────────────────────────────
function SettingsModal({ onClose }: { onClose: () => void }) {
  const backdropRef = useRef<HTMLDivElement>(null);
  useEscapeToClose(backdropRef, onClose);
  const [section, setSection] = useState<SettingsSectionId>(() => {
    const requested = new URLSearchParams(window.location.search).get("uiSettingsSection");
    return settingsSectionFromQuery(requested);
  });
  const contentRef = useRef<HTMLElement>(null);
  useEffect(() => { contentRef.current?.scrollTo({ top: 0 }); }, [section]);
  const settings = useAppStore((state) => state.settings);
  const account = useAppStore((state) => state.account);
  const refreshAccount = useAppStore((state) => state.refreshAccount);
  const refreshSettings = useAppStore((state) => state.refreshSettings);
  const [token, setToken] = useState("");
  const [status, setStatus] = useState<TokenStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [showTokenGuide, setShowTokenGuide] = useState(false);
  const [aitagCacheStats, setAitagCacheStats] = useState({ bytes: 0, files: 0 });
  const [aitagCacheBusy, setAitagCacheBusy] = useState(false);
  const proxySaveQueue = useRef<Promise<void>>(Promise.resolve());
  const [aitagCacheRetentionDays, setAitagCacheRetentionDays] = useState(() => {
    const days = Number(localStorage.getItem("langbai.aitag.cache-retention-days.v1") ?? "30");
    return Number.isFinite(days) ? days : 30;
  });
  useEffect(() => {
    const refreshRetention = () => setAitagCacheRetentionDays(Number(localStorage.getItem(AITAG_CACHE_RETENTION_STORAGE_KEY) ?? "30"));
    window.addEventListener(CONFIGURATION_PREFERENCES_RESTORED_EVENT, refreshRetention);
    return () => window.removeEventListener(CONFIGURATION_PREFERENCES_RESTORED_EVENT, refreshRetention);
  }, []);
  const language = settings?.language;
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);

  useEffect(() => {
    void window.naiDesktop.storedToken().then(setToken).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (section !== "storage") return;
    void window.naiDesktop.aitagCacheStats().then(setAitagCacheStats).catch(() => undefined);
  }, [section]);

  if (!settings) return null;

  const update = async <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    await window.naiDesktop.setSetting(key, value);
    await refreshSettings();
  };
  const updateProxy = (mode: AppSettings["proxyMode"], value: string) => {
    const pending = proxySaveQueue.current.catch(() => undefined).then(async () => {
      await window.naiDesktop.setSetting("proxyMode", mode);
      await window.naiDesktop.setSetting("proxyUrl", value);
      await refreshSettings();
    });
    proxySaveQueue.current = pending;
    return pending;
  };
  const verify = async () => {
    setChecking(true);
    const result = await window.naiDesktop.verifyToken(token);
    setStatus(result);
    setChecking(false);
    await refreshAccount();
  };
  const selectDir = async () => {
    try { await window.naiDesktop.selectOutputDir(); await refreshSettings(); }
    catch (error) { useAppStore.getState().setToast(error instanceof Error ? error.message : String(error)); }
  };
  const selectGalleryDir = async () => {
    try { await window.naiDesktop.selectOnlineGalleryDownloadDir(); await refreshSettings(); }
    catch (error) { useAppStore.getState().setToast(error instanceof Error ? error.message : String(error)); }
  };
  const selectWallpaperDirectory = async () => {
    try { await window.naiDesktop.selectWallpaperDir(); await refreshSettings(); }
    catch (error) { useAppStore.getState().setToast(error instanceof Error ? error.message : String(error)); }
  };
  const clearAitagCache = async () => {
    setAitagCacheBusy(true);
    try {
      setAitagCacheStats(await window.naiDesktop.aitagClearCache());
    } finally {
      setAitagCacheBusy(false);
    }
  };
  const cacheSize = aitagCacheStats.bytes < 1024 * 1024
    ? `${(aitagCacheStats.bytes / 1024).toFixed(1)} KB`
    : `${(aitagCacheStats.bytes / (1024 * 1024)).toFixed(1)} MB`;


  const settingsShellText = getSettingsShellText(settings.language);
  const settingsSectionText = getSettingsSectionText(settings.language);
  const layoutText = settingsLayoutText(settings.language);
  const nav: Array<[SettingsSectionId, string, IconName]> = [
    ["api", settingsShellText.nav.api, "key"],
    ["storage", settingsShellText.nav.storage, "database"],
    ["backup", settingsShellText.nav.backup, "cloudSync"],
    ["prompt", settingsShellText.nav.prompt, "wand"],
    ["language", settingsShellText.nav.language, "globe"],
    ["appearance", settingsShellText.nav.appearance, "palette"],
    ["performance", settingsShellText.nav.performance, "speed"],
    ["about", settingsShellText.nav.about, "info"],
  ];
  return (
    <AppPortal>
      <div className="modal-backdrop settings-grid-backdrop" ref={backdropRef}>
        <div className="modal settings-modal settings-grid-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
          <header>
            <div className="settings-dialog-heading"><span>{layoutText.eyebrow}</span><h2 id="settings-title">{settingsShellText.title}</h2></div>
            <p className="settings-dialog-tagline">{layoutText.tagline}</p>
            <button type="button" aria-label={t("common.close")} onClick={onClose}><Icon name="close" /></button>
          </header>
          <div className="settings-body">
            <SettingsNavigation items={nav} selected={section} onSelect={setSection} label={settingsShellText.title} />
            <section className="settings-content" ref={contentRef} role="tabpanel" id="settings-panel" aria-labelledby={`settings-tab-${section}`}>
              <SettingsPageHeader title={settingsShellText.nav[section]} description={layoutText.descriptions[section]} index={nav.findIndex(([id]) => id === section)} />
              {Boolean(settings?.credentialIssues?.length) && (
                <p className="error-banner" role="alert">{credentialIssueMessage(settings?.language, settings?.credentialIssues ?? [])}</p>
              )}
              {section === "api" && (
                <div className="settings-form">
                  <SettingsSection number={1} title={layoutText.groups.credentials}>
                    <div className="settings-span-8 settings-credentials">
                      <SecretInput
                        label={t("settings.apiTokenLabel")}
                        value={token}
                        placeholder={t("settings.apiTokenPlaceholder")}
                        onChange={(e) => setToken(e.target.value)}
                        showLabel={t("settings.showKey")}
                        hideLabel={t("settings.hideKey")}
                      />
                      <div className="row-actions">
                        <Button variant="primary" disabled={checking} onClick={verify}>
                          {checking ? <IconText icon="…">{t("settings.verifying")}</IconText> : <IconText icon="✓">{t("settings.verifySave")}</IconText>}
                        </Button>
                        <Button onClick={() => setShowTokenGuide(true)}>
                          <IconText icon="❔">{t("settings.tokenGuide")}</IconText>
                        </Button>
                      </div>
                      {status && <div role="status" className={clsx("status-box", status.valid ? "ok" : "bad")}>{status.message}</div>}
                    </div>
                    <aside className="account-card settings-span-4">
                      <span className="settings-account-label">{t("settings.accountTitle")}</span>
                      <strong>{account.hasToken ? account.tierName ?? t("settings.verified") : t("settings.noToken")}</strong>
                      {account.hasToken && <span>Anlas {account.anlasBalance ?? t("title.unknown")}</span>}
                      <Button
                        variant="ghost" className="settings-account-logout"
                        onClick={async () => {
                          await window.naiDesktop.clearToken();
                          setToken("");
                          setStatus(null);
                          await refreshAccount();
                        }}
                      >
                        <IconText icon="⇥">{t("settings.logout")}</IconText>
                      </Button>
                    </aside>
                  </SettingsSection>
                  <SettingsSection number={2} title={layoutText.groups.endpoints}>
                    <label className="field">
                      <span>{t("settings.accountEndpoint")}</span>
                      <SettingsTextInput settingKey="apiBaseUrl" value={settings.apiBaseUrl} placeholder="https://api.novelai.net" />
                      <small>https://api.novelai.net</small>
                    </label>
                    <label className="field">
                      <span>{t("settings.imageEndpoint")}</span>
                      <SettingsTextInput settingKey="imageBaseUrl" value={settings.imageBaseUrl} placeholder="https://image.novelai.net" />
                      <small>https://image.novelai.net</small>
                    </label>
                    <div className="settings-span-12 settings-endpoint-options">
                      <label className="field-inline">
                        <input
                          type="checkbox"
                          checked={settings.allowCustomEndpoint}
                          onChange={(e) => void update("allowCustomEndpoint", e.target.checked)}
                        />
                        <span>
                          {t("settings.allowCustomEndpoint")}
                        </span>
                      </label>
                      {settings.allowCustomEndpoint && (
                        <label className="field-inline">
                          <input
                            type="checkbox"
                            checked={settings.allowCustomEndpointFallback}
                            onChange={(e) => void update("allowCustomEndpointFallback", e.target.checked)}
                          />
                          <span>
                            {t("settings.allowCustomEndpointFallback")}
                          </span>
                        </label>
                      )}
                    </div>
                  </SettingsSection>
                  <SettingsSection number={3} title={layoutText.groups.proxy}>
                    <div className="settings-span-6 settings-proxy-connection">
                      <ProxyPresetControl mode={settings.proxyMode} value={settings.proxyUrl} onChange={updateProxy} />
                      <p className="settings-hint">
                        {t("settings.proxyHint")}
                      </p>
                    </div>
                    <fieldset className="proxy-scope settings-span-6" disabled={settings.proxyMode === "direct"}>
                      <legend className="proxy-scope-title">{t("settings.proxyScopeTitle")}</legend>
                      {([
                        ["proxyForNai", t("settings.proxyForNai")],
                        ["proxyForTranslate", t("settings.proxyForTranslate")],
                        ["proxyForGitHubDownloads", t("settings.proxyForGitHubDownloads")],
                      ] as [keyof AppSettings, string][]).map(([key, label]) => (
                        <label className="checkbox-line" key={key}>
                          <input
                            type="checkbox"
                            disabled={settings.proxyMode === "direct"}
                            checked={settings[key] as boolean}
                            onChange={(e) => void update(key, e.target.checked as never)}
                          />
                          <span>{label}</span>
                        </label>
                      ))}
                    </fieldset>
                  </SettingsSection>
                </div>
              )}
              {section === "storage" && (
                <div className="settings-form">
                  <SettingsSection number={1} title={layoutText.groups.images}>
                    <div className="settings-span-12 settings-directory-group settings-storage-group">
                      <label className="field">
                        <span>{t("settings.outputDir")}</span>
                        <StorageDirectoryInput settingKey="outputDir" value={settings.outputDir ?? ""} />
                      </label>
                      <div className="row-actions">
                        <Button onClick={selectDir}>
                          <IconText icon={<Icon name="folder" />}>{t("settings.changeDirectory")}</IconText>
                        </Button>
                        <Button onClick={() => window.naiDesktop.openInExplorer(settings.outputDir)}>
                          <IconText icon="↗">{t("settings.openOutputDir")}</IconText>
                        </Button>
                      </div>
                    </div>
                    <div className="settings-span-12 settings-image-options settings-storage-group">
                      <Toggle
                        checked={settings.keepImageMetadata ?? true}
                        onChange={(v) => void update("keepImageMetadata", v)}
                        label={t("settings.keepMetadata")}
                        description={t("settings.keepMetadataDesc")}
                      />
                      <label className="field">
                        <span>{t("settings.imageNameTemplate")}</span>
                        <SettingsTextInput
                          settingKey="imageNameTemplate"
                          value={settings.imageNameTemplate}
                          placeholder="{date}_{seq}_{model}"
                        />
                        <small className="settings-hint">
                          {f("settings.imageNameHint", { placeholders: t("settings.imageNamePlaceholders") })}
                        </small>
                      </label>
                    </div>
                    <div className="settings-span-12 settings-directory-group settings-storage-group">
                      <label className="field">
                        <span>{wallpaperText(language).directory}</span>
                        <StorageDirectoryInput settingKey="wallpaperDir" value={settings.wallpaperDir} />
                      </label>
                      <div className="row-actions">
                        <Button onClick={selectWallpaperDirectory}><IconText icon={<Icon name="folder" />}>{t("settings.changeDirectory")}</IconText></Button>
                        <Button onClick={() => void window.naiDesktop.openWallpaperDir().catch(error => useAppStore.getState().setToast(String(error)))}>
                          <IconText icon="↗">{wallpaperText(language).open}</IconText>
                        </Button>
                      </div>
                      <p className="storage-directory-description">{wallpaperText(language).description}</p>
                    </div>
                    <div className="settings-span-12 settings-directory-group settings-storage-group">
                      <label className="field">
                        <span>{t("settings.galleryDownloadDir")}</span>
                        <StorageDirectoryInput placeholder={t("settings.galleryDownloadDirFirstUse")} settingKey="onlineGalleryDownloadDir" value={settings.onlineGalleryDownloadDir ?? ""} />
                      </label>
                      <div className="row-actions">
                        <Button onClick={selectGalleryDir}>
                          <IconText icon={<Icon name="folder" />}>{t("settings.changeDirectory")}</IconText>
                        </Button>
                        <Button disabled={!settings.onlineGalleryDownloadDir?.trim()} onClick={() => window.naiDesktop.openInExplorer(settings.onlineGalleryDownloadDir)}>
                          <IconText icon="↗">{t("settings.openGalleryDownloadDir")}</IconText>
                        </Button>
                      </div>
                    </div>
                  </SettingsSection>
                  <SettingsSection number={2} title={layoutText.groups.presetAssets}>
                    <div className="settings-span-12 settings-directory-group settings-storage-group">
                      <PresetImageDirectorySettings settings={settings} directoryKey="presetGalleryDir" />
                    </div>
                    <div className="settings-span-12 settings-directory-group settings-storage-group">
                      <PresetImageDirectorySettings settings={settings} />
                    </div>
                    <div className="settings-span-12 settings-directory-group settings-storage-group">
                      <PresetImageDirectorySettings settings={settings} directoryKey="referencePresetDir" />
                    </div>
                  </SettingsSection>
                  <SettingsSection number={3} title={t("inspiration.databaseTitle")}>
                    <InspirationDatabaseSettings settings={settings} />
                  </SettingsSection>
                  <SettingsSection number={4} title={t("localGallery.title")}>
                    <LocalGallerySettings settings={settings} />
                  </SettingsSection>
                  <SettingsSection number={5} title={t("settings.imageToTextPrompts")}>
                    <ImageToTextPromptSettings settings={settings} />
                  </SettingsSection>
                  <SettingsSection number={6} title={layoutText.groups.cache}>
                    <div className="info-card settings-span-6 settings-cache-group settings-storage-group">
                      <strong>{t("settings.aitagCacheTitle")}</strong>
                      <span>{t("settings.aitagCacheDesc")}</span>
                      <span>{f("settings.aitagCacheSize", { files: aitagCacheStats.files, size: cacheSize })}</span>
                      <label className="field">
                        <span>{t("settings.aitagCacheRetention")}</span>
                        <SelectMenuCompat value={aitagCacheRetentionDays} onChange={(event) => {
                          const days = Number(event.target.value);
                          setAitagCacheRetentionDays(days);
                          localStorage.setItem("langbai.aitag.cache-retention-days.v1", String(days));
                        }}>
                          {[1, 7, 30, 90, 180].map((days) => <option key={days} value={days}>{f("settings.aitagCacheDays", { days })}</option>)}
                          <option value={0}>{t("settings.aitagCacheNever")}</option>
                        </SelectMenuCompat>
                      </label>
                      <div className="row-actions">
                        <Button onClick={() => void clearAitagCache()} disabled={aitagCacheBusy}>
                          {t("settings.clearAitagCache")}
                        </Button>
                      </div>
                    </div>
                    <div className="settings-span-6 settings-log-group settings-storage-group">
                      <LogSettingsSection
                        logDir={settings.logDir ?? ""}
                        loggingEnabled={settings.loggingEnabled ?? true}
                        refreshSettings={refreshSettings}
                      />
                    </div>
                  </SettingsSection>
                </div>
              )}
              {section === "performance" && (
                <div className="settings-form">
                  <SettingsSection number={1} title={layoutText.groups.execution}>
                    <div className="info-card settings-span-12">
                      <strong>{settingsSectionText.performance.strategyTitle}</strong>
                      <span>{settingsSectionText.performance.strategyDesc}</span>
                    </div>
                    <div className="toggle-list settings-span-12">
                      <Toggle
                        checked={settings.superDrop}
                        onChange={(v) => void update("superDrop", v)}
                        label={settingsSectionText.performance.superDropLabel}
                        description={settingsSectionText.performance.superDropDesc}
                      />
                      <Toggle
                        checked={settings.streamPreviewEnabled ?? true}
                        onChange={(v) => void update("streamPreviewEnabled", v)}
                        label={settingsSectionText.performance.streamPreviewLabel}
                        description={settingsSectionText.performance.streamPreviewDesc}
                      />
                    </div>
                  </SettingsSection>
                  <SettingsSection number={2} title={settingsSectionText.performance.persistSectionTitle} description={settingsSectionText.performance.persistSectionDesc}>
                    <div className="toggle-list settings-span-12 settings-toggle-grid">
                      <Toggle
                        checked={settings.persistGenerateParams ?? true}
                        onChange={(v) => void update("persistGenerateParams", v)}
                        label={settingsSectionText.performance.persistGenerateLabel}
                        description={settingsSectionText.performance.persistGenerateDesc}
                      />
                      <Toggle
                        checked={settings.persistI2IParams ?? true}
                        onChange={(v) => void update("persistI2IParams", v)}
                        label={settingsSectionText.performance.persistI2ILabel}
                        description={settingsSectionText.performance.persistI2IDesc}
                      />
                      <Toggle
                        checked={settings.persistInpaintParams ?? true}
                        onChange={(v) => void update("persistInpaintParams", v)}
                        label={settingsSectionText.performance.persistInpaintLabel}
                        description={settingsSectionText.performance.persistInpaintDesc}
                      />
                      <Toggle
                        checked={settings.persistUpscaleParams ?? true}
                        onChange={(v) => void update("persistUpscaleParams", v)}
                        label={settingsSectionText.performance.persistUpscaleLabel}
                        description={settingsSectionText.performance.persistUpscaleDesc}
                      />
                      <Toggle
                        checked={settings.persistDirectorParams ?? true}
                        onChange={(v) => void update("persistDirectorParams", v)}
                        label={settingsSectionText.performance.persistDirectorLabel}
                        description={settingsSectionText.performance.persistDirectorDesc}
                      />
                    </div>
                  </SettingsSection>
                </div>
              )}
              {section === "about" && (
                <div className="settings-form about-settings">
                  <SettingsSection number={1} title={layoutText.groups.application}>
                    <div className="about-hero-card settings-span-12">
                      <img src={appIconUrl} alt="" />
                      <div>
                        <strong>{APP_NAME}</strong>
                      </div>
                    </div>
                  </SettingsSection>
                  <SettingsSection number={2} title={layoutText.groups.project}>
                    <div className="about-block settings-span-12">
                      <div>
                        <strong>{t("settings.aboutProjectTitle")}</strong>
                        <span>{t("settings.aboutProjectDesc")}</span>
                      </div>
                      <button type="button" className="about-link" onClick={() => window.naiDesktop.openExternal(forkGithubUrl)}>{forkGithubUrl}</button>
                      <button
                        type="button"
                        className="about-link"
                        onClick={() => window.naiDesktop.openExternal(projectGithubUrl)}
                      >
                        {projectGithubUrl}
                      </button>
                    </div>
                  </SettingsSection>
                </div>
              )}
              {section === "appearance" && (
                <div className="settings-form">
                  <SettingsSection number={1} title={layoutText.groups.theme}>
                    <label className="field">
                      <span>{settingsSectionText.appearance.theme}</span>
                      <SelectMenuCompat value={settings.theme} onChange={(e) => void update("theme", e.target.value as AppSettings["theme"])}>
                        <option value="mist">{settingsSectionText.appearance.themeMist}</option>
                      </SelectMenuCompat>
                    </label>
                    <Toggle
                      checked={settings.reduceMotion}
                      onChange={(value) => void update("reduceMotion", value)}
                      label={settingsSectionText.appearance.reduceMotion}
                      description={settingsSectionText.appearance.reduceMotionHint}
                    />
                  </SettingsSection>
                  <SettingsSection number={2} title={layoutText.groups.typography}>
                      <div className="settings-span-12 settings-typography-grid"><TypographySettings settings={settings} update={update} /></div>
                  </SettingsSection>
                  <SettingsSection number={3} title={layoutText.groups.colors}>
                      <div className="settings-span-12"><PromptColorSettings settings={settings} update={update} /></div>
                  </SettingsSection>
                  <SettingsSection number={4} title="待机显示">
                    <StandbySettings />
                  </SettingsSection>
                </div>
              )}
              {section === "language" && (
                <div className="settings-form">
                  <SettingsSection number={1} title={layoutText.groups.interface}>
                    <label className="field">
                      <span>{settingsSectionText.language.language}</span>
                      <SelectMenuCompat value={settings.language} onChange={(e) => void update("language", e.target.value as AppSettings["language"])}>
                        {SUPPORTED_APP_LANGUAGES.map((language) => (
                          <option value={language.code} key={language.code}>
                            {language.menuLabel}
                          </option>
                        ))}
                      </SelectMenuCompat>
                      <small className="settings-hint">{settingsSectionText.language.hint}</small>
                    </label>
                  </SettingsSection>
                </div>
              )}
              {section === "backup" && (
                <BackupRestoreSettings settings={settings} />
              )}
              {section === "prompt" && (
                <div className="settings-form">
                  <SettingsSection number={1} title={layoutText.groups.behavior}>
                    <div className="toggle-list settings-span-12">
                      {INSPIRATION_SOURCES.map(source => <Toggle key={source}
                        checked={promptDataSources(settings.promptDataSources).includes(source)}
                        onChange={checked => void update("promptDataSources", INSPIRATION_SOURCES.filter(item =>
                          item === source ? checked : promptDataSources(settings.promptDataSources).includes(item)))}
                        label={`${source}-done.csv`} description={t(`inspiration.${source}`)} />)}
                    </div>
                  </SettingsSection>
                  <SettingsSection number={2} title={layoutText.groups.connection}>
                    <ExternalPromptSources />
                  </SettingsSection>
                </div>
              )}
            </section>
          </div>
          <footer>
            <p className="settings-save-hint">{layoutText.saveHint}</p>
            <Button variant="primary" onClick={onClose}>
              <IconText icon="✓">{t("settings.close")}</IconText>
            </Button>
          </footer>
        </div>
      </div>
      {showTokenGuide && <TokenGuideModal onClose={() => setShowTokenGuide(false)} />}
    </AppPortal>
  );
}

const V5_MIGRATION_NOTICE_KEY = "langbai.notice.v5-model-migration.seen";
const V5_MIGRATION_NOTICE_LEGACY_KEY = "langbai.notice.v5-model-migration.v2";
const V5_MIGRATION_NOTICE_TEXT = {
  "zh-CN": {
    eyebrow: "模型更新提醒",
    title: "NovelAI V5 Full 已上线",
    body: "为避免改变旧项目的复现结果，升级软件不会强制覆盖你已经保存的模型。旧用户如仍显示 V4 / V4.5，请在生成页的模型列表中手动选择 NAI Diffusion V5 Full；新建默认配置已经使用 V5 Full。",
    risk: "V5 的训练分布与旧模型不同，V4 / V4.5 时期的画师标签或画师串可能弱化、失效或呈现不同效果。需要复现旧结果时请保留旧模型，并在切换后重新测试画师串。",
    keep: "保持当前模型",
    go: "前往模型选择",
  },
  "zh-TW": {
    eyebrow: "模型更新提醒",
    title: "NovelAI V5 Full 已上線",
    body: "為避免改變舊專案的重現結果，升級軟體不會強制覆蓋已儲存的模型。舊使用者若仍顯示 V4 / V4.5，請在生成頁的模型清單中手動選擇 NAI Diffusion V5 Full；新建預設已使用 V5 Full。",
    risk: "V5 的訓練分佈與舊模型不同，V4 / V4.5 時期的畫師標籤或畫師串可能減弱、失效或呈現不同效果。需要重現舊結果時請保留舊模型，並在切換後重新測試畫師串。",
    keep: "保留目前模型",
    go: "前往模型選擇",
  },
  "en-US": {
    eyebrow: "Model update",
    title: "NovelAI V5 Full is available",
    body: "Upgrades intentionally preserve the model saved in existing projects so their results remain reproducible. If an older installation still shows V4 or V4.5, choose NAI Diffusion V5 Full manually on Generate. New default configurations already use V5 Full.",
    risk: "V5 has a different training distribution. Artist tags or artist strings tuned for V4/V4.5 may become weaker, stop working, or look different. Keep the legacy model for reproducibility and retest strings after switching.",
    keep: "Keep current model",
    go: "Open model selector",
  },
  "ja-JP": {
    eyebrow: "モデル更新のお知らせ",
    title: "NovelAI V5 Full が利用できます",
    body: "既存プロジェクトの再現性を守るため、更新時に保存済みモデルを強制変更しません。旧環境で V4 / V4.5 のままの場合は、生成画面のモデル一覧から NAI Diffusion V5 Full を手動で選択してください。新規既定値は V5 Full です。",
    risk: "V5 は旧モデルと学習分布が異なるため、V4 / V4.5 向けの画家タグや画家列が弱くなる、効かなくなる、または違う結果になる場合があります。再現には旧モデルを残し、切替後に再検証してください。",
    keep: "現在のモデルを維持",
    go: "モデル選択へ",
  },
  "ko-KR": {
    eyebrow: "모델 업데이트 안내",
    title: "NovelAI V5 Full을 사용할 수 있습니다",
    body: "기존 프로젝트의 재현 결과를 보호하기 위해 업데이트가 저장된 모델을 강제로 변경하지 않습니다. 이전 설치에서 V4 / V4.5가 계속 표시되면 생성 화면의 모델 목록에서 NAI Diffusion V5 Full을 직접 선택하세요. 새 기본 구성은 V5 Full입니다.",
    risk: "V5는 이전 모델과 학습 분포가 달라 V4/V4.5용 작가 태그나 작가 문자열이 약해지거나 작동하지 않거나 다른 결과를 낼 수 있습니다. 재현이 필요하면 이전 모델을 유지하고 전환 후 다시 테스트하세요.",
    keep: "현재 모델 유지",
    go: "모델 선택으로 이동",
  },
} as const;

function V5MigrationNotice() {
  const paramsModel = useAppStore((state) => state.params.model);
  const settings = useAppStore((state) => state.settings);
  const setActiveTab = useAppStore((state) => state.setActiveTab);
  const captureMode = new URLSearchParams(window.location.search).has("uiCapture");
  const [dismissed, setDismissed] = useState(() => captureMode
    || localStorage.getItem(V5_MIGRATION_NOTICE_KEY) === "seen"
    || localStorage.getItem(V5_MIGRATION_NOTICE_LEGACY_KEY) === "dismissed");
  const shouldShow = Boolean(settings && !dismissed && !isNAIV5Model(paramsModel));
  useEffect(() => {
    if (!shouldShow) return;
    // Mark as seen when the dialog is first presented, not only after a button
    // click, so a force-close while it is open cannot make it recur forever.
    localStorage.setItem(V5_MIGRATION_NOTICE_KEY, "seen");
  }, [shouldShow]);
  if (!shouldShow || !settings) return null;
  const text = V5_MIGRATION_NOTICE_TEXT[settings.language ?? "zh-CN"] ?? V5_MIGRATION_NOTICE_TEXT["zh-CN"];
  const dismiss = () => {
    localStorage.setItem(V5_MIGRATION_NOTICE_KEY, "seen");
    setDismissed(true);
  };
  return (
    <AppPortal>
      <div className="modal-backdrop v5-migration-backdrop">
        <section className="modal v5-migration-notice" role="dialog" aria-modal="true" aria-labelledby="v5-migration-title">
          <span className="v5-migration-mark" aria-hidden="true"><Icon name="sparkles" /></span>
          <div className="v5-migration-copy">
            <small>{text.eyebrow}</small>
            <h2 id="v5-migration-title">{text.title}</h2>
            <p>{text.body}</p>
            <p className="v5-migration-risk">{text.risk}</p>
          </div>
          <footer>
            <Button onClick={dismiss}>{text.keep}</Button>
            <Button variant="primary" onClick={() => { dismiss(); setActiveTab("generate"); }}>{text.go}</Button>
          </footer>
        </section>
      </div>
    </AppPortal>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
function PersistentTabView({
  active,
  children,
  scope,
  className,
  resetKey = active,
}: {
  active: boolean;
  children: React.ReactNode;
  scope: string;
  className?: string;
  resetKey?: unknown;
}) {
  const [hasMounted, setHasMounted] = useState(active);
  useEffect(() => {
    if (active) setHasMounted(true);
  }, [active]);
  if (!hasMounted && !active) return null;
  return (
    <div
      className={clsx("persistent-tools-view", className, active ? "is-active" : "is-hidden")}
      aria-hidden={!active}
    >
      <AppErrorBoundary scope={scope} resetKey={resetKey}>
        {children}
      </AppErrorBoundary>
    </div>
  );
}

function PersistentCanvasSurface({
  active,
  children,
}: {
  active: boolean;
  children: React.ReactNode;
}) {
  const [hasMounted, setHasMounted] = useState(active);
  useEffect(() => {
    if (active) setHasMounted(true);
  }, [active]);
  if (!hasMounted && !active) return null;
  return (
    <div className={clsx("persistent-canvas-surface", active && "is-active")} aria-hidden={!active}>
      {children}
    </div>
  );
}

function MainPage() {
  const browsingInpaintOutput = useAppStore(state => state.browsingInpaintOutput);
  const showSettings = useAppStore((state) => state.showSettings);
  const [showCaptureReferenceModal, setShowCaptureReferenceModal] = useState(false);
  const setShowSettings = useAppStore((state) => state.setShowSettings);
  const statusText = useAppStore((state) => state.statusText);
  const toast = useAppStore((state) => state.toast);
  const clearToast = useAppStore((state) => state.clearToast);
  const activeTab = useAppStore((state) => state.activeTab);
  const settings = useAppStore((state) => state.settings);
  const language = settings?.language;
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const wsLeftWidth = useAppStore((state) => state.wsLeftWidth);
  const batchGeneration = useMemo<BatchGenerationOptions>(() => ({
    importFile:async file => (await import("../features/batch-generation/batch-metadata")).prepareBatchMetadata(await file.arrayBuffer()),
    viewMetadata:file => useAppStore.setState({metadataRequest:{file,returnTo:"tools"},activeTab:"metadata"}),
    rollStyle:async () => {
      const result=rollCurrentArtistString(useAppStore.getState().settings);
      const notice=artistRollNotice(result);
      if (notice) useAppStore.getState().setToast(notice);
      return result.prompt || null;
    },
    enqueue:enqueueBatchGeneration,
  }),[]);
  const uiCaptureParams = useMemo(() => new URLSearchParams(window.location.search), []);
  // Final render-boundary guard: even if a future IPC path forgets to sanitize
  // an upstream HTML error page, it can never expand across the application.
  const displayStatusText = useMemo(
    () => statusText ? compactRemoteErrorText(statusText, { serviceLabel: "NovelAI API 源", maxLength: 240 }) : "",
    [statusText],
  );
  const displayToast = useMemo(
    () => toast ? compactRemoteErrorText(toast, { serviceLabel: "NovelAI API 源", maxLength: 360 }) : "",
    [toast],
  );
  const workbenchActive = isWorkbenchTab(activeTab);

  useEffect(() => {
    const captureSurface = uiCaptureParams.get("uiCapture");
    if (captureSurface === "opusUsage" || captureSurface === "opusInline") {
      useAppStore.setState({
        account: {
          hasToken: true,
          tierName: "Opus",
          tierLevel: 3,
          anlasBalance: 10_000,
          opusUsage: { percent: 73.4, isNegative: false, timeUntilNextPercent: 6042 },
          opusUsageUpdatedAt: Date.now(),
        },
      });
    }
    if (isActiveTab(captureSurface)) {
      useAppStore.getState().setActiveTab(captureSurface);
    } else if (captureSurface === "aitag") {
      useAppStore.getState().setActiveTab("onlineGallery");

    } else if (captureSurface === "settings") {
      useAppStore.getState().setShowSettings(true);
    } else if (captureSurface === "referenceModal") {
      const store = useAppStore.getState();
      const base64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
      const previewUrl = `data:image/png;base64,${base64}`;
      if (store.preciseReferences.length === 0) {
        store.addPreciseReference({ id: "ui-capture-precise", previewUrl, base64, type: "character", strength: 1, fidelity: 1, informationExtracted: 1, srcWidth: 1024, srcHeight: 1536 });
      }
      setShowCaptureReferenceModal(true);
    }
  }, [uiCaptureParams]);

  // Apply persisted typography throughout the app, including portal dialogs.
  useEffect(() => {
    applyPromptColors(document.documentElement, settings?.promptLineColors, settings?.promptSelectionColor);
    applyTypography(document.documentElement, settings?.fontFamily, settings?.textareaFontSize);
    return () => applyTypography(document.documentElement, undefined, undefined);
  }, [settings?.fontFamily, settings?.textareaFontSize, settings?.promptLineColors, settings?.promptSelectionColor]);


  // Motion is an explicit in-app accessibility choice. Do not inherit Windows'
  // broad "Animation effects" performance flag: on this machine it is off for
  // performance reasons, not as a request to remove product feedback.
  useEffect(() => {
    document.documentElement.classList.toggle("motion-reduced", settings?.reduceMotion === true);
    return () => document.documentElement.classList.remove("motion-reduced");
  }, [settings?.reduceMotion]);

  useEffect(() => {
    document.documentElement.lang = settings?.language ?? "zh-CN";
  }, [settings?.language]);

  // Auto-dismiss toast
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(clearToast, 4500);
    return () => window.clearTimeout(timer);
  }, [toast, clearToast]);

  return (
    <div className="app-shell" data-expand-prompts={settings?.expandPromptInputs || undefined}>
      <StandbyDisplay />
      <AppTitleBar openSettings={() => setShowSettings(true)} />
      <div className="app-notice-slot">
        <div className="update-banner-slot" />
      </div>
      <V5MigrationNotice />
      <AppTabBar />
      <div
        className="workspace"
        style={{ "--ws-left": `${wsLeftWidth}px` } as CSSProperties}
      >
        <PersistentTabView
          active={workbenchActive}
          scope={`tab:${activeTab}`}
          resetKey={activeTab}
          className="persistent-workbench-view"
        >
          <LeftPanel openSettings={() => setShowSettings(true)} />
          <WorkspaceResizer edge="left" />
          <TranslationPreview>
          <div className="preview-with-strip">
          <div className="persistent-canvas-host">
            <PersistentCanvasSurface active={(activeTab !== "inpaint" || browsingInpaintOutput)}>
              <ImageCanvas />
            </PersistentCanvasSurface>
            <PersistentCanvasSurface active={activeTab === "inpaint" && !browsingInpaintOutput}>
              <Suspense fallback={<div className="lazy-tool-loading">{t("tool.loadingInpaint")}</div>}>
                <InpaintCanvas active={activeTab === "inpaint" && !browsingInpaintOutput} />
              </Suspense>
            </PersistentCanvasSurface>
          </div>
          <OutputImageStrip />
          </div>
          </TranslationPreview>
        </PersistentTabView>
        <PersistentTabView active={activeTab === "tools"} scope="tab:tools">
          <Suspense fallback={<div className="lazy-tool-loading">{t("tool.loadingTools")}</div>}>
            <ToolsHub batchGeneration={batchGeneration} />
          </Suspense>
        </PersistentTabView>
        <PersistentTabView active={activeTab === "metadata"} scope="tab:metadata">
          <Suspense fallback={<div className="lazy-tool-loading">{t("tool.loadingTools")}</div>}>
            <MetadataInspector />
          </Suspense>
        </PersistentTabView>
        <PersistentTabView active={activeTab === "onlineGallery"} scope="tab:onlineGallery">
          <Suspense fallback={<div className="lazy-tool-loading">{t("tool.loadingTools")}</div>}>
            <OnlineGalleryPage />
          </Suspense>
        </PersistentTabView>
        <PersistentTabView active={activeTab === "referencePresets"} scope="tab:referencePresets">
          <ReferencePresetManager onBack={() => useAppStore.getState().setActiveTab("tools")} />
        </PersistentTabView>
      </div>
      <footer className="status-bar">
        <span className="status-bar-message" title={displayStatusText}>{displayStatusText}</span>
      </footer>
      <ImageSaveFeedback language={language} />
      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}
      {showCaptureReferenceModal && <ReferenceImageModal kind="precise" onClose={() => setShowCaptureReferenceModal(false)} />}
      {displayToast && (
        <AppPortal>
          <div className="toast" role="alert">
            <span>{displayToast}</span>
            <button type="button" aria-label={t("common.close")} title={t("common.close")} onClick={clearToast}>
              <Icon name="close" />
            </button>
          </div>
        </AppPortal>
      )}
    </div>
  );
}

// ── Root ──────────────────────────────────────────────────────────────────────
export default function App() {
  const SPLASH_MIN_VISIBLE_MS = 700;
  const [splash, setSplash] = useState(true);
  const bootDone = useAppStore((state) => state.bootDone);
  const load = useAppStore((state) => state.load);

  useEffect(() => {
    let cancelled = false;
    // Inpaint is the only lazy screen needed on the startup critical path.
    // The other top-level routes warm after first paint so the splash never
    // waits for screens the user may not open in this session.
    const warmCriticalScreen = loadInpaintCanvas();
    const minimumSplash = new Promise<void>((resolve) => {
      window.setTimeout(resolve, SPLASH_MIN_VISIBLE_MS);
    });
    void Promise.allSettled([warmCriticalScreen, minimumSplash]).then(() => {
      if (!cancelled) setSplash(false);
    });
    const warmDeferredScreens = async () => {
      if (cancelled) return;
      const [tools] = await Promise.allSettled([
        loadToolsHub(),
        loadOnlineGalleryPage(),
        loadMetadataInspector(),
      ]);
      if (!cancelled && tools.status === "fulfilled") tools.value.preloadToolScreens();
    };
    let deferredWarmTimer: number | undefined;
    let deferredWarmIdleId: number | undefined;
    const idleWindow = window as Window & {
      requestIdleCallback?: (callback: IdleRequestCallback, options?: IdleRequestOptions) => number;
      cancelIdleCallback?: (handle: number) => void;
    };
    if (typeof idleWindow.requestIdleCallback === "function") {
      deferredWarmIdleId = idleWindow.requestIdleCallback(
        () => void warmDeferredScreens(),
        { timeout: 2_500 },
      );
    } else {
      deferredWarmTimer = window.setTimeout(() => void warmDeferredScreens(), 600);
    }
    void load();
    return () => {
      cancelled = true;
      if (deferredWarmTimer !== undefined) window.clearTimeout(deferredWarmTimer);
      if (deferredWarmIdleId !== undefined) idleWindow.cancelIdleCallback?.(deferredWarmIdleId);
    };
  }, [load]);

  const shouldShowSplash = useMemo(() => splash || !bootDone, [splash, bootDone]);
  return shouldShowSplash ? <SplashPage /> : <MainPage />;
}
