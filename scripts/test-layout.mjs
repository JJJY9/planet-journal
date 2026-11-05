// 城市屏幕布局测试：用合成坐标固定优先级、最小间距与边缘过滤规则
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const sceneUtil = require('../miniprogram/packageScene/utils/scene.js');
const WORLD = require('../miniprogram/data/world.js');
const CITIES = require('../miniprogram/packageScene/data/cities.js');

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else {
    console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
    failed++;
  }
}

// yaw=0、pitch=90°、scale=1 时，projectPoint(x, y) 正好等于屏幕坐标 (x, -y)
const VIEW = { yaw: 0, pitch: Math.PI / 2, scale: 1, cx: 0, cy: 0, thickness: 0.06 };
const OPTS = { width: 400, height: 300, minDist: 18 };

function cityAt(place, sx, sy, extra) {
  return Object.assign({
    place: place,
    nameEn: place,
    lon: sx,
    lat: -sy,
    x: sx,
    y: -sy,
    visits: 0,
    photos: [],
    date: '',
    lit: false,
    cap: false,
    landmark: { t: 'generic' },
    seed: 1,
    photo: ''
  }, extra || {});
}
function sceneOf(cities, rings) {
  return { rings: rings || [], cities: cities, bbox: [0, 0, 0, 0], center: [0, 0] };
}
function names(list) {
  return list.map((c) => c.place).join('|');
}

// 确定性 + 不修改输入
const grid = [];
for (let y = 0; y < 4; y++) {
  for (let x = 0; x < 4; x++) grid.push(cityAt('C' + x + y, 60 + x * 60, 60 + y * 60));
}
const before = JSON.stringify(grid);
const a = sceneUtil.layoutCities(sceneOf(grid), VIEW, OPTS);
const b = sceneUtil.layoutCities(sceneOf(grid), VIEW, OPTS);
check('layout deterministic', names(a) === names(b) && a.length === 16, names(a));
check('layout does not mutate input', JSON.stringify(grid) === before);
check('layout accepts 16 spaced cities', a.length === 16, a.length);

// 优先级：选中 > 点亮 > 首都 > 普通；同一级按数据顺序
const P = cityAt('P', 100, 100);
const C = cityAt('C', 120, 100, { cap: true });
const L = cityAt('L', 140, 100, { lit: true });
const S = cityAt('S', 160, 100);
const ordered = sceneUtil.layoutCities(sceneOf([P, C, L, S]), VIEW, Object.assign({}, OPTS, { selectedPlace: 'S' }));
check('priority selected > lit > capital > plain', names(ordered) === 'S|L|C|P', names(ordered));

// 强制保留：同一位置时，选中/点亮/首都都上屏，普通城市被挤掉
const P2 = cityAt('P', 100, 100);
const C2 = cityAt('C', 100, 100, { cap: true });
const L2 = cityAt('L', 100, 100, { lit: true });
const S2 = cityAt('S', 100, 100);
const stacked = sceneUtil.layoutCities(sceneOf([P2, C2, L2, S2]), VIEW, Object.assign({}, OPTS, { selectedPlace: 'S' }));
check('forced cities stay when stacked', names(stacked) === 'S|L|C', names(stacked));
const stackedNoS = sceneUtil.layoutCities(sceneOf([P2, C2, L2]), VIEW, OPTS);
check('lit and capital beat plain at same point', names(stackedNoS) === 'L|C', names(stackedNoS));

// 同一个城市对象不会重复出现；两个不同城市同点只保留先到的
const same = cityAt('Same', 100, 100, { lit: true });
const dup = sceneUtil.layoutCities(sceneOf([same, same]), VIEW, OPTS);
check('same object only once', dup.length === 1 && dup[0] === same);
const twinA = cityAt('Twin', 100, 100);
const twinB = cityAt('Twin', 100, 100);
check('same-position plain cities dedupe by distance', sceneUtil.layoutCities(sceneOf([twinA, twinB]), VIEW, OPTS).length === 1);

// 最小间距边界（严格小于 minDist 才拒绝）
const base = cityAt('A', 100, 100);
check('17.999px rejected', sceneUtil.layoutCities(sceneOf([base, cityAt('B', 117.999, 100)]), VIEW, OPTS).length === 1);
check('18px accepted', sceneUtil.layoutCities(sceneOf([base, cityAt('B', 118, 100)]), VIEW, OPTS).length === 2);
check('18.001px accepted', sceneUtil.layoutCities(sceneOf([base, cityAt('B', 118.001, 100)]), VIEW, OPTS).length === 2);
check('diagonal 17.96px rejected', sceneUtil.layoutCities(sceneOf([base, cityAt('B', 112.7, 112.7)]), VIEW, OPTS).length === 1);
check('diagonal 18.38px accepted', sceneUtil.layoutCities(sceneOf([base, cityAt('B', 113, 113)]), VIEW, OPTS).length === 2);

// 空间哈希跨格检查
check('near cities in different grid cells still collide', sceneUtil.layoutCities(sceneOf([cityAt('A', 17.9, 100), cityAt('B', 18.1, 100)]), VIEW, OPTS).length === 1);
check('negative grid cells checked', sceneUtil.layoutCities(sceneOf([cityAt('A', -1, 100), cityAt('B', 1, 100)]), VIEW, OPTS).length === 1);

// 点亮城市允许彼此重叠（必须上屏）
const litPair = sceneUtil.layoutCities(sceneOf([cityAt('L1', 100, 100, { lit: true }), cityAt('L2', 105, 100, { lit: true })]), VIEW, OPTS);
check('lit cities always visible even when overlapping', litPair.length === 2, names(litPair));
const dense = [];
for (let y = 0; y < 10; y++) {
  for (let x = 0; x < 20; x++) dense.push(cityAt('D' + x + y, 30 + x * 17, 30 + y * 17));
}
const denseWide = sceneUtil.layoutCities(sceneOf(dense), VIEW, { width: 400, height: 300, minDist: 8 }).length;
const denseNarrow = sceneUtil.layoutCities(sceneOf(dense), VIEW, { width: 400, height: 300, minDist: 40 }).length;
check('smaller minDist fits more', denseWide > denseNarrow, denseWide + ' > ' + denseNarrow);

// 视口边缘过滤（无 rings 时按画布 + pad 计算）
check('left edge accepted', sceneUtil.layoutCities(sceneOf([cityAt('A', -18, 150)]), VIEW, OPTS).length === 1);
check('left outside rejected', sceneUtil.layoutCities(sceneOf([cityAt('A', -18.01, 150)]), VIEW, OPTS).length === 0);
check('right edge accepted', sceneUtil.layoutCities(sceneOf([cityAt('A', 418, 150)]), VIEW, OPTS).length === 1);
check('right outside rejected', sceneUtil.layoutCities(sceneOf([cityAt('A', 418.01, 150)]), VIEW, OPTS).length === 0);
check('bottom edge accepted', sceneUtil.layoutCities(sceneOf([cityAt('A', 200, 318)]), VIEW, OPTS).length === 1);
check('bottom outside rejected', sceneUtil.layoutCities(sceneOf([cityAt('A', 200, 318.01)]), VIEW, OPTS).length === 0);
check('non-finite point rejected', sceneUtil.layoutCities(sceneOf([cityAt('A', NaN, 100)]), VIEW, OPTS).length === 0);

// 国土投影边界过滤
const ring = [100, -50, 300, -50, 300, -250, 100, -250];
check('point outside country bounds rejected', sceneUtil.layoutCities(sceneOf([cityAt('A', 350, 150)], [ring]), VIEW, OPTS).length === 0);
check('point within country pad accepted', sceneUtil.layoutCities(sceneOf([cityAt('A', 310, 150)], [ring]), VIEW, OPTS).length === 1);
check('point below country bounds rejected', sceneUtil.layoutCities(sceneOf([cityAt('A', 200, 280)], [ring]), VIEW, OPTS).length === 0);

// 真实国家：数量随屏幕/国家形状变化，但都不再是固定上限
const china = WORLD.find((c) => c.id === '156');
const chinaScene = sceneUtil.buildScene(china, []);
const small = sceneUtil.makeView(300, 500, chinaScene, { yawDeg: -20, pitchDeg: 52, zoom: 1, cyRatio: 0.53 });
const normal = sceneUtil.makeView(402, 656, chinaScene, { yawDeg: -20, pitchDeg: 52, zoom: 1, cyRatio: 0.53 });
const large = sceneUtil.makeView(600, 1000, chinaScene, { yawDeg: -20, pitchDeg: 52, zoom: 1, cyRatio: 0.53 });
const nSmall = sceneUtil.layoutCities(chinaScene, small, { width: 300, height: 500, minDist: 22 }).length;
const nNormal = sceneUtil.layoutCities(chinaScene, normal, { width: 402, height: 656, minDist: 22 }).length;
const nLarge = sceneUtil.layoutCities(chinaScene, large, { width: 600, height: 1000, minDist: 22 }).length;
check('bigger screen shows more cities', nSmall < nNormal && nNormal < nLarge, nSmall + ' / ' + nNormal + ' / ' + nLarge);
check('not a fixed cap', nNormal > 24 && nNormal < chinaScene.cities.length, nNormal + ' / ' + chinaScene.cities.length);

const japan = WORLD.find((c) => c.id === '392');
const japanScene = sceneUtil.buildScene(japan, []);
const japanView = sceneUtil.makeView(402, 656, japanScene, { yawDeg: -20, pitchDeg: 52, zoom: 1, cyRatio: 0.53 });
const nJapan = sceneUtil.layoutCities(japanScene, japanView, { width: 402, height: 656, minDist: 22 }).length;
const iceland = WORLD.find((c) => c.id === '352');
const icelandScene = sceneUtil.buildScene(iceland, []);
const icelandView = sceneUtil.makeView(402, 656, icelandScene, { yawDeg: -20, pitchDeg: 52, zoom: 1, cyRatio: 0.53 });
const nIceland = sceneUtil.layoutCities(icelandScene, icelandView, { width: 402, height: 656, minDist: 22 }).length;
check('different countries fit different counts', nNormal > nJapan && nJapan > nIceland && nIceland > 0, nNormal + ' / ' + nJapan + ' / ' + nIceland);

// 每个有城市数据的国家在默认视图下至少能放下一座（避免小岛国出现空场景）
let emptyCountries = [];
for (const c of WORLD) {
  if (!CITIES[c.id] || !CITIES[c.id].length) continue;
  const sc = sceneUtil.buildScene(c, []);
  const v = sceneUtil.makeView(402, 656, sc, { yawDeg: -20, pitchDeg: 52, zoom: 1, cyRatio: 0.53 });
  if (!sceneUtil.layoutCities(sc, v, { width: 402, height: 656, minDist: 22 }).length) emptyCountries.push(c.id);
}
check('every country with data renders at least one city', emptyCountries.length === 0, emptyCountries.join(','));

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
