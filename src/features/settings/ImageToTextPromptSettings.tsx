import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useAppStore } from "../../app/store";
import { Icon } from "../../components/icons";
import { AppPortal, Button, IconText } from "../../components/ui";
import { useCommittedText } from "../../components/useCommittedText";
import { desktopUiText } from "../../shared/i18n";
import { parseGitHubRepository } from "../../shared/github-repository";
import type { AppSettings } from "../../shared/types";
import { imageToTextPromptText } from "./image-to-text-prompt-text";

type PromptDraft = { file: string | null; name: string; content: string };

function PromptDialog({ title, onCancel, children, editor = false }: {
  title: string; onCancel: () => void; children: ReactNode; editor?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return <AppPortal>
    <dialog ref={ref} className={`image-to-text-prompt-dialog${editor ? " image-to-text-prompt-editor" : ""}`}
      aria-labelledby={titleId} onCancel={event => { event.preventDefault(); onCancel(); }}>
      <h3 id={titleId}>{title}</h3>
      {children}
    </dialog>
  </AppPortal>;
}

function errorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, "");
}

export function ImageToTextPromptSettings({ settings }: { settings: AppSettings }) {
  const { language, imageToTextPromptDir: directory } = settings;
  const text = imageToTextPromptText(language);
  const t = (key: string) => desktopUiText(language, key);
  const desktop = window.naiDesktop;
  const refreshSettings = useAppStore(state => state.refreshSettings);
  const [fileList, setFileList] = useState<{ directory: string; files?: string[]; error?: string }>();
  const [listVersion, setListVersion] = useState(0);
  const [busy, setBusy] = useState<"download" | "file" | "directory" | null>(null);
  const inFlight = useRef(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [editor, setEditor] = useState<PromptDraft | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    let active = true;
    void desktop.listImageToTextPrompts(directory).then(
      files => { if (active) setFileList({ directory, files }); },
      reason => { if (active) setFileList({ directory, error: errorMessage(reason) }); },
    );
    return () => { active = false; };
  }, [desktop, directory, listVersion]);

  const directoryEdit = useCommittedText(directory, async draft => {
    await desktop.setSetting("imageToTextPromptDir", draft);
    setNotice("");
    await refreshSettings();
  }, { disabled: busy !== null });
  const repositoryEdit = useCommittedText(settings.imageToTextPromptRepository, async draft => {
    await desktop.setSetting("imageToTextPromptRepository", draft);
    await refreshSettings();
  }, { disabled: busy !== null });
  const locked = busy !== null || directoryEdit.busy;
  const filesLocked = locked || !!directoryEdit.error;
  const list = fileList?.directory === directory ? fileList : undefined;

  const closeEditor = () => {
    setEditor(null);
    setConfirmDelete(false);
    setError("");
  };
  const run = (kind: NonNullable<typeof busy>, operation: () => Promise<void>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setError("");
    setNotice("");
    setBusy(kind);
    void operation().catch(reason => setError(errorMessage(reason))).finally(() => {
      if (kind !== "directory") setListVersion(version => version + 1);
      inFlight.current = false;
      setBusy(null);
    });
  };
  const changeDirectory = (choose: () => Promise<string | null>) => run("directory", async () => {
    if (await choose()) {
      directoryEdit.reset();
      await refreshSettings();
      setListVersion(version => version + 1);
    }
  });
  const download = (repository: string) => {
    setDownloadUrl(null);
    run("download", async () => {
      const count = await desktop.downloadImageToTextPrompts(directory, repository);
      setNotice(count ? text.downloaded(count) : text.noMarkdown);
    });
  };

  return <>
    <div className="settings-span-12 settings-directory-group settings-storage-group">
      <label className="field">
        <span>{text.repository}</span>
        <input {...repositoryEdit.inputProps} aria-invalid={!!repositoryEdit.error} spellCheck={false} />
      </label>
      {repositoryEdit.error && <p className="image-to-text-prompt-error" role="alert">{errorMessage(repositoryEdit.error)}</p>}
      <div className="row-actions">
        <Button type="button" disabled={filesLocked || !parseGitHubRepository(repositoryEdit.draft)}
          onClick={() => setDownloadUrl(repositoryEdit.draft)}>
          <IconText icon={<Icon name="download" />}>{busy === "download" ? text.downloading : text.download}</IconText>
        </Button>
      </div>
      <p className="storage-directory-description">{text.overwrite}</p>
      {notice && <p className="storage-directory-description" role="status">{notice}</p>}
    </div>
    <div className="settings-span-12 settings-directory-group settings-storage-group">
      <label className="field">
        <span>{text.directory}</span>
        <input {...directoryEdit.inputProps} aria-invalid={!!directoryEdit.error} spellCheck={false} />
      </label>
      {directoryEdit.error && <p className="image-to-text-prompt-error" role="alert">{errorMessage(directoryEdit.error)}</p>}
      <div className="row-actions">
        <Button type="button" disabled={locked} onClick={() => changeDirectory(desktop.selectImageToTextPromptDir)}>
          <IconText icon={<Icon name="folder" />}>{t("settings.changeDirectory")}</IconText>
        </Button>
        <Button type="button" disabled={locked} onClick={() => run("directory", desktop.openImageToTextPromptDir)}>
          <IconText icon="↗">{text.openDirectory}</IconText>
        </Button>
        <Button type="button" disabled={locked} onClick={() => changeDirectory(desktop.resetImageToTextPromptDir)}>
          <IconText icon={<Icon name="refresh" />}>{t("settings.resetPresetImageDir")}</IconText>
        </Button>
      </div>
    </div>
    <div className="settings-span-12 image-to-text-prompt-files settings-storage-group">
      <div className="row-actions">
        <Button type="button" disabled={filesLocked} onClick={() => {
          setError("");
          setEditor({ file: null, name: "", content: "" });
        }}>
          <IconText icon={<Icon name="plus" />}>{text.add}</IconText>
        </Button>
      </div>
      {list?.files && list.files.length > 0 && <ul>
        {list.files.map(file => <li key={file}>
          <span>{file}</span>
          <Button type="button" disabled={filesLocked} onClick={() => run("file", async () => {
            const content = await desktop.readImageToTextPrompt(directory, file);
            setEditor({ file, name: file.slice(file.lastIndexOf("/") + 1), content });
          })}>{text.edit}</Button>
        </li>)}
      </ul>}
      {!list && <p className="storage-directory-description" role="status">{text.loading}</p>}
      {list?.files?.length === 0 && <p className="storage-directory-description">{text.empty}</p>}
      {list?.error && <p className="image-to-text-prompt-error" role="alert">{list.error}</p>}
      {!editor && error && <p className="image-to-text-prompt-error" role="alert">{error}</p>}
    </div>
    {downloadUrl && <PromptDialog title={text.downloadTitle} onCancel={() => setDownloadUrl(null)}>
      <p>{text.overwrite}</p>
      <div className="row-actions">
        <Button type="button" autoFocus onClick={() => setDownloadUrl(null)}>{t("common.cancel")}</Button>
        <Button type="button" variant="primary" onClick={() => download(downloadUrl)}>{text.download}</Button>
      </div>
    </PromptDialog>}
    {editor && <PromptDialog editor title={editor.file ? text.edit : text.add} onCancel={() => {
      if (busy) return;
      if (confirmDelete) setConfirmDelete(false);
      else closeEditor();
    }}>
      <form onSubmit={event => {
        event.preventDefault();
        if (confirmDelete || !editor.name.trim()) return;
        run("file", async () => {
          await desktop.saveImageToTextPrompt(directory, editor.file, editor.name, editor.content);
          closeEditor();
        });
      }}>
        <label className="field">
          <span>{text.filename}</span>
          <input autoFocus value={editor.name} readOnly={!!busy} spellCheck={false}
            onChange={event => setEditor({ ...editor, name: event.target.value })} />
        </label>
        <label className="field">
          <span>{text.content}</span>
          <textarea value={editor.content} readOnly={!!busy} spellCheck={false}
            onChange={event => setEditor({ ...editor, content: event.target.value })} />
        </label>
        {error && <p className="image-to-text-prompt-error" role="alert">{error}</p>}
        {confirmDelete && <p role="status">{text.deleteMessage}</p>}
        <div className="row-actions">
          {editor.file !== null && <Button type="button" variant="danger" disabled={!!busy} onClick={() => {
            if (!confirmDelete) {
              setError("");
              setConfirmDelete(true);
              return;
            }
            const file = editor.file;
            if (file === null) return;
            run("file", async () => {
              await desktop.deleteImageToTextPrompt(directory, file);
              closeEditor();
            });
          }}>{confirmDelete ? t("common.confirm") : text.delete}</Button>}
          <Button type="button" disabled={!!busy} onClick={() => {
            if (confirmDelete) setConfirmDelete(false);
            else closeEditor();
          }}>{t("common.cancel")}</Button>
          {!confirmDelete && <Button type="submit" variant="primary" disabled={!!busy || !editor.name.trim()}>{text.save}</Button>}
        </div>
      </form>
    </PromptDialog>}
  </>;
}
