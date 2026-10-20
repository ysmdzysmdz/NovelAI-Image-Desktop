import { useEffect, useState } from "react";
import { MdDarkMode, MdOutlineDarkMode, MdStar, MdStarBorder, MdWbSunny, MdOutlineWbSunny } from "react-icons/md";
import type { AppLanguage } from "../../shared/types";

const TEXT: Record<AppLanguage, { rating: string; aestheticRating: string; sunRating: string; set: string; clear: string; levels: string[] }> = {
  "zh-CN": { rating: "画风拟合程度", aestheticRating: "画风审美", sunRating: "太阳评分", set: "设为 {score} 分", clear: "清除评分（0 分）", levels: ["未评分", "糟糕", "良好", "优秀"] },
  "zh-TW": { rating: "畫風擬合程度", aestheticRating: "畫風審美", sunRating: "太陽評分", set: "設為 {score} 分", clear: "清除評分（0 分）", levels: ["未評分", "糟糕", "良好", "優秀"] },
  "en-US": { rating: "Style fidelity", aestheticRating: "Aesthetic preference", sunRating: "Sun rating", set: "Rate {score} out of 3", clear: "Clear rating (0 out of 3)", levels: ["Unrated", "Poor", "Good", "Excellent"] },
  "ja-JP": { rating: "画風の再現度", aestheticRating: "画風の好み", sunRating: "太陽評価", set: "{score} 点に設定", clear: "評価をクリア（0 点）", levels: ["未評価", "悪い", "良い", "優秀"] },
  "ko-KR": { rating: "화풍 재현도", aestheticRating: "화풍 취향", sunRating: "태양 평점", set: "{score}점으로 설정", clear: "평점 지우기 (0점)", levels: ["미평가", "나쁨", "좋음", "우수"] },
};

export type StylePresetRatingDimension = "rating" | "aestheticRating" | "sunRating";

function RatingDimension({ dimension, rating, language, disabled, onChange }: {
  dimension: StylePresetRatingDimension;
  rating: number;
  language: AppLanguage;
  disabled: boolean;
  onChange: (rating: number) => void;
}) {
  const [preview, setPreview] = useState<number | null>(null);
  useEffect(() => { setPreview(null); }, [rating, disabled]);
  useEffect(() => {
    const clearPreview = () => setPreview(null);
    // Switching applications can skip mouseleave, and restored button focus
    // must not leave the hover score overriding the saved rating.
    window.addEventListener("blur", clearPreview);
    window.addEventListener("focus", clearPreview);
    document.addEventListener("visibilitychange", clearPreview);
    return () => {
      window.removeEventListener("blur", clearPreview);
      window.removeEventListener("focus", clearPreview);
      document.removeEventListener("visibilitychange", clearPreview);
    };
  }, []);
  const text = TEXT[language];
  const icon = dimension === "sunRating" ? "sun" : dimension === "aestheticRating" ? "moon" : "star";
  return (
    <div className="preset-manager-rating" role="group" aria-label={`${text[dimension]}: ${rating}/3`}
      onMouseLeave={() => setPreview(null)}>
      {[1, 2, 3].map(score => {
        const filled = score <= (preview ?? rating);
        const label = `${text[dimension]}: ${score === rating ? text.clear : `${text.set.replace("{score}", String(score))}（${text.levels[score]}）`}`;
        const RatingIcon = icon === "sun" ? (filled ? MdWbSunny : MdOutlineWbSunny)
          : icon === "moon" ? (filled ? MdDarkMode : MdOutlineDarkMode) : (filled ? MdStar : MdStarBorder);
        return <button key={score} type="button"
          className={`preset-manager-rating-button preset-manager-rating-${icon}${filled ? " is-filled" : ""}`}
          disabled={disabled} aria-label={label} aria-pressed={score === rating}
          onMouseEnter={() => { if (!disabled) setPreview(score); }}
          onMouseMove={() => { if (!disabled) setPreview(score); }}
          onBlur={() => setPreview(null)}
          onClick={() => { setPreview(null); onChange(score === rating ? 0 : score); }}>
          <RatingIcon aria-hidden="true" focusable="false" />
        </button>;
      })}
    </div>
  );
}

export function StylePresetRating({ rating, aestheticRating, sunRating, language, disabled, onChange }: {
  rating: number;
  aestheticRating: number;
  sunRating: number;
  language: AppLanguage;
  disabled: boolean;
  onChange: (dimension: StylePresetRatingDimension, rating: number) => void;
}) {
  return <div className="preset-manager-ratings">
    <RatingDimension dimension="rating" rating={rating} language={language} disabled={disabled} onChange={score => onChange("rating", score)} />
    <RatingDimension dimension="aestheticRating" rating={aestheticRating} language={language} disabled={disabled} onChange={score => onChange("aestheticRating", score)} />
    <RatingDimension dimension="sunRating" rating={sunRating} language={language} disabled={disabled} onChange={score => onChange("sunRating", score)} />
  </div>;
}
