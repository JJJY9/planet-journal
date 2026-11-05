# 星球手账 · Planet Journal

一款面向微信小程序的旅行照片地图工具：在世界地图 / 3D 地球上点亮去过的地方，把照片归进对应旅程，用数字护照收集印章，用年度海报分享足迹。

> 当前阶段：**视觉方向 v0.2 与可交互原型**。小程序代码尚未开始。

## 仓库结构

```
docs/                 设计方向文档（市场调研 / 视觉系统 / 合规与节奏）
prototype/            可交互视觉稿（HTML + Canvas，四屏）
  screenshots/        四屏截图
scripts/              静态预览服务、地图数据构建脚本
```

## 本地预览

需要 Node.js 18+。

```bash
npm install
npm run preview
```

打开 http://localhost:5180/prototype/index.html 。首页星球与海报地球可拖动旋转；加 `?still=1` 为静态截图模式。

## 视觉方向

暗夜星球（沉浸地图）× 暖纸手账（照片与护照）双场景。v0.2 在 v0.1 基础上升级了鲜艳配色：钴蓝海洋、金色点亮描边、六色印章、金→橙→玫红渐变的大数字。

完整设计说明见 [docs/design-direction.md](docs/design-direction.md)。

## 素材与许可

- 字体：得意黑 Smiley Sans（SIL OFL 1.1），`cn-fontsource` 的 woff2 分片
- 地图：Natural Earth 110m，公有领域，经 npm 包 `world-atlas` 转出
- 照片：Picsum 占位图，仅用于原型，正式产品需替换
- 二维码：视觉占位，不可扫描；正式海报用 `wxacode.getUnlimited` 生成

## 上线前合规待办

- 小程序 ICP 备案、类目选择（工具类；个人主体不可选社交类目）
- 公开地图展示的审图号 / 标准地图底图
- 用户隐私保护指引（相册、位置权限）
