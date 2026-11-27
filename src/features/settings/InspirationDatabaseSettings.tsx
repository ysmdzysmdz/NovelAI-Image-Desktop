import { useEffect, useRef, useState } from "react";
import { useAppStore } from "../../app/store";
import { Icon } from "../../components/icons";
import { Button, IconText } from "../../components/ui";
import { useCommittedText } from "../../components/useCommittedText";
import { parseGitHubRepository } from "../../shared/github-repository";
import { desktopUiText } from "../../shared/i18n";
import { INSPIRATION_SOURCES, type InspirationSource } from "../../shared/inspiration";
import type { AppSettings } from "../../shared/types";
import { useInspirationDatabaseVersion } from "../local-data/useInspirationDatabaseVersion";

function errorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, "");
}

export function InspirationDatabaseSettings({ settings }: { settings: AppSettings }) {
  const { language, localDataDir: directory } = settings;
  const t = (key: string) => desktopUiText(language, key);
  const desktop = window.naiDesktop;
  const refreshSettings = useAppStore(state => state.refreshSettings);
  const [busy, setBusy] = useState<"download" | "directory" | null>(null);
  const inFlight = useRef(false);
  const [error, setError] = useState("");
  const [available, setAvailable] = useState<InspirationSource[]>();
  const version = useInspirationDatabaseVersion();

  useEffect(() => {
    let active = true;
    void desktop.listLocalInspirationSources().then(
      sources => { if (active) setAvailable(sources); },
      reason => { if (active) setError(errorMessage(reason)); },
    );
    return () => { active = false; };
  }, [desktop, directory, version]);

  const directoryEdit = useCommittedText(directory, async draft => {
    await desktop.setSetting("localDataDir", draft);
    setError("");
    await refreshSettings();
  }, { disabled: busy !== null });
  const repositoryEdit = useCommittedText(settings.inspirationRepository, async draft => {
    await desktop.setSetting("inspirationRepository", draft);
    await refreshSettings();
  }, { disabled: busy !== null });

  const run = (kind: NonNullable<typeof busy>, operation: () => Promise<void>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(kind);
    setError("");
    void operation().catch(reason => setError(errorMessage(reason))).finally(() => {
      inFlight.current = false;
      setBusy(null);
    });
  };
  const changeDirectory = (choose: () => Promise<string | null>) => run("directory", async () => {
    if (!await choose()) return;
    directoryEdit.reset();
    await refreshSettings();
    setAvailable(await desktop.listLocalInspirationSources());
  });
  const locked = busy !== null || directoryEdit.busy;
  const missing = available && INSPIRATION_SOURCES.filter(source => !available.includes(source));

  return <>
    <div className="settings-span-12 settings-directory-group settings-storage-group">
      <label className="field">
        <span>{t("localGallery.repository")}</span>
        <input {...repositoryEdit.inputProps} aria-invalid={!!repositoryEdit.error} spellCheck={false} />
      </label>
      {repositoryEdit.error && <p className="settings-field-error" role="alert">{errorMessage(repositoryEdit.error)}</p>}
      <div className="row-actions">
        <Button type="button" disabled={locked || !!directoryEdit.error || !parseGitHubRepository(repositoryEdit.draft)}
          onClick={() => run("download", () => desktop.downloadInspirationDatabase(directory, repositoryEdit.draft))}>
          <IconText icon={<Icon name="download" />}>{t("localGallery.download")}</IconText>
        </Button>
      </div>
      {busy === "download" && <p className="storage-directory-description" role="status">{t("inspiration.databaseDownloading")}</p>}
      <p className="storage-directory-description">{t("inspiration.databaseDownloadHint")}</p>
      {error && <p className="settings-field-error" role="alert">{error}</p>}
    </div>
    <div className="settings-span-12 settings-directory-group settings-storage-group">
      <label className="field">
        <span>{t("settings.localDataDir")}</span>
        <input {...directoryEdit.inputProps} aria-invalid={!!directoryEdit.error} spellCheck={false} />
      </label>
      {directoryEdit.error && <p className="settings-field-error" role="alert">{errorMessage(directoryEdit.error)}</p>}
      <div className="row-actions">
        <Button type="button" disabled={locked} onClick={() => changeDirectory(desktop.selectLocalDataDir)}>
          <IconText icon={<Icon name="folder" />}>{t("settings.changeDirectory")}</IconText>
        </Button>
        <Button type="button" disabled={locked} onClick={() => run("directory", desktop.openLocalDataDir)}>
          <IconText icon="↗">{t("settings.openLocalDataDir")}</IconText>
        </Button>
        <Button type="button" disabled={locked} onClick={() => changeDirectory(desktop.resetLocalDataDir)}>
          <IconText icon={<Icon name="refresh" />}>{t("settings.resetPresetImageDir")}</IconText>
        </Button>
      </div>
      <p className="storage-directory-description">{t("settings.localDataDirDesc")}</p>
      {missing && <p className="storage-directory-description" role="status">
        {missing.length ? `${t("inspiration.databaseMissing")} ${missing.map(source => `${source}-done.csv`).join(", ")}` : t("localGallery.ready")}
      </p>}
    </div>
  </>;
}
