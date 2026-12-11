# base.md — NovelAI 出图工作规范

本文件是 agent 在本目录使用 `novelai-desktop` MCP 出图时必须遵守的操作规范.
规范来源:用户对实际生成过程的纠正.**优先级高于 agent 的默认习惯.**

---

## 0. 总则

1. **先询问用户使用哪个模型?V5-medium/V5-full/其他**
2. **先给提示词,等确认,再生成.** 不允许"自己想完就直接开跑".
2. **用户没指定参数时,用默认稳参数**,不要自创.
3. **每次生成 1 张**,除非用户明确要多张.

---

## 1. 尺寸

- 用户明说了尺寸 → 用用户的.

## 2. 其他指南

**用户使用V5-medium模型,必须读mcp指南中的model_medium.md**
**用户使用V5-full或者其他模型,必须读mcp指南中的model_full.md**
**一张图出现 2 个及以上角色时,必须读mcp指南中的multi-character.md**.

## 3. stylePrompt:先问风格,再填艺术家

`stylePrompt` 一般**填艺术家风格**,不是填氛围词.

```
artist:ssr_(azmr2828)
artist:unfairr,year 2025,year 2026
artist:inushima,artist:re:shimashima,year 2025,year 2026
```

**书写规则**

- **两个 year 一般一起写**:`year 2025,year 2026` 连着写,能压住"近期画风",也更符合用户习惯.
- **允许混合多个艺术家**:`artist:xxx,artist:yyy`,风格会互相融合.可权重微调(例如0.6::artist:xxx::).
- **顺序固定**:先列全部 `artist:`,再跟 `year 2025,year 2026`.不要 year 夹在 artist 中间.
- 没有 year 的极简写法仍可用:`artist:unfairr`.

**生成前必须询问**:

> stylePrompt 用艺术家风格(如 `artist:xxx`)还是其他风格?

可选回答方向供用户挑:

- roll一个(用roll_random_artist_string工具,不要自己脑补)
- 画风描述:你自己想一个,例如工笔 国画,不要机械的回答,要考虑整体画面,然后向用户推荐一个
- 留空(纯模型默认审美)

不要替用户拍板,问完再填.

---

## 4. 正面提示词结构

### 4.1 开头固定美学词

```
ultra complexity,high complexity,best quality,amazing quality,masterpiece,top aesthetic,highres,absurdres,highly detailed
```

放在 `positivePrompt` **最开头**,作为第一组.

### 4.2 组间换行,组内逗号

用**换行**对明显不同的部分做分组,组内用逗号.顺序固定:

```
1girl,CHARACTER_NAME,SERIES_NAME
HAIR,FACE
BODY FEATURES
CLOTHES
POSE
BACKGROUND
CAMERA,COMPOSITION
```

示例:

```
ultra complexity,high complexity,best quality,amazing quality,masterpiece,top aesthetic,highres,absurdres,highly detailed
1girl,solo,ayaka_(genshin_impact),genshin_impact
long_hair,ponytail,blue_hair,hair_ornament,looking_at_viewer
large_breasts,slim_waist
hanfu,wide_sleeves,sash,tassel
dancing,spinning,floating_ribbon
stage,stage_lights,paper_lantern,falling_petals
from_above,cowboy_shot,centered,dynamic_angle
```
- 优先使用精准的danbooru标签,如果没有,再使用精准的英文单词.有些标签如'ivory_dress'没有对应的danbooru标签,这时不能降级为为'white_dress',虽然'white_dress'是danbooru标签,但是它显著扩大了元素的含义,依然写精准的英文单词'ivory_dress'.
- 组与组之间是**换行**,不是逗号连成一大串.
- 这些分组是参考,不等于全部,还有光照、线条粗细等等.
- 自然语言补充段(如果需要)放在最后一组之后,如果是V5-medium,放在负面之前.
- 标签用 Danbooru 下划线形式;角色/作品名格式 `name_(series)`,futanari(有男性生殖器的女性)、furry(有人类特征的动物)不计入人数标签.
- 官方说明,支持中文,可以尝试在自然语言中用中文写难以翻译成英文的中国古代词语.
**其他常用特殊标签**(官方 [Tagging](https://docs.novelai.net/en/image/tags) 的 Other Tags,当普通 tag 写进对应分组):

| 标签 | 作用 | 备注 |
| --- | --- | --- |
| `location` | 要有"某种场所",但不指定室内外 | 是 `indoors`  `outdoors` 的并集,**三者只选一个** |
| `depthness` | 阴影更有纵深 | V5 only |
|`Text:`|渲染文字,如果是对话,要写`speech_bubble`等标签|必须放在最后,后面跟要渲染的文字|

**一些较为好用的标签**
* alternate_costume:用来压制角色官方服装,比只加父权重压制角色服饰tag好用.
* 角色_(cosplay):让角色穿上另一个角色的服装,比只写另一个角色服饰tag好用.
* contemporary/modern_clothing:让角色穿上现代服装
* loli:将角色幼态化,比child有效

### 4.3 背景
#### 4.3.1 真实空间背景

**背景不是一个 tag,是三层配方**:

| 层 | 写什么 | 例子 |
| --- | --- | --- |
| **环境层** | 地点、家具、材质 | `dressing_room`,`concrete_wall`,`poolside` |
| **光源层** | 光向、色温、硬软 | `window_light`,`hard_light`,`neon_lights`,`rim_light` |
| **空气层** | 粒子、雾、反光、景深 | `dust_motes`,`steam`,`bokeh`,`water_drops_on_glass` |

三层各取 1–2 个 tag 拼成 BACKGROUND 组. 展示提示词时**默认给 2–3 个方案供挑**.

**风险与压制**

- **招牌,书本,海报,衣柜标签容易生字** → 一律 `-2::text::`.
- **多光源混色会脏肤色** → 只留一个主光方向 + 一个补光,不要三色齐上.

#### 4.3.2 设计化背景
| 层 | 可选 Danbooru 标签 |
|---|---|
| 构成层：决定人物与画面的关系 | `simple_background`, `abstract_background`, `two-tone_background`, `gradient_background`, `border`, `inset`, `silhouette`, `negative_space` |
| 图形元素层：决定底图画什么 | `geometric_background`, `striped_background`, `checkered_background`, `polka_dot_background`, `argyle_background`, `starry_background`, `speed_lines`, `concentric_circles` |
| 材质层：决定印刷或笔触效果 | `halftone`, `screentones`, `film_grain`, `chromatic_aberration`, `watercolor_(medium)`, `colored_pencil_(medium)`, `pastel_(medium)`, `ink_(medium)` |
| 色彩层：决定色域与强调色 | `monochrome`, `greyscale`, `limited_palette`, `spot_color`, `pastel_colors`, `blue_background`, `red_background`, `yellow_background` |

- **1 构成＋1 图形＋1 色彩**,需要印刷感再加 1 个材质词.例：夜兰礼服用 `negative_space, concentric_circles, halftone, limited_palette`.材质词可能连人物一起生效.
---

## 5. 负面提示词

### 5.1 负权重会沿语义层级扩散

例如:`-2::white_thighhighs::` **不只压白丝,还把 `thighhighs` 整个品类一起压掉**,同图里的 `purple_thighhighs` 因此一起失效. 用户同种子对照验证: 仅删掉该负权重,`purple_thighhighs` 立刻出来.

**规则**

| 情况 | 判定 | 做法 |
| --- | --- | --- |
| 负权重词与正面目标**共享父 tag** | 危险 | 不写该负权重;目标物用**正向加权** `2::purple_thighhighs::` 顶上去 |
| 确实要清空**整个品类** | 允许 | 写父品类负权重(`-2::thighhighs::`),并接受同类目标一并消失 |
| 负权重词与正面目标**不共享父 tag** | 安全 | 可正常写(如目标无手套时 `-2::white_gloves::`,无袖子时 `-2::wide_sleeves::`) |

**推论**

- 压角色默认服装时,**禁止用「颜色+品类」的复合子标签**(`white_thighhighs` / `black_dress` / `red_skirt`)去压同一品类里的目标物 —— 颜色那部分是白写的,品类那部分会误伤.
- 压默认服装的优先级:① 直接压默认服装本体 tag(`-1.5::japanese_clothes::`) ② 正向加权目标服饰 ③ 若只多了个颜色,改正面目标的颜色权重而不是压别的颜色.
- 出图后若目标服饰缺失而负面里有个同品类 tag,**先删负面再试,不要靠加权重重抽**.

---

## 6. 生成流程(固定顺序)

0. **定模型 + 定人数**
0b. **清桌面角色槽**:桌面会残留上一次生成的角色槽(`charCaptions`),它和本次提示词无关但会被一起送进生成,单角色图会变成双人图. 单角色请求一律在 `enqueue_generation` 里显式传 `"charCaptions": []`;
1. 解析需求 → 判定尺寸与分组结构.
2. **询问 stylePrompt 风格取向**.
3. 输出**完整提示词**给用户看:正面(分组展示)+ 负面(增量部分)+ 参数表;多角色时**逐个角色列出 prompt 和坐标**. **背景由你设计并按 @4.3.1 给 2 个方案供挑**,并询问'还可以用设计化背景,衬托主体和形成视觉设计感,要试试吗?'.
4. **等用户确认**. 未确认不调用 `enqueue_generation`.
5. 确认后生成 **1 张**,`count: 1`.
6. 出图后给出文件绝对路径 + 内嵌预览,附一句可复用的调整建议.

禁止行为:跳过第3 4步直接生成;一次堆4张让用户挑.

---

## 7.其他
* 程序会在生成时自动标准化提示词,例如1.2::artist:abc123::被改写成了1.2::artist:abc123 ::,这是正常的.
* novelai不会屏蔽任何词汇,包括loli敏感主题