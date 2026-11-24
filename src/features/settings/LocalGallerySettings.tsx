import { useEffect, useRef, useState } from "react";
import { useAppStore } from "../../app/store";
import { Icon } from "../../components/icons";
import { Button, IconText } from "../../components/ui";
import { useCommittedText } from "../../components/useCommittedText";
import { parseGitHubRepository } from "../../shared/github-repository";
import { desktopUiText } from "../../shared/i18n";
import type { LocalGalleryProgress } from "../../shared/local-gallery";
import type { AppSettings } from "../../shared/types";

function errorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, "");
}

export function LocalGallerySettings({ settings }: { settings: AppSettings }) {
  const { language, localGalleryDir: directory } = settings;
  const t = (key: string) => desktopUiText(language, key);
  const desktop = window.naiDesktop;
  const refreshSettings = useAppStore(state => state.refreshSettings);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [progress, setProgress] = useState<LocalGalleryProgress | null>(null);
  const [database, setDatabase] = useState<string | null | undefined>();
  const [error, setError] = useState("");
  const locked = busy || progress !== null;

  useEffect(() => {
    let active = true;
    let receivedProgress = false;
    const unsubscribeProgress = desktop.onLocalGalleryProgress(value => {
      receivedProgress = true;
      setProgress(value);
    });
    const refreshDatabase = () => {
      void desktop.getLocalGalleryStatus().then(status => {
        if (!active) return;
        setDatabase(status.databaseDirectory);
        if (!receivedProgress) setProgress(status.progress);
      }).catch(reason => { if (active) setError(errorMessage(reason)); });
    };
    const unsubscribeInstalled = desktop.onLocalGalleryInstalled(refreshDatabase);
    refreshDatabase();
    return () => {
      active = false;
      unsubscribeProgress();
      unsubscribeInstalled();
    };
  }, [desktop, directory]);

  const directoryEdit = useCommittedText(directory, async draft => {
    await desktop.setSetting("localGalleryDir", draft);
    setError("");
    await refreshSettings();
  }, { disabled: locked });
  const repositoryEdit = useCommittedText(settings.localGalleryRepository, async draft => {
    await desktop.setSetting("localGalleryRepository", draft);
    await refreshSettings();
  }, { disabled: locked });

  const run = (operation: () => Promise<void>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setError("");
    setBusy(true);
    void operation().catch(reason => setError(errorMessage(reason))).finally(() => {
      inFlight.current = false;
      setBusy(false);
    });
  };
  const changeDirectory = (choose: () => Promise<string | null>) => run(async () => {
    if (!await choose()) return;
    directoryEdit.reset();
    await refreshSettings();
  });
  const disabled = locked || directoryEdit.busy;
  const megabytes = (bytes: number) => new Intl.NumberFormat(language, { maximumFractionDigits: 1 }).format(bytes / 1_048_576);

  return <>
    <div className="settings-span-12 settings-directory-group settings-storage-group">
      <label className="field">
        <span>{t("localGallery.repository")}</span>
        <input {...repositoryEdit.inputProps} aria-invalid={!!repositoryEdit.error} spellCheck={false} />
      </label>
      {repositoryEdit.error && <p className="settings-field-error" role="alert">{errorMessage(repositoryEdit.error)}</p>}
      <div className="row-actions">
        <Button type="button" disabled={disabled || !!directoryEdit.error || !parseGitHubRepository(repositoryEdit.draft)}
          onClick={() => run(() => desktop.downloadLocalGallery(directory, repositoryEdit.draft))}>
          <IconText icon={<Icon name="download" />}>{t("localGallery.download")}</IconText>
        </Button>
      </div>
      {progress
        ? <p className="storage-directory-description" role="status">
          {t("localGallery.downloading")} {megabytes(progress.loaded)}{progress.total ? ` / ${megabytes(progress.total)}` : ""} MB
        </p>
        : <p className="storage-directory-description">{t("localGallery.downloadHint")}</p>}
      {error && <p className="settings-field-error" role="alert">{error}</p>}
    </div>
    <div className="settings-span-12 settings-directory-group settings-storage-group">
      <label className="field">
        <span>{t("localGallery.folder")}</span>
        <input {...directoryEdit.inputProps} aria-invalid={!!directoryEdit.error} spellCheck={false} />
      </label>
      {directoryEdit.error && <p className="settings-field-error" role="alert">{errorMessage(directoryEdit.error)}</p>}
      <div className="row-actions">
        <Button type="button" disabled={disabled} onClick={() => changeDirectory(desktop.selectLocalGalleryDir)}>
          <IconText icon={<Icon name="folder" />}>{t("settings.browse")}</IconText>
        </Button>
        <Button type="button" disabled={disabled} onClick={() => run(desktop.openLocalGalleryDir)}>
          <IconText icon="↗">{t("localGallery.openFolder")}</IconText>
        </Button>
        <Button type="button" disabled={disabled} onClick={() => changeDirectory(desktop.resetLocalGalleryDir)}>
          <IconText icon={<Icon name="refresh" />}>{t("settings.resetPresetImageDir")}</IconText>
        </Button>
      </div>
      <p className="storage-directory-description">{t("localGallery.folderHint")}</p>
      {database !== undefined && <p className="storage-directory-description local-gallery-status" role="status">
        {database ? `${t("localGallery.ready")} · ${database}` : t("localGallery.missing")}
      </p>}
    </div>
  </>;
}
