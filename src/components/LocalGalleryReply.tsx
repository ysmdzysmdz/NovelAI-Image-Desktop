import { useEffect, useId, useState } from "react";
import { useAppStore } from "../app/store";
import { PromptEditor } from "../features/prompt-editor/PromptEditor";
import { desktopUiText } from "../shared/i18n";
import { Icon } from "./icons";
import { Button } from "./ui";

type ReplyEditor = { value: string; saved: string; status?: "saving" | "saved" | "saveFailed" };
type ReplyState = ReplyEditor | { status: "loadFailed" };

export function LocalGalleryReply({ imageUrl }: { imageUrl: string }) {
  const language = useAppStore(state => state.settings?.language);
  const t = (key: string) => desktopUiText(language, key);
  const desktop = window.naiDesktop;
  const titleId = useId();
  const [replies, setReplies] = useState<Record<string, ReplyState | undefined>>({});
  const [openByImage, setOpenByImage] = useState<Record<string, boolean | undefined>>({});
  const current = replies[imageUrl];
  const loadFailed = current?.status === "loadFailed";
  const editor = loadFailed ? undefined : current;
  const open = openByImage[imageUrl] ?? (loadFailed || Boolean(editor?.saved.trim()));
  const canSave = editor && editor.value !== editor.saved && editor.status !== "saving";

  function setOpen(value: boolean) {
    setOpenByImage(previous => ({ ...previous, [imageUrl]: value }));
  }

  useEffect(() => {
    if (current) return;
    let active = true;
    void desktop.readLocalGalleryAiReply(imageUrl).then(
      reply => {
        if (!active) return;
        const value = reply.replace(/\r\n?/g, "\n");
        setReplies(previous => ({ ...previous, [imageUrl]: { value, saved: value } }));
      },
      () => { if (active) setReplies(previous => ({ ...previous, [imageUrl]: { status: "loadFailed" } })); },
    );
    return () => { active = false; };
  }, [desktop, imageUrl, current]);

  async function saveReply() {
    if (!canSave || !editor) return;
    setOpen(true);
    setReplies(previous => ({ ...previous, [imageUrl]: { ...editor, status: "saving" } }));
    try {
      await desktop.saveLocalGalleryAiReply(imageUrl, editor.value);
      setReplies(previous => ({ ...previous, [imageUrl]: { ...editor, saved: editor.value, status: "saved" } }));
    } catch {
      setReplies(previous => ({ ...previous, [imageUrl]: { ...editor, status: "saveFailed" } }));
    }
  }

  return <details className="local-gallery-detail-disclosure local-gallery-reply" open={open}>
    <summary onClick={event => { event.preventDefault(); setOpen(!open); }}>
      <span id={titleId}>{t("localGallery.aiReply")}</span>
      <Icon name="chevronDown" />
    </summary>
    <div className="local-gallery-reply-body">
      <div className="local-gallery-reply-actions">
        <div className="local-gallery-reply-status" role="status">
          {current?.status === "saved" && t("localGallery.replySaved")}
          {loadFailed && t("localGallery.replyLoadFailed")}
          {current?.status === "saveFailed" && t("localGallery.replySaveFailed")}
        </div>
        {loadFailed ?
          <Button type="button" onClick={() => {
            setOpen(true);
            setReplies(previous => ({ ...previous, [imageUrl]: undefined }));
          }}>{t("common.retry")}</Button> :
          <Button type="button" variant="primary" disabled={!canSave} onClick={saveReply}>{t("localGallery.saveReply")}</Button>}
      </div>
      <PromptEditor key={`${imageUrl}:${editor ? "ready" : "pending"}`} className="local-gallery-reply-editor"
        ariaLabelledBy={titleId} highlightLines={false} value={editor?.value ?? ""} readOnly={!editor || editor.status === "saving"}
        placeholder={loadFailed ? undefined : t(current ? "localGallery.replyPlaceholder" : "common.loading")}
        onChange={value => {
          if (!editor || editor.status === "saving") return;
          setReplies(previous => ({ ...previous, [imageUrl]: { value, saved: editor.saved } }));
        }} />
    </div>
  </details>;
}
