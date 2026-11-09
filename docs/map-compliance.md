# 地图合规说明

## 当前状态（v0.13）

v0.10 在首页加入中国省级足迹地图（`miniprogram/components/china-map`），并在省份详情页加入地形浮雕（`miniprogram/components/province-map`）；v0.11 增加城市方位筛选与城市区划；v0.12 增加翻页手账与城市边界地图（`miniprogram/components/city-map`）；v0.13 补齐城市页地图开关与审图号标注。当前实现：

- 边界数据：省级边界来自 DataV GeoAtlas `100000_full.json`，经 `scripts/build-china-map.mjs` 简化为 `miniprogram/data/cn-map.js`；城市边界来自 DataV 城市 GeoAtlas，经 `scripts/build-prefectures.mjs` 生成 `miniprogram/data/cn-prefectures.js`；区县边界来自 DataV 城市 `_full.json`，经 `scripts/build-district-bounds.mjs` 生成到城市分包 `miniprogram/packageCity/data/district-bounds.js`；
- 地形数据：Mapzen Terrarium 高程瓦片（AWS Open Data，ETOPO1 等），经 `scripts/build-terrain.mjs` 生成 `miniprogram/images/cn-relief.jpg`；
- 展示内容：34 个省级单位 + 南海诸岛小图；去过的省份按地理区域点亮成不同颜色；省份页按省裁切地形浮雕并叠加地级市边界与城市光点；城市页按城市边界裁切地形并叠加区县分界与光点；
- 交互：点首页地图或省份卡进入省份详情页，点地级市进入城市页查看区县/相册；
- 页面标注：地图卡片显示「省份示意图 · 非标准地图」，省份页标注「地形浮雕 · 非标准地图」，城市页标注「城市/区县边界 · 非标准地图」（没有审图号时）。

**这套底图与地形都不是自然资源部标准地图，也没有审图号，不能直接提交微信审核。** DataV 数据中的台湾、港澳、南海诸岛边界与标准地图口径不一定一致；Mapzen 地形是公开高程数据的开发占位。请把它们当作开发预览，而不是可发布的合规底图。

## 上线前二选一

### 路线 A：完成地图审核（推荐，如果一定要保留真实地图）

1. 从自然资源部标准地图服务（https://bzdt.ch.mnr.gov.cn/）获取标准地图，或委托有资质的机构制作并送审；
2. 用审核通过的边界数据替换 `miniprogram/data/cn-map.js`（保持 `features[].code/name/center/rings` 结构）；
3. 用审核通过的地形数据替换 `miniprogram/images/cn-relief.jpg`，保持中国范围的等距圆柱投影与当前生成尺寸（`scripts/build-terrain.mjs` 的 `WIDTH=1080`，高度 777）；
4. 核对台湾、香港、澳门、南海诸岛、藏南等要素与标准地图一致；
5. 在小程序后台/提审材料中提交地图审核，取得审图号；
6. 把审图号填到 `miniprogram/utils/config.js` 的 `MAP_REVIEW_NUMBER`，地图卡片会自动显示「审图号 …」；
7. 真机截图与审核说明一并提交。

注意：2024 年自然资源部/工信部《关于规范移动互联网应用程序中登载使用地图行为的通知》要求，使用标准地图不得改变地图内容；裁剪、拼接、叠加标记、给省份改色/高亮、叠加地形浮雕等编辑行为需依法送审。当前地图存在改色、高亮与地形叠加，不能按“直接使用标准地图”处理。

### 路线 B：关闭地图与地形

把 `miniprogram/utils/config.js` 里的 `MAP_ENABLED` 改为 `false`：

```js
module.exports = {
  MAP_ENABLED: false,
  MAP_REVIEW_NUMBER: ''
};
```

首页地图卡片会隐藏；省份页与城市页仍可查看城市/区县卡片和文字地貌标签，但不再绘制地形浮雕、省级边界或城市边界。当前构建重新回到不涉及审图号的状态。`cn-map.js`、`cn-prefectures.js` 中的 boundary 数据与 `cn-relief.jpg` 可以保留在包里，也可以清理以减小包体；区县名称与统计仍需要 `cn-prefectures.js`，不能整个删除。

## 提审前检查

- [ ] 地图与地形已关闭，或已拿到审图号并填入 `MAP_REVIEW_NUMBER`
- [ ] 若保留地图：底图与地形已替换为标准/审核通过的数据，台湾、港澳、南海诸岛、藏南表示正确
- [ ] 地图卡片、省份页与城市页显著展示审图号
- [ ] 应用内隐私说明、帮助和提审说明中的地图/地形表述一致
- [ ] 不使用“仅作足迹示意”文案替代地图审核

## 历史版本

世界地图与 3D 城市版本保存在分支 `archive/world-map`，仅作存档，不可直接提审。v0.8 曾完全移除地图以规避审图要求；v0.9 重新加入开发预览地图，v0.10 加入省份地形页，v0.11 加入方位筛选与城市区划；合规状态以本节为准。
