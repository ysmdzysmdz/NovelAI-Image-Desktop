import { useEffect, useState } from "react";
import { useAppStore } from "../app/store";
import { desktopUiText } from "../shared/i18n";
import { Button } from "./ui";

type PromptFiles = { directory: string; files: string[]; failed?: boolean };
type Assembly = {
  key: string;
  content?: string;
  status?: "loadFailed" | "copyFailed" | "copied";
};

export function LocalGalleryPrompt({ basePrompt, imageUrl }: { basePrompt: string; imageUrl: string }) {
  const directory = useAppStore(state => state.settings?.imageToTextPromptDir);
  const language = useAppStore(state => state.settings?.language);
  const t = (key: string) => desktopUiText(language, key);
  const desktop = window.naiDesktop;
  const [fileList, setFileList] = useState<PromptFiles>();
  const [selection, setSelection] = useState<{ directory: string; file: string }>();
  const [assembly, setAssembly] = useState<Assembly>();
  const [copying, setCopying] = useState(false);
  const list = fileList?.directory === directory ? fileList : undefined;
  const file = selection && selection.directory === directory ? selection.file : "";
  const key = JSON.stringify([directory, file, basePrompt, imageUrl]);
  const current = assembly?.key === key ? assembly : undefined;

  useEffect(() => {
    if (!directory) return;
    let active = true;
    void desktop.listImageToTextPrompts(directory).then(
      files => { if (active) setFileList({ directory, files }); },
      () => { if (active) setFileList({ directory, files: [], failed: true }); },
    );
    return () => { active = false; };
  }, [desktop, directory]);

  useEffect(() => {
    if (!directory || !file) return;
    let active = true;
    void desktop.assembleImageToTextPrompt(directory, file, basePrompt, imageUrl).then(
      content => { if (active) setAssembly({ key, content }); },
      () => { if (active) setAssembly({ key, status: "loadFailed" }); },
    );
    return () => { active = false; };
  }, [desktop, directory, file, basePrompt, imageUrl, key]);

  async function copyPrompt() {
    if (!directory || !file || !current || copying) return;
    setCopying(true);
    try {
      const content = await desktop.assembleImageToTextPrompt(directory, file, basePrompt, imageUrl, true);
      setAssembly(previous => previous?.key === key ? { key, content, status: "copied" } : previous);
    } catch {
      setAssembly(previous => previous?.key === key ? { ...previous, status: "copyFailed" } : previous);
    } finally {
      setCopying(false);
    }
  }

  let preview = "";
  if (!directory) preview = t("localGallery.promptFilesEmpty");
  else if (list?.failed) preview = t("localGallery.promptLoadFailed");
  else if (!list || (file && !current)) preview = t("common.loading");
  else if (!list.files.length) preview = t("localGallery.promptFilesEmpty");
  else if (current) preview = current.content ?? t("localGallery.promptLoadFailed");

  return <div className="local-gallery-prompt">
    <div className="local-gallery-prompt-controls">
      <select aria-label={t("localGallery.choosePrompt")} value={file} disabled={!list?.files.length} title={file || undefined}
        onChange={event => {
          if (!directory) return;
          setSelection({ directory, file: event.currentTarget.value });
          setAssembly(undefined);
        }}>
        <option value="" disabled>{t("localGallery.choosePrompt")}</option>
        {list?.files.map(name => <option key={name} value={name}>{name}</option>)}
      </select>
      <Button type="button" disabled={!current || copying} onClick={copyPrompt}>{t("localGallery.assemblePrompt")}</Button>
    </div>
    {preview && <pre className="local-gallery-prompt-preview" role="region" aria-label={t("localGallery.promptPreview")} tabIndex={0}>{preview}</pre>}
    <div className="local-gallery-prompt-status" role="status">
      {current?.status === "copied" && t("inspiration.copied")}
      {current?.status === "copyFailed" && t("localGallery.promptCopyFailed")}
    </div>
  </div>;
}
