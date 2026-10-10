import { useEffect, useRef } from "react";
import type { AppSettings, SettingKey } from "../../shared/types";
import { useCommittedText } from "../../components/useCommittedText";
import { DEFAULT_PROMPT_SELECTION_COLOR, applyPromptColors, normalizePromptColors, normalizeRgb } from "../prompt-editor/prompt-colors";

function PromptColorInput({ value, index, label, errorText, save }: {
  value: string;
  index: number;
  label: string;
  errorText: string;
  save: (index: number, color: string) => Promise<unknown>;
}) {
  const { draft, error, inputProps } = useCommittedText(value, next => {
    const color = normalizeRgb(next);
    if (!color) throw new Error(errorText);
    return save(index, color);
  });
  const color = normalizeRgb(draft);
  const message = error || (!color ? errorText : "");
  return <label className="field">
    <span>{label}</span>
    <input {...inputProps} maxLength={7} spellCheck={false} aria-invalid={!!message}
      placeholder="#77A669" title={message || undefined}
      onChange={event => {
        inputProps.onChange(event);
        const next = normalizeRgb(event.target.value);
        if (next) document.documentElement.style.setProperty(index === 4 ? "--prompt-selection-color" : `--prompt-line-color-${index}`, next);
      }} onKeyDown={event => {
        inputProps.onKeyDown(event);
        if (event.key === "Escape" && !event.nativeEvent.isComposing) {
          document.documentElement.style.setProperty(index === 4 ? "--prompt-selection-color" : `--prompt-line-color-${index}`, value);
        }
      }} />
    <div className="prompt-color-swatch" style={{ background: color ?? value }} aria-hidden="true" />
    {message && <small role="status">{message}</small>}
  </label>;
}

export function PromptColorSettings({ settings, update }: {
  settings: AppSettings;
  update: <K extends SettingKey>(key: K, value: AppSettings[K]) => Promise<unknown>;
}) {
  const savedColors = () => [...normalizePromptColors(settings.promptLineColors), normalizeRgb(settings.promptSelectionColor ?? "") ?? DEFAULT_PROMPT_SELECTION_COLOR];
  const saveQueue = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => () => applyPromptColors(document.documentElement, settings.promptLineColors, settings.promptSelectionColor), [settings.promptLineColors, settings.promptSelectionColor]);
  const labels = {
    "zh-CN": ["提示词行背景色", "颜色", "输入 6 位十六进制 RGB（如 #77A669），可省略 #。失焦或按 Enter 保存。", "请输入 6 位十六进制 RGB。"],
    "zh-TW": ["提示詞行背景色", "顏色", "輸入 6 位十六進位 RGB（如 #77A669），可省略 #。失焦或按 Enter 儲存。", "請輸入 6 位十六進位 RGB。"],
    "en-US": ["Prompt line backgrounds", "Color", "Enter 6-digit hex RGB (e.g. #77A669). # is optional. Blur or press Enter to save.", "Enter a 6-digit hex RGB color."],
    "ja-JP": ["プロンプト行の背景色", "色", "6 桁の RGB（例：#77A669）を入力。# は省略可。フォーカスを外すか Enter で保存。", "6 桁の RGB を入力してください。"],
    "ko-KR": ["프롬프트 줄 배경색", "색상", "6자리 RGB 입력(예: #77A669). # 생략 가능. 포커스를 옮기거나 Enter로 저장.", "6자리 RGB 색상을 입력하세요."],
  }[settings.language];
  function save(index: number, color: string) {
    // Each line color shares one setting array; merge against the latest saved
    // array in order so a slow save cannot undo an edit to another color.
    const pending = saveQueue.current.catch(() => undefined).then(async () => {
      if (index === 4) { await update("promptSelectionColor", color); return; }
      const current = await window.naiDesktop.getSettings();
      const colors = normalizePromptColors(current.promptLineColors);
      colors[index] = color;
      await update("promptLineColors", colors);
    });
    saveQueue.current = pending;
    return pending;
  }
  const selectionLabel = { "zh-CN": "选中文字背景色", "zh-TW": "選取文字背景色", "en-US": "Selected text background", "ja-JP": "選択文字の背景色", "ko-KR": "선택한 텍스트 배경색" }[settings.language];
  return <section className="prompt-color-settings">
    <strong>{labels[0]}</strong>
    <p className="field-hint">{labels[2]}</p>
    <div className="prompt-color-grid">{savedColors().map((value, index) => <PromptColorInput
      key={index} value={value} index={index} save={save} errorText={labels[3]}
      label={index === 4 ? selectionLabel : `${labels[1]} ${index + 1}`} />)}</div>
  </section>;
}
