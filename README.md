# 星球手账 · Planet Journal

一款面向微信小程序的旅行照片地图工具：在世界地图 / 3D 地球上点亮去过的地方，把照片归进对应旅程，用数字护照收集印章，用年度海报分享足迹。

> 当前阶段：**小程序 v0.2（星球 / 国家 3D 城市地图 / 护照 / 添加旅程）**，视觉原型与设计文档已完成。

## 仓库结构

```
docs/                 设计方向文档（市场调研 / 视觉系统 / 合规与节奏）
prototype/            可交互视觉稿（HTML + Canvas，四屏）
  screenshots/        四屏视觉稿 + 小程序场景验证截图
miniprogram/          原生微信小程序（星球 / 国家 3D / 护照 / 我的 / 添加旅程）
scripts/              预览服务、地图数据构建、地理与数据层测试
```

## 本地预览

需要 Node.js 18+。

```bash
npm install
npm run preview
```

打开 http://localhost:5180/prototype/index.html 。首页星球与海报地球可拖动旋转；加 `?still=1` 为静态截图模式。

## 小程序 v0.3

`miniprogram/` 是原生微信小程序代码，当前实现：

- **首页暗夜星球**：Canvas 2D 手绘正交投影地球，可拖动旋转；点击国家进入 3D 场景；已去过的国家发光、旅程光点可拾取。
- **国家 3D 场景**：主体国土挤出成悬浮地块，表面叠加由公开高程数据生成的地形阴影纹理（山脉、高原、平原清晰可见）。每国展示**首都 + 主要城市（最多 12 座）**，每座城市有一座地标建筑：重点城市为专属地标（故宫、东方明珠、埃菲尔铁塔、清水寺、悉尼歌剧院……），其余城市使用风格化地标。**去过的城市点亮并显示照片卡，没去过的城市是暗色地标**，点开可看到地标名并直接「去点亮」，添加表单会自动预填城市与坐标。可拖动旋转、双指缩放、点城市镜头下潜。护照页的印章也可以点进对应国家。
- **点亮新旅程**：选择国家 / 城市 / 日期，最多 9 张照片，附一句备注；照片保存到本地用户目录，旅程写入本地存储。
- **旅行护照**：六色印章墙 + 未解锁幽灵章、世界点亮进度环。
- **我的**：统计、即将上线的功能入口、重置演示数据。

首屏性能：地球在停手 10 秒后会停止自动旋转并彻底停下渲染循环，触摸或切回页面时自动唤醒；拖拽时约 31fps，自转时约 22fps，隐藏页面时取消 RAF。

打开方式：微信开发者工具 → 导入项目 → 选择本仓库根目录（`project.config.json` 已指向 `miniprogram/`），在 AppID 一栏填写自己的小程序 AppID（或点「注册或使用测试号」）。如果 AppID 输入框被锁定，可以直接把 `project.config.json` 里的 `appid` 改成自己的 AppID（AppID 不是密钥，可以提交到仓库），保存后重新导入。

> 游客 AppID（`touristappid`）在新版开发者工具里无法使用部分功能，所以仓库默认不写死 AppID。DevTools 登录的微信账号需要是该小程序的管理员或开发者。

当前限制：数据只保存在本机；照片未上云；得意黑字体尚未接入（暂用系统字体）；国家场景是 2.5D Canvas 实现，地形为真实高程生成的表面纹理而非几何起伏；城市展示为每国首都 + 主要城市（最多 12 座），不是所有建制市；地标为风格化图形（重点城市为专属地标，其余为通用形态），城市级高精度地形与城市相册页在后续版本；需在微信开发者工具中做真机验证。

## 测试

```bash
npm test
```

覆盖地理投影往返、城市点击命中、海洋不命中、光点拾取、城市数据集匹配与点亮状态，以及本地数据层的增删与统计。

## 数据构建

```bash
npm run build:world     # 世界地图 GeoJSON → 紧凑数据
npm run build:terrain   # 公开高程瓦片 → 地形纹理
npm run build:cities    # GeoNames 城市 → 主要城市/中文名/地标
```

`build:cities` 需要先把 GeoNames `cities15000.zip` 解压到 `.tmp/geonames/`。

## 视觉方向

暗夜星球（沉浸地图）× 暖纸手账（照片与护照）双场景。v0.2 在 v0.1 基础上升级了鲜艳配色：钴蓝海洋、金色点亮描边、六色印章、金→橙→玫红渐变的大数字。

完整设计说明见 [docs/design-direction.md](docs/design-direction.md)。

## 素材与许可

- 字体：得意黑 Smiley Sans（SIL OFL 1.1），`cn-fontsource` 的 woff2 分片
- 地图：Natural Earth 110m，公有领域，经 npm 包 `world-atlas` 转出
- 地形纹理：AWS Open Data Terrain Tiles（Mapzen Terrarium，基于 SRTM / ETOPO 等公开高程数据），`scripts/build-terrain.mjs` 生成 `miniprogram/images/terrain/world-relief.jpg`
- 城市数据：GeoNames cities15000（CC BY 4.0），`scripts/build-cities.mjs` 生成 `miniprogram/data/cities.js`（每国首都 + 主要城市、中文名与地标）
- 照片：Picsum 占位图，仅用于原型，正式产品需替换
- 二维码：视觉占位，不可扫描；正式海报用 `wxacode.getUnlimited` 生成

## 上线前合规待办

- 小程序 ICP 备案、类目选择（工具类；个人主体不可选社交类目）
- 公开地图展示的审图号 / 标准地图底图
- 用户隐私保护指引（相册、位置权限）
