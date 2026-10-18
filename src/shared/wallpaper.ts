import type { AppLanguage } from "./types";

export interface WallpaperSaveResult { filePath: string; alreadySaved: boolean }

const TEXT = {
  "zh-CN": { favorite: "收藏到壁纸", directory: "壁纸目录", open: "打开壁纸目录", saved: "已收藏到壁纸。", exists: "这张图片已收藏到壁纸。", failed: "收藏到壁纸失败：", description: "收藏时复制原图到此目录。更改目录仅影响后续收藏，已有文件保留在原目录。" },
  "zh-TW": { favorite: "收藏到桌布", directory: "桌布目錄", open: "開啟桌布目錄", saved: "已收藏到桌布。", exists: "此圖片已收藏到桌布。", failed: "收藏到桌布失敗：", description: "收藏時將原圖複製到此目錄。變更目錄僅影響後續收藏，原有檔案會保留。" },
  "en-US": { favorite: "Save to wallpapers", directory: "Wallpaper folder", open: "Open wallpaper folder", saved: "Saved to wallpapers.", exists: "This image is already saved to wallpapers.", failed: "Could not save wallpaper: ", description: "Copies the original image here. Changing the folder affects future saves; existing files stay in their original folder." },
  "ja-JP": { favorite: "壁紙に保存", directory: "壁紙フォルダー", open: "壁紙フォルダーを開く", saved: "壁紙に保存しました。", exists: "この画像は壁紙に保存済みです。", failed: "壁紙への保存に失敗しました：", description: "元画像をこのフォルダーにコピーします。保存先の変更は今後の保存に適用され、既存の画像は元の場所に残ります。" },
  "ko-KR": { favorite: "배경화면에 저장", directory: "배경화면 폴더", open: "배경화면 폴더 열기", saved: "배경화면에 저장했습니다.", exists: "이미 배경화면에 저장된 이미지입니다.", failed: "배경화면 저장 실패: ", description: "원본 이미지를 이 폴더에 복사합니다. 폴더 변경은 이후 저장에만 적용되며 기존 파일은 원래 위치에 남습니다." },
} satisfies Record<AppLanguage, Record<string, string>>;

export const wallpaperText = (language: AppLanguage = "zh-CN") => TEXT[language];
