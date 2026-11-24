import type { AppLanguage } from "../../shared/types";

const zhCN = {
  repository: "GitHub 仓库链接",
  download: "下载",
  downloadTitle: "下载图片转文本提示词",
  overwrite: "只保存 .md 文件，会覆盖同名的 md 文件。",
  downloading: "正在下载…",
  downloaded: (count: number) => `已下载 ${count} 个 Markdown 文件。`,
  noMarkdown: "该仓库中没有 .md 文件。",
  directory: "提示词保存目录",
  openDirectory: "打开提示词目录",
  add: "新增提示词",
  edit: "编辑内容",
  empty: "此目录中暂无提示词。",
  loading: "正在读取文件列表…",
  filename: "文件名",
  content: "Markdown 内容",
  save: "保存",
  delete: "删除",
  deleteMessage: "将此提示词文件移到回收站？",
};

const text: Record<AppLanguage, typeof zhCN> = {
  "zh-CN": zhCN,
  "zh-TW": {
    repository: "GitHub 儲存庫連結", download: "下載", downloadTitle: "下載圖片轉文字提示詞",
    overwrite: "僅儲存 .md 檔案，並覆蓋同名的 md 檔案。", downloading: "正在下載…",
    downloaded: count => `已下載 ${count} 個 Markdown 檔案。`, noMarkdown: "此儲存庫中沒有 .md 檔案。",
    directory: "提示詞儲存目錄", openDirectory: "開啟提示詞目錄", add: "新增提示詞", edit: "編輯內容",
    empty: "此目錄中尚無提示詞。", loading: "正在讀取檔案清單…", filename: "檔案名稱",
    content: "Markdown 內容", save: "儲存", delete: "刪除", deleteMessage: "要將此提示詞檔案移至垃圾桶嗎？",
  },
  "en-US": {
    repository: "GitHub repository URL", download: "Download", downloadTitle: "Download image-to-text prompts",
    overwrite: "Only .md files are saved. Files with matching names will be overwritten.",
    downloading: "Downloading…", downloaded: count => `Downloaded ${count} Markdown file(s).`,
    noMarkdown: "This repository contains no .md files.", directory: "Prompt folder", openDirectory: "Open prompt folder",
    add: "Add prompt", edit: "Edit content", empty: "This folder has no prompts.", loading: "Loading files…",
    filename: "Filename", content: "Markdown content", save: "Save", delete: "Delete",
    deleteMessage: "Move this prompt file to the trash?",
  },
  "ja-JP": {
    repository: "GitHub リポジトリの URL", download: "ダウンロード", downloadTitle: "画像テキスト化プロンプトをダウンロード",
    overwrite: ".md ファイルだけを保存し、同名のファイルを上書きします。", downloading: "ダウンロード中…",
    downloaded: count => `${count} 件の Markdown ファイルをダウンロードしました。`, noMarkdown: "このリポジトリに .md ファイルはありません。",
    directory: "プロンプトの保存先", openDirectory: "保存先を開く", add: "プロンプトを追加", edit: "内容を編集",
    empty: "このフォルダーにプロンプトはありません。", loading: "ファイル一覧を読み込み中…", filename: "ファイル名",
    content: "Markdown の内容", save: "保存", delete: "削除", deleteMessage: "このプロンプトファイルをゴミ箱に移動しますか？",
  },
  "ko-KR": {
    repository: "GitHub 저장소 URL", download: "다운로드", downloadTitle: "이미지 텍스트 변환 프롬프트 다운로드",
    overwrite: ".md 파일만 저장하며 이름이 같은 파일을 덮어씁니다.", downloading: "다운로드 중…",
    downloaded: count => `Markdown 파일 ${count}개를 다운로드했습니다.`, noMarkdown: "이 저장소에는 .md 파일이 없습니다.",
    directory: "프롬프트 저장 폴더", openDirectory: "프롬프트 폴더 열기", add: "프롬프트 추가", edit: "내용 편집",
    empty: "이 폴더에 프롬프트가 없습니다.", loading: "파일 목록을 불러오는 중…", filename: "파일 이름",
    content: "Markdown 내용", save: "저장", delete: "삭제", deleteMessage: "이 프롬프트 파일을 휴지통으로 옮기시겠습니까?",
  },
};

export function imageToTextPromptText(language: AppLanguage) {
  return text[language];
}
