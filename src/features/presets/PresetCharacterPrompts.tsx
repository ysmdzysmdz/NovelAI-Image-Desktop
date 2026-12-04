import { Button } from "../../components/ui";
import { Icon } from "../../components/icons";
import { desktopUiFormat, desktopUiText } from "../../shared/i18n";
import { MAX_NAI_CHARACTER_PROMPTS, type AppLanguage, type CharCaption } from "../../shared/types";
import { PromptTextarea } from "../prompt-editor/PromptTextarea";
import "./preset-character-prompts.css";

const PROMPT_LABELS: Record<AppLanguage, { positive: string; negative: string; moveUp: string; moveDown: string }> = {
  "zh-CN": { positive: "正面提示词", negative: "负面提示词", moveUp: "上移", moveDown: "下移" },
  "zh-TW": { positive: "正面提示詞", negative: "負面提示詞", moveUp: "上移", moveDown: "下移" },
  "en-US": { positive: "Positive prompt", negative: "Negative prompt", moveUp: "Move up", moveDown: "Move down" },
  "ja-JP": { positive: "ポジティブプロンプト", negative: "ネガティブプロンプト", moveUp: "上へ", moveDown: "下へ" },
  "ko-KR": { positive: "긍정 프롬프트", negative: "부정 프롬프트", moveUp: "위로 이동", moveDown: "아래로 이동" },
};

export function PresetCharacterPrompts({
  value,
  onChange,
  language,
  disabled = false,
  hideEmpty = false,
}: {
  value: CharCaption[];
  onChange?: (value: CharCaption[]) => void;
  language: AppLanguage;
  disabled?: boolean;
  hideEmpty?: boolean;
}) {
  const editable = Boolean(onChange);
  const t = (key: string) => desktopUiText(language, key);
  const labels = PROMPT_LABELS[language];
  const update = (id: string, patch: Partial<Omit<CharCaption, "id">>) => {
    if (!disabled) onChange?.(value.map(caption => caption.id === id ? { ...caption, ...patch } : caption));
  };
  const move = (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction;
    if (disabled || nextIndex < 0 || nextIndex >= value.length) return;
    const next = [...value];
    [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
    onChange?.(next);
  };

  const visibleCharacters = value.map((caption, index) => ({ caption, index }))
    .filter(({ caption }) => !hideEmpty || caption.prompt.trim() || caption.negativePrompt?.trim());
  if (hideEmpty && !visibleCharacters.length) return null;

  return <section className="positive-preset-characters" aria-label={t("prompt.sectionCharacters")}>
    <header className="positive-preset-characters-heading">
      <strong>{t("prompt.sectionCharacters")} <small>{visibleCharacters.length}</small></strong>
      {editable && <Button type="button" disabled={disabled || value.length >= MAX_NAI_CHARACTER_PROMPTS}
        onClick={() => onChange?.([...value, { id: crypto.randomUUID(), prompt: "", negativePrompt: "", useCoords: false, x: 0.5, y: 0.5 }])}>
        <Icon name="plus" />{t("character.add")}
      </Button>}
    </header>
    {visibleCharacters.map(({ caption, index }) => {
      const label = desktopUiFormat(language, "character.label", { index: index + 1 });
      return <article className="positive-preset-character" key={caption.id}>
        <header className="positive-preset-character-heading">
          <strong>{label}</strong>
          {editable && <div className="positive-preset-character-actions">
            <Button type="button" variant="ghost" disabled={disabled || index === 0}
              aria-label={`${label} ${labels.moveUp}`} onClick={() => move(index, -1)}>{labels.moveUp}</Button>
            <Button type="button" variant="ghost" disabled={disabled || index === value.length - 1}
              aria-label={`${label} ${labels.moveDown}`} onClick={() => move(index, 1)}>{labels.moveDown}</Button>
            <Button type="button" variant="ghost" disabled={disabled}
              aria-label={`${label} ${t("character.delete")}`}
              onClick={() => onChange?.(value.filter(item => item.id !== caption.id))}><Icon name="trash" />{t("character.delete")}</Button>
          </div>}
        </header>
        {(!hideEmpty || caption.prompt?.trim()) && <div className={editable ? "positive-preset-prompt-field" : "positive-preset-prompt-preview"}>
          <strong>{labels.positive}</strong>
          <PromptTextarea autocomplete={false} value={caption.prompt} placeholder={`${label} ${labels.positive}`}
            readOnly={!editable || disabled} onChange={prompt => update(caption.id, { prompt })} />
        </div>}
        {(!hideEmpty || caption.negativePrompt?.trim()) && <div className={editable ? "positive-preset-prompt-field" : "positive-preset-prompt-preview"}>
          <strong>{labels.negative}</strong>
          <PromptTextarea autocomplete={false} value={caption.negativePrompt ?? ""} placeholder={`${label} ${labels.negative}`}
            readOnly={!editable || disabled} onChange={negativePrompt => update(caption.id, { negativePrompt })} />
        </div>}
        {editable ? <>
          <label className="positive-preset-character-position-toggle">
            <input type="checkbox" checked={caption.useCoords} disabled={disabled}
              aria-label={`${label} ${t("character.useCoords")}`}
              onChange={event => update(caption.id, { useCoords: event.target.checked })} />
            <span>{t("character.useCoords")}</span>
          </label>
          {caption.useCoords && <div className="positive-preset-character-coords" aria-label={`${label} ${t("character.exactPosition")}`}>
            {(["x", "y"] as const).map(axis => <label key={axis}>
              <span>{t(`character.${axis}`)}</span>
              <input type="number" min={0} max={1} step={0.01} value={caption[axis]} disabled={disabled}
                aria-label={`${label} ${t(`character.${axis}`)}`}
                onChange={event => {
                  const coordinate = event.target.valueAsNumber;
                  if (Number.isFinite(coordinate)) update(caption.id, { [axis]: Math.min(1, Math.max(0, coordinate)) });
                }} />
            </label>)}
          </div>}
        </> : <small className="positive-preset-character-position-summary">
          {caption.useCoords ? `${t("character.exactPosition")} · X ${caption.x} · Y ${caption.y}` : t("character.aiChoice")}
        </small>}
      </article>;
    })}
  </section>;
}
