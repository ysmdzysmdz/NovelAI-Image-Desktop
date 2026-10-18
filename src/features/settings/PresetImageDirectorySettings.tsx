import { useEffect, useId, useRef, useState } from "react";
import { useAppStore } from "../../app/store";
import { useCommittedText } from "../../components/useCommittedText";
import { AppPortal, Button, IconText } from "../../components/ui";
import { Icon } from "../../components/icons";
import { desktopUiText } from "../../shared/i18n";
import type { AppSettings } from "../../shared/types";
import { presetGalleryText } from "../../shared/preset-gallery";

export function PresetImageDirectorySettings({ settings, gallery = false }: { settings: AppSettings; gallery?: boolean }) {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [choosing, setChoosing] = useState(false);
  const [copyExisting, setCopyExisting] = useState(true);
  const resolveChoice = useRef<((value: boolean | null) => void) | null>(null);
  const titleId = useId();
  const radioName = useId();
  const galleryText = presetGalleryText(settings.language);
  const t = (key: string) => {
    if (gallery) {
      if (key === "settings.presetImageDir") return galleryText.directory;
      if (key === "settings.presetImageDirDesc") return galleryText.directoryDesc;
      if (key === "settings.openPresetImageDir") return galleryText.openDirectory;
      if (key === "settings.presetImageDirChoiceTitle") return galleryText.choiceTitle;
      if (key === "settings.presetImageDirChoiceDesc") return galleryText.choiceDesc;
    }
    return desktopUiText(settings.language, key);
  };
  const directory = gallery ? settings.presetGalleryDir : settings.presetImageDir;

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
    await changeDirectory(copy => gallery ? window.naiDesktop.setPresetGalleryDir(draft, copy) : window.naiDesktop.setPresetImageDir(draft, copy));
  }, { disabled: busy });
  const run = (apply: (copy: boolean) => Promise<unknown>) => {
    void changeDirectory(apply).catch(error => useAppStore.getState().setToast(error instanceof Error ? error.message : String(error)));
  };

  return <>
    <label className="field">
      <span>{t("settings.presetImageDir")}</span>
      <div className="storage-directory-input">
        <input {...inputProps} aria-invalid={!!error} />
        {error && <p role="alert">{error}</p>}
      </div>
    </label>
    <div className="row-actions">
      <Button disabled={busy} onClick={() => run(copy => gallery ? window.naiDesktop.selectPresetGalleryDir(copy) : window.naiDesktop.selectPresetImageDir(copy))}>
        <IconText icon={<Icon name="folder" />}>{t("settings.browse")}</IconText>
      </Button>
      <Button disabled={busy} onClick={() => void (gallery ? window.naiDesktop.openPresetGalleryDirectory() : window.naiDesktop.openPresetImageDir()).catch(error => useAppStore.getState().setToast(String(error)))}>
        <IconText icon="↗">{t("settings.openPresetImageDir")}</IconText>
      </Button>
      <Button disabled={busy} onClick={() => run(copy => gallery ? window.naiDesktop.resetPresetGalleryDir(copy) : window.naiDesktop.resetPresetImageDir(copy))}>
        <IconText icon={<Icon name="refresh" />}>{t("settings.resetPresetImageDir")}</IconText>
      </Button>
    </div>
    <p className="storage-directory-description">{t("settings.presetImageDirDesc")}</p>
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
          <h3 id={titleId}>{t("settings.presetImageDirChoiceTitle")}</h3>
          <p>{t("settings.presetImageDirChoiceDesc")}</p>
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
