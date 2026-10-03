import { useEffect, useState } from "react";
import type { AppSettings, SettingKey } from "../../shared/types";
import { DEFAULT_PROMPT_SELECTION_COLOR, applyPromptColors, normalizePromptColors, normalizeRgb } from "../prompt-editor/prompt-colors";

export function PromptColorSettings({ settings, update }: {
  settings: AppSettings;
  update: <K extends SettingKey>(key: K, value: AppSettings[K]) => Promise<unknown>;
}) {
  const savedColors = () => [...normalizePromptColors(settings.promptLineColors), normalizeRgb(settings.promptSelectionColor ?? "") ?? DEFAULT_PROMPT_SELECTION_COLOR];
  const [draft, setDraft] = useState(savedColors);
  useEffect(() => { setDraft(savedColors()); }, [settings.promptLineColors, settings.promptSelectionColor]);
  useEffect(() => () => applyPromptColors(document.documentElement, settings.promptLineColors, settings.promptSelectionColor), [settings.promptLineColors, settings.promptSelectionColor]);
  const labels = {
    "zh-CN": ["提示词行背景色", "颜色", "输入 6 位十六进制 RGB（如 #77A669），可省略 #。失焦或按 Enter 保存。", "请输入 6 位十六进制 RGB。"],
    "zh-TW": ["提示詞行背景色", "顏色", "輸入 6 位十六進位 RGB（如 #77A669），可省略 #。失焦或按 Enter 儲存。", "請輸入 6 位十六進位 RGB。"],
    "en-US": ["Prompt line backgrounds", "Color", "Enter 6-digit hex RGB (e.g. #77A669). # is optional. Blur or press Enter to save.", "Enter a 6-digit hex RGB color."],
    "ja-JP": ["プロンプト行の背景色", "色", "6 桁の RGB（例：#77A669）を入力。# は省略可。フォーカスを外すか Enter で保存。", "6 桁の RGB を入力してください。"],
    "ko-KR": ["프롬프트 줄 배경색", "색상", "6자리 RGB 입력(예: #77A669). # 생략 가능. 포커스를 옮기거나 Enter로 저장.", "6자리 RGB 색상을 입력하세요."],
  }[settings.language];
  async function save(index: number) {
    const color = normalizeRgb(draft[index]);
    if (!color) return;
    if (index === 4) { await update("promptSelectionColor", color); return; }
    const colors = normalizePromptColors(settings.promptLineColors);
    colors[index] = color;
    await update("promptLineColors", colors);
  }
  const selectionLabel = { "zh-CN": "选中文字背景色", "zh-TW": "選取文字背景色", "en-US": "Selected text background", "ja-JP": "選択文字の背景色", "ko-KR": "선택한 텍스트 배경색" }[settings.language];
  return <section className="prompt-color-settings">
    <strong>{labels[0]}</strong>
    <p className="field-hint">{labels[2]}</p>
    <div className="prompt-color-grid">{draft.map((value, index) => <label className="field" key={index}>
      <span>{index === 4 ? selectionLabel : `${labels[1]} ${index + 1}`}</span>
      <input value={value} maxLength={7} spellCheck={false} aria-invalid={!normalizeRgb(value)}
        placeholder="#77A669" title={normalizeRgb(value) ? undefined : labels[3]}
        onChange={event => {
          const next = draft.map((item, i) => i === index ? event.target.value : item);
          setDraft(next);
          const color = normalizeRgb(event.target.value);
          if (color) document.documentElement.style.setProperty(index === 4 ? "--prompt-selection-color" : `--prompt-line-color-${index}`, color);
        }} onBlur={() => void save(index)} onKeyDown={event => {
          if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); }
        }} />
      <div className="prompt-color-swatch" style={{ background: normalizeRgb(value) ?? savedColors()[index] }} aria-hidden="true" />
      {!normalizeRgb(value) && <small role="status">{labels[3]}</small>}
    </label>)}</div>
  </section>;
}
