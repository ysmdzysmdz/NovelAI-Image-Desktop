# 用 Codex 控制 NovelAI Image Desktop

通过 **stdio MCP** 提供 12 个工具。MCP 进程使用官方 TypeScript SDK，连接已经运行的桌面应用；所有生图任务复用界面中的文生图队列。手机继续连接电脑上的 Codex，MCP 在电脑本机运行。

## 启动与连接

先安装依赖并构建、启动本项目的版本：

```powershell
npm install
npm run build
node_modules/.bin/electron .
```

也可以用 `npm run dev` 开发，或启动包含本次改造的打包版本。运行旧版本应用不会提供此接口。

在电脑上为 Codex 添加 MCP（将路径替换成自己的仓库路径）：

```powershell
codex mcp add novelai-desktop -- node "C:\Users\ysmdz\gpt-event\NovelAI-Image-Desktop\scripts\mcp-server.cjs"
codex mcp list
```

等效的 `~/.codex/config.toml` 配置：

```toml
[mcp_servers.novelai-desktop]
command = "node"
args = ['C:\Users\ysmdz\gpt-event\NovelAI-Image-Desktop\scripts\mcp-server.cjs']
startup_timeout_sec = 20
tool_timeout_sec = 60
```

在 Codex 中刷新 MCP 连接或开启新会话，然后先调用 `get_state`，检查 `ready: true`。工具列表可以在应用启动前被发现，实际调用需要应用已经运行。stdio 启动命令直接执行 Node，不使用会向 stdout 打印脚本标题的 `npm run mcp`。

Windows 默认连接文件位于 `%APPDATA%\novelai-image-desktop\mcp-connection.json`。使用自定义/测试用户目录时，为 MCP 进程设置 `NAI_DESKTOP_MCP_CONNECTION` 指向对应文件：

```toml
[mcp_servers.novelai-desktop.env]
NAI_DESKTOP_MCP_CONNECTION = 'C:\path\to\profile\mcp-connection.json'
```

桌面进程每次启动分配一个随机本机端口和认证令牌，并更新连接文件。MCP 每次调用重新读取文件，所以桌面正常重启后无需重新添加服务器。应用退出后接口关闭。设置桌面进程环境变量 `NAI_DESKTOP_MCP_DISABLED=1` 可以禁用接口。

## 工具

| 工具 | 用途 |
| --- | --- |
| `get_prompt_guide` | 离线返回随应用打包的指南 Markdown 原文。主题 `novelai_base` 对应 [NovelAI 基础知识](novelai-base.md)，`novelai_desktop_mcp_base` 对应 [桌面 MCP 使用指南](novelai-desktop-mcp-base.md)，`multi_character` 对应[多角色提示词](multi-character.md)，`model_full` 对应 [V5 Full](model-full.md)，`model_medium` 对应 [V5 Full Medium](model-medium.md) |
| `search_inspiration` | 搜索本地画师、通用或角色标签，支持高级搜索。可返回前 3 条、前 8 条或全部匹配记录，附匹配总数 |
| `get_state` | 当前参数、账户摘要、共享队列、最近 50 个 MCP 任务；不返回 API Token、代理设置或参考图字节 |
| `set_parameters` | 修改桌面参数；可同时设置 `batchCount`，不会触发生图 |
| `quote_generation` | 根据当前参考图、角色和可选参数覆盖，报价 1–20 张文生图；不会发送生图请求 |
| `enqueue_generation` | 立即返回任务 ID，后台报价成功后进入桌面队列；`requestId` 必填 |
| `get_job` | 查询报价、状态、成功/失败/取消数量及结果图片 ID。可用 `timeoutMs` 等待整批结束 |
| `cancel_job` | 报价中的任务直接取消；等待中的任务单独移除；运行中的任务停止整个共享队列 |
| `set_queue_paused` | 在图片之间暂停/恢复共享队列，不中断已经发出的图片请求 |
| `list_outputs` | 按时间倒序分页读取历史图片元数据，可按日期/分组筛选 |
| `get_output_preview` | 用历史图片 ID 返回 PNG 缩略图，默认最长边 768，最大 1536 像素 |
| `roll_random_artist_string` | 无参数，按“随机画师串”工具当前分组和筛选条件随机抽取，返回 `prompt`、`count`、`shortages`；不修改生成参数、不触发生图 |

调用 `enqueue_generation` 时会自动关闭主界面的“每次生图roll”开关，批量任务使用提交时的风格提示词。仅报价或单独调用随机画师串工具不会关闭此开关。

调用 `roll_random_artist_string` 前，先在桌面“工具 → 随机画师串”中勾选分组并设置条件。它与主界面风格预设旁的 Roll 按钮共用当前会话配置，包含多行随机权重关键词及各自的位置、分组数量和权重范围；这些配置不参与备份。各分组的“默认勾选”开关单独写入本地配置文件，启动和重置时恢复，且不参与备份；启动后无需打开工具页，MCP 即可使用这些默认分组。主界面 Roll 将结果填入风格提示词，MCP 仅返回结果。

参数修改采用与界面相同的模型、尺寸和范围约束。宽高必须为 64 的倍数、总面积不超过 3,145,728 像素；不会悄悄调整错误的尺寸。参数覆盖会更新可见工作台，同时提交任务保留自己的不可变快照。之后修改界面提示词不会改变已提交任务。

## 灵感胶囊搜索

可以查询本地画师、通用或角色标签，也可以按角色外观和服装查找记录。查询使用本地数据。需要读取角色的外观和服装时，传入 `ignoreLooksAndOutfit: false`。

普通搜索示例

```json
{ "source": "character", "query": "blue_hair long_hair" }
```

高级搜索示例

```json
{ "source": "character", "query": "(blue_hair | black_hair) + -glasses", "advancedSearch": true, "ignoreLooksAndOutfit": false, "limit": 8 }
```

`source` 和 `query` 必填。一次选择一个来源，多词标签保留下划线。匹配在同一条记录的可搜索字段中进行，使用不区分大小写的子串匹配，可以跨字段。空白查询会报错，`count` 只用于展示。

| 可选参数 | 默认值 | 行为 |
| --- | --- | --- |
| `advancedSearch` | `false` | 默认以空格分隔关键词，并要求命中全部关键词。开启后用 `()` 分组、`\|` 表示或、`+` 表示且、`-` 放在关键词或括号前表示排除。优先级从高到低为 `-`、`+`、`\|`，空格只分隔关键词。 |
| `ignoreLooksAndOutfit` | `true` | 开启时从响应中省略 `looks` 和 `outfit`。这两个字段始终参与搜索匹配。 |
| `limit` | `3` | `3`、`8` 分别返回最多 3 条和 8 条。`0` 返回全部匹配记录。 |

各来源的可用字段如下。

| 来源 | 返回字段 |
| --- | --- |
| artist | tag（标签）、aliases（别名）、count（计数）、notes（备注） |
| general | tag、aliases、zh（中文）、count、notes、category_l1（一级分类）、category_l2（二级分类） |
| character | tag、aliases、zh、count、notes、series（作品系列）、looks（外观）、outfit（服装） |

响应包含 `entries: [{ tag, fields }]` 和 `total`（全部匹配数）。无匹配时返回 `entries: []`、`total: 0`。`fields` 保留 CSV 原始字符串，空字符串表示未记录。使用 `limit: 0` 可以一次取回超出桌面分页大小的匹配记录。

搜索复用桌面的当前本地数据索引，编辑保存后即时生效，无需打开灵感胶囊面板。此工具不修改提示词，也不触发生图。更新构建后重启桌面应用并刷新 MCP 连接即可发现工具。

## 手机指令示例

> 用 novelai-desktop 读取当前状态，将风格提示词设置为“watercolor”。先报价 4 张，报价不超过 20 Anlas 再提交。保持角色和尺寸，使用随机种子。记录任务 ID，完成后把 4 张预览返回当前对话。

底层提交参数示例：

```json
{
  "requestId": "watercolor-20261010-001",
  "count": 4,
  "maxAnlas": 20,
  "parameters": { "positivePrompt": "forest, watercolor", "seedMode": "random" }
}
```

返回任务的状态从 `quoting` 进入 `queued` / `running`，最终为 `completed`、`failed`、`cancelled` 或 `partial`。查询不发起生图。读取 `outputIds` 后调用 `get_output_preview` 即可拿到图片内容。

`get_job` 的 `timeoutMs` 可填 0–25000 毫秒，省略或填 0 时立即查询。例如传入 `{"jobId":"任务ID","timeoutMs":25000}`，整批任务进入最终状态时立即返回，等满 25 秒仍在运行则返回当前进度。可以继续用同一个任务 ID 查询或等待。

## 去重、费用与生命周期

- 手机断线、MCP 重连或超时后，使用**相同 requestId 和相同参数**查询/重试提交，返回已有任务，不会多发一轮。同一个 ID 配不同参数会被拒绝。失败或取消的任务也保留这个 ID。
- 任务记录和去重信息保存在当前桌面窗口内存中。应用关闭、窗口重载或开发时 HMR 会重置记录。遇到这些情况，先检查历史输出，不能自动当作普通网络重试重新生图。每次桌面会话最多记录 500 个 MCP 任务。
- `maxAnlas` 限制整个提交批次的**报价**。报价有可能是本地估算，因此它不是实际扣款的硬上限；返回的 `quoteSource` 标明来源。报价失败、超上限或余额不足时，MCP 不会发送该批生图请求。
- 已发送的 NovelAI 请求可能已经扣款；取消和网络失败不能保证退款。MCP 不会对失败的付费请求自动重发。
- 运行中的任务与桌面按钮共用取消机制：取消会停止整个当前文生图运行并清空等待队列，返回 `cancelledSharedQueue: true`。等待中的 MCP 批次可以单独取消。
- 文生图默认沿用工作台已有参考图及分组，角色可通过 `charCaptions` 覆盖。使用 V5 Full 或 V5 Curated 时，可直接向 `quote_generation` 和 `enqueue_generation` 传入相同的顶层参数，例如 `"preciseReferences": [{"path": "D:/images/character.png", "type": "character", "strength": 1.5}]`。每项指定桌面电脑上的 PNG/JPEG 绝对路径、类型和强度（0–5）。省略列表时沿用工作台参考，空数组表示本次不用精准参考。

## 本机接口

应用接口只监听 `127.0.0.1`，要求每次启动生成的 Bearer 令牌，拒绝浏览器 Origin 请求，限制请求大小与工具参数。连接文件不包含 NovelAI 凭据；其中的控制令牌只用于本机应用授权，请勿分享或提交到 Git。接口按历史 ID 读取图片，不支持任意文件路径、脚本或 IPC 调用。

手机无需访问此端口，也无需公开到互联网。连接文件和本机接口不是 Streamable HTTP MCP 端点；对 Codex 使用上述 stdio 启动配置。

## 验证

```powershell
npm run typecheck
npm run test -- src/app/mcp-control.test.ts electron/mcp/control-server.test.ts src/app/generation-queue.test.ts src/app/paid-generation-recovery.test.ts
npm run test:mcp
node scripts/test-mcp-desktop.cjs
```

`test:mcp` 使用真实 SDK 客户端执行 MCP 握手、工具发现、调用与错误处理。最后一项需要先完成 `npm run build`，启动隐藏的 Electron 实例检查真实主进程/预加载/React 状态同步。所有验证均使用模拟生图和隔离测试数据，不消耗 NovelAI Anlas。


## V5 Full Medium

`set_parameters`、`quote_generation` 和 `enqueue_generation` 的 `parameters.model` 均支持 `nai-diffusion-5-full-medium`。

```json
{ "parameters": { "model": "nai-diffusion-5-full-medium", "cfgScale": 6 } }
```

Medium 固定 14 步、`k_euler_ancestral`、Heavy 负面预设（`ucPreset: 0`）和 `cfgRescale: 0`；在通用参数范围内传入其他值会自动归一化。`cfgScale` 范围为 0–10。自定义全局和角色负面提示词保留在本地，但不会发送到 Medium 模型；可在正面提示词使用负权重。MCP 只提交文生图，不接受 Medium Inpaint 模型。

升级后重启新构建的桌面应用，并刷新 MCP 连接以重新加载工具 schema；无需重新添加服务器。

## 角色与多角色提示词

编写或修改多角色提示词时，可以调用 `get_prompt_guide`（`topic` 为 `multi_character`）查看人数标签、动作配对、站位和完整示例。

`set_parameters`、`quote_generation`、`enqueue_generation` 均接受顶层 `charCaptions` 数组（与 `parameters` 平级）。复用桌面的角色编辑器和生图队列，每项作为独立角色传给底层生图请求。

- 省略 `charCaptions`：沿用工作台当前角色；传 `[]`：清空；传数组：整体替换，顺序保留。
- 每项 `prompt` 必填且不能为空；`negativePrompt` 默认空字符串。
- `useCoords` 默认 `false`，自动定位。设为 `true` 时必须提供 `x`、`y`，取值为 0–1，分别表示从左到右、从上到下的中心位置。未指定的坐标默认为 0.5。
- 数量上限复用项目模型能力定义：V4/V4.5 为 6，V5 为 22，旧模型不支持；超限会报错，不会静默截断。切换到不支持当前角色数量的模型时，需要同时提供合规数组或 `[]`。
- `get_state` 返回完整 `charCaptions` 和当前模型的 `maxCharacterPrompts`；`get_job` 返回该任务提交时的角色快照。
- `quote_generation` 只报价，不改变界面；`set_parameters` 和 `enqueue_generation` 会同步角色到界面。任务报价、队列和实际生成使用同一份角色快照，不受后续界面编辑影响。
- Medium 的角色负面词保留在本地，底层不会发送，与桌面行为一致。

例如提交左右两个角色（单角色只需保留一项）：

```json
{
  "requestId": "two-characters-001",
  "count": 1,
  "maxAnlas": 10,
  "parameters": {
    "model": "nai-diffusion-4-5-full",
    "positivePrompt": "2girls, standing together, garden",
    "seedMode": "random"
  },
  "charCaptions": [
    {
      "prompt": "1girl, red hair, white dress",
      "negativePrompt": "hat",
      "useCoords": true,
      "x": 0.25,
      "y": 0.5
    },
    {
      "prompt": "1girl, blue hair, black dress",
      "negativePrompt": "glasses",
      "useCoords": true,
      "x": 0.75,
      "y": 0.5
    }
  ]
}
```

先报价时，把相同的 `parameters`、`charCaptions`、`count` 传给 `quote_generation`；只修改角色时可调用 `set_parameters` 并传 `parameters: {}`。更新构建后，重启桌面应用并刷新 MCP 连接，客户端才能发现新增参数。
