# 星球手账 · 视觉稿 v0.2

四屏高保真视觉稿：暗夜星球首页 / 国家手账 / 数字护照 / 分享海报。v0.2 采用更鲜艳的配色（钴蓝海洋、金色点亮描边、六色印章）。

## 查看

```bash
npm install
npm run preview
```

然后打开 http://localhost:5180/prototype/index.html

- 首页的星球和海报里的小地球都可以**拖动旋转**，会自动缓慢自转。
- 加 `?still=1` 进入静态模式（用于截图，动画只画三帧）。

## 内容

| 屏 | 文件位置 | 说明 |
|---|---|---|
| 01 首页 · 暗夜星球 | `prototype/index.html` | 全屏 Canvas 地球，去过国家点亮，光点可交互 |
| 02 国家手账 · 日本 | 同上 | 纸感拼贴、印章、拍立得、时间轴 |
| 03 数字护照 | 同上 | 12/195 枚印章，未解锁为幽灵章 |
| 04 分享海报 | 同上 | 年度数据故事 + 拍立得 + 小程序码占位 |

截图见 `prototype/screenshots/`。其中 `00–04` 为视觉稿，`05–10` 为小程序场景验证截图（国家地形、城市点亮/未点亮、城市下潜与照片卡）。

## 素材说明

- **字体**：得意黑 Smiley Sans（SIL OFL 1.1，可商用），通过 `cn-fontsource` npm 包的 woff2 分片本地加载（`assets/fonts/smiley/`）。正式小程序中用 `wx.loadFontFace` 只加载子集，控制在 300KB 以内。
- **地图**：Natural Earth 110m（公有领域）。`scripts/build-world.mjs` 从 npm 包 `world-atlas` 转成紧凑数组，产物是 `assets/world.js`（134KB）。
- **照片**：Picsum 占位图，正式产品替换为真实旅行照片；上线前务必确认素材版权。
- **二维码**：视觉占位，不可扫描；正式分享海报用 `wxacode.getUnlimited` 生成小程序码。

## 设计规范

完整的色彩、字体、照片语言、动效规范见 [`docs/design-direction.md`](../docs/design-direction.md)。
