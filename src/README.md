# src 目录说明

`src` 主要包含 Electron 窗口中运行的 React 界面，以及部分供主进程复用的类型和纯逻辑。窗口创建、网络请求、本地文件持久化和 IPC 实现在仓库根目录的 `electron/` 中。

## 目录与职责

```text
src/
├── main.tsx                React 主窗口入口
├── global.d.ts             window 上的预加载接口声明
├── vite-env.d.ts           Vite 环境类型声明
├── app/                    应用组装、导航与全局状态
├── components/             跨功能复用的 UI 组件
├── features/               按业务功能分类
│   ├── artists/            画师库、抽取与权重分配
│   ├── comic/              标签漫画与分镜生成
│   ├── generation/         生图参数、尺寸与 Anlas 估算
│   ├── inpaint/            局部重绘、画笔与蒙版导出
│   ├── metadata/           图片元数据读取与参数恢复
│   ├── online-gallery/     在线图库浏览与下载
│   ├── presets/            提示词、角色与参考图预设
│   ├── prompt-codex/       提示词法典浏览与检索
│   ├── prompt-editor/      提示词编辑与文本处理
│   ├── settings/           设置界面与数据备份
│   └── tags/               标签检索、QuickTag 与灵感胶囊
├── shared/                 共享类型、文案与通用逻辑
│   ├── images/             图片交互与预览接口
│   └── utils/              通用错误与浮动菜单工具
├── styles/                 全局 CSS
└── tests/                  跨模块一致性检查
```

| 目录 | 主要文件与作用 |
| --- | --- |
| `app/` | `App.tsx` 组装主界面和工作台；`store.ts` 管理设置、图片、历史和生图队列；`AppChrome.tsx`、`AppTabBar.tsx`、`navigation.ts` 管理外壳与导航；`ToolsHub.tsx` 加载工具页面；`preset-image-preview.tsx` 是独立预览窗口的 React 入口。 |
| `components/` | `ui.tsx` 提供按钮、输入框、弹层等基础组件；`icons.tsx`、`MaterialIcons.tsx` 提供图标；`confirm.ts` 提供确认交互；`AppErrorBoundary.tsx` 处理界面异常；预览、历史图片选择、保存反馈与工作区缩放组件供多个功能复用。 |
| `features/prompt-editor/` | `PromptEditor.tsx` 封装 CodeMirror 编辑器；`prompt-weight.ts` 处理提示词权重；`prompt-normalize.ts` 整理提示词；`prompt-comments.ts` 处理注释；`wildcards.ts` 展开通配符；其余模块处理插入目标、补全定位、颜色、行背景和文本操作。 |
| `features/presets/` | `PositivePromptPresets.tsx`、`positive-prompt-presets.ts` 管理正面提示词预设；`character-presets.ts` 处理角色提示词；`ReferencePresetManager.tsx` 管理参考图预设；`ReferenceCatalogPanel.tsx`、`referenceCatalog.ts` 浏览与读取在线参考图目录；其余组件处理质量预设和风格导出。 |
| `features/artists/` | `ArtistStringWeightDraw.tsx` 提供画师串抽取界面；`artist-lab.ts` 定义画师库数据和随机数工具；`artist-recipe.ts`、`artist-string-weights.ts` 处理画师串与权重；`weight-distribution.ts` 控制权重分布；收藏、自定义画师池与状态组件也集中在此。 |
| `features/tags/` | `AitagGallery.tsx`、`aitag.ts` 提供 Aitag 浏览和数据处理；`QuickTagNavigation.tsx`、`quicktag.ts` 提供 QuickTag 导航；`CapsuleBrowser.tsx`、`capsule-search.ts` 提供灵感胶囊浏览和搜索；`prompt-data.ts`、`capsule-data.ts` 保存标签分类和词条；`related-tags.ts` 查找关联标签。 |
| `features/prompt-codex/` | `PromptCodex.tsx` 是法典页面；`prompt-codex.ts` 定义书目、分类、数据结构和搜索逻辑，离线数据从 `public/` 读取。 |
| `features/metadata/` | `MetadataInspector.tsx` 查看图片原数据；`MetadataApplyPanel.tsx` 选择要恢复的参数；`png-meta.ts` 解析图片元数据；`metadata-selection.ts`、`metadata-replay.ts` 处理选择和恢复；`metadata-snapshot.ts` 保存与载入元数据快照。 |
| `features/inpaint/` | `InpaintCanvas.tsx` 提供重绘画布；`inpaint-brush.ts`、`inpaint-mask.ts` 处理画笔和蒙版；`inpaint-export.ts` 跟踪与发起导出；`inpaint-export.worker.ts` 在 Worker 中处理导出任务。 |
| `features/generation/` | `anlas.ts` 估算生图及其他图片操作消耗；`nai-dimensions.ts` 约束和调整图片尺寸；`nai-endpoint.ts` 规范化 NovelAI 服务地址。实际 API 调用在 `electron/ipc/nai.ts` 中。 |
| `features/online-gallery/` | `OnlineGalleryPage.tsx` 组装图库页面；`online-gallery.ts` 定义来源、查询和详情数据；`gallery-download.ts` 校验下载图片并生成反馈。 |
| `features/comic/` | `TagComicGenerator.tsx` 提供标签漫画界面；`tag-comic.ts` 处理项目、分镜和提示词等业务逻辑。 |
| `features/settings/` | 字体、提示词颜色、资源库、Tag 服务用量与备份设置；`appearance.ts` 应用字体和外观；`data-backup-workspace.ts` 处理恢复后的工作区；`resource-ui-i18n.ts` 提供资源设置文案。 |
| `shared/` | `types.ts` 定义共享类型、默认参数、模型能力及预加载 API；`i18n.ts` 提供应用多语言文案；`credential-status.ts` 将凭据状态转换为界面信息。 |
| `shared/images/` | `image-paste.tsx` 处理粘贴图片；`drag-drop.ts` 处理图片拖入；`image-order.ts`、`image-zoom.ts` 处理预览切换和缩放；`image-save-feedback.ts` 跟踪保存结果；`preset-image-preview.ts` 定义预览接口，`open-preset-image-preview.ts` 打开预览窗口。 |
| `shared/utils/` | `error-message.ts` 整理远端错误信息；`floating-menu.ts` 计算浮动菜单位置。 |
| `styles/` | `styles.css` 包含全局布局、主题、组件和交互样式。 |
| `tests/` | UI 结构、主题对比度、交互反馈、多语言覆盖和版本一致性的跨模块检查。普通单元测试与被测模块放在同一目录。 |

## 放置约定

- `.tsx` 通常是 React 组件或界面入口，`.ts` 通常是逻辑、数据或类型，`.d.ts` 是类型声明。
- 功能专用组件、逻辑、数据和单元测试都放在同一个 `features/<功能>/` 目录；新模块优先加入已有分类。
- 跨功能复用的界面放在 `components/`，通用非界面逻辑放在 `shared/`，应用级组装和状态放在 `app/`。
- `*.test.ts` / `*.test.tsx` 与被测模块相邻；检查多个模块的测试放在 `tests/`。
- 使用相对路径直接导入具体模块。移动文件时也需检查 `electron/` 的导入、HTML 入口、`tsconfig.electron.json`、测试读取源码的路径和 `scripts/` 中的验证脚本。
- 仓库根目录的 `shared/` 保存跨端 JSON 数据与测试样例；它与这里的 `src/shared/` 是两个不同目录。
