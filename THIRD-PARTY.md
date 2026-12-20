# 第三方资源

主题包内只带这些第三方文件，其余（HTML / CSS / JS / 图标）都是本仓库自己写的。

## 字体：JetBrains Mono

- 文件：`assets/fonts/jetbrains-mono-400.woff2`、`assets/fonts/jetbrains-mono-500.woff2`
- 版权：Copyright 2020 The JetBrains Mono Project Authors (https://github.com/JetBrains/JetBrainsMono)
- 许可：SIL Open Font License, Version 1.1 — https://scripts.sil.org/OFL
- 子集：两份文件是 Fontsource 发布的 **latin** 子集（`@fontsource/jetbrains-mono` 5.x，21,168 B / 21,832 B），未改字形；
  `unicode-range` 覆盖 Latin 基本区与 `↓ ↑ · ×` 等界面实际用到的符号，中文由系统字体回退。
- 用途：所有数字（吞吐、百分比、延迟、时间戳）用等宽字体对齐；正文仍用系统 UI 字体。

OFL 允许随软件一起再分发字体文件，条件是随附本声明与许可原文。完整许可文本见
https://github.com/JetBrains/JetBrainsMono/blob/master/OFL.txt

## 没有的东西

- 没有图表库：曲线是 `assets/js/view/charts.js` 里手写的 canvas。
- 没有外部 CDN 资源：字体、图标、脚本全部随包；唯一的运行期外部请求是可关闭的「每天自动获取汇率」（见 README）。
