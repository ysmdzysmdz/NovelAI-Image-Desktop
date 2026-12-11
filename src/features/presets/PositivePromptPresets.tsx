import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useId,
  useRef,
  useState,
  type DragEvent,
} from "react";
import clsx from "clsx";
import { MdOutlineDarkMode, MdOutlineWbSunny } from "react-icons/md";
import { PromptTextarea } from "../prompt-editor/PromptTextarea";
import { imageActionText } from "../../shared/images/image-actions";
import { AppPortal, Button, SelectMenuCompat } from "../../components/ui";
import { desktopUiText, desktopUiFormat } from "../../shared/i18n";
import { confirmAction } from "../../components/confirm";
import { Icon } from "../../components/icons";
import { droppedImagePaths, hasDraggedFiles } from "../../shared/images/drag-drop";
import {
  defaultPositivePromptPresetName,
  normalizePositivePromptPresetCharCaptions,
  POSITIVE_PROMPT_PRESET_IMAGE_LIMIT,
  positivePromptPresetStorageId,
  samePositivePromptPreset,
  stripStylePresetCommentLines,
  uniquePositivePromptPresetName,
} from "./positive-prompt-presets";
import { useAppStore } from "../../app/store";
import { StylePresetRating, type StylePresetRatingDimension } from "./StylePresetRating";
import { PresetGalleryCard } from "./PresetGalleryCard";
import { PresetImageRow } from "./PresetImageRow";
import { PresetContextMenu } from "./PresetContextMenu";
import { presetGalleryText } from "../../shared/preset-gallery";
import { normalizeStylePresetRatings } from "../../shared/style-preset-rating";
import { movePreset as reorderPreset } from "./preset-order";
import { usePresetListDrag } from "./use-preset-list-drag";
import { normalizeCharacterCaptions } from "./character-presets";
import { PresetCharacterPrompts } from "./PresetCharacterPrompts";
import { downloadPresetHtml } from "./preset-html-export";
import { usePresetManagerNavigation, type PresetKind, type RatingComparison, type StylePresetFilters } from "./preset-manager-navigation";
import type {
  AppLanguage,
  CharCaption,
  PositivePromptPreset,
  StylePromptPreviewImage,
} from "../../shared/types";

type ManagedPreset = PositivePromptPreset & { rating?: number; aestheticRating?: number; sunRating?: number; ratingVersion?: 2 };
const RATING_FILTER_TEXT: Record<AppLanguage, { comparison: string; rating: string; stars: string; moons: string; suns: string }> = {
  "zh-CN": { comparison: "评分条件", rating: "筛选评分", stars: "星星", moons: "月亮", suns: "太阳" },
  "zh-TW": { comparison: "評分條件", rating: "篩選評分", stars: "星星", moons: "月亮", suns: "太陽" },
  "en-US": { comparison: "Rating comparison", rating: "Filter by rating", stars: "Stars", moons: "Moons", suns: "Suns" },
  "ja-JP": { comparison: "評価の比較条件", rating: "評価で絞り込み", stars: "星", moons: "月", suns: "太陽" },
  "ko-KR": { comparison: "평점 비교 조건", rating: "평점 필터", stars: "별", moons: "달", suns: "태양" },
};
const MANAGER_TEXT = {
  "zh-CN": { title: "预设管理", style: "风格预设", prompt: "提示词预设", saveStyle: "保存当前风格", applyStyle: "应用风格", applyPrompt: "应用提示词预设", styleNotice: "仅替换主界面风格提示词", promptNotice: "替换风格、正面和负面提示词", replaceStyle: "替换风格", promptOnlyNotice: "仅替换正面和负面提示词，保留当前风格", promptOnlyApplied: "已替换正面和负面提示词，保留当前风格。", group: "所属分组", manage: "管理分组", rename: "重命名", empty: "还没有风格预设" },
  "zh-TW": { title: "預設管理", style: "風格預設", prompt: "提示詞預設", saveStyle: "儲存目前風格", applyStyle: "套用風格", applyPrompt: "套用提示詞預設", styleNotice: "僅取代主介面風格提示詞", promptNotice: "取代風格、正面和負面提示詞", replaceStyle: "取代風格", promptOnlyNotice: "僅取代正面和負面提示詞，保留目前風格", promptOnlyApplied: "已取代正面和負面提示詞，保留目前風格。", group: "所屬分組", manage: "管理分組", rename: "重新命名", empty: "尚無風格預設" },
  "en-US": { title: "Preset manager", style: "Style presets", prompt: "Prompt presets", saveStyle: "Save current style", applyStyle: "Apply style", applyPrompt: "Apply prompt preset", styleNotice: "Replaces only the main style prompt", promptNotice: "Replaces style, positive and negative prompts", replaceStyle: "Replace style", promptOnlyNotice: "Replaces positive and negative prompts, keeping the current style", promptOnlyApplied: "Positive and negative prompts replaced. Current style kept.", group: "Group", manage: "Manage groups", rename: "Rename", empty: "No style presets yet" },
  "ja-JP": { title: "プリセット管理", style: "スタイルプリセット", prompt: "プロンプトプリセット", saveStyle: "現在のスタイルを保存", applyStyle: "スタイルを適用", applyPrompt: "プロンプトを適用", styleNotice: "メインのスタイルのみ置換", promptNotice: "スタイル・正負プロンプトを置換", replaceStyle: "スタイルを置換", promptOnlyNotice: "正負プロンプトのみ置換し、現在のスタイルを維持", promptOnlyApplied: "正負プロンプトを置換しました。現在のスタイルは維持されます。", group: "グループ", manage: "グループ管理", rename: "名前変更", empty: "スタイルプリセットはありません" },
  "ko-KR": { title: "프리셋 관리", style: "스타일 프리셋", prompt: "프롬프트 프리셋", saveStyle: "현재 스타일 저장", applyStyle: "스타일 적용", applyPrompt: "프롬프트 적용", styleNotice: "메인 스타일 프롬프트만 교체", promptNotice: "스타일 및 긍정·부정 프롬프트 교체", replaceStyle: "스타일 교체", promptOnlyNotice: "긍정·부정 프롬프트만 교체하고 현재 스타일 유지", promptOnlyApplied: "긍정·부정 프롬프트를 교체했습니다. 현재 스타일은 유지됩니다.", group: "그룹", manage: "그룹 관리", rename: "이름 변경", empty: "스타일 프리셋이 없습니다" },
} satisfies Record<AppLanguage, Record<string, string>>;

const CHARACTER_NOTICE: Record<AppLanguage, string> = {
  "zh-CN": "同时替换角色提示词及位置（{count} 个角色）",
  "zh-TW": "同時取代角色提示詞及位置（{count} 個角色）",
  "en-US": "Also replaces character prompts and positions ({count} characters)",
  "ja-JP": "キャラクタープロンプトと位置も置換（{count} 人）",
  "ko-KR": "캐릭터 프롬프트 및 위치도 교체 ({count}명)",
};
const LOCAL_CHARACTER_NOTICE: Record<AppLanguage, string> = {
  "zh-CN": "此处应用基本正负面提示词；请从基本提示词区域应用完整角色预设。",
  "zh-TW": "此處套用基本正負面提示詞；請從基本提示詞區域套用完整角色預設。",
  "en-US": "Applies base positive and negative prompts here. Apply the full character preset from the basic prompt section.",
  "ja-JP": "ここでは基本の正負プロンプトを適用します。キャラクター全体は基本プロンプト欄から適用してください。",
  "ko-KR": "여기서는 기본 긍정·부정 프롬프트를 적용합니다. 전체 캐릭터 프리셋은 기본 프롬프트 영역에서 적용하세요.",
};
const SELECT_PRESET_TEXT: Record<AppLanguage, string> = {
  "zh-CN": "请在左侧选择预设",
  "zh-TW": "請在左側選擇預設",
  "en-US": "Select a preset on the left",
  "ja-JP": "左側のプリセットを選択してください",
  "ko-KR": "왼쪽에서 프리셋을 선택하세요",
};

const COPY_PRESET_TEXT: Record<AppLanguage, string> = {
  "zh-CN": "复制预设", "zh-TW": "複製預設", "en-US": "Copy preset",
  "ja-JP": "プリセットを複製", "ko-KR": "프리셋 복제",
};
const USE_CURRENT_STYLE_TEXT: Record<AppLanguage, string> = {
  "zh-CN": "使用当前风格", "zh-TW": "使用目前風格", "en-US": "Use current style",
  "ja-JP": "現在のスタイルを使用", "ko-KR": "현재 스타일 사용",
};

type PresetText = {
  trigger: string;
  title: string;
  saveCurrent: string;
  createBlank: string;
  search: string;
  empty: string;
  emptyHint: string;
  unnamed: string;
  prompt: string;
  negativePrompt: string;
  stylePrompt: string;
  name: string;
  nameHint: string;
  promptHint: string;
  edit: string;
  remove: string;
  save: string;
  cancel: string;
  close: string;
  apply: string;
  images: string;
  imageCount: string;
  imageEmpty: string;
  addImages: string;
  dropImages: string;
  imageLimit: string;
  removeImage: string;
  viewLarge: string;
  saveBeforeImages: string;
  promptRequired: string;
  duplicate: string;
  saved: string;
  deleted: string;
  deleteConfirm: string;
  applyNotice: string;
};

const TEXT: Record<AppLanguage, PresetText> = {
  "zh-CN": {
    trigger: "提示词预设",
    title: "提示词预设",
    stylePrompt: "风格提示词",
    saveCurrent: "保存当前提示词",
    createBlank: "手动新建",
    search: "搜索名称或提示词",
    empty: "还没有提示词预设",
    emptyHint: "可保存当前提示词，也可手动输入后保存。",
    unnamed: "未命名预设",
    prompt: "正面提示词", negativePrompt: "负面提示词",
    name: "预设名称",
    nameHint: "留空时自动使用提示词开头命名",
    promptHint: "保存风格、正面和负面提示词内容",
    edit: "编辑",
    remove: "删除",
    save: "保存",
    cancel: "取消",
    close: "关闭",
    apply: "替换当前风格及正负面提示词",
    images: "参考查看图",
    imageCount: "{count}/3 张",
    imageEmpty: "尚未添加参考图",
    addImages: "添加图片",
    dropImages: "也可将图片拖到这里",
    imageLimit: "每个预设最多保存 3 张参考图。",
    removeImage: "移除图片",
    viewLarge: "查看大图",
    saveBeforeImages: "先保存预设，之后即可加入最多 3 张参考图。",
    promptRequired: "请填写提示词。",
    duplicate: "相同的预设已存在，未重复保存。",
    saved: "提示词预设已保存。",
    deleted: "提示词预设已删除。",
    deleteConfirm: "确定删除“{name}”吗？参考图也会一并移除。",
    applyNotice: "已替换当前风格及正负面提示词。",
  },
  "zh-TW": {
    trigger: "預設", title: "提示詞預設",
    stylePrompt: "風格提示詞",
    saveCurrent: "儲存目前內容", createBlank: "手動新增", search: "搜尋名稱或提示詞", empty: "尚無提示詞預設", emptyHint: "可儲存目前提示詞，也可手動輸入後儲存。", unnamed: "未命名預設", prompt: "正面提示詞", negativePrompt: "負面提示詞", name: "預設名稱", nameHint: "留空時自動使用提示詞開頭命名", promptHint: "儲存風格、正面與負面提示詞內容", edit: "編輯", remove: "刪除", save: "儲存", cancel: "取消", close: "關閉", apply: "取代目前風格及正負面提示詞", images: "參考查看圖", imageCount: "{count}/3 張", imageEmpty: "尚未加入參考圖", addImages: "加入圖片", dropImages: "也可將圖片拖到這裡", imageLimit: "每個預設最多儲存 3 張參考圖。", removeImage: "移除圖片", viewLarge: "查看大圖", saveBeforeImages: "先儲存預設，之後即可加入最多 3 張參考圖。", promptRequired: "請填寫提示詞。", duplicate: "相同預設已存在，未重複儲存。", saved: "提示詞預設已儲存。", deleted: "提示詞預設已刪除。", deleteConfirm: "確定刪除「{name}」嗎？參考圖也會一併移除。", applyNotice: "已取代目前風格及正負面提示詞。",
  },
  "en-US": {
    trigger: "Presets", title: "Prompt presets",
    stylePrompt: "Style prompt",
    saveCurrent: "Save current", createBlank: "Create manually", search: "Search names or prompts", empty: "No prompt presets yet", emptyHint: "Save the current prompt or enter one manually.", unnamed: "Untitled preset", prompt: "Positive prompt", negativePrompt: "Negative prompt", name: "Preset name", nameHint: "Leave blank to name it from the beginning of the prompt", promptHint: "Saves style, positive and negative prompt text", edit: "Edit", remove: "Delete", save: "Save", cancel: "Cancel", close: "Close", apply: "Replace current style, positive and negative prompts", images: "Reference images", imageCount: "{count}/3 images", imageEmpty: "No reference images", addImages: "Add images", dropImages: "You can also drop images here", imageLimit: "Each preset supports up to 3 reference images.", removeImage: "Remove image", viewLarge: "View full image", saveBeforeImages: "Save the preset first, then add up to 3 reference images.", promptRequired: "Enter a prompt.", duplicate: "An identical preset already exists and was not duplicated.", saved: "Prompt preset saved.", deleted: "Prompt preset deleted.", deleteConfirm: "Delete “{name}” and its reference images?", applyNotice: "Current style, positive and negative prompts replaced.",
  },
  "ja-JP": {
    trigger: "正面プリセット", title: "ポジティブプロンプトプリセット",
    stylePrompt: "スタイルプロンプト",
    saveCurrent: "現在を保存", createBlank: "手動で新規作成", search: "名前またはプロンプトを検索", empty: "プリセットはまだありません", emptyHint: "現在の内容を保存するか、手動で入力して保存できます。", unnamed: "名称未設定", prompt: "ポジティブプロンプト", negativePrompt: "ネガティブプロンプト", name: "プリセット名", nameHint: "空欄の場合はプロンプト冒頭から自動命名", promptHint: "スタイル・正負プロンプトを保存します", edit: "編集", remove: "削除", save: "保存", cancel: "キャンセル", close: "閉じる", apply: "現在のスタイル・正負プロンプトを置換", images: "参照画像", imageCount: "{count}/3 枚", imageEmpty: "参照画像なし", addImages: "画像を追加", dropImages: "ここに画像をドロップできます", imageLimit: "各プリセットは最大3枚です。", removeImage: "画像を削除", viewLarge: "大きく表示", saveBeforeImages: "先にプリセットを保存すると、最大3枚の画像を追加できます。", promptRequired: "ポジティブプロンプトを入力してください。", duplicate: "同じプリセットが既にあるため重複保存しませんでした。", saved: "プリセットを保存しました。", deleted: "プリセットを削除しました。", deleteConfirm: "「{name}」と参照画像を削除しますか？", applyNotice: "現在のスタイル・正負プロンプトを置換しました。",
  },
  "ko-KR": {
    trigger: "긍정 프리셋", title: "긍정 프롬프트 프리셋",
    stylePrompt: "스타일 프롬프트",
    saveCurrent: "현재 내용 저장", createBlank: "직접 만들기", search: "이름 또는 프롬프트 검색", empty: "저장된 긍정 프롬프트가 없습니다", emptyHint: "현재 내용을 저장하거나 직접 입력해 저장할 수 있습니다.", unnamed: "이름 없는 프리셋", prompt: "긍정 프롬프트", negativePrompt: "네거티브 프롬프트", name: "프리셋 이름", nameHint: "비워 두면 프롬프트 앞부분으로 자동 이름 지정", promptHint: "스타일 및 긍정·부정 프롬프트를 저장합니다", edit: "편집", remove: "삭제", save: "저장", cancel: "취소", close: "닫기", apply: "현재 스타일 및 긍정·부정 프롬프트 교체", images: "참고 이미지", imageCount: "{count}/3장", imageEmpty: "참고 이미지 없음", addImages: "이미지 추가", dropImages: "이미지를 여기에 놓을 수도 있습니다", imageLimit: "프리셋당 최대 3장까지 저장할 수 있습니다.", removeImage: "이미지 제거", viewLarge: "큰 이미지 보기", saveBeforeImages: "먼저 프리셋을 저장한 뒤 최대 3장의 참고 이미지를 추가하세요.", promptRequired: "긍정 프롬프트를 입력하세요.", duplicate: "동일한 프리셋이 이미 있어 중복 저장하지 않았습니다.", saved: "긍정 프롬프트 프리셋을 저장했습니다.", deleted: "긍정 프롬프트 프리셋을 삭제했습니다.", deleteConfirm: "‘{name}’과 참고 이미지를 삭제할까요?", applyNotice: "현재 스타일 및 긍정·부정 프롬프트를 교체했습니다.",
  },
};

function formatText(value: string, replacements: Record<string, string | number>) {
  return value.replace(/\{([^}]+)\}/g, (_, key: string) => String(replacements[key] ?? ""));
}

function randomId() {
  return globalThis.crypto?.randomUUID?.()
    ?? `positive-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function imageSignature(images: readonly StylePromptPreviewImage[]) {
  return images.map((image) => `${image.id}:${image.filePath}`).join("|");
}

export function PositivePromptPresetControl({
  value,
  negativeValue = "",
  onApply,
  variant = "toolbar",
  initialTab = "prompt",
  includeCharacters = false,
  styleTarget,
}: {
  value: string;
  negativeValue?: string;
  onApply: (prompt: string, negativePrompt: string) => void;
  variant?: "toolbar" | "field";
  initialTab?: PresetKind;
  /** Main prompt panels save/apply the whole character list. Local editors
   * keep their text-only callback and never replace global characters. */
  includeCharacters?: boolean;
  /** A mounted local style picker uses the real library without changing workbench state. */
  styleTarget?: {value: string; notice: string; onApply: (style: string) => void; onClose: () => void};
}) {
  const language = useAppStore((state) => state.settings?.language ?? "zh-CN");
  const settings = useAppStore((state) => state.settings);
  const refreshSettings = useAppStore((state) => state.refreshSettings);
  const setToast = useAppStore((state) => state.setToast);
  const workbenchStyle = useAppStore((state) => state.params.stylePrompt);
  const currentStylePrompt = styleTarget ? styleTarget.value : workbenchStyle;
  const setParam = useAppStore((state) => state.setParam);
  const currentCharCaptions = useAppStore((state) => state.charCaptions);
  const setCharCaptions = useAppStore((state) => state.setCharCaptions);
  const text = TEXT[language];
  const manager = MANAGER_TEXT[language];
  const imageActions = imageActionText(language);
  const ratingFilterText = RATING_FILTER_TEXT[language];
  const t = (key: string) => desktopUiText(language, key);
  const f = (key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values);
  const [kind, setKind] = useState<PresetKind>(styleTarget ? "style" : initialTab);
  const isStyle = kind === "style";
  const titleId = useId();
  const detailContentRef = useRef<HTMLDivElement>(null);
  const presetListRef = useRef<HTMLElement>(null);
  const listContextRef = useRef<{ kind: PresetKind; filterKey: string } | null>(null);
  const managerRef = useRef<HTMLElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listItemRefs = useRef(new Map<string, HTMLButtonElement>());
  const navigation = usePresetManagerNavigation.getState();
  const presets = useMemo<ManagedPreset[]>(() => isStyle
    ? (settings?.stylePromptPresets ?? []).map(preset => ({ ...preset, ...normalizeStylePresetRatings(preset), prompt: "", stylePrompt: preset.prompt }))
    : settings?.positivePromptPresets ?? [], [isStyle, settings]);
  const groupSetting = isStyle ? "stylePromptPresetGroups" : "positivePromptPresetGroups";
  const groups = useMemo(() => [...new Set([...(settings?.[groupSetting] ?? []), "Default",
    ...presets.map(preset => preset.group || "Default")])], [settings, groupSetting, presets]);
  const activeManagerId = usePresetManagerNavigation(state => state.activeManagerId);
  const open = activeManagerId === titleId;
  const externallyOpened = Boolean(styleTarget);
  useLayoutEffect(() => {
    if (!externallyOpened) return;
    const state = usePresetManagerNavigation.getState();
    state.setQuery("style", "");
    state.openManager(titleId);
    return () => usePresetManagerNavigation.getState().closeManager(titleId);
  }, [externallyOpened, titleId]);
  const setOpen = (value: boolean) => {
    if (value) navigation.openManager(titleId);
    else {
      rememberListScroll();
      navigation.closeManager(titleId);
      styleTarget?.onClose();
    }
  };
  const [detailCard, setDetailCard] = useState<"gallery" | "reference" | "prompt">("reference");
  const [promptDetailCard, setPromptDetailCard] = useState<"reference" | "prompt">("reference");
  const detailCards: Array<"gallery" | "reference" | "prompt"> = isStyle ? ["gallery", "reference", "prompt"] : ["reference", "prompt"];
  const activeDetailCard = isStyle ? detailCard : promptDetailCard;
  const selectDetailCard = (card: "gallery" | "reference" | "prompt") => {
    if (isStyle) setDetailCard(card);
    else if (card !== "gallery") setPromptDetailCard(card);
  };
  const cardText = presetGalleryText(language);
  const cardSwitchId = useId();
  const [replaceStyle, setReplaceStyle] = useState(false);
  const query = usePresetManagerNavigation(state => state.tabs[kind].query);
  const selectedId = usePresetManagerNavigation(state => state.tabs[kind].selectedId);
  const pendingReveal = usePresetManagerNavigation(state => state.tabs[kind].reveal);
  const initialized = usePresetManagerNavigation(state => state.tabs[kind].initialized);
  const { ratingComparison, ratingFilter, aestheticComparison, aestheticFilter, sunComparison, sunFilter }
    = usePresetManagerNavigation(state => state.styleFilters);
  const setQuery = (value: string) => { rememberListScroll(); navigation.setQuery(kind, value); };
  const setStyleFilters = (patch: Partial<StylePresetFilters>) => { rememberListScroll(); navigation.setStyleFilters(patch); };
  const [editingId, setEditingId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{ id: string; kind: PresetKind; x: number; y: number } | null>(null);
  const closeContextMenu = useCallback(() => setContextMenu(null), []);
  useEffect(closeContextMenu, [open, kind, editingId, closeContextMenu]);
  const [draftName, setDraftName] = useState("");
  const [draftPrompt, setDraftPrompt] = useState("");
  const [draftNegativePrompt, setDraftNegativePrompt] = useState("");
  const [draftStylePrompt, setDraftStylePrompt] = useState("");
  const [draftCharCaptions, setDraftCharCaptions] = useState<CharCaption[] | undefined>(undefined);
  const [draftGroup, setDraftGroup] = useState("Default");
  const [groupEditor, setGroupEditor] = useState<{ original: string; name: string } | null>(null);
  const [manageGroups, setManageGroups] = useState(false);
  const expandedGroupNames = usePresetManagerNavigation(state => state.tabs[kind].expandedGroups);
  const expandedGroups = useMemo(() => new Set(expandedGroupNames), [expandedGroupNames]);
  const setExpandedGroups = (update: (previous: Set<string>) => Set<string>) =>
    navigation.setExpandedGroups(kind, previous => [...update(new Set(previous))]);
  const filteredExpansion = usePresetManagerNavigation(state => state.tabs[kind].filteredGroupExpansion);
  const filteredGroupExpansion = useMemo(() => new Map(Object.entries(filteredExpansion)), [filteredExpansion]);
  const setFilteredGroupExpansion = (update: (previous: Map<string, boolean>) => Map<string, boolean>) =>
    navigation.setFilteredGroupExpansion(kind, previous => Object.fromEntries(update(new Map(Object.entries(previous)))));
  const [status, setStatus] = useState("");
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [exportingHtml, setExportingHtml] = useState(false);

  async function exportHtml() {
    if (!settings || exportingHtml) return;
    setExportingHtml(true);
    setStatus("");
    try {
      await downloadPresetHtml(settings);
    } catch (error) {
      setStatus(String(error));
    } finally {
      setExportingHtml(false);
    }
  }

  useEffect(() => {
    if (open) searchInputRef.current?.focus({ preventScroll: true });
  }, [open, kind]);
  function rememberListScroll() {
    const list = presetListRef.current;
    const context = listContextRef.current;
    if (list && context) navigation.rememberScroll(context.kind, Boolean(context.filterKey), list.scrollTop);
  }
  // Capture before the list DOM disappears, including prompt-panel unmounts.
  useLayoutEffect(() => () => {
    rememberListScroll();
    usePresetManagerNavigation.getState().closeManager(titleId);
  }, []);

  const selected = presets.find((preset) => preset.id === selectedId) ?? null;
  const selectedCharCaptions = useMemo(() => normalizeCharacterCaptions(selected?.charCaptions), [selected?.charCaptions]);
  const characterNotice = !isStyle && includeCharacters && selected
    ? formatText(CHARACTER_NOTICE[language], { count: selectedCharCaptions.length }) : "";
  const localCharacterNotice = !isStyle && !includeCharacters && selectedCharCaptions.length > 0
    ? LOCAL_CHARACTER_NOTICE[language] : "";
  const localCharacterOnlyPreset = Boolean(localCharacterNotice && !selected?.prompt.trim() && !selected?.negativePrompt?.trim());
  const hasCurrentCharacters = includeCharacters && currentCharCaptions.some(caption => caption.prompt.trim() || caption.negativePrompt?.trim());
  const hasDraftContent = Boolean(draftPrompt.trim() || draftNegativePrompt.trim() || draftStylePrompt.trim()
    || (!isStyle && draftCharCaptions?.some(caption => caption.prompt.trim() || caption.negativePrompt?.trim())));
  const galleryPresetId = isStyle ? selected?.id : undefined;
  const galleryDirectory = settings?.presetGalleryDir;
  const [galleryRowCount, setGalleryRowCount] = useState<{
    presetId: string; directory: string | undefined; count: number;
  } | null>(null);
  const visibleGalleryRowCount = galleryRowCount?.presetId === galleryPresetId
    && galleryRowCount?.directory === galleryDirectory ? galleryRowCount?.count : undefined;
  useEffect(() => {
    if (!open || !galleryPresetId) return;
    let cancelled = false;
    setGalleryRowCount(null);
    void window.naiDesktop.readPresetGallery(galleryPresetId).then(gallery => {
      if (!cancelled) setGalleryRowCount({ presetId: galleryPresetId, directory: galleryDirectory, count: gallery.rows.length });
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [open, galleryPresetId, galleryDirectory]);
  useEffect(() => { if (detailContentRef.current) detailContentRef.current.scrollTop = 0; }, [selectedId, kind, editingId, activeDetailCard]);
  const matchesFilters = useCallback((preset: ManagedPreset) => {
    const needle = query.trim().toLocaleLowerCase();
    const matchesQuery = !needle || preset.name.toLocaleLowerCase().includes(needle)
      || preset.prompt.toLocaleLowerCase().includes(needle)
      || (preset.negativePrompt ?? "").toLocaleLowerCase().includes(needle)
      || (preset.stylePrompt ?? "").toLocaleLowerCase().includes(needle)
      || (preset.charCaptions ?? []).some(caption => caption.prompt.toLocaleLowerCase().includes(needle)
        || (caption.negativePrompt ?? "").toLocaleLowerCase().includes(needle));
    if (!matchesQuery) return false;
    if (!isStyle) return true;
    const matches = (rating: number, comparison: RatingComparison, target: number) => comparison === "≥" ? rating >= target
      : comparison === "≤" ? rating <= target : rating === target;
    return matches(preset.rating ?? 0, ratingComparison, Number(ratingFilter))
      && matches(preset.aestheticRating ?? 0, aestheticComparison, Number(aestheticFilter))
      && matches(preset.sunRating ?? 0, sunComparison, Number(sunFilter));
  }, [query, isStyle, ratingComparison, ratingFilter, aestheticComparison, aestheticFilter, sunComparison, sunFilter]);
  const filtered = useMemo(() => presets.filter(matchesFilters), [presets, matchesFilters]);
  const filtering = Boolean(query.trim()) || (isStyle && (ratingComparison !== "≥" || ratingFilter !== "0"
    || aestheticComparison !== "≥" || aestheticFilter !== "0" || sunComparison !== "≥" || sunFilter !== "0"));
  const filterKey = filtering ? JSON.stringify([query.trim(), ...(isStyle
    ? [ratingComparison, ratingFilter, aestheticComparison, aestheticFilter, sunComparison, sunFilter] : [])]) : "";
  useLayoutEffect(() => {
    if (!open || editingId !== null || !presetListRef.current) {
      listContextRef.current = null;
      return;
    }
    const list = presetListRef.current;
    const previous = listContextRef.current;
    // A shortened result list must never overwrite the full list's offset.
    navigation.setFilterKey(kind, filterKey);
    if (!previous || previous.kind !== kind || previous.filterKey !== filterKey) {
      const tab = usePresetManagerNavigation.getState().tabs[kind];
      list.scrollTop = filterKey ? tab.filteredScrollTop : tab.scrollTop;
      listContextRef.current = { kind, filterKey };
    }
    const reveal = usePresetManagerNavigation.getState().tabs[kind].reveal;
    if (!reveal || reveal.id !== selectedId || !filtered.some(preset => preset.id === reveal.id)) return;
    const group = selected?.group || "Default";
    if (!(filtering ? filteredGroupExpansion.get(group) ?? true : expandedGroups.has(group))) {
      if (filtering) setFilteredGroupExpansion(previous => new Map(previous).set(group, true));
      else setExpandedGroups(previous => new Set(previous).add(group));
      return;
    }
    const item = listItemRefs.current.get(reveal.id);
    if (!item) return;
    // Scroll only this list, leaving the dialog and page in place. Account for
    // the group's sticky heading when revealing the first item in a viewport.
    const outer = list.getBoundingClientRect();
    const inner = item.getBoundingClientRect();
    // The opening animation scales the modal. DOM rectangles use that scale,
    // while scrollTop/clientHeight remain in layout pixels.
    const scale = list.offsetHeight ? outer.height / list.offsetHeight : 1;
    const headingHeight = item.closest(".preset-manager-folder")?.querySelector("header")?.offsetHeight ?? 0;
    const top = outer.top + (list.clientTop + headingHeight + 4) * scale;
    const bottom = outer.top + (list.clientTop + list.clientHeight - 4) * scale;
    if (inner.top < top) list.scrollTop -= (top - inner.top) / scale;
    else if (inner.bottom > bottom) list.scrollTop += (inner.bottom - bottom) / scale;
    if (reveal.focus) item.focus({ preventScroll: true });
    navigation.rememberScroll(kind, filtering, list.scrollTop);
    navigation.finishReveal(kind, reveal.version);
  }, [open, kind, editingId, filterKey, selectedId, selected?.group, filtered, isStyle, expandedGroups, filteredGroupExpansion, pendingReveal]);
  const selectedImages = selected?.previewImages ?? [];
  const persist = useCallback(async (next: ManagedPreset[]) => {
    if (isStyle) {
      await window.naiDesktop.setSetting("stylePromptPresets", next.map(preset => ({
        id: preset.id, name: preset.name, prompt: preset.stylePrompt ?? "", group: preset.group || "Default",
        ...normalizeStylePresetRatings(preset),
        createdAt: preset.createdAt, previewImages: preset.previewImages ?? [],
      })));
    } else await window.naiDesktop.setSetting("positivePromptPresets", next);
    await refreshSettings();
  }, [isStyle, refreshSettings]);
  const presetDrag = usePresetListDrag({
    listRef: presetListRef,
    enabled: open && editingId === null && !busy && !groupEditor,
    scope: JSON.stringify([kind, query, ratingComparison, ratingFilter, aestheticComparison, aestheticFilter, sunComparison, sunFilter, [...expandedGroups], [...filteredGroupExpansion]]),
    onReorder: (id, target) => {
      const next = reorderPreset(presets, id, target.id, target.edge);
      if (next === presets) return;
      setBusy(true);
      void persist(next).catch(error => setStatus(String(error))).finally(() => setBusy(false));
    },
  });
  const groupDrag = usePresetListDrag({
    listRef: presetListRef,
    enabled: open && editingId === null && !busy && !groupEditor,
    itemSelector: ".preset-manager-folder",
    scope: JSON.stringify([kind, groups, query, ratingComparison, ratingFilter, aestheticComparison, aestheticFilter, sunComparison, sunFilter, [...expandedGroups], [...filteredGroupExpansion]]),
    onReorder: (id, target) => {
      const current = groups.map(id => ({ id }));
      const next = reorderPreset(current, id, target.id, target.edge);
      if (next === current) return;
      setBusy(true);
      void window.naiDesktop.setSetting(groupSetting, next.map(group => group.id))
        .then(() => refreshSettings()).catch(error => setStatus(String(error))).finally(() => setBusy(false));
    },
  });
  const storageId = useCallback((id: string) => isStyle ? id : positivePromptPresetStorageId(id), [isStyle]);

  function switchTab(next: PresetKind) {
    if (busy || next === kind) return;
    rememberListScroll();
    setKind(next);
    setManageGroups(false);
    setEditingId(null);
    setStatus("");
    setDragging(false);
    setGroupEditor(null);
  }

  useLayoutEffect(() => {
    if (!open || !settings || busy) return;
    if (!initialized) {
      const first = presets[0];
      navigation.initialize(kind, first?.id ?? null, first ? first.group || "Default" : undefined);
    } else if (selectedId !== null && !presets.some(preset => preset.id === selectedId)) {
      navigation.clearSelection(kind);
    }
  }, [open, settings, busy, initialized, kind, isStyle, presets, selectedId]);

  useEffect(() => {
    if (!open || !selected || editingId !== null) return;
    let cancelled = false;
    const known = selected.previewImages ?? [];
    void window.naiDesktop.reconcileStylePromptPresetImages(
      storageId(selected.id),
      known,
    ).then(async (restored) => {
      if (cancelled || imageSignature(restored) === imageSignature(known)) return;
      await persist(presets.map((preset) =>
        preset.id === selected.id ? { ...preset, previewImages: restored } : preset));
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [editingId, open, persist, presets, selected, storageId]);

  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== "Escape" || presetDrag.isDragging() || groupDrag.isDragging()) return;
      if (groupEditor) setGroupEditor(null);
      else if (editingId !== null) setEditingId(null);
      else setOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [editingId, groupEditor, open]);

  useEffect(() => {
    if (!open || !selected || editingId !== null || groupEditor || busy) return;
    const navigateManager = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const vertical = event.key === "ArrowUp" || event.key === "ArrowDown";
      if (!vertical && event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      const target = event.target instanceof Element ? event.target : document.activeElement;
      const emptySearch = target === searchInputRef.current && searchInputRef.current?.value === "";
      if (!emptySearch && target?.closest('input, textarea, select, [contenteditable="true"], [role="listbox"], [aria-haspopup="listbox"], [role="slider"]')) return;
      // Keep popovers and confirmations in control of their own keyboard input.
      if (document.querySelector('.app-confirm-backdrop:not(.is-leaving), .select-menu-popover')) return;
      const dialog = target?.closest('[role="dialog"], [role="alertdialog"]');
      if (dialog && !dialog.classList.contains("preset-manager-modal")) return;
      if (vertical) {
        const group = selected.group || "Default";
        const siblings = filtered.filter(preset => (preset.group || "Default") === group);
        const current = siblings.findIndex(preset => preset.id === selected.id);
        if (current < 0) return;
        event.preventDefault();
        const next = siblings[current + (event.key === "ArrowDown" ? 1 : -1)];
        if (!next) return;
        if (filtering) setFilteredGroupExpansion(previous => new Map(previous).set(group, true));
        else setExpandedGroups(previous => new Set(previous).add(group));
        navigation.select(kind, next.id, { reveal: true, focus: true });
        setStatus("");
        return;
      }
      const cards = isStyle ? ["gallery", "reference", "prompt"] as const : ["reference", "prompt"] as const;
      const current = cards.findIndex(card => card === activeDetailCard);
      const next = cards[(current + (event.key === "ArrowRight" ? 1 : -1) + cards.length) % cards.length];
      event.preventDefault();
      if (isStyle) setDetailCard(next);
      else if (next !== "gallery") setPromptDetailCard(next);
    };
    window.addEventListener("keydown", navigateManager);
    return () => window.removeEventListener("keydown", navigateManager);
  }, [open, selected, editingId, groupEditor, busy, isStyle, activeDetailCard, filtered, filtering, kind, query]);

  function startCreate(useCurrent: boolean) {
    rememberListScroll();
    setEditingId("");
    setDraftPrompt(!isStyle && useCurrent ? value : "");
    setDraftNegativePrompt(!isStyle && useCurrent ? negativeValue : "");
    setDraftStylePrompt(isStyle && !useCurrent ? "" : currentStylePrompt);
    setDraftCharCaptions(!isStyle && includeCharacters
      ? normalizeCharacterCaptions(useCurrent ? normalizePositivePromptPresetCharCaptions(currentCharCaptions) : []) : undefined);
    setDraftGroup(selected?.group || "Default");
    const characterPrompt = includeCharacters
      ? currentCharCaptions.flatMap(caption => [caption.prompt, caption.negativePrompt ?? ""]).find(prompt => prompt.trim()) ?? "" : "";
    const namingPrompt = isStyle ? currentStylePrompt : value.trim() ? value : currentStylePrompt.trim() ? currentStylePrompt : negativeValue.trim() ? negativeValue : characterPrompt;
    setDraftName(useCurrent && namingPrompt.trim()
      ? defaultPositivePromptPresetName(namingPrompt, presets.length + 1)
      : "");
    setStatus("");
  }

  function startEdit(preset: ManagedPreset) {
    navigation.select(kind, preset.id);
    rememberListScroll();
    setEditingId(preset.id);
    setDraftName(preset.name);
    setDraftPrompt(preset.prompt);
    setDraftNegativePrompt(preset.negativePrompt ?? "");
    setDraftStylePrompt(preset.stylePrompt ?? "");
    setDraftCharCaptions(preset.charCaptions === undefined ? undefined : normalizeCharacterCaptions(preset.charCaptions));
    setDraftGroup(preset.group || "Default");
    setStatus("");
  }

  function ownsNavigation(expectedId = selectedId) {
    const current = usePresetManagerNavigation.getState();
    return current.activeManagerId === titleId && current.tabs[kind].selectedId === expectedId;
  }

  function revealGroupMove(source: string, target: string) {
    setExpandedGroups(previous => {
      const next = new Set(previous);
      next.delete(source);
      next.add(target);
      return next;
    });
    setFilteredGroupExpansion(previous => new Map(previous).set(source, false).set(target, true));
  }

  function selectSavedPreset(preset: ManagedPreset) {
    // A successful save should show its result even if a rename or a new
    // unrated preset no longer matches the criteria used before editing.
    if (!matchesFilters(preset)) {
      navigation.setQuery(kind, "");
      if (isStyle) navigation.setStyleFilters(usePresetManagerNavigation.getInitialState().styleFilters);
    }
    navigation.select(kind, preset.id, { reveal: true });
  }

  async function saveDraft() {
    const prompt = draftPrompt;
    const negativePrompt = draftNegativePrompt;
    const stylePrompt = draftStylePrompt;
    const characterFields = !isStyle && draftCharCaptions !== undefined
      ? { charCaptions: normalizePositivePromptPresetCharCaptions(draftCharCaptions) } : {};
    if (!hasDraftContent) {
      setStatus(text.promptRequired);
      return;
    }
    setBusy(true);
    try {
      const namingPrompt = [prompt, stylePrompt, negativePrompt,
        ...(characterFields.charCaptions ?? []).flatMap(caption => [caption.prompt, caption.negativePrompt ?? ""])]
        .find(value => value.trim()) ?? "";
      const requestedName = draftName.trim() || defaultPositivePromptPresetName(namingPrompt, presets.length + 1);
      const duplicate = presets.find((preset) =>
        preset.id !== editingId
        && (preset.group || "Default") === draftGroup
        && samePositivePromptPreset(preset, { name: requestedName, prompt, negativePrompt, stylePrompt, ...characterFields }));
      if (duplicate) {
        selectSavedPreset(duplicate);
        setEditingId(null);
        setStatus(text.duplicate);
        return;
      }
      const name = editingId && presets.find(preset => preset.id === editingId)?.name === requestedName
        ? requestedName : uniquePositivePromptPresetName(
        presets,
        requestedName,
        editingId || "",
      ).value;
      let next: ManagedPreset[];
      let id = editingId || randomId();
      if (editingId) {
        next = presets.map((preset) => preset.id === editingId
          ? { ...preset, name, prompt, negativePrompt, stylePrompt, ...characterFields, group: draftGroup }
          : preset);
      } else {
        next = [{
          id,
          name,
          prompt,
          negativePrompt,
          stylePrompt,
          ...characterFields,
          createdAt: new Date().toISOString(),
          previewImages: [],
          group: draftGroup,
          ...(isStyle ? { rating: 0, aestheticRating: 0, sunRating: 0, ratingVersion: 2 as const } : {}),
        }, ...presets];
      }
      await persist(next);
      if (ownsNavigation()) {
        const saved = next.find(preset => preset.id === id)!;
        const source = selected?.group || "Default";
        if (editingId && source !== draftGroup) revealGroupMove(source, draftGroup);
        else {
          setExpandedGroups(previous => new Set(previous).add(draftGroup));
          setFilteredGroupExpansion(previous => new Map(previous).set(draftGroup, true));
        }
        selectSavedPreset(saved);
      }
      setEditingId(null);
      setStatus("");
    } catch (error) {
      setStatus(String(error));
    } finally {
      setBusy(false);
    }
  }

  async function copyPreset(id: string) {
    if (busy) return;
    const index = presets.findIndex(preset => preset.id === id);
    if (index < 0) return;
    const source = presets[index];
    const copy: ManagedPreset = {
      id: randomId(), name: source.name, prompt: "", negativePrompt: "", stylePrompt: "",
      createdAt: new Date().toISOString(), previewImages: [],
      group: source.group || "Default",
      ...(isStyle ? { rating: 0, aestheticRating: 0, sunRating: 0, ratingVersion: 2 as const } : {}),
    };
    const next = [...presets];
    next.splice(index + 1, 0, copy);
    setBusy(true);
    setStatus("");
    try {
      await persist(next);
      if (ownsNavigation()) selectSavedPreset(copy);
    } catch (error) { setStatus(String(error)); }
    finally { setBusy(false); }
  }

  async function deletePreset(preset: PositivePromptPreset) {
    if (!(await confirmAction(formatText(text.deleteConfirm, { name: preset.name }) + (isStyle ? `\n${cardText.deletionNote}` : "")))) return;
    setBusy(true);
    try {
      await window.naiDesktop.deleteStylePromptPresetImages(
        storageId(preset.id),
      );
      if (isStyle) await window.naiDesktop.deletePresetGallery(storageId(preset.id));
      const next = presets.filter((item) => item.id !== preset.id);
      await persist(next);
      if (usePresetManagerNavigation.getState().tabs[kind].selectedId === preset.id) navigation.clearSelection(kind);
      setEditingId(null);
      setStatus(text.deleted);
      setToast(text.deleted);
    } catch (error) {
      setStatus(String(error));
    } finally {
      setBusy(false);
    }
  }

  async function updateImages(
    preset: PositivePromptPreset,
    images: StylePromptPreviewImage[],
  ) {
    await persist(presets.map((item) => item.id === preset.id
      ? { ...item, previewImages: images.slice(0, POSITIVE_PROMPT_PRESET_IMAGE_LIMIT) }
      : item));
  }

  async function importImages(
    preset: PositivePromptPreset,
    sourcePaths?: string[],
  ) {
    setBusy(true);
    try {
      const imageStorageId = storageId(preset.id);
      const current = await window.naiDesktop.reconcileStylePromptPresetImages(
        imageStorageId,
        preset.previewImages ?? [],
      );
      const available = POSITIVE_PROMPT_PRESET_IMAGE_LIMIT - current.length;
      if (available <= 0) {
        setStatus(text.imageLimit);
        return;
      }
      const imported = sourcePaths
        ? await window.naiDesktop.importStylePromptPresetImagePaths(sourcePaths, imageStorageId, available)
        : await window.naiDesktop.importStylePromptPresetImages(imageStorageId, available, text.images);
      if (!imported.length) return;
      await updateImages(preset, [...current, ...imported]);
      setStatus(formatText(text.imageCount, { count: current.length + imported.length }));
    } catch (error) {
      setStatus(String(error));
    } finally {
      setBusy(false);
    }
  }

  async function removeImage(
    preset: PositivePromptPreset,
    image: StylePromptPreviewImage,
  ) {
    setBusy(true);
    try {
      const result = await window.naiDesktop.deleteStylePromptPresetImage(
        storageId(preset.id),
        image.id,
      );
      if (!result.ok) throw new Error(imageActions.deleteFailed);
      const next = (preset.previewImages ?? []).filter((item) => item.id !== image.id);
      await updateImages(preset, next);
    } catch (error) {
      setStatus(String(error));
    } finally {
      setBusy(false);
    }
  }

  function handleDrop(event: DragEvent<HTMLElement>, preset: PositivePromptPreset) {
    if (!hasDraggedFiles(event.dataTransfer)) return;
    event.preventDefault();
    setDragging(false);
    if (busy) return;
    const paths = droppedImagePaths(
      event.dataTransfer,
      POSITIVE_PROMPT_PRESET_IMAGE_LIMIT - (preset.previewImages?.length ?? 0),
    );
    if (paths.length) void importImages(preset, paths);
  }

  function applyPreset(preset: PositivePromptPreset) {
    if (styleTarget) {
      styleTarget.onApply(stripStylePresetCommentLines(preset.stylePrompt ?? ""));
      setOpen(false);
      return;
    }
    if (!isStyle) onApply(preset.prompt, preset.negativePrompt ?? "");
    if (!isStyle && includeCharacters) setCharCaptions(preset.charCaptions ?? []);
    if (isStyle || replaceStyle) {
      const stylePrompt = preset.stylePrompt ?? "";
      setParam("stylePrompt", isStyle ? stripStylePresetCommentLines(stylePrompt) : stylePrompt);
    }
    const notice = isStyle ? f("prompt.stylePresetApplied", { name: preset.name }) : replaceStyle ? text.applyNotice : manager.promptOnlyApplied;
    setToast(characterNotice ? `${notice} ${characterNotice}` : notice);
    setOpen(false);
  }

  async function saveGroup() {
    if (!groupEditor || !groupEditor.name.trim()) return;
    const name = groupEditor.name.trim();
    const original = groupEditor.original;
    if (name === "Default" || groups.some(group => group !== original && group.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      setStatus(t("prompt.styleGroupExists")); return;
    }
    setBusy(true);
    try {
      // Persist the new group before moving presets, so both interrupted and complete saves retain it.
      await window.naiDesktop.setSetting(groupSetting, [...new Set([...groups, name])]);
      if (original) {
        await persist(presets.map(preset => preset.group === original ? { ...preset, group: name } : preset));
        await window.naiDesktop.setSetting(groupSetting, groups.map(group => group === original ? name : group));
      }
      await refreshSettings();
      if (ownsNavigation()) {
        setExpandedGroups(previous => {
          const next = new Set(previous);
          if (original) {
            const expanded = next.delete(original);
            if (expanded) next.add(name);
          } else next.add(name);
          return next;
        });
        setFilteredGroupExpansion(previous => {
          const next = new Map(previous);
          if (original) {
            const expanded = next.get(original);
            next.delete(original);
            if (expanded !== undefined) next.set(name, expanded);
          } else next.set(name, true);
          return next;
        });
      }
      setGroupEditor(null); setStatus("");
    } catch (error) { setStatus(String(error)); }
    finally { setBusy(false); }
  }

  async function deleteGroup(group: string) {
    if (group === "Default" || !(await confirmAction(f("prompt.styleGroupDeleteConfirm", { name: group })))) return;
    setBusy(true);
    try {
      await persist(presets.map(preset => preset.group === group ? { ...preset, group: "Default" } : preset));
      await window.naiDesktop.setSetting(groupSetting, groups.filter(item => item !== group));
      await refreshSettings();
      if (ownsNavigation()) {
        setExpandedGroups(previous => {
          const next = new Set(previous);
          next.delete(group);
          next.add("Default");
          return next;
        });
        setFilteredGroupExpansion(previous => {
          const next = new Map(previous);
          next.delete(group);
          next.set("Default", true);
          return next;
        });
        if (selected?.group === group) navigation.requestReveal(kind, selected.id);
      }
    } catch (error) { setStatus(String(error)); }
    finally { setBusy(false); }
  }

  async function movePreset(preset: ManagedPreset, group: string) {
    if (group === (preset.group || "Default")) return;
    setBusy(true);
    try {
      await persist(presets.map(item => item.id === preset.id ? { ...item, group } : item));
      if (ownsNavigation(preset.id)) {
        revealGroupMove(preset.group || "Default", group);
        navigation.requestReveal(kind, preset.id);
      }
      setStatus("");
    }
    catch (error) { setStatus(String(error)); }
    finally { setBusy(false); }
  }

  async function updateRating(preset: ManagedPreset, dimension: StylePresetRatingDimension, rating: number) {
    if (!isStyle || busy) return;
    setBusy(true);
    try {
      await persist(presets.map(item => item.id === preset.id ? { ...item, [dimension]: rating } : item));
      setStatus("");
    } catch (error) { setStatus(String(error)); }
    finally { setBusy(false); }
  }

  const imagePanel = selected ? (
    <section
      className={clsx("positive-preset-images", dragging && "dragging")}
      onDragEnter={(event) => {
        if (!hasDraggedFiles(event.dataTransfer)) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragOver={(event) => {
        if (!hasDraggedFiles(event.dataTransfer)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        setDragging(false);
      }}
      data-image-paste="drop" data-image-paste-multiple="true" tabIndex={0} onDrop={(event) => handleDrop(event, selected)}
    >
      <header>
        <div><strong>{text.images}</strong><small>{formatText(text.imageCount, { count: selectedImages.length })}</small></div>
        <div className="preset-manager-image-toolbar">
        <Button
          type="button"
          variant="secondary"
          disabled={busy || selectedImages.length >= POSITIVE_PROMPT_PRESET_IMAGE_LIMIT}
          onClick={() => void importImages(selected)}
        ><Icon name="plus" />{text.addImages}</Button>
        </div>
      </header>
      {selectedImages.length > 0 ? (
        <PresetImageRow key={storageId(selected.id)} scope={storageId(selected.id)} images={selectedImages}
          language={language} disabled={busy} alt={image => `${selected.name} · ${image.name}`} title={text.viewLarge}
          onDelete={image => removeImage(selected, image)} onError={setStatus}
          onReorder={images => {
            setBusy(true);
            void updateImages(selected, images).catch(error => setStatus(String(error))).finally(() => setBusy(false));
          }} />
      ) : (
        <button
          type="button"
          className="positive-preset-image-empty"
          disabled={busy}
          onClick={() => void importImages(selected)}
        >
          <Icon name="images" />
          <strong>{text.imageEmpty}</strong>
          <span>{text.dropImages}</span>
        </button>
      )}
    </section>
  ) : null;

  const renderPreset = (preset: ManagedPreset) => <button type="button" className={clsx("preset-manager-list-item", preset.id === selected?.id && "active",
    presetDrag.preview?.id === preset.id && "is-dragging",
    presetDrag.target?.id === preset.id && presetDrag.preview?.id !== preset.id && `preset-drop-${presetDrag.target.edge}`)}
    ref={node => { if (node) listItemRefs.current.set(preset.id, node); else listItemRefs.current.delete(preset.id); }}
    data-preset-drag-id={preset.id} data-preset-drag-group={preset.group || "Default"}
    draggable={false}
    onDragStart={event => event.preventDefault()}
    onContextMenu={event => {
      event.preventDefault(); event.stopPropagation();
      if (!busy) setContextMenu({ id: preset.id, kind, x: event.clientX, y: event.clientY });
    }}
    onPointerDown={event => presetDrag.begin(event, preset.id, preset.group || "Default", preset.name || text.unnamed)}
    key={preset.id} disabled={busy} onClick={event => {
      if (presetDrag.consumeClick(event.detail)) return;
      navigation.select(kind, preset.id);
      setStatus("");
    }}>
    {!isStyle && <span className="positive-preset-list-image">{preset.previewImages?.[0] ? <img src={preset.previewImages[0].fileUrl} alt="" loading="lazy" draggable={false} /> : <Icon name="template" />}</span>}
    <span className="positive-preset-list-copy"><strong>{preset.name || text.unnamed}</strong><small>{preset.prompt || preset.stylePrompt || preset.negativePrompt || preset.charCaptions?.flatMap(caption => [caption.prompt, caption.negativePrompt]).find(value => value?.trim())}</small></span>
    <span className="positive-preset-list-meta">
      {isStyle && <span className="preset-manager-list-rating" aria-label={`${ratingFilterText.stars}: ${preset.rating ?? 0}, ${ratingFilterText.moons}: ${preset.aestheticRating ?? 0}, ${ratingFilterText.suns}: ${preset.sunRating ?? 0}`}>
        <span className="preset-manager-list-rating-stars">{preset.rating ?? 0}</span>
        <span className="preset-manager-list-rating-separator">|</span>
        <span className="preset-manager-list-rating-moons">{preset.aestheticRating ?? 0}</span>
        <span className="preset-manager-list-rating-separator">|</span>
        <span className="preset-manager-list-rating-suns">{preset.sunRating ?? 0}</span>
      </span>}
      <span className="positive-preset-list-count"><Icon name="images" />{preset.previewImages?.length ?? 0}</span>
    </span>
  </button>;

  return <>
    {open && editingId === null && contextMenu?.kind === kind && presets.some(preset => preset.id === contextMenu.id) && <PresetContextMenu
      key={`${kind}:${contextMenu.id}`} x={contextMenu.x} y={contextMenu.y}
      name={presets.find(preset => preset.id === contextMenu.id)!.name}
      onClose={closeContextMenu} items={[
        { label: text.edit, onClick: () => startEdit(presets.find(preset => preset.id === contextMenu.id)!) },
        { label: text.remove, onClick: () => void deletePreset(presets.find(preset => preset.id === contextMenu.id)!) },
        { label: COPY_PRESET_TEXT[language], onClick: () => void copyPreset(contextMenu.id) },
        { label: USE_CURRENT_STYLE_TEXT[language], onClick: () => {
          startEdit(presets.find(preset => preset.id === contextMenu.id)!);
          setDraftStylePrompt(currentStylePrompt);
        } },
      ]} />}
    {!styleTarget && <button
      type="button"
      className={variant === "toolbar" ? "prompt-tool-btn" : "btn btn-secondary positive-preset-field-trigger"}
      aria-haspopup="dialog"
      onClick={() => {
        rememberListScroll();
        setOpen(true);
        setReplaceStyle(false);
        setKind(initialTab);
        setManageGroups(false);
        setEditingId(null);
        navigation.setQuery(initialTab, "");
        setGroupEditor(null);
        setStatus("");
      }}
    ><Icon name={initialTab === "style" ? "palette" : "template"} /><span>{initialTab === "style" ? manager.style : text.trigger}</span></button>}
    {open && <AppPortal>
      <div className="modal-backdrop positive-preset-backdrop" onMouseDown={() => setOpen(false)}>
        <section
          ref={managerRef}
          tabIndex={-1}
          className={clsx("positive-preset-modal preset-manager-modal", isStyle && "preset-manager-style")}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onMouseDown={(event) => event.stopPropagation()}
        >
          <header className="positive-preset-modal-header">
            <div>
              <span><Icon name="template" /></span>
              <div><h2 id={titleId}>{manager.title}</h2></div>
            </div>
            <div className="preset-manager-header-actions">
            <nav className="preset-manager-tabs" role="tablist" aria-label={manager.title}>
              {(styleTarget ? ["style"] as const : ["style", "prompt"] as const).map(tab => <button key={tab} id={`${titleId}-${tab}`} type="button" role="tab"
                aria-selected={kind === tab} aria-controls={`${titleId}-panel`} disabled={busy} onClick={() => switchTab(tab)}>
                <Icon name={tab === "style" ? "palette" : "template"} />{manager[tab]}</button>)}
            </nav>
            <Button type="button" variant="secondary" disabled={busy || exportingHtml || !settings} onClick={() => void exportHtml()}>{exportingHtml ? "正在导出…" : "下载为html"}</Button>
            </div>
            <button type="button" aria-label={text.close} onClick={() => setOpen(false)}><Icon name="close" /></button>
          </header>

          <div id={`${titleId}-panel`} role="tabpanel" aria-labelledby={`${titleId}-${kind}`} className="preset-manager-panel">
          {editingId !== null && (
            <div className="positive-preset-editor-actions">
              <Button type="button" variant="primary" disabled={busy || !hasDraftContent} onClick={() => void saveDraft()}><Icon name="check" />{text.save}</Button>
              <Button type="button" variant="ghost" disabled={busy} onClick={() => setEditingId(null)}>{text.cancel}</Button>
            </div>
          )}
          {editingId !== null ? <div className="positive-preset-editor">
            {editingId && selected?.id === editingId ? imagePanel : <div className="positive-preset-save-first"><Icon name="images" /><span>{text.saveBeforeImages}</span></div>}
            <div className="positive-preset-editor-fields">
              <label><span>{text.name}</span><input value={draftName} placeholder={text.nameHint} onChange={(event) => setDraftName(event.target.value)} /></label>
              <label><span>{manager.group}</span><SelectMenuCompat value={draftGroup} onChange={event => setDraftGroup(event.target.value)}>{groups.map(group => <option key={group} value={group}>{group === "Default" ? t("prompt.styleGroupDefault") : group}</option>)}</SelectMenuCompat></label>
              <div className="positive-preset-prompt-field positive-preset-style-field"><span>{text.stylePrompt}</span><PromptTextarea autocomplete={false} key={`style-${editingId}`} value={draftStylePrompt} placeholder={text.stylePrompt} onChange={setDraftStylePrompt} /></div>
              {!isStyle && <><div className="positive-preset-prompt-field"><span>{text.prompt}</span><PromptTextarea autocomplete={false} key={`positive-${editingId}`} value={draftPrompt} placeholder={text.prompt} onChange={setDraftPrompt} /></div>
              <div className="positive-preset-prompt-field"><span>{text.negativePrompt}</span><PromptTextarea autocomplete={false} key={`negative-${editingId}`} value={draftNegativePrompt} placeholder={text.negativePrompt} onChange={setDraftNegativePrompt} /></div></>}
              {!isStyle && (includeCharacters || draftCharCaptions !== undefined) && <PresetCharacterPrompts
                value={draftCharCaptions ?? []} onChange={setDraftCharCaptions} language={language} disabled={busy} />}
            </div>
            {status && <p className="positive-preset-status" role="status">{status}</p>}
          </div> : <>
            <div className="positive-preset-toolbar">
              <div>
                <Button type="button" variant="primary" disabled={busy || (isStyle ? !currentStylePrompt.trim() : !value.trim() && !negativeValue.trim() && !currentStylePrompt.trim() && !hasCurrentCharacters)} onClick={() => startCreate(true)}><Icon name="pin" />{isStyle ? manager.saveStyle : text.saveCurrent}</Button>
                <Button type="button" variant="secondary" disabled={busy} onClick={() => startCreate(false)}><Icon name="plus" />{text.createBlank}</Button>
                {isStyle && <div className="preset-manager-rating-filter">
                  <Icon name="star" />
                  <SelectMenuCompat className="preset-manager-rating-comparison" aria-label={`${ratingFilterText.stars} · ${ratingFilterText.comparison}`}
                    value={ratingComparison} onChange={event => setStyleFilters({ ratingComparison: event.target.value as RatingComparison })}>
                    {(["=", "≥", "≤"] as const).map(comparison => <option key={comparison} value={comparison}>{comparison}</option>)}
                  </SelectMenuCompat>
                  <SelectMenuCompat className="preset-manager-rating-value" aria-label={`${ratingFilterText.stars} · ${ratingFilterText.rating}`}
                    value={ratingFilter} onChange={event => setStyleFilters({ ratingFilter: event.target.value })}>
                    {["3", "2", "1", "0"].map(rating => <option key={rating} value={rating}>{rating}</option>)}
                  </SelectMenuCompat>
                  <MdOutlineDarkMode className="ui-icon" aria-hidden="true" />
                  <SelectMenuCompat className="preset-manager-aesthetic-comparison" aria-label={`${ratingFilterText.moons} · ${ratingFilterText.comparison}`}
                    value={aestheticComparison} onChange={event => setStyleFilters({ aestheticComparison: event.target.value as RatingComparison })}>
                    {(["=", "≥", "≤"] as const).map(comparison => <option key={comparison} value={comparison}>{comparison}</option>)}
                  </SelectMenuCompat>
                  <SelectMenuCompat className="preset-manager-aesthetic-value" aria-label={`${ratingFilterText.moons} · ${ratingFilterText.rating}`}
                    value={aestheticFilter} onChange={event => setStyleFilters({ aestheticFilter: event.target.value })}>
                    {["3", "2", "1", "0"].map(rating => <option key={rating} value={rating}>{rating}</option>)}
                  </SelectMenuCompat>
                  <MdOutlineWbSunny className="ui-icon" aria-hidden="true" />
                  <SelectMenuCompat className="preset-manager-sun-comparison" aria-label={`${ratingFilterText.suns} · ${ratingFilterText.comparison}`}
                    value={sunComparison} onChange={event => setStyleFilters({ sunComparison: event.target.value as RatingComparison })}>
                    {(["=", "≥", "≤"] as const).map(comparison => <option key={comparison} value={comparison}>{comparison}</option>)}
                  </SelectMenuCompat>
                  <SelectMenuCompat className="preset-manager-sun-value" aria-label={`${ratingFilterText.suns} · ${ratingFilterText.rating}`}
                    value={sunFilter} onChange={event => setStyleFilters({ sunFilter: event.target.value })}>
                    {["3", "2", "1", "0"].map(rating => <option key={rating} value={rating}>{rating}</option>)}
                  </SelectMenuCompat>
                </div>}
              </div>
              <label><Icon name="search" /><input ref={searchInputRef} value={query} placeholder={text.search} onChange={(event) => setQuery(event.target.value)} />{query && <button type="button" aria-label={text.remove} onClick={() => setQuery("")}><Icon name="clear" /></button>}</label>
            </div>
            <div className="positive-preset-browser">
              <nav
                key={kind}
                ref={presetListRef}
                className="positive-preset-list"
                onScroll={() => rememberListScroll()}
                aria-label={isStyle ? manager.style : manager.prompt}
              >
                {groups.map(group => {
                  const items = filtered.filter(preset => (preset.group || "Default") === group);
                  const expanded = filtering ? (filteredGroupExpansion.get(group) ?? items.length > 0) : expandedGroups.has(group);
                  const label = group === "Default" ? t("prompt.styleGroupDefault") : group;
                  return <section className={clsx("preset-manager-folder",
                    groupDrag.preview?.id === group && "is-dragging",
                    groupDrag.target?.id === group && groupDrag.preview?.id !== group && `preset-group-drop-${groupDrag.target.edge}`)}
                    key={group} data-preset-drag-id={group} data-preset-drag-group="">
                    <header><button type="button" aria-expanded={expanded} disabled={busy} draggable={false}
                      onDragStart={event => event.preventDefault()}
                      onPointerDown={event => groupDrag.begin(event, group, "", label)}
                      onClick={event => {
                      if (groupDrag.consumeClick(event.detail)) return;
                      if (filtering) setFilteredGroupExpansion(previous => new Map(previous).set(group, !expanded));
                      else setExpandedGroups(previous => { const next = new Set(previous); if (next.has(group)) next.delete(group); else next.add(group); return next; });
                    }}>
                      <Icon name={expanded ? "folderOpen" : "folder"} /><strong>{label}</strong><small>{items.length}</small><Icon name="chevronRight" /></button></header>
                    {manageGroups && group !== "Default" && <div className="preset-manager-group-actions"><Button variant="ghost" disabled={busy} onClick={() => setGroupEditor({ original: group, name: group })}>{manager.rename}</Button><Button variant="ghost" disabled={busy} aria-label={`${text.remove}: ${label}`} onClick={() => void deleteGroup(group)}><Icon name="trash" />{text.remove}</Button></div>}
                    {expanded && items.map(renderPreset)}
                  </section>;
                })}
                <div className="preset-manager-group-actions"><Button variant="ghost" disabled={busy} aria-pressed={groupEditor?.original === ""} aria-expanded={groupEditor?.original === ""} onClick={() => setGroupEditor({ original: "", name: "" })}><Icon name="plus" />{t("prompt.styleGroupCreate")}</Button><Button variant="ghost" aria-pressed={manageGroups} onClick={() => setManageGroups(previous => !previous)}>{manager.manage}</Button></div>
                {groupEditor && <form className="preset-manager-group-editor" onSubmit={event => { event.preventDefault(); void saveGroup(); }}>
                  <label>{groupEditor.original ? manager.rename : t("prompt.styleGroupCreate")}<input autoFocus aria-label={manager.group} value={groupEditor.name} maxLength={120} onChange={event => setGroupEditor({ ...groupEditor, name: event.target.value })} /></label>
                  <div><Button type="button" variant="ghost" disabled={busy} onClick={() => setGroupEditor(null)}>{text.cancel}</Button><Button type="submit" disabled={busy || !groupEditor.name.trim()}>{text.save}</Button></div>
                </form>}
              </nav>
              <article className="positive-preset-detail">
                {selected ? <>
                  <div ref={detailContentRef} className="preset-manager-detail-content">
                  <header>
                    <div>
                      <div className="preset-manager-card-switch" role="tablist" aria-label={cardText.switch}
                        onKeyDown={event => {
                          if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
                          const current = detailCards.indexOf(activeDetailCard);
                          const count = detailCards.length;
                          const next = event.key === "ArrowRight" ? (current + 1) % count : event.key === "ArrowLeft" ? (current + count - 1) % count : event.key === "Home" ? 0 : event.key === "End" ? count - 1 : -1;
                          if (next < 0) return;
                          event.preventDefault(); selectDetailCard(detailCards[next]);
                          event.currentTarget.querySelectorAll<HTMLButtonElement>('button')[next]?.focus();
                        }}>
                        {detailCards.map(card => <button key={card} type="button" role="tab"
                          id={`${cardSwitchId}-${card}`} aria-controls={`${cardSwitchId}-panel`}
                          tabIndex={activeDetailCard === card ? 0 : -1} aria-selected={activeDetailCard === card}
                          onClick={() => selectDetailCard(card)}>{!isStyle && card === "prompt" ? cardText.prompts : cardText[card]}
                          {card === "gallery" && <span className="preset-manager-gallery-count"
                            title={visibleGalleryRowCount === undefined ? t("common.loading") : cardText.rowCount.replace("{n}", String(visibleGalleryRowCount))}
                            aria-label={visibleGalleryRowCount === undefined ? t("common.loading") : cardText.rowCount.replace("{n}", String(visibleGalleryRowCount))}>
                            {visibleGalleryRowCount ?? "…"}</span>}</button>)}
                      </div>
                      <h3>{selected.name}</h3>
                      {isStyle ? <StylePresetRating key={selected.id} rating={selected.rating ?? 0}
                        aestheticRating={selected.aestheticRating ?? 0} sunRating={selected.sunRating ?? 0} language={language} disabled={busy}
                        onChange={(dimension, rating) => void updateRating(selected, dimension, rating)} />
                        : <small>{new Date(selected.createdAt).toLocaleDateString(language)}</small>}
                    </div>
                    <div>
                      <label className="preset-manager-move"><span>{manager.group}</span><SelectMenuCompat value={selected.group || "Default"} disabled={busy} onChange={event => void movePreset(selected, event.target.value)}>{groups.map(group => <option key={group} value={group}>{group === "Default" ? t("prompt.styleGroupDefault") : group}</option>)}</SelectMenuCompat></label>
                    </div>
                  </header>
                  <div id={`${cardSwitchId}-panel`} role="tabpanel" aria-labelledby={`${cardSwitchId}-${activeDetailCard}`}
                    className={`preset-manager-card-panel preset-manager-card-${activeDetailCard}`}>
                    {activeDetailCard === "gallery" && isStyle ? <PresetGalleryCard key={`${selected.id}-${settings?.presetGalleryDir}`} presetId={storageId(selected.id)}
                      prompt={selected.stylePrompt ?? ""} language={language} addImages={text.addImages}
                      onRowCountChange={count => setGalleryRowCount({ presetId: selected.id, directory: galleryDirectory, count })} />
                      : activeDetailCard === "reference" ? imagePanel
                      : <div className="preset-manager-prompt-fields">
                        <section className="positive-preset-prompt-preview positive-preset-style-field"><strong>{text.stylePrompt}</strong><PromptTextarea autocomplete={false} key={`${selected.id}-style`} value={selected.stylePrompt ?? ""} placeholder={text.stylePrompt} readOnly /></section>
                        {!isStyle && <><section className="positive-preset-prompt-preview"><strong>{text.prompt}</strong><PromptTextarea autocomplete={false} key={`${selected.id}-positive`} value={selected.prompt} placeholder={text.prompt} readOnly /></section>
                        <section className="positive-preset-prompt-preview"><strong>{text.negativePrompt}</strong><PromptTextarea autocomplete={false} key={`${selected.id}-negative`} value={selected.negativePrompt ?? ""} placeholder={text.negativePrompt} readOnly /></section></>}
                        {!isStyle && selected.charCaptions !== undefined && <PresetCharacterPrompts value={selectedCharCaptions} language={language} />}
                      </div>}
                  </div>
                  </div>
                  <footer className="preset-manager-apply-bar">
                    <span>{styleTarget?.notice ?? (isStyle ? manager.styleNotice : replaceStyle ? manager.promptNotice : manager.promptOnlyNotice)}{characterNotice && <> · {characterNotice}</>}{localCharacterNotice && <> · {localCharacterNotice}</>}</span>
                    {!isStyle && <button type="button" className="preset-manager-replace-style" role="switch"
                      aria-checked={replaceStyle} disabled={busy} onClick={() => setReplaceStyle(previous => !previous)}>
                      {manager.replaceStyle}<span className={clsx("toggle", replaceStyle && "toggle-on")} aria-hidden="true"><span /></span>
                    </button>}
                    <Button type="button" variant="primary" disabled={busy || localCharacterOnlyPreset} className="positive-preset-apply" onClick={() => applyPreset(selected)}><Icon name="swap" />{isStyle ? manager.applyStyle : manager.applyPrompt}</Button>
                  </footer>
                  {status && <p className="positive-preset-status" role="status">{status}</p>}
                </> : <div className="positive-preset-detail-empty"><Icon name={isStyle ? "palette" : "template"} /><strong>{presets.length ? SELECT_PRESET_TEXT[language] : isStyle ? manager.empty : text.empty}</strong>{presets.length === 0 && <span>{text.emptyHint}</span>}{status && <p role="status">{status}</p>}</div>}
              </article>
            </div>
          </>}
          </div>
         </section>
       </div>
    </AppPortal>}
    {presetDrag.preview && <AppPortal><div className="preset-manager-drag-preview" aria-hidden="true" style={{
      left: presetDrag.preview.x - presetDrag.preview.offsetX,
      top: presetDrag.preview.y - presetDrag.preview.offsetY,
      width: presetDrag.preview.width, height: presetDrag.preview.height,
    }}><Icon name={isStyle ? "palette" : "template"} /><strong>{presetDrag.preview.name}</strong></div></AppPortal>}
    {groupDrag.preview && <AppPortal><div className="preset-manager-drag-preview preset-manager-group-drag-preview" aria-hidden="true" style={{
      left: groupDrag.preview.x - groupDrag.preview.offsetX,
      top: groupDrag.preview.y - groupDrag.preview.offsetY,
      width: groupDrag.preview.width, height: groupDrag.preview.height,
    }}><Icon name="folder" /><strong>{groupDrag.preview.name}</strong></div></AppPortal>}
  </>;
}
