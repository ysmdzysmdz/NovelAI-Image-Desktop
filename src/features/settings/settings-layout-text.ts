import { normalizeAppLanguage } from "../../shared/i18n";
import type { AppLanguage } from "../../shared/types";
import type { SettingsSectionId } from "./SettingsLayout";

type LayoutText = {
  eyebrow: string; tagline: string; saveHint: string;
  descriptions: Record<SettingsSectionId, string>;
  groups: Record<"credentials" | "endpoints" | "proxy" | "images" | "presetAssets" | "cache" | "resources" | "behavior" | "connection" | "theme" | "typography" | "colors" | "interface" | "execution" | "persistence" | "application" | "project", string>;
};

const TEXT: Record<AppLanguage, LayoutText> = {
  "zh-CN": {
    eyebrow: "PREFERENCES", tagline: "让创作按你的习惯运行。", saveHint: "设置修改后自动保存；Token 需验证并保存。",
    descriptions: { api: "管理账号凭据、服务地址与代理连接。", storage: "集中管理图片、缓存与本地资源。", backup: "让配置、预设和创作数据随你迁移。", prompt: "设置用于提示词补全和灵感胶囊的数据来源", language: "选择适合你的界面语言。", appearance: "调整界面字体与提示词编辑体验。", performance: "管理预览方式和跨次启动的参数恢复。", about: "NovelAI Image Desktop 项目信息。" },
    groups: { credentials: "账号与凭据", endpoints: "服务地址", proxy: "网络代理", images: "图片文件", presetAssets: "预设资产", cache: "缓存与日志", resources: "本地资源", behavior: "本地数据", connection: "外部数据", theme: "主题与动态效果", typography: "字体与字号", colors: "提示词颜色", interface: "界面语言", execution: "执行与预览", persistence: "跨次启动记住参数", application: "应用", project: "项目信息" },
  },
  "zh-TW": {
    eyebrow: "PREFERENCES", tagline: "讓創作依你的習慣運作。", saveHint: "設定修改後自動儲存；Token 需驗證並儲存。",
    descriptions: { api: "管理帳號憑證、服務位址與代理連線。", storage: "集中管理圖片、快取與本機資源。", backup: "讓設定、預設和創作資料隨你遷移。", prompt: "設定用於提示詞補全與靈感膠囊的資料來源", language: "選擇適合你的介面語言。", appearance: "調整介面字型與提示詞編輯體驗。", performance: "管理預覽方式與跨次啟動的參數還原。", about: "NovelAI Image Desktop 專案資訊。" },
    groups: { credentials: "帳號與憑證", endpoints: "服務位址", proxy: "網路代理", images: "圖片檔案", presetAssets: "預設資產", cache: "快取與日誌", resources: "本機資源", behavior: "本機資料", connection: "外部資料", theme: "主題與動態效果", typography: "字型與字級", colors: "提示詞顏色", interface: "介面語言", execution: "執行與預覽", persistence: "跨次啟動記住參數", application: "應用程式", project: "專案資訊" },
  },
  "en-US": {
    eyebrow: "PREFERENCES", tagline: "Make your workspace feel like yours.", saveHint: "Settings save automatically; verify and save your token separately.",
    descriptions: { api: "Manage account credentials, service endpoints and proxy connections.", storage: "Manage image files, caches and local resources.", backup: "Bring your settings, presets and projects to another device.", prompt: "Configure data sources for prompt completion and inspiration capsules.", language: "Choose your interface language.", appearance: "Adjust fonts and the prompt editing experience.", performance: "Manage previews and parameter restoration between sessions.", about: "NovelAI Image Desktop project information." },
    groups: { credentials: "Account & credentials", endpoints: "Service endpoints", proxy: "Network proxy", images: "Image files", presetAssets: "Preset assets", cache: "Caches & logs", resources: "Local resources", behavior: "Local data", connection: "External data", theme: "Theme & motion", typography: "Fonts & text size", colors: "Prompt colors", interface: "Interface language", execution: "Execution & previews", persistence: "Remember parameters", application: "Application", project: "Project information" },
  },
  "ja-JP": {
    eyebrow: "PREFERENCES", tagline: "自分に合った制作環境に。", saveHint: "設定は自動保存。Token は確認して個別に保存してください。",
    descriptions: { api: "アカウント認証情報、接続先とプロキシを管理します。", storage: "画像、キャッシュとローカルリソースを管理します。", backup: "設定、プリセットと制作データを別の端末へ。", prompt: "プロンプト補完とインスピレーションカプセルのデータソースを設定します。", language: "画面の表示言語を選択します。", appearance: "フォントとプロンプト編集の表示を調整します。", performance: "プレビューと起動時のパラメーター復元を管理します。", about: "NovelAI Image Desktop のプロジェクト情報。" },
    groups: { credentials: "アカウントと認証情報", endpoints: "サービス接続先", proxy: "ネットワークプロキシ", images: "画像ファイル", presetAssets: "プリセット素材", cache: "キャッシュとログ", resources: "ローカルリソース", behavior: "ローカルデータ", connection: "外部データ", theme: "テーマとアニメーション", typography: "フォントと文字サイズ", colors: "プロンプトの色", interface: "表示言語", execution: "実行とプレビュー", persistence: "パラメーターを記憶", application: "アプリケーション", project: "プロジェクト情報" },
  },
  "ko-KR": {
    eyebrow: "PREFERENCES", tagline: "내 방식대로 만드는 창작 환경.", saveHint: "설정은 자동 저장됩니다. Token은 확인 후 별도로 저장하세요.",
    descriptions: { api: "계정 인증 정보, 서비스 주소와 프록시 연결을 관리합니다.", storage: "이미지, 캐시와 로컬 리소스를 관리합니다.", backup: "설정, 프리셋과 창작 데이터를 다른 기기로 옮깁니다.", prompt: "프롬프트 자동완성과 영감 캡슐의 데이터 소스를 설정합니다.", language: "화면 표시 언어를 선택합니다.", appearance: "글꼴과 프롬프트 편집 화면을 조정합니다.", performance: "미리 보기와 재시작 시 매개변수 복원을 관리합니다.", about: "NovelAI Image Desktop 프로젝트 정보." },
    groups: { credentials: "계정 및 인증 정보", endpoints: "서비스 주소", proxy: "네트워크 프록시", images: "이미지 파일", presetAssets: "프리셋 자산", cache: "캐시 및 로그", resources: "로컬 리소스", behavior: "로컬 데이터", connection: "외부 데이터", theme: "테마 및 애니메이션", typography: "글꼴 및 크기", colors: "프롬프트 색상", interface: "화면 표시 언어", execution: "실행 및 미리 보기", persistence: "매개변수 기억", application: "애플리케이션", project: "프로젝트 정보" },
  },
};

export function settingsLayoutText(language: unknown): LayoutText {
  return TEXT[normalizeAppLanguage(language)];
}
