# 贡献指南 / Contributing

感谢你对 NovelAI Image Desktop 的兴趣！本项目是一个 **API-only** 的 NovelAI Windows 图像客户端。

## 开发环境

- Windows
- Node.js 24
- npm

```powershell
npm install
npm run dev        # 启动渲染层 + Electron（开发模式）
```

## 提交前请确保通过

```powershell
npm run typecheck  # 渲染层 + Electron 主进程类型检查
npm test           # vitest 单元测试
npm run build      # 生产构建
```


## 代码结构

| 路径 | 说明 |
|------|------|
| `electron/main.ts` | 主进程入口、窗口、IPC 注册、userData 目录固定与迁移 |
| `electron/ipc/nai.ts` | NovelAI API：生成/图生图/重绘/超分/Director、标签漫画、Tag / MCP 服务 |
| `electron/ipc/store.ts` | 本地持久化（token / 设置 / 历史 / 分组） |
| `electron/ipc/storage.ts` | 历史删除、分组导出 ZIP、命名模板 |
| `electron/data/tag-dictionary.ts` | 中文 → Danbooru 离线词库 |
| `src/app/store.ts` | 渲染层状态（zustand）：生成队列、暂停、Anlas |
| `src/app/App.tsx` | 主界面（持续拆分中） |
| `src/components/ui.tsx` | 共享 UI 基础组件 |
| `src/features/` | 提示词、预设、画师、标签、元数据、重绘等功能模块 |
| `src/shared/` | 共享类型、多语言与通用工具 |
| `src/styles/` | 全局样式 |
| `src/tests/` | 跨模块的界面、版本与本地化检查 |

完整分类和文件职责见 [src 目录说明](src/README.md)。功能专用组件放在对应的 `features/<功能>/` 中，跨功能复用组件放在 `components/` 中。

## 编写测试

纯函数请放在对应功能目录的独立模块，单元测试 `*.test.ts` / `*.test.tsx` 与被测模块放在同一目录（vitest）。跨模块检查放在 `src/tests/`。参考现有的
`wildcards.test.ts`、`png-meta.test.ts`、`anlas.test.ts`。

## 约定

- 提交信息使用英文 + 约定式前缀（`feat:` / `fix:` / `refactor:` / `chore:`）。
- 不要提交 `node_modules/`、`dist/`、`dist-electron/`、`release/`。
- Token 等敏感信息只存本机 userData，请勿写入仓库或日志。

## 安全

- 渲染进程不直接持有 NovelAI Token；所有 API 调用都在主进程执行。
- 发现安全问题请私下联系维护者，不要公开 issue。
