# multi-character.md — 多角色提示词

> 官方文档:<https://docs.novelai.net/en/image/multiplecharacters>
> 适用:**一张图里 2 个及以上角色**.

---

## 1.结构:base prompt + 角色 prompt

一张图拆成两类提示词:

| 部分 | 作用 | MCP 字段 |
| --- | --- | --- |
| **base prompt** | 场景、风格、人数 | `parameters.positivePrompt` |
| **角色 prompt** | 单个角色的外观/服装/动作/镜头/构图 | `charCaptions[i].prompt` |

**核心规则(最容易错的)**:

> **人数标签(`1girl` / `2girls` / `3others` …)只写在 base prompt 里.

> 每个角色 prompt 开头要写 `girl` / `boy` / `other`,不要带数字.**

否则计数会重复,模型要么画出多余的人,要么把同一个角色画两遍.

```
base:      2girls, side_by_side, indoors, stage, stage_lights,
角色 1:    girl, long_hair, purple_hair, purple_eyes, white_blouse,full_body
角色 2:    girl, very_long_hair, black_hair, red_eyes, turtleneck,cowboy_shot
```
>实测base prompt中的动作并不会对全部角色生效,甚至会不会生效也很混乱=>直接在角色 prompt中写角色的外观/服装/动作,自然语言描述也是一样,并且用source# target# mutual#标注清楚(见4).

>实测在每个角色 prompt中写from below(镜头),full_body/side_view(构图)比在base prompt写要稳定=>直接在角色 prompt中写角色的镜头/构图.

>负面提示词也一样,凡是角色的外观/服装/动作/镜头/构图等,只写在角色 prompt中.

>多角色提示词组装时,依然要按照 组间换行,组内逗号 的规则

>角色的对话放在各自的角色 prompt中,用speech_bubble等标签让模型知道这是对话,Text:也要放在最后;如果并非是对话,在base prompt中写.

---

## 2. 排序与位置

**默认排序**:模型按 `charCaptions` 数组顺序放置角色——**从上到下、从左到右**.

- 加 `side_by_side` 时:数组第 1 个通常在**左**,第 2 个在**右**.
- 想调换左右 → 直接调换数组顺序,别在 prompt 里硬拧.

**精确坐标**(推荐用于双人以上或需要叠身位的构图):

```jsonc
"charCaptions": [
  { "prompt": "girl, ...", "useCoords": true, "x": 0.32, "y": 0.5 },
  { "prompt": "girl, ...", "useCoords": true, "x": 0.68, "y": 0.5 }
]
```

- `x`:0 = 最左,1 = 最右;`y`:0 = 最上,1 = 最下. 表示该角色区域的**中心点**.
- 官方说明模型会"closely follow"设定的位置.
- **V4 / V4.5 的坐标受 5×5 网格限制**,V5 更细.
- 坐标要**和数组顺序不冲突**,并**用自然语言再强化一次**(官方 Tip).

> 坐标也能用来定位物体,但需要更仔细的提示词.

---

## 3. 防串味(角色之间特征互相污染)

官方推荐做法是给每个角色单独设 **Undesired Content**,对应 MCP 的 `charCaptions[i].negativePrompt`.

**⚠️ V5-medium 下不支持自定义负面(全局和角色级)**,所以采用下面的做法 :

1. **特征写具体**:发色/瞳色/发型/服装都明确写,别用模糊词.
2. **在该角色的 prompt 里用负权重**(权重语法对任意 prompt 字段生效):
   ```
   girl, long_hair, purple_hair, -2::blonde_hair::, -2::blue_eyes::
   ```

---

## 4. 动作与互动

多角色互动时,用前缀标注主动/被动方:

| 前缀 | 用于 | 例 |
| --- | --- | --- |
| `source#` | 动作发起方 | A 的 prompt:`source#hug` |
| `target#` | 动作承受方 | B 的 prompt:`target#hug` |
| `mutual#` | 双方互相 | 两人的 prompt 都写 `mutual#hug` |

- 例:A 搂 B → A 写 `source#hug`,B 写 `target#hug`;互相搂 → 两边都写 `mutual#hug`.
- 只写在角色 prompt中,不要写到base prompt中.
- 官方明确说这个语法**不一定可靠**,要配合自然语言补一句(如 `She is hugging the other girl.`).
- 引用的官方示例里还用了 `target#pointing` / `source#pointing at another` 这类写法,交互动作都可以套.

---

## 5. 完整示例(双人)

```jsonc
{
  "parameters": {
    "model": "nai-diffusion-5-full-medium",
    "width": 1216,
    "height": 832,
    "steps": 14,
    "cfgScale": 6,
    "cfgRescale": 0,
    "sampler": "k_euler_ancestral",
    "noiseSchedule": "karras",
    "ucPreset": 0,
    "qualityPreset": "none",
    "seedMode": "random",
    "positivePrompt": "ultra complexity, high complexity, best quality, amazing quality, masterpiece, top aesthetic, highres, absurdres, highly detailed\n2girls, indoors, stage, stage_lights, falling_petals\n-2::<负面>::",
    "negativePrompt": "",
    "stylePrompt": "artist:xxx, year 2025, year 2026"
  },
  "charCaptions": [
    { "prompt": "girl, long_hair, purple_hair, purple_eyes, blunt_bangs, white_blouse, pleated_skirt\nsource#licking_armpit\nfull_body\n自然语言\n-2::<角色负面>::", "useCoords": true, "x": 0.32, "y": 0.5 },
    { "prompt": "girl, very_long_hair, black_hair, red_eyes, turtleneck, ripped_jeans\ntarget#licking_armpit\ncowbody_shot\n自然语言\n-2::<角色负面>::", "useCoords": true, "x": 0.68, "y": 0.5 }
  ],
  "count": 1,
  "maxAnlas": 120
}
```