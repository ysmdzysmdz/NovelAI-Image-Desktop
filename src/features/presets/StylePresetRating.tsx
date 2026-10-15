import { useState } from "react";
import { MdStar, MdStarBorder } from "react-icons/md";
import type { AppLanguage } from "../../shared/types";

const TEXT: Record<AppLanguage, { label: string; set: string; clear: string }> = {
  "zh-CN": { label: "风格评分", set: "设为 {score} 分", clear: "清除评分（0 分）" },
  "zh-TW": { label: "風格評分", set: "設為 {score} 分", clear: "清除評分（0 分）" },
  "en-US": { label: "Style rating", set: "Rate {score} out of 5", clear: "Clear rating (0 out of 5)" },
  "ja-JP": { label: "スタイル評価", set: "{score} 点に設定", clear: "評価をクリア（0 点）" },
  "ko-KR": { label: "스타일 평점", set: "{score}점으로 설정", clear: "평점 지우기 (0점)" },
};

export function StylePresetRating({
  rating,
  language,
  disabled,
  onChange,
}: {
  rating: number;
  language: AppLanguage;
  disabled: boolean;
  onChange: (rating: number) => void;
}) {
  const [preview, setPreview] = useState<number | null>(null);
  const text = TEXT[language];
  return (
    <div className="preset-manager-rating" role="group" aria-label={`${text.label}: ${rating}/5`}
      onMouseLeave={() => setPreview(null)}>
      {[1, 2, 3, 4, 5].map(score => {
        const filled = score <= (preview ?? rating);
        const label = score === rating ? text.clear : text.set.replace("{score}", String(score));
        const Star = filled ? MdStar : MdStarBorder;
        return <button key={score} type="button"
          className={`preset-manager-rating-star${filled ? " is-filled" : ""}`}
          disabled={disabled} aria-label={label} title={label} aria-pressed={score === rating}
          onMouseEnter={() => { if (!disabled) setPreview(score); }}
          onFocus={() => setPreview(score)} onBlur={() => setPreview(null)}
          onClick={() => { setPreview(null); onChange(score === rating ? 0 : score); }}>
          <Star aria-hidden="true" focusable="false" />
        </button>;
      })}
    </div>
  );
}
