# NovelAI Image Desktop

本项目在 [Langbai NovelAI Studio](https://github.com/2786886095/novelai-image-desktop) 的基础上进行了一些适合自己的修改,主要是UI的修改。

**完整的功能说明、下载与使用文档请访问原项目:**

👉 **https://github.com/2786886095/novelai-image-desktop**

本项目基于 MIT 许可发布，原项目版权归原作者所有，详见 [LICENSE](./LICENSE)。

## 预设存储

在「设置 → 数据与存储 → 预设图片目录」中，可修改提示词预设和风格预设的保存位置。默认目录为 `%APPDATA%\novelai-image-desktop\style-prompt-previews`。

该目录中的 `presets.json` 保存预设名称、提示词、分组及图片关联，预览图片保存在各预设 ID 对应的子文件夹中。首次启动新版本时，会自动迁移主配置中的旧预设；迁移保存成功后，主配置不再保存预设内容。

更改目录时选择「复制」会复制预设数据和图片；选择「不复制」会加载新目录自己的预设库，空目录显示空预设库。两种方式均保留原目录的文件。备份或转移整套预设时，请复制整个预设目录；在另一台电脑上选择该目录，并选择「不复制」即可加载。

本分支支持通过本机 MCP 控制桌面应用：读取状态、设置参数、操作生图队列和返回图片预览。接入方式见 [MCP 使用说明](./docs/mcp.md)。
