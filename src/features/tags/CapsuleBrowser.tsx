import { useEffect, useState, type ReactNode } from "react";
import { startCapsuleSearch, type CapsuleSearchState } from "./capsule-search";
import { localizedTagLabel } from "./prompt-data";
import { useAppStore } from "../../app/store";
import { fmtCount } from "../prompt-editor/text-utils";
import { TagSourceBadge } from "../../components/TagSourceBadge";

function capsuleBrowserText(language: unknown) {
  switch (language) {
    case "zh-TW":
      return { needsLibrary: "沒有搜尋結果。請在設定下載本地標籤庫，或設定並啟用靈感膠囊的 Tag/MCP 服務。分類可離線使用。", empty: "沒有匹配的標籤", loading: "載入中…" };
    case "en-US":
      return { needsLibrary: "No results. Download the local tag library or configure and enable the Tag/MCP service for inspiration capsules in Settings. Categories work offline.", empty: "No matching tags", loading: "Loading…" };
    case "ja-JP":
      return { needsLibrary: "検索結果がありません。設定でローカルタグライブラリをダウンロードするか、カプセル用の Tag/MCP サービスを設定して有効にしてください。カテゴリはオフラインで使えます。", empty: "一致するタグがありません", loading: "読み込み中…" };
    case "ko-KR":
      return { needsLibrary: "검색 결과가 없습니다. 설정에서 로컬 태그 라이브러리를 다운로드하거나 영감 캡슐용 Tag/MCP 서비스를 구성하고 켜세요. 분류는 오프라인으로 사용할 수 있습니다.", empty: "일치하는 태그 없음", loading: "불러오는 중…" };
    default:
      return { needsLibrary: "没有搜索结果。请在设置下载本地标签库，或配置并启用灵感胶囊的 Tag/MCP 服务。分类可离线使用。", empty: "没有匹配的标签", loading: "加载中…" };
  }
}

/** Search both configured sources; render offline category browsing when empty. */
export function CapsuleBrowser({ query, onPick, language, children }: {
  query: string;
  onPick: (tag: string) => void;
  language?: unknown;
  children: ReactNode;
}) {
  const settings = useAppStore((state) => state.settings);
  const [{ downloaded, items, loading }, setSearchState] = useState<CapsuleSearchState>({
    downloaded: null, items: [], loading: false,
  });
  const q = query.trim();
  const text = capsuleBrowserText(language);

  useEffect(() => startCapsuleSearch(q, settings, window.naiDesktop, setSearchState), [
    q, settings?.tagServerEnabled, settings?.mcpForCapsule, settings?.tagServerType,
    settings?.tagServerUrl, settings?.tagServerApiKey, settings?.tagServerCommand,
    settings?.tagServerArgs, settings?.tagServerTool,
  ]);

  if (!q) return children;
  if (downloaded === false && items.length === 0 && !loading) {
    return <p className="chip-empty">{text.needsLibrary}</p>;
  }
  return (
    <div className="capsule-browser">
      <div className="capsule-browser-list">
        {items.map((item) => {
          const label = localizedTagLabel(item.tag, item.description, language);
          return (
            <button
              key={item.tag}
              type="button"
              className={`capsule-tax-chip${item.source ? " capsule-tax-chip-service" : ""}`}
              onClick={() => onPick(item.tag)}
              title={`${item.tag}｜${label}｜${fmtCount(item.count)}`}
            >
              <span className="capsule-tax-heading">
                <span className="capsule-tax-zh">{label}</span>
                <TagSourceBadge source={item.source} />
              </span>
              <span className="capsule-tax-en">{item.tag}</span>
            </button>
          );
        })}
        {items.length === 0 && !loading && <span className="chip-empty">{text.empty}</span>}
        {loading && <span className="chip-empty">{text.loading}</span>}
      </div>
    </div>
  );
}
