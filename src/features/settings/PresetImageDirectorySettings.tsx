import { useEffect, useId, useRef, useState } from "react";
import { useAppStore } from "../../app/store";
import { useCommittedText } from "../../components/useCommittedText";
import { AppPortal, Button, IconText } from "../../components/ui";
import { Icon } from "../../components/icons";
import { desktopUiText } from "../../shared/i18n";
import type { AppSettings } from "../../shared/types";
import { presetGalleryText } from "../../shared/preset-gallery";

type PresetDirectoryKey = "presetImageDir" | "presetGalleryDir" | "referencePresetDir";

export function PresetImageDirectorySettings({
  settings,
  directoryKey = "presetImageDir",
}: {
  settings: AppSettings;
  directoryKey?: PresetDirectoryKey;
}) {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [choosing, setChoosing] = useState(false);
  const [copyExisting, setCopyExisting] = useState(true);
  const resolveChoice = useRef<((value: boolean | null) => void) | null>(null);
  const titleId = useId();
  const radioName = useId();
  const t = (key: string) => desktopUiText(settings.language, key);
  const desktop = window.naiDesktop;
  const gallery = directoryKey === "presetGalleryDir";
  const reference = directoryKey === "referencePresetDir";
  const galleryText = gallery ? presetGalleryText(settings.language) : undefined;
  const textKey = reference ? "referencePresetDir" : "presetImageDir";
  const directory = settings[directoryKey];
  const actions = reference ? {
    set: desktop.setReferencePresetDir,
    select: desktop.selectReferencePresetDir,
    open: desktop.openReferencePresetDir,
    reset: desktop.resetReferencePresetDir,
  } : gallery ? {
    set: desktop.setPresetGalleryDir,
    select: desktop.selectPresetGalleryDir,
    open: desktop.openPresetGalleryDirectory,
    reset: desktop.resetPresetGalleryDir,
  } : {
    set: desktop.setPresetImageDir,
    select: desktop.selectPresetImageDir,
    open: desktop.openPresetImageDir,
    reset: desktop.resetPresetImageDir,
  };

  useEffect(() => () => { resolveChoice.current?.(null); }, []);

  const finishChoice = (value: boolean | null) => {
    const resolve = resolveChoice.current;
    resolveChoice.current = null;
    setChoosing(false);
    resolve?.(value);
  };
  const changeDirectory = async (apply: (copy: boolean) => Promise<unknown>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const choice = await new Promise<boolean | null>(resolve => {
        resolveChoice.current = resolve;
        setCopyExisting(true);
        setChoosing(true);
      });
      if (choice === null) return;
      await apply(choice);
      await useAppStore.getState().refreshSettings();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  const { error, inputProps } = useCommittedText(directory, async draft => {
    if (draft.trim() === directory) return;
    await changeDirectory(copy => actions.set(draft, copy));
  }, { disabled: busy });
  const run = (apply: (copy: boolean) => Promise<unknown>) => {
    void changeDirectory(apply).catch(error => useAppStore.getState().setToast(error instanceof Error ? error.message : String(error)));
  };

  return <>
    <label className="field">
      <span>{galleryText?.directory ?? t(`settings.${textKey}`)}</span>
      <div className="storage-directory-input">
        <input {...inputProps} aria-invalid={!!error} />
        {error && <p role="alert">{error}</p>}
      </div>
    </label>
    <div className="row-actions">
      <Button disabled={busy} onClick={() => run(actions.select)}>
        <IconText icon={<Icon name="folder" />}>{t("settings.changeDirectory")}</IconText>
      </Button>
      <Button disabled={busy} onClick={() => void actions.open().catch(error => useAppStore.getState().setToast(String(error)))}>
        <IconText icon="↗">{galleryText?.openDirectory ?? t(reference ? "settings.openReferencePresetDir" : "settings.openPresetImageDir")}</IconText>
      </Button>
      <Button disabled={busy} onClick={() => run(actions.reset)}>
        <IconText icon={<Icon name="refresh" />}>{t("settings.resetPresetImageDir")}</IconText>
      </Button>
    </div>
    <p className="storage-directory-description">{galleryText?.directoryDesc ?? t(`settings.${textKey}Desc`)}</p>
    {choosing && <AppPortal>
      <div className="app-confirm-backdrop is-visible" onClick={event => { if (event.target === event.currentTarget) finishChoice(null); }}
        onKeyDown={event => {
          if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); finishChoice(null); }
          if (event.key === "Tab") {
            const elements = [...event.currentTarget.querySelectorAll<HTMLElement>('input, button')];
            const first = elements[0], last = elements[elements.length - 1];
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
          }
        }}>
        <form className="app-confirm-dialog preset-directory-choice-dialog" role="alertdialog" aria-modal="true" aria-labelledby={titleId}
          onSubmit={event => { event.preventDefault(); finishChoice(copyExisting); }}>
          <h3 id={titleId}>{galleryText?.choiceTitle ?? t(`settings.${textKey}ChoiceTitle`)}</h3>
          <p>{galleryText?.choiceDesc ?? t(`settings.${textKey}ChoiceDesc`)}</p>
          <div className="preset-directory-copy-options">
            <label><input autoFocus type="radio" name={radioName} checked={copyExisting} onChange={() => setCopyExisting(true)} />
              <span>{t("settings.presetImageDirCopy")}</span></label>
            <label><input type="radio" name={radioName} checked={!copyExisting} onChange={() => setCopyExisting(false)} />
              <span>{t("settings.presetImageDirNoCopy")}</span></label>
          </div>
          <div className="app-confirm-actions">
            <Button type="button" data-result="cancel" onClick={() => finishChoice(null)}>{t("common.cancel")}</Button>
            <Button type="submit" variant="primary" data-result="confirm">{t("common.confirm")}</Button>
          </div>
        </form>
      </div>
    </AppPortal>}
  </>;
}
