import type { AppLanguage } from "../types";

const TEXT = {
  "zh-CN": { reveal: "在资源管理器中查看", copy: "复制", copied: "图片已复制到剪贴板。", copyPath: "复制路径", pathCopied: "图片路径已复制到剪贴板。", remove: "删除", rename: "重命名", refresh: "刷新", deleteTitle: "删除图片", deleteConfirm: "确定将“{name}”移到系统回收站吗？", deleted: "图片已移入系统回收站。", deleteFailed: "无法删除图片。" },
  "zh-TW": { reveal: "在檔案總管中顯示", copy: "複製", copied: "圖片已複製到剪貼簿。", copyPath: "複製路徑", pathCopied: "圖片路徑已複製到剪貼簿。", remove: "刪除", rename: "重新命名", refresh: "重新整理", deleteTitle: "刪除圖片", deleteConfirm: "確定將「{name}」移至資源回收筒嗎？", deleted: "圖片已移至資源回收筒。", deleteFailed: "無法刪除圖片。" },
  "en-US": { reveal: "Show in Explorer", copy: "Copy", copied: "Image copied to clipboard.", copyPath: "Copy path", pathCopied: "Image path copied to clipboard.", remove: "Delete", rename: "Rename", refresh: "Refresh", deleteTitle: "Delete image", deleteConfirm: "Move “{name}” to the recycle bin?", deleted: "Image moved to the recycle bin.", deleteFailed: "Could not delete image." },
  "ja-JP": { reveal: "エクスプローラーで表示", copy: "コピー", copied: "画像をクリップボードにコピーしました。", copyPath: "パスをコピー", pathCopied: "画像のパスをクリップボードにコピーしました。", remove: "削除", rename: "名前を変更", refresh: "更新", deleteTitle: "画像を削除", deleteConfirm: "「{name}」をごみ箱に移動しますか？", deleted: "画像をごみ箱に移動しました。", deleteFailed: "画像を削除できませんでした。" },
  "ko-KR": { reveal: "탐색기에서 표시", copy: "복사", copied: "이미지를 클립보드에 복사했습니다.", copyPath: "경로 복사", pathCopied: "이미지 경로를 클립보드에 복사했습니다.", remove: "삭제", rename: "이름 변경", refresh: "새로 고침", deleteTitle: "이미지 삭제", deleteConfirm: "“{name}”을 휴지통으로 이동할까요?", deleted: "이미지를 휴지통으로 이동했습니다.", deleteFailed: "이미지를 삭제할 수 없습니다." },
} satisfies Record<AppLanguage, Record<string, string>>;

export const imageActionText = (language: AppLanguage = "zh-CN") => TEXT[language];
