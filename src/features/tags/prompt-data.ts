// Tag-autocomplete data: category colors/labels, Chinese tag glosses, and the
// shared tag helpers for prompt editing and artist tools.
import type { TagSuggestion } from "../../shared/types";

/** CSS color per Danbooru tag category */
export const CAT_COLOR: Record<number, string> = {
  0: "#4ade80", // general
  1: "#fb923c", // artist
  3: "#a78bfa", // copyright
  4: "#60a5fa", // character
  5: "#94a3b8", // meta
};

export const CAT_LABEL: Record<number, string> = {
  0: "通用",
  1: "画师",
  3: "作品",
  4: "角色",
  5: "元信息",
};

const CAT_LABEL_LOCALE: Record<string, Record<number, string>> = {
  "zh-CN": CAT_LABEL,
  "zh-TW": { 0: "通用", 1: "畫師", 3: "作品", 4: "角色", 5: "元資訊" },
  "en-US": { 0: "General", 1: "Artist", 3: "Copyright", 4: "Character", 5: "Meta" },
  "ja-JP": { 0: "一般", 1: "絵師", 3: "作品", 4: "キャラ", 5: "メタ" },
  "ko-KR": { 0: "일반", 1: "작가", 3: "작품", 4: "캐릭터", 5: "메타" },
};

const COMMON_TAG_GLOSS: Record<string, Record<string, string>> = {
  "zh-CN": {
    "1girl": "一个女孩",
    "1boy": "一个男孩",
    solo: "单人",
    "long hair": "长发",
    "short hair": "短发",
    twintails: "双马尾",
    ponytail: "马尾",
    "blonde hair": "金发",
    "black hair": "黑发",
    "white hair": "白发",
    "blue hair": "蓝发",
    "red hair": "红发",
    "pink hair": "粉发",
    "blue eyes": "蓝眼",
    "red eyes": "红眼",
    "green eyes": "绿眼",
    smile: "微笑",
    blush: "脸红",
    "open mouth": "张嘴",
    "looking at viewer": "看向观众",
    dress: "连衣裙",
    "school uniform": "校服",
    gloves: "手套",
    "hair ornament": "发饰",
    "simple background": "简单背景",
    outdoors: "户外",
    indoors: "室内",
    night: "夜晚",
    "starry sky": "星空",
    cityscape: "城市景观",
    classroom: "教室",
    masterpiece: "杰作",
    "best quality": "最佳质量",
    "very aesthetic": "高审美",
  },
  "en-US": {},
  "ja-JP": {
    "1girl": "女の子 1人",
    "1boy": "男の子 1人",
    solo: "単独",
    "long hair": "長髪",
    "short hair": "短髪",
    twintails: "ツインテール",
    ponytail: "ポニーテール",
    "blonde hair": "金髪",
    "black hair": "黒髪",
    "white hair": "白髪",
    "blue hair": "青髪",
    "red hair": "赤髪",
    "pink hair": "ピンク髪",
    "blue eyes": "青い目",
    "red eyes": "赤い目",
    "green eyes": "緑の目",
    smile: "笑顔",
    blush: "赤面",
    "open mouth": "口を開ける",
    "looking at viewer": "こちらを見る",
    dress: "ワンピース",
    "school uniform": "制服",
    gloves: "手袋",
    "hair ornament": "髪飾り",
    "simple background": "シンプル背景",
    outdoors: "屋外",
    indoors: "屋内",
    night: "夜",
    "starry sky": "星空",
    cityscape: "都市景観",
    classroom: "教室",
    masterpiece: "傑作",
    "best quality": "最高品質",
    "very aesthetic": "高い美的品質",
  },
  "ko-KR": {
    "1girl": "여자 1명",
    "1boy": "남자 1명",
    solo: "단독",
    "long hair": "긴 머리",
    "short hair": "짧은 머리",
    twintails: "트윈테일",
    ponytail: "포니테일",
    "blonde hair": "금발",
    "black hair": "검은 머리",
    "white hair": "흰 머리",
    "blue hair": "파란 머리",
    "red hair": "빨간 머리",
    "pink hair": "분홍 머리",
    "blue eyes": "파란 눈",
    "red eyes": "빨간 눈",
    "green eyes": "초록 눈",
    smile: "미소",
    blush: "홍조",
    "open mouth": "입 벌림",
    "looking at viewer": "정면 응시",
    dress: "드레스",
    "school uniform": "교복",
    gloves: "장갑",
    "hair ornament": "머리 장식",
    "simple background": "단순 배경",
    outdoors: "실외",
    indoors: "실내",
    night: "밤",
    "starry sky": "별이 뜬 하늘",
    cityscape: "도시 풍경",
    classroom: "교실",
    masterpiece: "걸작",
    "best quality": "최고 품질",
    "very aesthetic": "높은 미감 품질",
  },
};

const TAG_TOKEN_GLOSS: Record<string, Record<string, string>> = {
  "ja-JP": {
    girl: "女の子",
    girls: "女の子",
    boy: "男の子",
    boys: "男の子",
    other: "その他",
    others: "その他",
    multiple: "複数",
    solo: "単独",
    focus: "フォーカス",
    male: "男性",
    female: "女性",
    person: "人物",
    people: "人物",
    character: "キャラ",
    style: "スタイル",
    pose: "ポーズ",
    action: "動作",
    standing: "立ち",
    sitting: "座り",
    lying: "寝そべり",
    running: "走る",
    walking: "歩く",
    jumping: "ジャンプ",
    hand: "手",
    hands: "手",
    arm: "腕",
    arms: "腕",
    leg: "脚",
    legs: "脚",
    foot: "足",
    feet: "足",
    face: "顔",
    eye: "目",
    eyes: "目",
    pupil: "瞳孔",
    pupils: "瞳孔",
    mouth: "口",
    lips: "唇",
    teeth: "歯",
    tongue: "舌",
    ear: "耳",
    ears: "耳",
    hair: "髪",
    bangs: "前髪",
    ponytail: "ポニーテール",
    twintails: "ツインテール",
    braid: "三つ編み",
    bun: "お団子",
    tail: "しっぽ",
    wings: "翼",
    horns: "角",
    halo: "光輪",
    skin: "肌",
    chest: "胸",
    breasts: "胸",
    stomach: "腹部",
    waist: "腰",
    hips: "腰",
    thighs: "太もも",
    white: "白",
    black: "黒",
    blue: "青",
    red: "赤",
    green: "緑",
    yellow: "黄",
    golden: "金",
    orange: "オレンジ",
    purple: "紫",
    pink: "ピンク",
    brown: "茶",
    grey: "グレー",
    gray: "グレー",
    silver: "銀",
    blonde: "金髪",
    light: "明るい",
    dark: "暗い",
    multicolored: "多色",
    two: "二色",
    tone: "トーン",
    gradient: "グラデーション",
    smile: "笑顔",
    blush: "赤面",
    happy: "幸せ",
    sad: "悲しい",
    angry: "怒り",
    crying: "泣き",
    tears: "涙",
    open: "開いた",
    closed: "閉じた",
    looking: "見る",
    viewer: "視聴者",
    back: "後ろ",
    up: "上",
    down: "下",
    side: "横",
    shirt: "シャツ",
    dress: "ドレス",
    skirt: "スカート",
    shorts: "ショートパンツ",
    pants: "パンツ",
    uniform: "制服",
    school: "学校",
    swimsuit: "水着",
    bikini: "ビキニ",
    underwear: "下着",
    gloves: "手袋",
    socks: "靴下",
    thighhighs: "ニーソックス",
    boots: "ブーツ",
    shoes: "靴",
    hat: "帽子",
    ribbon: "リボン",
    bow: "リボン",
    ornament: "飾り",
    glasses: "眼鏡",
    mask: "マスク",
    background: "背景",
    simple: "シンプル",
    indoors: "屋内",
    outdoors: "屋外",
    city: "都市",
    sky: "空",
    starry: "星空",
    night: "夜",
    day: "昼",
    sunset: "夕焼け",
    rain: "雨",
    snow: "雪",
    flower: "花",
    flowers: "花",
    weapon: "武器",
    sword: "剣",
    gun: "銃",
    food: "食べ物",
    quality: "品質",
    masterpiece: "傑作",
    best: "最高",
    aesthetic: "美的",
    detailed: "詳細",
    blurry: "ぼやけ",
    bad: "悪い",
    worst: "最悪",
  },
  "ko-KR": {
    girl: "소녀",
    girls: "소녀",
    boy: "소년",
    boys: "소년",
    other: "기타",
    others: "기타",
    multiple: "여러",
    solo: "단독",
    focus: "초점",
    male: "남성",
    female: "여성",
    person: "인물",
    people: "인물",
    character: "캐릭터",
    style: "스타일",
    pose: "포즈",
    action: "동작",
    standing: "서 있음",
    sitting: "앉음",
    lying: "누움",
    running: "달리기",
    walking: "걷기",
    jumping: "점프",
    hand: "손",
    hands: "손",
    arm: "팔",
    arms: "팔",
    leg: "다리",
    legs: "다리",
    foot: "발",
    feet: "발",
    face: "얼굴",
    eye: "눈",
    eyes: "눈",
    pupil: "동공",
    pupils: "동공",
    mouth: "입",
    lips: "입술",
    teeth: "치아",
    tongue: "혀",
    ear: "귀",
    ears: "귀",
    hair: "머리카락",
    bangs: "앞머리",
    ponytail: "포니테일",
    twintails: "트윈테일",
    braid: "땋은 머리",
    bun: "번 헤어",
    tail: "꼬리",
    wings: "날개",
    horns: "뿔",
    halo: "후광",
    skin: "피부",
    chest: "가슴",
    breasts: "가슴",
    stomach: "복부",
    waist: "허리",
    hips: "엉덩이",
    thighs: "허벅지",
    white: "흰색",
    black: "검은색",
    blue: "파란색",
    red: "빨간색",
    green: "초록색",
    yellow: "노란색",
    golden: "금색",
    orange: "주황색",
    purple: "보라색",
    pink: "분홍색",
    brown: "갈색",
    grey: "회색",
    gray: "회색",
    silver: "은색",
    blonde: "금발",
    light: "밝은",
    dark: "어두운",
    multicolored: "다색",
    two: "두 가지",
    tone: "톤",
    gradient: "그라데이션",
    smile: "미소",
    blush: "홍조",
    happy: "행복",
    sad: "슬픔",
    angry: "화남",
    crying: "울음",
    tears: "눈물",
    open: "열린",
    closed: "닫힌",
    looking: "바라봄",
    viewer: "시청자",
    back: "뒤",
    up: "위",
    down: "아래",
    side: "옆",
    shirt: "셔츠",
    dress: "드레스",
    skirt: "스커트",
    shorts: "반바지",
    pants: "바지",
    uniform: "제복",
    school: "학교",
    swimsuit: "수영복",
    bikini: "비키니",
    underwear: "속옷",
    gloves: "장갑",
    socks: "양말",
    thighhighs: "니삭스",
    boots: "부츠",
    shoes: "신발",
    hat: "모자",
    ribbon: "리본",
    bow: "리본",
    ornament: "장식",
    glasses: "안경",
    mask: "마스크",
    background: "배경",
    simple: "단순한",
    indoors: "실내",
    outdoors: "실외",
    city: "도시",
    sky: "하늘",
    starry: "별이 빛나는",
    night: "밤",
    day: "낮",
    sunset: "석양",
    rain: "비",
    snow: "눈",
    flower: "꽃",
    flowers: "꽃",
    weapon: "무기",
    sword: "검",
    gun: "총",
    food: "음식",
    quality: "품질",
    masterpiece: "걸작",
    best: "최고",
    aesthetic: "미적",
    detailed: "세밀한",
    blurry: "흐림",
    bad: "나쁜",
    worst: "최악",
  },
};

function normalizeLanguage(language: unknown): string {
  return language === "zh-TW" || language === "en-US" || language === "ja-JP" || language === "ko-KR" ? language : "zh-CN";
}

function readableTag(tag: string): string {
  return tag.trim().replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
}

function splitReadableTag(tag: string): string[] {
  const expanded = readableTag(tag)
    .replace(/(\d+\+?)(girls?|boys?|others?)/gi, "$1 $2")
    .replace(/([a-z])(\d+)/gi, "$1 $2")
    .toLowerCase();
  return expanded.split(/[\s/()]+/).filter(Boolean);
}

function localizedReadableTag(tag: string, code: string): string {
  const readable = readableTag(tag);
  const normalized = readable.toLowerCase();
  const exact = COMMON_TAG_GLOSS[code]?.[normalized];
  if (exact) return exact;
  if (code === "en-US") return readable;
  const tokenGloss = TAG_TOKEN_GLOSS[code];
  if (!tokenGloss) return readable;
  const words = splitReadableTag(tag);
  if (!words.length) return readable;
  const localized = words.map((word) => tokenGloss[word] ?? word);
  return localized.join(code === "ja-JP" ? "・" : " ");
}

function toTraditional(input: string): string {
  const map: Record<string, string> = {
    简: "簡", 体: "體", 发: "髮", 头: "頭", 马: "馬", 龙: "龍", 国: "國", 风: "風", 画: "畫", 图: "圖", 场: "場",
    质: "質", 词: "詞", 饰: "飾", 装: "裝", 连: "連", 袜: "襪", 肤: "膚", 动: "動", 势: "勢", 构: "構",
    视: "視", 觉: "覺", 对: "對", 龄: "齡", 负: "負", 单: "單", 个: "個", 蓝: "藍", 绿: "綠", 红: "紅",
    观: "觀", 众: "眾", 师: "師", 标: "標", 签: "籤", 库: "庫", 云: "雲", 气: "氣", 间: "間", 内: "內",
    园: "園", 学: "學",
  };
  return Array.from(input).map((char) => map[char] ?? char).join("");
}

export function localizedCategoryLabel(category: number, language?: unknown): string {
  const code = normalizeLanguage(language);
  return CAT_LABEL_LOCALE[code]?.[category] ?? CAT_LABEL[category] ?? (code === "zh-TW" ? "標籤" : code === "en-US" ? "Tag" : "Tag");
}

export function localizedTagLabel(tag: string, sourceLabel?: string, language?: unknown): string {
  const code = normalizeLanguage(language);
  const normalized = readableTag(tag).toLowerCase();
  if (code === "zh-CN") return sourceLabel?.trim() || TAG_ZH[normalized] || COMMON_TAG_GLOSS["zh-CN"][normalized] || readableTag(tag);
  if (code === "zh-TW") return toTraditional(sourceLabel?.trim() || TAG_ZH[normalized] || COMMON_TAG_GLOSS["zh-CN"][normalized] || readableTag(tag));
  return localizedReadableTag(tag, code);
}

export const TAG_ZH: Record<string, string> = {
  "1girl": "一个女孩 / 单女性角色",
  "1boy": "一个男孩 / 单男性角色",
  solo: "单人画面",
  "long hair": "长发",
  "short hair": "短发",
  "blonde hair": "金发",
  "black hair": "黑发",
  "white hair": "白发",
  "blue hair": "蓝发",
  "red hair": "红发",
  "pink hair": "粉发",
  "green hair": "绿发",
  "blue eyes": "蓝眼睛",
  "green eyes": "绿眼睛",
  "red eyes": "红眼睛",
  "yellow eyes": "黄眼睛 / 金色眼睛",
  gloves: "手套",
  "black gloves": "黑色手套",
  "white gloves": "白色手套",
  dress: "连衣裙",
  "white dress": "白色连衣裙",
  "school uniform": "校服",
  skirt: "裙子",
  smile: "微笑",
  "looking at viewer": "看向观众 / 正视镜头",
  "open mouth": "张嘴",
  "hair ornament": "发饰",
  earrings: "耳环",
  "male focus": "男性为主体",
  "grey eyes": "灰色眼睛",
  "simple background": "简单背景",
  outdoors: "户外",
  night: "夜晚",
  city: "城市",
  masterpiece: "杰作 / 高质量修饰词",
  "best quality": "最佳质量修饰词",
  "very aesthetic": "高审美质量修饰词",
  "artist name": "画师名占位标签",
};

export const TAB_ITEMS = [
  { value: "generate", label: "文生图", icon: "sparkles", title: "文生图", desc: "提示词、参考图、批量生成" },
  { value: "i2i", label: "图生图", icon: "image", title: "图生图", desc: "以底图为基础生成整张变体" },
  { value: "inpaint", label: "局部重绘", icon: "brush", title: "局部重绘", desc: "涂抹蒙版后重绘指定区域" },
  { value: "enhance", label: "增强", icon: "upgrade", title: "图像增强", desc: "改善细节，可同时放大至 2×" },
  { value: "postprocess", label: "后期", icon: "wand", title: "图像后期", desc: "超分、移除背景、线稿、上色、表情" },
  { value: "metadata", label: "原数据", icon: "fileSearch", title: "恢复图片原数据", desc: "查看并套用 NAI / SD / ComfyUI 图片参数" },
  { value: "tools", label: "工具", icon: "toolbox", title: "工具板块", desc: "漫画生成器、批量工作流" },
  { value: "referencePresets", label: "参考预设", icon: "images", title: "参考图预设", desc: "管理氛围迁移与精准参考图片预设" },
  { value: "onlineGallery", label: "在线画廊", icon: "globe", title: "在线画廊", desc: "浏览公开作品并提取提示词与参数" },
] as const;

export type PromptChip = {
  tag: string;
  zh: string;
  aliases: string[];
};

export const PROMPT_CHIP_POOL: PromptChip[] = [
  // ── 质量 / 修饰 ───────────────────────────────────────────────
  { tag: "masterpiece", zh: "杰作/高质量", aliases: ["高质量", "杰作", "质量", "精致"] },
  { tag: "best quality", zh: "最佳质量", aliases: ["高质量", "清晰", "精美"] },
  { tag: "very aesthetic", zh: "高审美", aliases: ["美", "高级", "审美"] },
  { tag: "highly detailed", zh: "高细节", aliases: ["细节", "精细", "高细节", "细致"] },
  { tag: "ultra-detailed", zh: "超精细", aliases: ["超细节", "极致细节"] },
  { tag: "official art", zh: "官方画风", aliases: ["官方", "官图"] },
  { tag: "absurdres", zh: "超高分辨率", aliases: ["高清", "高分辨率", "超清"] },

  // ── 主体 / 人数 ───────────────────────────────────────────────
  { tag: "1girl", zh: "单个女孩", aliases: ["女孩", "少女", "女角色", "女性", "妹子", "一个女孩"] },
  { tag: "1boy", zh: "单个男孩", aliases: ["男孩", "少年", "男角色", "男性", "一个男孩"] },
  { tag: "2girls", zh: "两个女孩", aliases: ["两个女孩", "双女"] },
  { tag: "multiple girls", zh: "多个女孩", aliases: ["多个女孩", "群女", "一群女生"] },
  { tag: "solo", zh: "单人构图", aliases: ["单人", "一个人", "独自"] },
  { tag: "couple", zh: "情侣", aliases: ["情侣", "一对", "两人"] },
  { tag: "child", zh: "小孩", aliases: ["小孩", "儿童", "孩子"] },
  { tag: "mature female", zh: "成熟女性", aliases: ["成熟", "御姐", "熟女"] },

  // ── 发型 / 发色 ───────────────────────────────────────────────
  { tag: "long hair", zh: "长发", aliases: ["长发", "长头发"] },
  { tag: "short hair", zh: "短发", aliases: ["短发", "短头发"] },
  { tag: "twintails", zh: "双马尾", aliases: ["双马尾", "双尾"] },
  { tag: "ponytail", zh: "马尾", aliases: ["马尾", "马尾辫", "单马尾"] },
  { tag: "braid", zh: "辫子", aliases: ["辫子", "麻花辫", "编发"] },
  { tag: "bob cut", zh: "波波头", aliases: ["波波头", "短鲍勃"] },
  { tag: "messy hair", zh: "凌乱头发", aliases: ["凌乱", "乱发", "蓬松"] },
  { tag: "floating hair", zh: "飘发", aliases: ["头发飘动", "风吹头发", "飘逸"] },
  { tag: "blonde hair", zh: "金发", aliases: ["金发", "金色头发", "黄发"] },
  { tag: "black hair", zh: "黑发", aliases: ["黑发", "黑色头发"] },
  { tag: "white hair", zh: "白发", aliases: ["白头发", "白发"] },
  { tag: "silver hair", zh: "银发", aliases: ["银发", "银色头发"] },
  { tag: "blue hair", zh: "蓝发", aliases: ["蓝发", "蓝色头发"] },
  { tag: "red hair", zh: "红发", aliases: ["红发", "红色头发"] },
  { tag: "pink hair", zh: "粉发", aliases: ["粉发", "粉色头发", "粉红头发"] },
  { tag: "purple hair", zh: "紫发", aliases: ["紫发", "紫色头发"] },
  { tag: "green hair", zh: "绿发", aliases: ["绿发", "绿色头发"] },
  { tag: "brown hair", zh: "棕发", aliases: ["棕发", "棕色头发", "褐发"] },
  { tag: "gradient hair", zh: "渐变发色", aliases: ["渐变发", "挑染", "渐变头发"] },

  // ── 眼睛 ─────────────────────────────────────────────────────
  { tag: "detailed eyes", zh: "精细眼睛", aliases: ["眼睛", "眼神", "精细眼睛"] },
  { tag: "blue eyes", zh: "蓝眼睛", aliases: ["蓝眼", "蓝色眼睛"] },
  { tag: "red eyes", zh: "红眼睛", aliases: ["红眼", "红色眼睛"] },
  { tag: "green eyes", zh: "绿眼睛", aliases: ["绿眼", "绿色眼睛"] },
  { tag: "purple eyes", zh: "紫眼睛", aliases: ["紫眼", "紫瞳"] },
  { tag: "yellow eyes", zh: "金色眼睛", aliases: ["黄眼", "金瞳", "金色眼睛"] },
  { tag: "heterochromia", zh: "异色瞳", aliases: ["异色瞳", "异瞳", "鸳鸯眼"] },

  // ── 表情 ─────────────────────────────────────────────────────
  { tag: "smile", zh: "微笑", aliases: ["笑", "笑容", "开心", "微笑"] },
  { tag: "open mouth", zh: "张嘴", aliases: ["开口", "说话", "张嘴"] },
  { tag: "blush", zh: "脸红", aliases: ["脸红", "害羞", "红脸"] },
  { tag: "crying", zh: "哭泣", aliases: ["哭", "哭泣", "流泪"] },
  { tag: "angry", zh: "生气", aliases: ["生气", "愤怒", "发怒"] },
  { tag: "expressionless", zh: "面无表情", aliases: ["面无表情", "无表情", "冷漠"] },
  { tag: "seductive smile", zh: "魅惑微笑", aliases: ["魅惑", "妩媚", "诱惑"] },
  { tag: "closed eyes", zh: "闭眼", aliases: ["闭眼", "闭着眼"] },

  // ── 服装 ─────────────────────────────────────────────────────
  { tag: "dress", zh: "连衣裙", aliases: ["连衣裙", "裙子"] },
  { tag: "white dress", zh: "白色连衣裙", aliases: ["白裙", "白色连衣裙"] },
  { tag: "black dress", zh: "黑裙", aliases: ["黑色裙子", "黑裙", "礼服"] },
  { tag: "school uniform", zh: "校服", aliases: ["校服", "制服", "学生服"] },
  { tag: "sailor uniform", zh: "水手服", aliases: ["水手服", "JK"] },
  { tag: "kimono", zh: "和服", aliases: ["和服", "浴衣", "日式服装"] },
  { tag: "hanfu", zh: "汉服", aliases: ["汉服", "古装", "国风服装"] },
  { tag: "maid", zh: "女仆装", aliases: ["女仆", "女仆装"] },
  { tag: "bikini", zh: "比基尼", aliases: ["比基尼", "泳装", "泳衣"] },
  { tag: "swimsuit", zh: "泳装", aliases: ["泳装", "泳衣"] },
  { tag: "suit", zh: "西装", aliases: ["西装", "正装"] },
  { tag: "hoodie", zh: "卫衣", aliases: ["卫衣", "连帽衫"] },
  { tag: "armor", zh: "盔甲", aliases: ["盔甲", "铠甲", "护甲"] },
  { tag: "ornate costume", zh: "华丽服装", aliases: ["华丽", "服装", "礼服"] },
  { tag: "gothic lolita", zh: "哥特萝莉", aliases: ["哥特", "洛丽塔", "lolita"] },

  // ── 配饰 ─────────────────────────────────────────────────────
  { tag: "hair ornament", zh: "发饰", aliases: ["头饰", "发夹", "发饰"] },
  { tag: "gloves", zh: "手套", aliases: ["手套", "戴手套"] },
  { tag: "cape", zh: "披风", aliases: ["披风", "斗篷"] },
  { tag: "glasses", zh: "眼镜", aliases: ["眼镜", "戴眼镜"] },
  { tag: "hat", zh: "帽子", aliases: ["帽子", "礼帽"] },
  { tag: "ribbon", zh: "丝带", aliases: ["丝带", "蝴蝶结", "缎带"] },
  { tag: "earrings", zh: "耳环", aliases: ["耳环", "耳饰"] },
  { tag: "necklace", zh: "项链", aliases: ["项链", "颈饰"] },
  { tag: "cat ears", zh: "猫耳", aliases: ["猫耳", "兽耳", "猫娘"] },
  { tag: "wings", zh: "翅膀", aliases: ["翅膀", "羽翼", "天使翼"] },
  { tag: "halo", zh: "光环", aliases: ["光环", "光圈", "天使光环"] },
  { tag: "horns", zh: "角", aliases: ["角", "犄角", "恶魔角"] },

  // ── 构图 / 视角 ───────────────────────────────────────────────
  { tag: "looking at viewer", zh: "看向观众", aliases: ["看镜头", "正视", "凝视"] },
  { tag: "upper body", zh: "上半身", aliases: ["半身", "胸像", "上身"] },
  { tag: "portrait", zh: "肖像", aliases: ["头像", "肖像", "特写"] },
  { tag: "full body", zh: "全身", aliases: ["全身", "站姿", "整体"] },
  { tag: "cowboy shot", zh: "七分身", aliases: ["七分身", "膝上"] },
  { tag: "close-up", zh: "特写", aliases: ["特写", "近景", "脸部特写"] },
  { tag: "from below", zh: "低角度", aliases: ["仰视", "低机位", "低角度"] },
  { tag: "from above", zh: "高角度", aliases: ["俯视", "高机位", "高角度"] },
  { tag: "from side", zh: "侧面", aliases: ["侧面", "侧视"] },
  { tag: "dutch angle", zh: "倾斜构图", aliases: ["倾斜", "斜角"] },
  { tag: "wide shot", zh: "远景", aliases: ["远景", "全景"] },

  // ── 姿势 / 动作 ───────────────────────────────────────────────
  { tag: "dynamic pose", zh: "动态姿势", aliases: ["动作", "姿势", "动感"] },
  { tag: "sitting", zh: "坐姿", aliases: ["坐", "坐着", "坐姿"] },
  { tag: "lying", zh: "躺着", aliases: ["躺", "躺着", "平躺"] },
  { tag: "standing", zh: "站立", aliases: ["站", "站着", "站立"] },
  { tag: "running", zh: "奔跑", aliases: ["跑", "奔跑", "跑步"] },
  { tag: "jumping", zh: "跳跃", aliases: ["跳", "跳跃"] },
  { tag: "arms up", zh: "举起手臂", aliases: ["举手", "抬手", "举起手"] },
  { tag: "hand on hip", zh: "叉腰", aliases: ["叉腰", "手放腰上"] },

  // ── 场景 / 背景 ───────────────────────────────────────────────
  { tag: "simple background", zh: "简单背景", aliases: ["纯色", "简洁", "背景简单"] },
  { tag: "transparent background", zh: "透明背景", aliases: ["透明", "抠图", "无背景"] },
  { tag: "white background", zh: "白色背景", aliases: ["白底", "白色背景"] },
  { tag: "outdoors", zh: "户外", aliases: ["户外", "室外", "野外"] },
  { tag: "indoors", zh: "室内", aliases: ["室内", "房间"] },
  { tag: "cityscape", zh: "城市景观", aliases: ["城市", "都市", "街景"] },
  { tag: "city lights", zh: "城市灯光", aliases: ["城市灯光", "霓虹", "夜景灯光"] },
  { tag: "forest", zh: "森林", aliases: ["森林", "树林"] },
  { tag: "beach", zh: "海滩", aliases: ["海滩", "沙滩", "海边"] },
  { tag: "ocean", zh: "海洋", aliases: ["海", "海洋", "大海"] },
  { tag: "mountains", zh: "群山", aliases: ["山", "群山", "山脉"] },
  { tag: "flower field", zh: "花田", aliases: ["花", "花海", "花田", "草地"] },
  { tag: "starry sky", zh: "星空", aliases: ["星空", "繁星", "满天星"] },
  { tag: "night sky", zh: "夜空", aliases: ["夜空", "夜晚", "夜景"] },
  { tag: "classroom", zh: "教室", aliases: ["教室", "学校"] },
  { tag: "bedroom", zh: "卧室", aliases: ["卧室", "房间", "床"] },
  { tag: "library", zh: "图书馆", aliases: ["书房", "图书馆", "书"] },
  { tag: "throne", zh: "王座", aliases: ["王座", "皇宫", "宝座"] },
  { tag: "cyberpunk city", zh: "赛博朋克城市", aliases: ["赛博朋克", "未来城市", "科幻城市"] },
  { tag: "fantasy", zh: "奇幻", aliases: ["奇幻", "魔幻", "幻想"] },
  { tag: "ruins", zh: "废墟", aliases: ["废墟", "遗迹"] },

  // ── 光照 / 氛围 ───────────────────────────────────────────────
  { tag: "cinematic lighting", zh: "电影感光照", aliases: ["电影", "光影", "氛围光"] },
  { tag: "dramatic lighting", zh: "戏剧光", aliases: ["强光", "强对比", "舞台光"] },
  { tag: "soft lighting", zh: "柔光", aliases: ["柔光", "柔和光线"] },
  { tag: "studio lighting", zh: "棚拍灯光", aliases: ["棚拍", "摄影棚", "打光"] },
  { tag: "backlighting", zh: "逆光", aliases: ["背光", "轮廓光", "逆光"] },
  { tag: "rim light", zh: "边缘光", aliases: ["边缘光", "轮廓光"] },
  { tag: "golden hour", zh: "黄金时刻", aliases: ["夕阳", "黄昏", "暖光", "黄金时刻"] },
  { tag: "sunlight", zh: "阳光", aliases: ["阳光", "日光"] },
  { tag: "moonlight", zh: "月光", aliases: ["月光", "月色"] },
  { tag: "neon lights", zh: "霓虹灯", aliases: ["霓虹", "霓虹灯"] },
  { tag: "god rays", zh: "丁达尔光", aliases: ["丁达尔", "耶稣光", "光束"] },
  { tag: "bioluminescence", zh: "生物荧光", aliases: ["荧光", "发光", "夜光"] },

  // ── 天气 / 特效 ───────────────────────────────────────────────
  { tag: "rain", zh: "雨景", aliases: ["雨", "下雨", "雨天"] },
  { tag: "snow", zh: "雪景", aliases: ["雪", "下雪", "雪天"] },
  { tag: "fog", zh: "雾", aliases: ["雾", "薄雾", "雾气"] },
  { tag: "wind", zh: "风", aliases: ["风", "风吹", "微风"] },
  { tag: "water droplets", zh: "水滴", aliases: ["水珠", "雨滴", "水滴"] },
  { tag: "falling petals", zh: "落花瓣", aliases: ["花瓣", "落樱", "飘落花瓣"] },
  { tag: "sparkle", zh: "闪光粒子", aliases: ["闪光", "星光", "粒子"] },
  { tag: "fire", zh: "火焰", aliases: ["火", "火焰", "烈焰"] },
  { tag: "lightning", zh: "闪电", aliases: ["闪电", "雷电"] },
  { tag: "motion blur", zh: "运动模糊", aliases: ["速度", "动感模糊", "运动模糊"] },
  { tag: "depth of field", zh: "景深", aliases: ["虚化", "背景虚化", "景深"] },
  { tag: "bokeh", zh: "焦外光斑", aliases: ["光斑", "散景", "焦外"] },

  // ── 画风 / 媒材 ───────────────────────────────────────────────
  { tag: "watercolor", zh: "水彩风格", aliases: ["水彩", "透明感"] },
  { tag: "oil painting", zh: "油画", aliases: ["油画", "厚涂", "绘画"] },
  { tag: "ink wash", zh: "水墨", aliases: ["水墨", "国风", "墨色"] },
  { tag: "comic style", zh: "漫画风", aliases: ["漫画", "分镜", "美漫"] },
  { tag: "sketch", zh: "素描", aliases: ["素描", "线稿", "草图"] },
  { tag: "flat color", zh: "平涂", aliases: ["平涂", "扁平色"] },
  { tag: "cel shading", zh: "赛璐璐", aliases: ["赛璐璐", "动画上色"] },
  { tag: "soft shading", zh: "柔和阴影", aliases: ["柔和", "软阴影", "温柔"] },
  { tag: "pixel art", zh: "像素风", aliases: ["像素", "像素风", "8位"] },
  { tag: "chibi", zh: "Q版", aliases: ["Q版", "二头身", "迷你"] },
  { tag: "realistic", zh: "写实", aliases: ["写实", "真实感", "拟真"] },
  { tag: "3d", zh: "三维渲染", aliases: ["3D", "三维", "立体"] },

  // ── 色彩 ─────────────────────────────────────────────────────
  { tag: "high contrast", zh: "高对比", aliases: ["对比", "强烈对比", "高对比"] },
  { tag: "pastel colors", zh: "粉彩色", aliases: ["粉色", "柔和颜色", "浅色"] },
  { tag: "vibrant colors", zh: "鲜艳色彩", aliases: ["鲜艳", "饱和", "艳丽"] },
  { tag: "monochrome", zh: "单色", aliases: ["单色", "黑白", "灰度"] },
  { tag: "muted colors", zh: "低饱和", aliases: ["低饱和", "灰调", "莫兰迪"] },
  { tag: "colorful", zh: "多彩", aliases: ["多彩", "彩色", "五彩"] },

  // ── 发型补充 ──────────────────────────────────────────────────
  { tag: "very long hair", zh: "超长发", aliases: ["超长发", "及腰长发"] },
  { tag: "wavy hair", zh: "波浪卷发", aliases: ["卷发", "波浪发", "大波浪"] },
  { tag: "curly hair", zh: "卷发", aliases: ["卷发", "蓬卷"] },
  { tag: "hime cut", zh: "公主切", aliases: ["公主切", "姬发式"] },
  { tag: "side ponytail", zh: "侧马尾", aliases: ["侧马尾"] },
  { tag: "drill hair", zh: "钻头卷", aliases: ["钻头", "麻花卷", "螺旋卷"] },
  { tag: "ahoge", zh: "呆毛", aliases: ["呆毛", "翘毛"] },
  { tag: "bangs", zh: "刘海", aliases: ["刘海", "齐刘海"] },
  { tag: "two-tone hair", zh: "双色发", aliases: ["双色发", "撞色发"] },

  // ── 五官 / 身体 ───────────────────────────────────────────────
  { tag: "freckles", zh: "雀斑", aliases: ["雀斑", "斑点"] },
  { tag: "fang", zh: "虎牙", aliases: ["虎牙", "尖牙"] },
  { tag: "mole under eye", zh: "泪痣", aliases: ["泪痣", "眼下痣"] },
  { tag: "pointy ears", zh: "尖耳朵", aliases: ["尖耳", "精灵耳"] },
  { tag: "large breasts", zh: "大胸", aliases: ["大胸", "丰满"] },
  { tag: "small breasts", zh: "小胸", aliases: ["小胸", "平胸"] },
  { tag: "thighs", zh: "大腿", aliases: ["大腿", "腿"] },
  { tag: "collarbone", zh: "锁骨", aliases: ["锁骨"] },
  { tag: "muscular", zh: "肌肉", aliases: ["肌肉", "健壮", "强壮"] },
  { tag: "tail", zh: "尾巴", aliases: ["尾巴", "兽尾"] },

  // ── 服饰补充 ──────────────────────────────────────────────────
  { tag: "thighhighs", zh: "过膝袜", aliases: ["过膝袜", "大腿袜", "黑丝"] },
  { tag: "pantyhose", zh: "连裤袜", aliases: ["连裤袜", "丝袜"] },
  { tag: "shirt", zh: "衬衫", aliases: ["衬衫", "上衣"] },
  { tag: "t-shirt", zh: "T恤", aliases: ["T恤", "短袖"] },
  { tag: "jacket", zh: "夹克", aliases: ["夹克", "外套"] },
  { tag: "coat", zh: "大衣", aliases: ["大衣", "风衣"] },
  { tag: "sweater", zh: "毛衣", aliases: ["毛衣", "针织衫"] },
  { tag: "shorts", zh: "短裤", aliases: ["短裤"] },
  { tag: "pants", zh: "长裤", aliases: ["长裤", "裤子"] },
  { tag: "jeans", zh: "牛仔裤", aliases: ["牛仔裤"] },
  { tag: "miniskirt", zh: "迷你裙", aliases: ["迷你裙", "短裙"] },
  { tag: "pleated skirt", zh: "百褶裙", aliases: ["百褶裙", "JK裙"] },
  { tag: "necktie", zh: "领带", aliases: ["领带"] },
  { tag: "scarf", zh: "围巾", aliases: ["围巾"] },
  { tag: "boots", zh: "靴子", aliases: ["靴子", "长靴"] },
  { tag: "high heels", zh: "高跟鞋", aliases: ["高跟鞋", "高跟"] },
  { tag: "crop top", zh: "短上衣", aliases: ["短上衣", "露脐装"] },
  { tag: "off shoulder", zh: "露肩", aliases: ["露肩", "一字肩"] },
  { tag: "garter belt", zh: "吊袜带", aliases: ["吊袜带", "吊带"] },
  { tag: "witch hat", zh: "女巫帽", aliases: ["女巫帽", "巫师帽", "尖帽"] },
  { tag: "crown", zh: "皇冠", aliases: ["皇冠", "王冠"] },
  { tag: "veil", zh: "面纱", aliases: ["面纱", "头纱"] },
  { tag: "mask", zh: "面具", aliases: ["面具", "口罩"] },

  // ── 配饰补充 ──────────────────────────────────────────────────
  { tag: "fox ears", zh: "狐耳", aliases: ["狐耳", "狐狸耳朵"] },
  { tag: "animal ears", zh: "兽耳", aliases: ["兽耳", "动物耳朵"] },
  { tag: "demon horns", zh: "恶魔角", aliases: ["恶魔角"] },
  { tag: "angel wings", zh: "天使翅膀", aliases: ["天使翼", "白翼"] },
  { tag: "tattoo", zh: "纹身", aliases: ["纹身", "刺青"] },
  { tag: "choker", zh: "项圈", aliases: ["项圈", "颈环"] },
  { tag: "headphones", zh: "耳机", aliases: ["耳机", "头戴耳机"] },
  { tag: "bag", zh: "包", aliases: ["包", "背包", "书包"] },
  { tag: "umbrella", zh: "雨伞", aliases: ["伞", "雨伞", "油纸伞"] },

  // ── 道具 / 物件 ───────────────────────────────────────────────
  { tag: "sword", zh: "剑", aliases: ["剑", "刀剑", "武器"] },
  { tag: "katana", zh: "武士刀", aliases: ["武士刀", "日本刀"] },
  { tag: "gun", zh: "枪", aliases: ["枪", "手枪"] },
  { tag: "staff", zh: "法杖", aliases: ["法杖", "魔杖"] },
  { tag: "book", zh: "书", aliases: ["书", "书本"] },
  { tag: "flower", zh: "花朵", aliases: ["花", "花朵"] },
  { tag: "cherry blossoms", zh: "樱花", aliases: ["樱花", "樱"] },
  { tag: "rose", zh: "玫瑰", aliases: ["玫瑰", "蔷薇"] },
  { tag: "sword and shield", zh: "剑与盾", aliases: ["盾牌", "剑盾"] },
  { tag: "cup", zh: "杯子", aliases: ["杯子", "茶杯", "咖啡杯"] },
  { tag: "food", zh: "食物", aliases: ["食物", "美食"] },
  { tag: "phone", zh: "手机", aliases: ["手机", "电话"] },
  { tag: "guitar", zh: "吉他", aliases: ["吉他", "乐器"] },
  { tag: "balloon", zh: "气球", aliases: ["气球"] },
  { tag: "lantern", zh: "灯笼", aliases: ["灯笼", "纸灯"] },

  // ── 场景补充 ──────────────────────────────────────────────────
  { tag: "cafe", zh: "咖啡厅", aliases: ["咖啡厅", "咖啡馆"] },
  { tag: "street", zh: "街道", aliases: ["街道", "马路", "街头"] },
  { tag: "rooftop", zh: "屋顶", aliases: ["屋顶", "天台"] },
  { tag: "shrine", zh: "神社", aliases: ["神社", "鸟居"] },
  { tag: "temple", zh: "寺庙", aliases: ["寺庙", "庙宇"] },
  { tag: "castle", zh: "城堡", aliases: ["城堡", "宫殿"] },
  { tag: "garden", zh: "花园", aliases: ["花园", "庭院"] },
  { tag: "park", zh: "公园", aliases: ["公园"] },
  { tag: "snowfield", zh: "雪原", aliases: ["雪原", "雪地"] },
  { tag: "desert", zh: "沙漠", aliases: ["沙漠", "荒漠"] },
  { tag: "underwater", zh: "水下", aliases: ["水下", "海底"] },
  { tag: "space", zh: "太空", aliases: ["太空", "宇宙", "星际"] },
  { tag: "waterfall", zh: "瀑布", aliases: ["瀑布"] },
  { tag: "lake", zh: "湖", aliases: ["湖", "湖泊"] },
  { tag: "bridge", zh: "桥", aliases: ["桥", "桥梁"] },
  { tag: "train interior", zh: "车厢内", aliases: ["车厢", "电车内"] },
  { tag: "autumn leaves", zh: "秋叶", aliases: ["秋叶", "红叶", "枫叶"] },
  { tag: "snowing", zh: "下雪", aliases: ["下雪", "飘雪"] },

  // ── 氛围 / 主题 ───────────────────────────────────────────────
  { tag: "steampunk", zh: "蒸汽朋克", aliases: ["蒸汽朋克"] },
  { tag: "post-apocalyptic", zh: "末世", aliases: ["末世", "废土"] },
  { tag: "magical girl", zh: "魔法少女", aliases: ["魔法少女", "魔女"] },
  { tag: "mecha", zh: "机甲", aliases: ["机甲", "机器人"] },
  { tag: "gothic", zh: "哥特", aliases: ["哥特", "暗黑"] },
  { tag: "horror", zh: "恐怖", aliases: ["恐怖", "惊悚"] },
  { tag: "dreamy", zh: "梦幻", aliases: ["梦幻", "梦境", "唯美"] },
  { tag: "ethereal", zh: "空灵", aliases: ["空灵", "缥缈"] },
];

// English-tag -> Chinese lookup, used to give MCP/server tags a 中文 label.
const EN_TO_ZH = new Map<string, string>();
for (const chip of PROMPT_CHIP_POOL) {
  EN_TO_ZH.set(chip.tag.toLowerCase(), chip.zh);
  for (const a of chip.aliases) if (/[一-鿿]/.test(a) && !EN_TO_ZH.has(chip.tag.toLowerCase())) EN_TO_ZH.set(chip.tag.toLowerCase(), a);
}
for (const [k, v] of Object.entries(TAG_ZH)) {
  const key = k.toLowerCase();
  if (!EN_TO_ZH.has(key)) EN_TO_ZH.set(key, v);
}

/** Best-effort Chinese gloss for an English Danbooru tag ("" if unknown). */
export function zhForTag(tag: string): string {
  const norm = tag.toLowerCase().trim().replace(/_/g, " ");
  return EN_TO_ZH.get(norm) ?? "";
}

/**
 * Pick chips for the inspiration capsule. With a query, score every chip against
 * the query so compound Chinese input like "蓝眼白发夜景" surfaces all matching
 * concepts (blue eyes + white hair + night). Without a query, return a random set.
 */
export function pickPromptChips(count = 24, query = ""): PromptChip[] {
  const q = query.trim().toLowerCase().replace(/[_,，、/]+/g, " ").trim();
  if (!q) {
    return [...PROMPT_CHIP_POOL]
      .map((chip) => ({ chip, score: Math.random() }))
      .sort((a, b) => a.score - b.score)
      .slice(0, count)
      .map((item) => item.chip);
  }
  const terms = q.split(/\s+/).filter(Boolean);
  const scored = PROMPT_CHIP_POOL.map((chip) => {
    const zh = chip.zh.toLowerCase();
    const en = chip.tag.toLowerCase();
    const allAliases = chip.aliases.map((a) => a.toLowerCase());
    let score = 0;
    // Compound match: a chip's label/alias appears anywhere in the whole query.
    if (q.includes(zh)) score += 4;
    for (const a of allAliases) if (a && q.includes(a)) score += 3;
    if (en && q.includes(en)) score += 3;
    // Per-term match: each query word hits the chip's text.
    for (const t of terms) {
      if (!t) continue;
      if (zh.includes(t) || en.includes(t)) score += 2;
      else if (allAliases.some((a) => a.includes(t) || t.includes(a))) score += 1;
    }
    return { chip, score };
  })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  return scored.slice(0, count).map((x) => x.chip);
}

export function tagDescription(s: TagSuggestion, language?: unknown): string {
  return localizedTagLabel(s.tag, s.description, language) || `${localizedCategoryLabel(s.category, language)} category`;
}
