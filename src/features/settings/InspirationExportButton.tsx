import { useState } from "react";
import { Button } from "../../components/ui";
import { normalizeAppLanguage } from "../../shared/i18n";
import type { AppLanguage } from "../../shared/types";

const TEXT = {
  "zh-CN": ["导出数据", "正在导出…", "三个 CSV 已导出至：", "导出失败："],
  "zh-TW": ["匯出資料", "正在匯出…", "三個 CSV 已匯出至：", "匯出失敗："],
  "en-US": ["Export data", "Exporting…", "Three CSV files exported to: ", "Export failed: "],
  "ja-JP": ["データをエクスポート", "エクスポート中…", "3 つの CSV の保存先：", "エクスポート失敗："],
  "ko-KR": ["데이터 내보내기", "내보내는 중…", "CSV 파일 3개 저장 위치: ", "내보내기 실패: "],
};

export function InspirationExportButton({ language }: { language: AppLanguage }) {
  const text = TEXT[normalizeAppLanguage(language)];
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function runExport() {
    setBusy(true);
    setMessage("");
    try {
      const destination = await window.naiDesktop.exportInspirationData();
      if (destination) setMessage(text[2] + destination);
    } catch (error) {
      setMessage(text[3] + (error instanceof Error ? error.message : String(error)));
    } finally {
      setBusy(false);
    }
  }
  return <div className="inspiration-export">
    <Button disabled={busy} onClick={() => void runExport()}>{text[busy ? 1 : 0]}</Button>
    {message && <div role="status">{message}</div>}
  </div>;
}
