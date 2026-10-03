import { useEffect, useState } from "react";
import type { AppSettings, SettingKey } from "../../shared/types";
import { Button, SelectMenuCompat } from "../../components/ui";

const labels = {
  "zh-CN": ["字体", "默认字体", "搜索本机字体", "刷新字体", "正在读取本机字体…", "读取字体失败，请重试。", "应用于界面和文本输入区域。", "文本框字号", "默认字号", "仅调整多行文本框（textarea），范围 10–32 px。", "字体预览", "字体预览：你好，世界！\nThe quick brown fox jumps over the lazy dog. 0123456789", "未找到匹配的字体。"],
  "zh-TW": ["字型", "預設字型", "搜尋本機字型", "重新讀取字型", "正在讀取本機字型…", "讀取字型失敗，請重試。", "套用至介面和文字輸入區域。", "文字框字級", "預設字級", "僅調整多行文字框（textarea），範圍 10–32 px。", "字型預覽", "字型預覽：你好，世界！\nThe quick brown fox jumps over the lazy dog. 0123456789", "找不到相符的字型。"],
  en: ["Font", "Default font", "Search installed fonts", "Refresh fonts", "Loading installed fonts…", "Could not load fonts. Please retry.", "Applies to the interface and text inputs.", "Textarea font size", "Default size", "Only affects multiline textareas. Range: 10–32 px.", "Font preview", "Font preview: Hello, world!\nThe quick brown fox jumps over the lazy dog. 0123456789", "No matching fonts."],
  ja: ["フォント", "既定のフォント", "インストール済みフォントを検索", "フォントを更新", "フォントを読み込み中…", "読み込みに失敗しました。再試行してください。", "画面とテキスト入力欄に適用します。", "テキストエリアの文字サイズ", "既定のサイズ", "複数行テキスト欄（textarea）のみ。範囲：10–32 px。", "プレビュー", "プレビュー：こんにちは、世界！\nThe quick brown fox jumps over the lazy dog. 0123456789", "一致するフォントがありません。"],
  ko: ["글꼴", "기본 글꼴", "설치된 글꼴 검색", "글꼴 새로고침", "글꼴을 불러오는 중…", "글꼴을 불러오지 못했습니다. 다시 시도하세요.", "화면과 텍스트 입력란에 적용됩니다.", "텍스트 영역 글꼴 크기", "기본 크기", "여러 줄 텍스트 영역(textarea)에만 적용됩니다. 범위: 10–32 px.", "글꼴 미리 보기", "미리 보기: 안녕하세요!\nThe quick brown fox jumps over the lazy dog. 0123456789", "일치하는 글꼴이 없습니다."],
};

export function TypographySettings({ settings, update }: {
  settings: AppSettings;
  update: <K extends SettingKey>(key: K, value: AppSettings[K]) => Promise<unknown>;
}) {
  const text = labels[settings.language === "en-US" ? "en" : settings.language === "ja-JP" ? "ja" : settings.language === "ko-KR" ? "ko" : settings.language];
  const [fonts, setFonts] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setFailed(false);
    void window.naiDesktop.listSystemFonts().then((items) => {
      if (active) setFonts(items);
    }).catch(() => {
      if (active) setFailed(true);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [revision]);
  const filtered = fonts.filter((font) => font.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const selected = settings.fontFamily || "";
  const choices = selected && !filtered.includes(selected) ? [selected, ...filtered] : filtered;
  return <>
    <div className="field typography-settings">
      <label className="field">
        <span>{text[0]}</span>
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={text[2]} aria-label={text[2]} />
        <SelectMenuCompat value={selected} aria-label={text[0]} onChange={(event) => void update("fontFamily", event.target.value)}>
          <option value="">{text[1]}</option>
          {choices.map((font) => <option key={font} value={font}>{font}</option>)}
        </SelectMenuCompat>
      </label>
      <div className="row-actions">
        <Button disabled={loading} onClick={() => setRevision((value) => value + 1)}>{text[3]}</Button>
        <span className="field-hint" role="status">{loading ? text[4] : failed ? text[5] : query && !filtered.length ? text[12] : `${fonts.length}`}</span>
      </div>
      <p className="field-hint">{text[6]}</p>
    </div>
    <label className="field">
      <span>{text[7]}</span>
      <SelectMenuCompat value={settings.textareaFontSize || 0} onChange={(event) => void update("textareaFontSize", Number(event.target.value))}>
        <option value={0}>{text[8]}</option>
        {Array.from({ length: 23 }, (_, index) => index + 10).map((size) => <option key={size} value={size}>{size} px</option>)}
      </SelectMenuCompat>
      <span className="field-hint">{text[9]}</span>
    </label>
    <label className="field">
      <span>{text[10]}</span>
      <textarea rows={3} defaultValue={text[11]} key={settings.language} spellCheck={false} />
    </label>
  </>;
}
