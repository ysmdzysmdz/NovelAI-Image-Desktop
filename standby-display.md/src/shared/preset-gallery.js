"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.presetGalleryText = void 0;
exports.defaultPresetGalleryLink = defaultPresetGalleryLink;
exports.presetGalleryDateLink = presetGalleryDateLink;
exports.validatePresetGalleryLink = validatePresetGalleryLink;
function defaultPresetGalleryLink(prompt) {
    const artist = /\bartist:([^\s]+)/i.exec(prompt)?.[1] ?? "";
    return `https://danbooru.donmai.us/posts?tags=${encodeURIComponent(artist)}`;
}
function presetGalleryDateLink(link, comparison) {
    return link.replace(/^([^#]*?[?&]tags=)([^&#]*)/, (match, prefix, tags) => tags ? `${prefix}${tags}+date%3A${comparison}20260201` : match);
}
function validatePresetGalleryLink(value) {
    const link = value.trim();
    const url = new URL(link);
    if (url.protocol !== "https:" && url.protocol !== "http:")
        throw new Error("Invalid link");
    return link;
}
const text = {
    "zh-CN": { gallery: "作品图", reference: "参考查看图", prompt: "风格提示词", switch: "切换卡片", edit: "修改", done: "完成", addRow: "添加一行", row: "第 {n} 行", removeRow: "删除此行", removeRowConfirm: "删除这一行并将图片移到系统回收站？", empty: "添加图片，也可拖入或粘贴图片，每行最多 3 张", invalidLink: "请输入有效的 http 或 https 链接", directory: "风格预设链接和作品图目录", directoryDesc: "单独保存作品链接和多行作品图。默认位于应用数据目录的 style-preset-gallery 文件夹。", choiceTitle: "更改作品图与链接目录", choiceDesc: "复制会将链接和作品图一起复制到新目录；不复制则使用新目录已有的内容。原目录始终保留。" },
    "zh-TW": { gallery: "作品圖", reference: "參考查看圖", prompt: "風格提示詞", switch: "切換卡片", edit: "修改", done: "完成", addRow: "新增一行", row: "第 {n} 行", removeRow: "刪除此行", removeRowConfirm: "刪除此行並將圖片移至資源回收筒？", empty: "新增、拖入或貼上圖片，每行最多 3 張", invalidLink: "請輸入有效的 http 或 https 連結", directory: "預設作品圖與連結目錄", directoryDesc: "單獨儲存作品連結與多行作品圖。預設為應用資料中的 style-preset-gallery。", choiceTitle: "變更作品圖與連結目錄", choiceDesc: "複製會將連結與作品圖一併複製；不複製則使用新目錄的內容。原目錄會保留。" },
    "en-US": { gallery: "Examples", reference: "Reference images", prompt: "Style prompt", switch: "Switch card", edit: "Edit", done: "Done", addRow: "Add row", row: "Row {n}", removeRow: "Delete row", removeRowConfirm: "Delete this row and move its images to the recycle bin?", empty: "Add, drop or paste images. Up to 3 per row.", invalidLink: "Enter a valid http or https link", directory: "Preset examples and links folder", directoryDesc: "Stores example links and image rows separately. Defaults to style-preset-gallery in app data.", choiceTitle: "Change examples and links folder", choiceDesc: "Copy links and images, or use the new folder's existing contents. The original folder is kept." },
    "ja-JP": { gallery: "作例", reference: "参照画像", prompt: "スタイルプロンプト", switch: "カードを切替", edit: "編集", done: "完了", addRow: "行を追加", row: "{n} 行目", removeRow: "行を削除", removeRowConfirm: "この行を削除し、画像をごみ箱に移動しますか？", empty: "画像を追加・ドロップ・貼り付け。各行最大3枚。", invalidLink: "有効な http または https リンクを入力してください", directory: "プリセット作例とリンクの保存先", directoryDesc: "作例とリンクを個別に保存します。既定はアプリデータ内の style-preset-gallery です。", choiceTitle: "作例とリンクの保存先を変更", choiceDesc: "リンクと画像をコピーするか、新しい保存先の内容を使用します。元のフォルダーは保持します。" },
    "ko-KR": { gallery: "작품 이미지", reference: "참고 이미지", prompt: "스타일 프롬프트", switch: "카드 전환", edit: "수정", done: "완료", addRow: "행 추가", row: "{n}행", removeRow: "행 삭제", removeRowConfirm: "이 행을 삭제하고 이미지를 휴지통으로 이동할까요?", empty: "이미지를 추가하거나 끌어 놓거나 붙여넣으세요. 행당 최대 3장.", invalidLink: "유효한 http 또는 https 링크를 입력하세요", directory: "프리셋 작품 이미지 및 링크 폴더", directoryDesc: "링크와 작품 이미지를 별도로 저장합니다. 기본 경로는 앱 데이터의 style-preset-gallery입니다.", choiceTitle: "작품 이미지 및 링크 폴더 변경", choiceDesc: "링크와 이미지를 복사하거나 새 폴더의 내용을 사용합니다. 원본 폴더는 유지합니다." },
};
const actions = {
    "zh-CN": { rowCount: "共 {n} 行", rowName: "行名称", renameRow: "双击修改名称", moveRowUp: "上移此行", moveRowDown: "下移此行", prompts: "提示词", openDirectory: "打开作品图目录", deletionNote: "作品链接和多行作品图也会一并移到系统回收站。" },
    "zh-TW": { rowCount: "共 {n} 行", rowName: "行名稱", renameRow: "按兩下修改名稱", moveRowUp: "上移此行", moveRowDown: "下移此行", prompts: "提示詞", openDirectory: "開啟作品圖與連結目錄", deletionNote: "作品連結與多行作品圖也會一併移至資源回收筒。" },
    "en-US": { rowCount: "Rows: {n}", rowName: "Row name", renameRow: "Double-click to rename", moveRowUp: "Move row up", moveRowDown: "Move row down", prompts: "Prompts", openDirectory: "Open examples and links folder", deletionNote: "The example link and all image rows will also move to the recycle bin." },
    "ja-JP": { rowCount: "{n} 行", rowName: "行の名前", renameRow: "ダブルクリックで名前を変更", moveRowUp: "行を上へ移動", moveRowDown: "行を下へ移動", prompts: "プロンプト", openDirectory: "作例とリンクのフォルダーを開く", deletionNote: "作例リンクとすべての画像行もごみ箱に移動します。" },
    "ko-KR": { rowCount: "{n}행", rowName: "행 이름", renameRow: "두 번 클릭하여 이름 변경", moveRowUp: "행 위로 이동", moveRowDown: "행 아래로 이동", prompts: "프롬프트", openDirectory: "작품 이미지 및 링크 폴더 열기", deletionNote: "작품 링크와 모든 이미지 행도 휴지통으로 이동합니다." },
};
const presetGalleryText = (language) => ({ ...text[language], ...actions[language] });
exports.presetGalleryText = presetGalleryText;
//# sourceMappingURL=preset-gallery.js.map