# 2. novelai-desktop MCP 使用说明

> 本部分只在通过 novelai-desktop MCP 出图时适用。

---

## 指南体系(先读再动笔)

用 `get_prompt_guide(topic)` 按需读指南,不要凭记忆写流程:

| topic | 何时读 |
| --- | --- |
| `model_medium` | **用户使用 V5-medium 模型,必须读** |
| `model_full` | **用户使用 V5-full 或其他模型,必须读** |
| `multi_character` | **一张图出现 2 个及以上角色时,必须读**(多角色提示词/动作配对和站位示例,charCaptions 按它写) |

## 状态与参数

- `get_state`:读桌面当前参数、账户摘要(Anlas 余额)、共享队列与 MCP 任务;不包含凭据。
- `set_parameters`:只更新桌面工作台参数(不提交生成);宽高须为 64 的倍数,总面积 ≤ 3,145,728 像素;`batchCount` 为桌面批次。需要预改参数用它,或在提交参数中直接覆盖。

## 灵感与角色查询

- `search_inspiration`:搜索本地灵感胶囊数据库(画师/通用/角色三类)。查询**角色外观或服装**时设 `ignoreLooksAndOutfit=false`,才会返回 looks(外观)与 outfit(服装)字段。query 默认空格分词、所有关键词须命中同一条记录;高级搜索支持 `()` 分组、`|` 或、`+` 且、`-` 排除。
- `roll_random_artist_string`:按用户在桌面工具中预设的规则抽取随机画师串。**roll 风格时用它,不要自己脑补**;返回 prompt/count 与 shortages。

## 报价与提交

- `quote_generation`:对文生图批次报价;报价是**预估**,实际费用以扣费为准。
- `enqueue_generation`:提交 1–20 张任务,立即返回任务 ID,报价在后台进行。
  - `requestId` 必填,用于去重;提交结果未知时用**原 requestId 和原参数**重试;**整批重新生成必须用新 requestId**。付费生图请求仅发送一次。
  - `maxAnlas` 只限制提交前的报价,实际扣费可能不同。
  - `charCaptions`:**初次生成时必须显式传 `[]` 清空**。桌面会残留上一次生成的角色槽,它和本次提示词无关但会被一起送进生成——不清空时单角色图会变成双人图。多角色时先读 `multi_character` 指南,逐角色写 prompt,`useCoords` 站位取值 0–1。
  - `preciseReferences`(精准参考图):仅 V5 Full / V5 Curated 可用,逐张给桌面电脑上的 PNG/JPEG 绝对路径、类型与强度;省略沿用桌面设置,`[]` 表示本次不用。

## 提交校验与管线行为

- **danbooru 废弃 tag 会被提交管线拦截**,导致整任务失败;存疑 tag 先核名(如 danbooru-searcher 的 precise_lookup)再提交。
- 提交时提示词会被**自动标准化**,例如 `1.2::artist:abc123::` 被改写为 `1.2::artist:abc123 ::`,这是正常现象,不是错误。

## 等待与取图

- `get_job(jobId, timeoutMs)`:省略/为 0 立即返回当前状态;给 timeoutMs 则等待至整批进入最终状态(`completed` / `partial` / `failed` / `cancelled`)或超时。超时后任务继续跑,可用同一 jobId 再查。
- `get_output_preview(outputId)`:按历史记录 ID 读限制尺寸的 PNG 缩略图预览。
- `list_outputs`:按时间从新到旧列已保存结果的元数据,可按日期或分组筛选。

## 补图与取消

- `retry_job_image(jobId, position, requestId)`:**任一图片状态为 failed 即可提交补图**(原批次仍在跑也行)。补图单独报价、排到队尾、结果写回原位置。每次补图用**新 requestId**;超时重连沿用此次补图的 ID 和参数。**省略 parameters 会沿用该位置上次的 prompt**——要用它修正该位置的正面/负面/风格提示词,或用 charCaptions 替换该位置角色(传 `[]` 清空)。质检重画(非 failed 补图)走新 `enqueue_generation`。
- `cancel_job(jobId)`:报价中的任务直接结束;等待中的单独移除;**取消正在生图的任务会停止整个共享队列,并清空其中所有等待任务(包括从桌面提交的)**,慎用。
- `set_queue_paused(paused)`:暂停/恢复共享队列;暂停在单张图片结束后生效,已发出的生图请求会正常完成。

## 提交纪律(工具语义推论)

- requestId 全局去重:同 requestId 不重复扣费提交,改内容必换新 requestId。
- 只补 `failed` 槽位,不要为质检不过的图走 retry;质检重画 = 新 enqueue。
- 出图后向用户给出文件绝对路径与内嵌预览。
