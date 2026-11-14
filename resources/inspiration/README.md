# 灵感胶囊数据

三个 `*-done.csv` 是随程序分发的 UTF-8 数据快照，不依赖开发者电脑上的原始路径。

- 开发模式：启动时读取本目录。
- 打包模式：electron-builder 将 CSV 复制到 `resources/inspiration`；主进程从 `process.resourcesPath` 读取。
- 启动时将全部数据和搜索文本索引载入内存，之后搜索不读取磁盘。
- 多个空白分隔的关键词取交集，不区分大小写；搜索除 count 外的各字段。
- 默认选择 general 和 character。标签去重后按来源分组，每页 60 条，没有结果的来源不显示。
- 若更新 CSV，替换本目录对应文件并重新启动／打包程序。
