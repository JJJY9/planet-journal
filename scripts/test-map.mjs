// 中国省级地图数据与投影/命中测试
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const map = require('../miniprogram/utils/map.js');
const provinces = require('../miniprogram/data/cn-provinces.js');
const terrain = require('../miniprogram/data/terrain.js');
const prefectures = require('../miniprogram/data/cn-prefectures.js');
const china = require('../miniprogram/utils/china.js');

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else {
    console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
    failed++;
  }
}

check('prefectureForVisit maps county to city', china.prefectureForVisit({ countryId: '156', place: '昆山' }).name === '苏州');
check('prefectureForVisit maps prefecture', china.prefectureForVisit({ countryId: '156', place: '阿坝' }).name === '阿坝');
check('prefectureForVisit ignores foreign', china.prefectureForVisit({ countryId: '392', place: '京都' }) === null);

const features = map.MAP.features;
const byCode = {};
for (const feature of features) {
  if (byCode[feature.code]) byCode[feature.code].push(feature);
  else byCode[feature.code] = [feature];
}
const expected = provinces.order.concat(['HK', 'MO', 'TW']);
check('34 map features', features.length === 34, features.length);
check('no duplicate feature codes', Object.keys(byCode).every((code) => byCode[code].length === 1), Object.keys(byCode).filter((code) => byCode[code].length > 1).join(','));
check('all 34 provinces present', expected.every((code) => !!byCode[code]));
check('official boundary lines present', Array.isArray(map.MAP.lines) && map.MAP.lines.length === 8, map.MAP.lines && map.MAP.lines.length);
const dashLine = (map.MAP.lines || []).find((line) => String(line.code) === '990000');
check('ten-dash line present', !!dashLine && dashLine.lines.length >= 8, dashLine && dashLine.lines.length);
check('South China Sea islands present', !!map.MAP.sea && map.MAP.sea.rings.length >= 100, map.MAP.sea && map.MAP.sea.rings.length);
check('Hong Kong present', !!byCode.HK && byCode.HK[0].name === '香港');
check('Macau present', !!byCode.MO && byCode.MO[0].name === '澳门');
check('Taiwan present', !!byCode.TW && byCode.TW[0].name === '台湾');

let badRing = null;
let outOfBounds = null;
let points = 0;
for (const feature of features) {
  for (const ring of feature.rings) {
    points += ring.length / 2;
    if (!badRing && (ring.length < 6 || ring.length % 2 !== 0)) badRing = feature.code;
    for (let i = 0; i < ring.length; i += 2) {
      const lon = ring[i];
      const lat = ring[i + 1];
      if (!outOfBounds && (lon < 70 || lon > 140 || lat < 0 || lat > 56)) {
        outOfBounds = feature.code + ' ' + lon + ',' + lat;
      }
    }
  }
}
check('rings are valid flat pairs', !badRing, badRing);
check('coordinates stay in China bounds', !outOfBounds, outOfBounds);
check('map data stays compact', points > 3000 && points < 7000, points);

const view = map.makeView(map.BOUNDS, 319, 250, 8);
check('projection view has positive scale', view.scale > 0 && view.offsetX >= 0 && view.offsetY >= 0, JSON.stringify(view));

const beijing = byCode['22'][0];
const paths = map.pathsFor(beijing, view);
const center = map.project(beijing.center[0], beijing.center[1], view);
check('Beijing center hits its province', map.pointInPaths(center[0], center[1], paths), center.join(','));
check('outside point does not hit Beijing', !map.pointInPaths(5, 5, paths));

const square = [[[0, 0], [10, 0], [10, 10], [0, 10]]];
check('point in square', map.pointInRing(5, 5, square[0]));
check('point outside square', !map.pointInRing(15, 5, square[0]));
check('paths wrapper hit', map.pointInPaths(5, 5, square) && !map.pointInPaths(15, 5, square));

const insetView = map.makeView(map.INSET_BOUNDS, 64, 74, 4);
const seaPaths = map.pathsFor({ rings: map.MAP.sea.rings }, insetView);
check('South China Sea inset has paths', seaPaths.length >= 100, seaPaths.length);
const dashPoint = map.project(dashLine.lines[0][0][0], dashLine.lines[0][0][1], insetView);
check('ten-dash line falls in inset', dashPoint[0] >= 0 && dashPoint[0] <= 64 && dashPoint[1] >= 0 && dashPoint[1] <= 74, dashPoint.join(','));

const areas = [
  { code: 'HK', tiny: 8, center: [50, 50], paths: [] },
  { code: '22', tiny: 0, center: [5, 5], paths: [[[0, 0], [10, 0], [10, 10], [0, 10]]] }
];
check('tiny area hit by center', map.hitArea(areas, 52, 52) === 'HK');
check('province hit by polygon', map.hitArea(areas, 5, 5) === '22');
check('tap outside returns null', map.hitArea(areas, 30, 30) === null);
check('empty areas safe', map.hitArea([], 1, 1) === null);

// 港澳等极小区域的容差圈：重叠时按中心最近者优先，压在其他省份多边形上时只保留内核容差
const twinTiny = [
  { code: 'HK', tiny: 8, center: [50, 50], paths: [] },
  { code: 'MO', tiny: 7, center: [53, 50], paths: [] }
];
check('overlapping tiny picks nearest center (HK)', map.hitArea(twinTiny, 50, 50) === 'HK');
check('overlapping tiny picks nearest center (MO)', map.hitArea(twinTiny, 53, 50) === 'MO');
check('overlapping tiny midpoint goes to closer center', map.hitArea(twinTiny, 51.4, 50) === 'HK' && map.hitArea(twinTiny, 51.6, 50) === 'MO');
const pearl = [
  { code: 'HK', tiny: 8, center: [50, 50], paths: [] },
  { code: 'MO', tiny: 7, center: [53, 50], paths: [] },
  { code: '30', tiny: 0, center: [30, 50], paths: [[[20, 40], [56, 40], [56, 48], [20, 48]]] }
];
check('tiny tolerance stays on its own center inside a province', map.hitArea(pearl, 50.5, 47.5) === 'HK' && map.hitArea(pearl, 52.5, 47.5) === 'MO');
check('province polygon wins far from tiny centers', map.hitArea(pearl, 44, 46) === '30' && map.hitArea(pearl, 55.5, 42) === '30');
check('tiny keeps full tolerance over water outside polygons', map.hitArea(pearl, 50, 56) === 'HK' && map.hitArea(pearl, 53, 56) === 'MO');
const hkShape = [
  { code: 'HK', tiny: 8, center: [50, 50], paths: [[[49, 49], [52, 49], [52, 52], [49, 52]]] },
  { code: '30', tiny: 0, center: [30, 50], paths: [[[20, 40], [70, 40], [70, 60], [20, 60]]] }
];
check('tiny own polygon wins over overlapping province polygon', map.hitArea(hkShape, 51, 51) === 'HK');

// 真实地图数据：香港/澳门的容差圈不能吞掉澳门和珠三角城市
const mainlandView = map.makeView(map.BOUNDS, 319, 250, 8);
const tinyRadii = { HK: 8, MO: 7 };
const realAreas = features.map((feature) => ({
  code: feature.code,
  paths: map.pathsFor(feature, mainlandView),
  center: feature.center ? map.project(feature.center[0], feature.center[1], mainlandView) : null,
  tiny: tinyRadii[feature.code] || 0
}));
const atMap = (lon, lat) => map.project(lon, lat, mainlandView);
const gdCenter = atMap(byCode['30'][0].center[0], byCode['30'][0].center[1]);
check('Guangdong center hits Guangdong, not HK', map.hitArea(realAreas, gdCenter[0], gdCenter[1]) === '30', map.hitArea(realAreas, gdCenter[0], gdCenter[1]));
for (const [name, lon, lat] of [
  ['Guangzhou', 113.26, 23.13],
  ['Dongguan', 113.75, 23.02],
  ['Foshan', 113.12, 23.02],
  ['Jiangmen', 113.08, 22.58],
  ['Huizhou', 114.4, 23.1]
]) {
  const p = atMap(lon, lat);
  const hit = map.hitArea(realAreas, p[0], p[1]);
  check(name + ' taps Guangdong, not HK/MO', hit === '30', hit);
}
const hkCenter = atMap(byCode.HK[0].center[0], byCode.HK[0].center[1]);
check('HK center still hits HK', map.hitArea(realAreas, hkCenter[0], hkCenter[1]) === 'HK');
const moCenter = atMap(byCode.MO[0].center[0], byCode.MO[0].center[1]);
check('MO center hits MO instead of HK', map.hitArea(realAreas, moCenter[0], moCenter[1]) === 'MO', map.hitArea(realAreas, moCenter[0], moCenter[1]));

const cityAreas = [
  { city: { name: '成都' }, x: 10, y: 10, radius: 14 },
  { city: { name: '北京' }, x: 50, y: 50, radius: 14 }
];
check('city hit by radius', map.hitCity(cityAreas, 12, 12).name === '成都', JSON.stringify(map.hitCity(cityAreas, 12, 12)));
check('city miss outside radius', map.hitCity(cityAreas, 30, 30) === null);
check('city empty safe', map.hitCity([], 1, 1) === null);

// 珍珠点按：光点落在省界外（厦门、东方、三沙）时 code 为空，9px 内仍选中光点
const tapDots = [
  { x: 50, y: 50, code: '07', name: '厦门' },
  { x: 90, y: 90, code: '31', name: '东方' }
];
check('dot outside polygons picked when tap misses any province', (map.pickCityOnTap(tapDots, null, 52, 53) || {}).name === '厦门', JSON.stringify(map.pickCityOnTap(tapDots, null, 52, 53)));
check('dot outside polygons respects 9px radius', map.pickCityOnTap(tapDots, null, 62, 50) === null);
check('empty dots safe when no province', map.pickCityOnTap([], null, 1, 1) === null);
check('inside a province only same-province dots match', (map.pickCityOnTap(tapDots, '31', 91, 91) || {}).name === '东方' && map.pickCityOnTap(tapDots, '31', 50, 50) === null);
check('inside a province picks nearest same-province dot within 14px', (map.pickCityOnTap(tapDots, '07', 60, 50) || {}).name === '厦门');
check('HK/MO picks nearby dot only when closer than tiny center', (map.pickCityOnTap(tapDots, 'MO', 49, 50, 4) || {}).name === '厦门' && map.pickCityOnTap(tapDots, 'MO', 49, 50, 0) === null && (map.pickCityOnTap(tapDots, 'MO', 49, 50, null) || {}).name === '厦门');

// 真实地图数据：厦门、东方、三沙的光点落在省界外，点按仍需命中城市光点
const islandDots = [
  ['07', '厦门'],
  ['31', '东方'],
  ['31', '三沙']
].map(([code, name]) => {
  const pref = (prefectures[code] || []).find((item) => item.name === name);
  const p = atMap(pref.lon, pref.lat);
  return { x: p[0], y: p[1], code: code, name: name };
});
for (const dot of islandDots) {
  check(dot.name + ' dot sits outside province polygons', map.hitArea(realAreas, dot.x, dot.y) === null, map.hitArea(realAreas, dot.x, dot.y));
  check(dot.name + ' dot still opens city when tapped', (map.pickCityOnTap(islandDots, null, dot.x, dot.y) || {}).name === dot.name);
}
check('sea tap far from island dots selects nothing', map.pickCityOnTap(islandDots, null, islandDots[0].x, islandDots[0].y + 40) === null);

const terrainCodes = provinces.order.concat(['HK', 'MO', 'TW']);
check('terrain covers 34 units', Object.keys(terrain.TERRAIN).length === 34, Object.keys(terrain.TERRAIN).length);
check('every province has terrain tags and copy', terrainCodes.every((code) => {
  const t = terrain.terrainFor(code);
  return t && Array.isArray(t.tags) && t.tags.length >= 2 && typeof t.desc === 'string' && t.desc.length > 8;
}), terrainCodes.filter((code) => !terrain.terrainFor(code).desc).join(','));
check('terrain fallback safe', terrain.terrainFor('unknown').tags.length >= 2);

check('direction north', map.directionOf(104, 32, 104, 30).id === 'north');
check('direction east', map.directionOf(106, 30, 104, 30).id === 'east');
check('direction south', map.directionOf(104, 28, 104, 30).id === 'south');
check('direction west', map.directionOf(102, 30, 104, 30).id === 'west');
check('direction center', map.directionOf(104, 30, 104, 30).id === 'center');
check('direction northeast', map.directionOf(106, 32, 104, 30).id === 'northeast');
check('direction northwest', map.directionOf(102, 32, 104, 30).id === 'northwest');

const prefCodes = Object.keys(prefectures);
const allPrefs = prefCodes.reduce((list, code) => list.concat(prefectures[code] || []), []);
check('prefecture data covers 34 province keys', prefCodes.length === 34, prefCodes.length);
check('prefecture data has 380 cities', allPrefs.length === 380, allPrefs.length);
check('Hubei direct-administered cities are flagged', (prefectures['12'] || []).filter((p) => p.direct).length === 4 && (prefectures['12'] || []).filter((p) => !p.direct).length === 13);
check('Hainan direct-administered counties are flagged', (prefectures['31'] || []).filter((p) => p.direct).length === 15 && (prefectures['31'] || []).filter((p) => !p.direct).length === 4);
check('every prefecture has name and coordinates', allPrefs.every((p) => p.name && typeof p.lon === 'number' && typeof p.lat === 'number'));
check('Beijing prefecture has districts', (prefectures['22'] || []).find((p) => p.name === '北京').districts.length >= 10);
check('Shanghai prefecture has districts', (prefectures['23'] || []).find((p) => p.name === '上海').districts.length >= 10);
check('Chongqing prefecture has districts', (prefectures['33'] || []).find((p) => p.name === '重庆').districts.length >= 20);
check('Suzhou has county-level cities', (prefectures['04'] || []).find((p) => p.name === '苏州').districts.some((d) => d.indexOf('昆山') === 0));
check('Chengdu has districts', (prefectures['32'] || []).find((p) => p.name === '成都').districts.length >= 10);
check('Aba has counties', (prefectures['32'] || []).find((p) => p.name === '阿坝').districts.length >= 10);
check('Hong Kong has districts', (prefectures.HK || []).find((p) => p.name === '香港').districts.length === 18);
check('Macau has districts', (prefectures.MO || []).find((p) => p.name === '澳门').districts.length === 8);
check('Taipei has districts', (prefectures.TW || []).find((p) => p.name === '台北').districts.length === 12);
let misalignedPoints = [];
for (const code of Object.keys(prefectures)) {
  if (code === 'TW') continue;
  for (const pref of prefectures[code]) {
    if (pref.direct) continue;
    if (!Array.isArray(pref.points) || pref.points.length !== pref.districts.length) {
      misalignedPoints.push(code + '|' + pref.name + ':' + (pref.points || []).length + '/' + pref.districts.length);
    }
  }
}
check('district points align with districts', misalignedPoints.length === 0, JSON.stringify(misalignedPoints.slice(0, 8)));
check('Hong Kong has district centers', (prefectures.HK || [])[0] && (prefectures.HK || [])[0].points.length === 18 && (prefectures.HK || [])[0].points.every(Boolean));
check('Macau district points stay aligned', (prefectures.MO || [])[0] && (prefectures.MO || [])[0].points.length === (prefectures.MO || [])[0].districts.length);
const chengduPref = (prefectures['32'] || []).find((p) => p.name === '成都');
check('Chengdu has district centers', chengduPref && chengduPref.points.filter(Boolean).length >= 15, chengduPref && chengduPref.points.filter(Boolean).length);
const suzhouPref = (prefectures['04'] || []).find((p) => p.name === '苏州');
check('Suzhou county cities have centers', suzhouPref && suzhouPref.districts.indexOf('昆山市') >= 0 && suzhouPref.points.some((p) => p && p.length === 2), suzhouPref && suzhouPref.points.length);
const chengduBoundary = (prefectures['32'] || []).find((p) => p.name === '成都').boundary || [];
check('Chengdu has a city boundary', chengduBoundary.length > 0 && chengduBoundary.every((ring) => ring.length >= 6 && ring.length % 2 === 0), chengduBoundary.length);
const suzhouBoundary = (prefectures['04'] || []).find((p) => p.name === '苏州').boundary || [];
check('Suzhou has a city boundary', suzhouBoundary.length > 0);
let pointTotal = 0;
for (const code of Object.keys(prefectures)) for (const p of prefectures[code]) pointTotal += p.points.filter(Boolean).length;
check('district center coverage', pointTotal >= 2700, pointTotal);
check('prefecture district arrays are strings', allPrefs.every((p) => Array.isArray(p.districts) && p.districts.every((name) => typeof name === 'string' && name.length > 0)))

const districtBounds = require('../miniprogram/packageCity/data/district-bounds.js');
const sameNamePairs = [
  ['13', '和田', '和田市', '和田县'],
  ['13', '伊犁', '伊宁市', '伊宁县'],
  ['15', '临夏', '临夏市', '临夏县']
];
const badPairs = [];
for (const [code, prefName, cityName, countyName] of sameNamePairs) {
  const list = districtBounds[code] && districtBounds[code][prefName];
  const city = list && list.find((region) => region.name === cityName);
  const county = list && list.find((region) => region.name === countyName);
  if (!city || !county || JSON.stringify(city) === JSON.stringify(county)) {
    badPairs.push(code + '|' + prefName + '|' + cityName + '/' + countyName);
  }
}
check('same-name city/county boundaries stay distinct', badPairs.length === 0, badPairs.join(','));
const districtUtil = require('../miniprogram/utils/districts.js');
const qhdBounds = (districtBounds['10'] && districtBounds['10']['秦皇岛']) || [];
check('boundsCenter does not borrow same-short-name boundary for new-area zones',
  districtUtil.boundsCenter('北戴河新区', qhdBounds) === null &&
    Array.isArray(districtUtil.boundsCenter('北戴河区', qhdBounds)) &&
    districtUtil.boundsCenter('', qhdBounds) === null && districtUtil.boundsCenter('北戴河区', null) === null,
  JSON.stringify({ zone: districtUtil.boundsCenter('北戴河新区', qhdBounds), area: districtUtil.boundsCenter('北戴河区', qhdBounds) }));

// 地图轻点判定：touchend 时用起止位移过滤滚动/拖动，避免误触跳转
check('isTap accepts stationary tap', map.isTap({ x: 10, y: 10 }, { x: 10, y: 10 }) === true);
check('isTap accepts small jitter', map.isTap({ x: 10, y: 10 }, { x: 16, y: 15 }) === true);
check('isTap rejects drag', map.isTap({ x: 10, y: 10 }, { x: 10, y: 30 }) === false);
check('isTap rejects diagonal drag', map.isTap({ x: 10, y: 10 }, { x: 22, y: 22 }) === false);
check('isTap requires both points', map.isTap(null, { x: 1, y: 1 }) === false && map.isTap({ x: 1, y: 1 }, null) === false);
check('isTap custom threshold', map.isTap({ x: 0, y: 0 }, { x: 5, y: 0 }, 4) === false);
check('touchPoint prefers canvas x/y', JSON.stringify(map.touchPoint({ changedTouches: [{ x: 3, y: 4 }] }, { left: 100, top: 200 })) === JSON.stringify({ x: 3, y: 4 }));
check('touchPoint falls back to rect', JSON.stringify(map.touchPoint({ touches: [{ clientX: 120, clientY: 230 }] }, { left: 100, top: 200 })) === JSON.stringify({ x: 20, y: 30 }));
check('touchPoint empty event safe', map.touchPoint(null) === null && map.touchPoint({ touches: [] }) === null);
check('snapshotTouch keeps x/y and client fallback',
  JSON.stringify(map.snapshotTouch({ touches: [{ x: 3, y: 4, clientX: 9, clientY: 9 }] })) === JSON.stringify({ x: 3, y: 4, clientX: 9, clientY: 9 }) &&
  JSON.stringify(map.snapshotTouch({ changedTouches: [{ pageX: 12, pageY: 34 }] })) === JSON.stringify({ x: undefined, y: undefined, clientX: 12, clientY: 34 }),
  JSON.stringify(map.snapshotTouch({ changedTouches: [{ pageX: 12, pageY: 34 }] })));
check('touchPointOf uses same rect for start and end',
  JSON.stringify(map.touchPointOf({ clientX: 120, clientY: 30 }, { left: 100, top: 10 })) === JSON.stringify({ x: 20, y: 20 }));

const spreadSrc = [
  { x: 10, y: 10, name: '博尔塔拉' },
  { x: 10, y: 10, name: '双河' },
  { x: 60, y: 40, name: '成都' },
  { x: 70.4, y: 40, name: '近邻' }
];
const spreadOut = map.spreadOverlap(spreadSrc);
check('spreadOverlap separates exactly overlapping points and keeps others',
  spreadOut.length === 4 &&
    spreadOut[0].x === 10 && spreadOut[0].y === 10 &&
    Math.hypot(spreadOut[1].x - spreadOut[0].x, spreadOut[1].y - spreadOut[0].y) >= 5 &&
    spreadOut[1].name === '双河' &&
    spreadOut[2].x === 60 && spreadOut[2].y === 40 &&
    spreadOut[3].x === 70.4 && spreadOut[3].y === 40 &&
    spreadSrc[1].x === 10,
  JSON.stringify(spreadOut));
check('spreadOverlap empty safe', map.spreadOverlap(null).length === 0 && map.spreadOverlap([]).length === 0);

global.wx = { vibrateShort() {} };
function loadComponent(path) {
  let def = null;
  global.Component = (options) => { def = options; };
  const resolved = require.resolve(path);
  delete require.cache[resolved];
  require(resolved);
  delete global.Component;
  return def;
}
function makeInstance(def) {
  const events = [];
  const inst = Object.create(def.methods);
  inst.data = Object.assign({}, def.data || {});
  inst.triggerEvent = (name, detail) => events.push({ name, detail });
  inst.events = events;
  return inst;
}
function start(point) { return { touches: [{ x: point[0], y: point[1] }] }; }
function end(point) { return { touches: [], changedTouches: [{ x: point[0], y: point[1] }] }; }

const chinaMap = makeInstance(loadComponent('../miniprogram/components/china-map/index.js'));
chinaMap.hitAreas = [{ code: '22', paths: [[[0, 0], [100, 0], [100, 100], [0, 100]]] }];
chinaMap.cityPoints = [];
chinaMap.onTouchStart(start([40, 40]));
chinaMap.onTouch(end([40, 90]));
check('china-map ignores scroll drag', chinaMap.events.length === 0, JSON.stringify(chinaMap.events));
chinaMap.onTouchStart(start([40, 40]));
chinaMap.onTouch(end([43, 42]));
check('china-map selects on tap', chinaMap.events.length === 1 && chinaMap.events[0].name === 'select' && chinaMap.events[0].detail.code === '22', JSON.stringify(chinaMap.events));
chinaMap.events.length = 0;
chinaMap.onTouch(end([40, 40]));
check('china-map ignores touchend without touchstart', chinaMap.events.length === 0);
chinaMap.onTouchStart({ touches: [{ x: 40, y: 40 }, { x: 60, y: 60 }] });
chinaMap.onTouch(end([40, 40]));
check('china-map ignores multi-touch', chinaMap.events.length === 0);
chinaMap.onTouchStart(start([40, 40]));
chinaMap.onTouchCancel();
chinaMap.onTouch(end([40, 40]));
check('china-map clears tap on touchcancel', chinaMap.events.length === 0);

const provinceMap = makeInstance(loadComponent('../miniprogram/components/province-map/index.js'));
provinceMap.hitAreas = [{ x: 20, y: 20, radius: 14, city: '成都' }];
provinceMap.onTouchStart(start([20, 20]));
provinceMap.onTouch(end([20, 55]));
check('province-map ignores scroll drag', provinceMap.events.length === 0, JSON.stringify(provinceMap.events));
provinceMap.onTouchStart(start([20, 20]));
provinceMap.onTouch(end([22, 23]));
check('province-map selects city on tap', provinceMap.events.length === 1 && provinceMap.events[0].name === 'select' && provinceMap.events[0].detail.city === '成都', JSON.stringify(provinceMap.events));

const cityMap = makeInstance(loadComponent('../miniprogram/components/city-map/index.js'));
cityMap.hitAreas = [{ x: 30, y: 30, radius: 14, name: '武侯区' }];
cityMap.onTouchStart(start([30, 30]));
cityMap.onTouch(end([30, 70]));
check('city-map ignores scroll drag', cityMap.events.length === 0, JSON.stringify(cityMap.events));
cityMap.onTouchStart(start([30, 30]));
cityMap.onTouch(end([31, 32]));
check('city-map selects district on tap', cityMap.events.length === 1 && cityMap.events[0].name === 'select' && cityMap.events[0].detail.name === '武侯区', JSON.stringify(cityMap.events));

// 触摸事件缺少画布相对坐标时，按 clientX/clientY 与画布 rect 换算；三个地图组件都要有 rect 兜底
const clientStart = { touches: [{ clientX: 130, clientY: 75 }] };
const clientEnd = { touches: [], changedTouches: [{ clientX: 131, clientY: 76 }] };
provinceMap.events.length = 0;
provinceMap.rect = { left: 100, top: 50 };
provinceMap.onTouchStart(clientStart);
provinceMap.onTouch(clientEnd);
check('province-map falls back to canvas rect when touch has no x/y',
  provinceMap.events.length === 1 && provinceMap.events[0].detail.city === '成都',
  JSON.stringify(provinceMap.events));
cityMap.events.length = 0;
cityMap.rect = { left: 100, top: 50 };
cityMap.onTouchStart(clientStart);
cityMap.onTouch(clientEnd);
check('city-map falls back to canvas rect when touch has no x/y',
  cityMap.events.length === 1 && cityMap.events[0].detail.name === '武侯区',
  JSON.stringify(cityMap.events));
chinaMap.events.length = 0;
chinaMap.rect = { left: 0, top: 0 };
chinaMap.onTouchStart({ touches: [{ clientX: 42, clientY: 42 }] });
chinaMap.onTouch({ touches: [], changedTouches: [{ clientX: 43, clientY: 43 }] });
check('china-map falls back to canvas rect when touch has no x/y',
  chinaMap.events.length === 1 && chinaMap.events[0].detail.code === '22',
  JSON.stringify(chinaMap.events));

// 页面滚动后初始化时测的画布 rect.top 已失效：触摸缺少 x/y 时必须现测 rect，
// 起止两点用同一份新 rect 换算；旧 rect 会把落点整体偏移导致点不中或误判拖动。
const pmFresh = makeInstance(loadComponent('../miniprogram/components/province-map/index.js'));
pmFresh.hitAreas = [{ x: 20, y: 20, radius: 14, city: '成都' }];
pmFresh.rect = { left: 100, top: 50 };
let pmFreshQueries = 0;
pmFresh.createSelectorQuery = () => {
  const q = {
    select() { return q; },
    boundingClientRect(cb) { pmFreshQueries++; cb({ left: 100, top: 10 }); return q; },
    exec() {}
  };
  return q;
};
pmFresh.onTouchStart({ touches: [{ clientX: 120, clientY: 30 }] });
pmFresh.onTouch({ touches: [], changedTouches: [{ clientX: 121, clientY: 31 }] });
check('province-map re-measures canvas rect when touch lacks x/y',
  pmFreshQueries === 1 && pmFresh.rect.top === 10 && pmFresh.events.length === 1 &&
    pmFresh.events[0].detail.city === '成都',
  JSON.stringify({ queries: pmFreshQueries, events: pmFresh.events }));
pmFresh.events.length = 0;
pmFresh.onTouchStart({ touches: [{ clientX: 120, clientY: 30 }] });
pmFresh.onTouch({ touches: [], changedTouches: [{ clientX: 121, clientY: 70 }] });
check('province-map still rejects drag after re-measuring rect', pmFresh.events.length === 0, JSON.stringify(pmFresh.events));
pmFresh.events.length = 0;
pmFresh.disposed = true;
pmFresh.onTouchStart({ touches: [{ clientX: 120, clientY: 30 }] });
pmFresh.onTouch({ touches: [], changedTouches: [{ clientX: 121, clientY: 31 }] });
check('province-map async tap callback is dropped after detach', pmFresh.events.length === 0, JSON.stringify(pmFresh.events));

// 港澳容差圈附近的城市光点：光点比港澳中心更近（如紧挨澳门的珠海）时选城市，否则保持港澳
chinaMap.hitAreas = [
  { code: 'MO', tiny: 7, center: [50, 50], paths: [] },
  { code: '30', tiny: 0, center: [30, 30], paths: [[[20, 20], [80, 20], [80, 80], [20, 80]]] }
];
chinaMap.cityPoints = [{ x: 50.4, y: 50, code: '30', name: '珠海', lon: 113.55, lat: 22.27, countryId: '156', countryZh: '中国' }];
chinaMap.events.length = 0;
chinaMap.onTouchStart(start([50.4, 50]));
chinaMap.onTouch(end([50.4, 50]));
check('city dot closer than tiny center wins', chinaMap.events.length === 1 && chinaMap.events[0].name === 'selectcity' && chinaMap.events[0].detail.name === '珠海', JSON.stringify(chinaMap.events));
chinaMap.events.length = 0;
chinaMap.onTouchStart(start([50, 50]));
chinaMap.onTouch(end([50, 50]));
check('tap on tiny center keeps MO over nearby city dot', chinaMap.events.length === 1 && chinaMap.events[0].name === 'select' && chinaMap.events[0].detail.code === 'MO', JSON.stringify(chinaMap.events));

// 海岛城市光点落在省界外：点按光点仍打开城市，点空白海面不触发
chinaMap.hitAreas = [{ code: '07', paths: [[[0, 0], [20, 0], [20, 20], [0, 20]]] }];
chinaMap.cityPoints = [{ x: 60, y: 60, code: '07', name: '厦门', lon: 118.09, lat: 24.48, countryId: '156', countryZh: '中国' }];
chinaMap.events.length = 0;
chinaMap.onTouchStart(start([60, 60]));
chinaMap.onTouch(end([60, 60]));
check('city dot outside province polygon opens city on tap', chinaMap.events.length === 1 && chinaMap.events[0].name === 'selectcity' && chinaMap.events[0].detail.name === '厦门', JSON.stringify(chinaMap.events));
chinaMap.events.length = 0;
chinaMap.onTouchStart(start([80, 80]));
chinaMap.onTouch(end([80, 80]));
check('sea tap away from dots triggers nothing', chinaMap.events.length === 0, JSON.stringify(chinaMap.events));

// 左下角南海诸岛示意图框覆盖在主图之上（小屏时会压住西藏/日喀则）：框内点按不触发省份/城市选中
chinaMap.height = 213.3;
chinaMap.hitAreas = [{ code: '22', paths: [[[0, 0], [100, 0], [100, 213], [0, 213]]] }];
chinaMap.cityPoints = [];
chinaMap.events.length = 0;
chinaMap.onTouchStart(start([50, 150]));
chinaMap.onTouch(end([50, 150]));
check('china-map ignores taps inside South China Sea inset box', chinaMap.events.length === 0, JSON.stringify(chinaMap.events));
chinaMap.onTouchStart(start([50, 120]));
chinaMap.onTouch(end([50, 120]));
check('china-map still selects outside inset box',
  chinaMap.events.length === 1 && chinaMap.events[0].name === 'select' && chinaMap.events[0].detail.code === '22',
  JSON.stringify(chinaMap.events));
chinaMap.height = 0;

// 双指按下 / touchcancel 要递增 tapSeq，让尚未返回的异步 rect 回调作废，不能在取消或开始双指后仍触发选中
function pendingRectTap(componentPath, hits) {
  const inst = makeInstance(loadComponent(componentPath));
  inst.hitAreas = hits;
  inst.rect = { left: 0, top: 0 };
  let pending = null;
  inst.createSelectorQuery = () => {
    const q = {
      select() { return q; },
      boundingClientRect(cb) { pending = cb; return q; },
      exec() {}
    };
    return q;
  };
  inst.beginAsyncTap = () => {
    inst.onTouchStart({ touches: [{ clientX: 20, clientY: 20 }] });
    inst.onTouch({ touches: [], changedTouches: [{ clientX: 21, clientY: 21 }] });
  };
  inst.flushRect = () => { if (pending) pending({ left: 0, top: 0 }); };
  return inst;
}
const pmMulti = pendingRectTap('../miniprogram/components/province-map/index.js', [{ x: 20, y: 20, radius: 14, city: '成都' }]);
pmMulti.beginAsyncTap();
pmMulti.onTouchStart({ touches: [{ clientX: 10, clientY: 10 }, { clientX: 30, clientY: 30 }] });
pmMulti.flushRect();
check('province-map drops pending async tap when multi-touch starts', pmMulti.events.length === 0, JSON.stringify(pmMulti.events));
const cmCancel = pendingRectTap('../miniprogram/components/city-map/index.js', [{ x: 20, y: 20, radius: 14, name: '武侯区' }]);
cmCancel.beginAsyncTap();
cmCancel.onTouchCancel();
cmCancel.flushRect();
check('city-map drops pending async tap after touchcancel', cmCancel.events.length === 0, JSON.stringify(cmCancel.events));
const chMulti = pendingRectTap('../miniprogram/components/china-map/index.js', [{ code: '22', paths: [[[0, 0], [100, 0], [100, 100], [0, 100]]] }]);
chMulti.height = 0;
chMulti.beginAsyncTap();
chMulti.onTouchStart({ touches: [{ clientX: 10, clientY: 10 }, { clientX: 30, clientY: 30 }] });
chMulti.flushRect();
check('china-map drops pending async tap when multi-touch starts', chMulti.events.length === 0, JSON.stringify(chMulti.events));
const cmControl = pendingRectTap('../miniprogram/components/city-map/index.js', [{ x: 20, y: 20, radius: 14, name: '武侯区' }]);
cmControl.beginAsyncTap();
cmControl.flushRect();
check('city-map still resolves async tap without interruption',
  cmControl.events.length === 1 && cmControl.events[0].detail.name === '武侯区', JSON.stringify(cmControl.events));
for (const [label, file] of [
  ['china-map', 'miniprogram/components/china-map/index.js'],
  ['province-map', 'miniprogram/components/province-map/index.js'],
  ['city-map', 'miniprogram/components/city-map/index.js']
]) {
  const src = fs.readFileSync(file, 'utf8');
  check(label + ' measures canvas rect for touch fallback',
    /\.boundingClientRect\(\(rect\)\s*=>\s*\{\s*this\.rect\s*=\s*rect;\s*\}\)/.test(src),
    file);
}

// 省份地图画布左下角绘制审图号，底部提示必须靠右，不能横跨整行压住审图号。
const provinceWxss = fs.readFileSync('miniprogram/components/province-map/index.wxss', 'utf8');
const provinceHintCss = (provinceWxss.match(/\.pm-hint\s*\{[^}]*\}/) || [''])[0];
const provinceJs = fs.readFileSync('miniprogram/components/province-map/index.js', 'utf8');
const reviewAtLeft = /ctx\.fillText\('审图号 '[\s\S]{0,80}?,\s*8,\s*h - 6\)/.test(provinceJs);
check('province-map review number stays bottom-left on canvas', reviewAtLeft);
check('province-map hint anchored right to avoid overlap with review number',
  reviewAtLeft && /right\s*:/.test(provinceHintCss) && /text-align\s*:\s*right/.test(provinceHintCss) && !/left\s*:\s*0\s*;/.test(provinceHintCss),
  provinceHintCss);

// 城市位置示意图（台湾城市、新疆新星/白杨等无独立边界的城市）左下角同时有经纬度角标与审图号标注，
// 两行文字必须错开，否则叠在一起看不清。
const citySrc = fs.readFileSync('miniprogram/components/city-map/index.js', 'utf8');
const reviewBaseline = Number((citySrc.match(/const REVIEW_BASELINE = (\d+)/) || [])[1]);
const coordBaseline = Number((citySrc.match(/const COORD_BASELINE = (\d+)/) || [])[1]);
check('city-map coordinate label baseline leaves room above review number',
  reviewBaseline > 0 && coordBaseline >= reviewBaseline + 10 &&
  /h - REVIEW_BASELINE\)/.test(citySrc) && /h - COORD_BASELINE\)/.test(citySrc),
  JSON.stringify({ reviewBaseline, coordBaseline }));
const contextTexts = [];
function contextCtx() {
  const noop = () => {};
  return {
    save: noop, restore: noop, beginPath: noop, moveTo: noop, lineTo: noop, arc: noop, closePath: noop,
    stroke: noop, fill: noop, fillRect: noop, clearRect: noop, arcTo: noop, drawImage: noop, clip: noop,
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
    measureText: (text) => ({ width: String(text).length * 8 }),
    fillText(text, x, y) { contextTexts.push({ text: String(text), x, y }); }
  };
}
const ctxMap = makeInstance(loadComponent('../miniprogram/components/city-map/index.js'));
ctxMap.data.reviewNumber = 'GS(2024)0650号';
ctxMap.data.source = '天地图';
ctxMap.data.place = '台北';
ctxMap.ctx = contextCtx();
ctxMap.width = 320;
ctxMap.height = 240;
const context = { rings: [], lon: 121.56, lat: 25.03, name: '台北', span: 1.2 };
ctxMap.drawContextMap(ctxMap.ctx, 320, 240, context);
const reviewText = contextTexts.find((t) => t.text.indexOf('审图号') === 0);
const coordLabel = contextTexts.find((t) => /°[NS] · /.test(t.text));
check('city-map context map draws review number at bottom-left',
  !!reviewText && reviewText.text === '审图号 GS(2024)0650号 · 天地图' && reviewText.x === 8 && reviewText.y === 240 - 6,
  JSON.stringify(reviewText));
check('city-map context map coordinate label sits above review number without overlap',
  !!coordLabel && !!reviewText && coordLabel.y <= reviewText.y - 10 && coordLabel.x === 8,
  JSON.stringify({ coordLabel, reviewText }));

// 空足迹提示浮层覆盖在画布底部，必须不拦截点按（否则首次点海南等南部省份没有响应）
const chinaWxss = fs.readFileSync('miniprogram/components/china-map/index.wxss', 'utf8');
const mapEmptyCss = (chinaWxss.match(/\.map-empty\s*\{[^}]*\}/) || [''])[0];
check('china-map empty overlay does not block canvas taps',
  /pointer-events\s*:\s*none/.test(mapEmptyCss), mapEmptyCss);

// —— 组件销毁（detached）后不再执行挂起的定时器与异步回调 ——
const realSetTimeout = global.setTimeout;
const realClearTimeout = global.clearTimeout;
let fakeTimers = [];
function useFakeTimers() {
  fakeTimers = [];
  global.setTimeout = (fn, ms) => {
    const timer = { fn, ms, cleared: false };
    fakeTimers.push(timer);
    return timer;
  };
  global.clearTimeout = (timer) => {
    if (timer) timer.cleared = true;
  };
}
function restoreTimers() {
  global.setTimeout = realSetTimeout;
  global.clearTimeout = realClearTimeout;
}
function fakeCanvas() {
  const images = [];
  return {
    width: 0,
    height: 0,
    images,
    getContext() { return { setTransform() {} }; },
    createImage() {
      const img = { src: '', onload: null, onerror: null };
      images.push(img);
      return img;
    }
  };
}
function selectorQuery(canvas) {
  return () => {
    const q = {
      select() { return q; },
      fields() { return q; },
      boundingClientRect(cb) { cb({ left: 0, top: 0 }); return q; },
      exec(cb) {
        if (cb) cb(canvas ? [{ node: canvas, width: 200, height: 160 }] : [null]);
      }
    };
    return q;
  };
}

const chinaDef = loadComponent('../miniprogram/components/china-map/index.js');
const provinceDef = loadComponent('../miniprogram/components/province-map/index.js');
const cityDef = loadComponent('../miniprogram/components/city-map/index.js');
for (const [label, def] of [['china-map', chinaDef], ['province-map', provinceDef], ['city-map', cityDef]]) {
  check(label + ' defines detached lifetime', !!def.lifetimes && typeof def.lifetimes.detached === 'function');
}

useFakeTimers();
let exportCalls = 0;
global.wx = {
  vibrateShort() {},
  getWindowInfo() { return { pixelRatio: 2 }; },
  canvasToTempFilePath() { exportCalls++; }
};

// china-map：导出分享图与失败重试定时器随销毁清理
const cmExport = makeInstance(chinaDef);
cmExport.canvas = {};
cmExport.scheduleExport();
check('china-map schedules export after draw', fakeTimers.length === 1 && fakeTimers[0].ms === 300 && !fakeTimers[0].cleared);
chinaDef.lifetimes.detached.call(cmExport);
check('china-map detached clears pending export timer',
  fakeTimers[0].cleared === true && cmExport.disposed === true && cmExport.exportTimer === null);
cmExport.scheduleExport();
cmExport.exportMapImage();
check('china-map does not export after detach', fakeTimers.length === 1 && exportCalls === 0);

useFakeTimers();
let pendingFail = null;
global.wx.canvasToTempFilePath = (opts) => { pendingFail = opts; };
const cmRetry = makeInstance(chinaDef);
cmRetry.canvas = {};
cmRetry.exportMapImage();
pendingFail.fail();
check('china-map schedules export retry on failure', fakeTimers.length === 1 && fakeTimers[0].ms === 600 && cmRetry.exportTimer === fakeTimers[0]);
chinaDef.lifetimes.detached.call(cmRetry);
check('china-map detached clears export retry timer', fakeTimers[0].cleared === true);
pendingFail.fail();
check('china-map failure callback after detach schedules nothing', fakeTimers.length === 1);

// 导出期间地图重绘排下的 300ms 导出与失败后的 600ms 重试不能并存：失败回调先清掉挂起的导出定时器
useFakeTimers();
const overlapExportOpts = [];
global.wx.canvasToTempFilePath = (opts) => { overlapExportOpts.push(opts); };
const cmOverlap = makeInstance(chinaDef);
cmOverlap.canvas = {};
cmOverlap.scheduleExport();
fakeTimers[0].fn();
cmOverlap.data = Object.assign({}, cmOverlap.data, { provinces: [{ code: '22', visited: true, color: '#F0523D' }] });
cmOverlap.scheduleExport();
const redrawExportTimer = fakeTimers[1];
overlapExportOpts[0].fail();
check('china-map failed export clears pending redraw export timer before retry',
  fakeTimers.length === 3 && redrawExportTimer.ms === 300 && redrawExportTimer.cleared === true &&
    fakeTimers[2].ms === 600 && cmOverlap.exportTimer === fakeTimers[2] && overlapExportOpts.length === 1,
  JSON.stringify({ timers: fakeTimers.map((t) => ({ ms: t.ms, cleared: t.cleared })), calls: overlapExportOpts.length }));
chinaDef.lifetimes.detached.call(cmOverlap);

// china-map：导出进行中地图又重绘，旧画面的快照不能写回分享图，需按最新画面再导一次
useFakeTimers();
const staleExportOpts = [];
global.wx.canvasToTempFilePath = (opts) => { staleExportOpts.push(opts); };
const cmStale = makeInstance(chinaDef);
cmStale.canvas = {};
cmStale.scheduleExport();
fakeTimers[0].fn();
check('china-map starts export from scheduled timer', staleExportOpts.length === 1 && cmStale.exporting === true);
cmStale.scheduleExport();
staleExportOpts[0].success({ tempFilePath: 'old-map.jpg' });
check('china-map stale export snapshot is not kept as share image',
  cmStale.mapImage === '' && cmStale.exporting === false && fakeTimers.length === 3 && fakeTimers[2].ms === 0,
  JSON.stringify({ image: cmStale.mapImage, timers: fakeTimers.map((t) => t.ms) }));
fakeTimers[2].fn();
staleExportOpts[1].success({ tempFilePath: 'new-map.jpg' });
check('china-map re-exports and keeps latest share image',
  cmStale.mapImage === 'new-map.jpg' && staleExportOpts.length === 2 && cmStale.exportPending === false,
  JSON.stringify({ image: cmStale.mapImage, calls: staleExportOpts.length }));
chinaDef.lifetimes.detached.call(cmStale);

// china-map：每次回到首页都会重绘（setData 新数组），地图内容没变时保留上次导出的分享图，不再进入清空后的导出窗口
useFakeTimers();
const sameExportOpts = [];
global.wx.canvasToTempFilePath = (opts) => { sameExportOpts.push(opts); };
const cmSame = makeInstance(chinaDef);
cmSame.canvas = {};
cmSame.data = Object.assign({}, cmSame.data, {
  provinces: [{ code: '22', visited: true, color: '#F0523D' }],
  cities: [{ name: '北京', lon: 116.4, lat: 39.9, code: '22', color: '#F0523D' }],
  route: [],
  reviewNumber: 'GS(2024)0650号',
  source: '天地图'
});
cmSame.scheduleExport();
fakeTimers[0].fn();
sameExportOpts[0].success({ tempFilePath: 'keep-map.jpg' });
check('china-map keeps exported share image after success', cmSame.mapImage === 'keep-map.jpg');
cmSame.data = Object.assign({}, cmSame.data, {
  provinces: [{ code: '22', visited: true, color: '#F0523D' }],
  cities: [{ name: '北京', lon: 116.4, lat: 39.9, code: '22', color: '#F0523D' }],
  route: [],
  reviewNumber: 'GS(2024)0650号',
  source: '天地图'
});
cmSame.scheduleExport();
check('china-map skips re-export when map content is unchanged',
  cmSame.mapImage === 'keep-map.jpg' && sameExportOpts.length === 1 && fakeTimers.length === 1,
  JSON.stringify({ image: cmSame.mapImage, exports: sameExportOpts.length, timers: fakeTimers.length }));
cmSame.data.provinces = [{ code: '22', visited: true, color: '#F0523D' }, { code: '31', visited: true, color: '#0FAE9B' }];
cmSame.scheduleExport();
check('china-map still invalidates and schedules export when map content changes',
  cmSame.mapImage === '' && fakeTimers.length === 2 && fakeTimers[1].ms === 300 && !fakeTimers[1].cleared,
  JSON.stringify({ image: cmSame.mapImage, timers: fakeTimers.map((t) => t.ms) }));
fakeTimers[1].fn();
sameExportOpts[1].success({ tempFilePath: 'changed-map.jpg' });
check('china-map keeps the new share image after content change', cmSame.mapImage === 'changed-map.jpg' && sameExportOpts.length === 2);
chinaDef.lifetimes.detached.call(cmSame);

// china-map：initCanvas 重试定时器与销毁后的 draw
useFakeTimers();
const cmInit = makeInstance(chinaDef);
cmInit.createSelectorQuery = selectorQuery(null);
cmInit.initCanvas();
check('china-map schedules init retry when canvas unavailable', fakeTimers.length === 1 && fakeTimers[0].ms === 120 && cmInit.retryTimer === fakeTimers[0]);
chinaDef.lifetimes.detached.call(cmInit);
check('china-map detached clears init retry timer', fakeTimers[0].cleared === true);
let cmQueried = 0;
const cmDetached = makeInstance(chinaDef);
cmDetached.createSelectorQuery = () => { cmQueried++; return selectorQuery(null)(); };
chinaDef.lifetimes.detached.call(cmDetached);
cmDetached.initCanvas();
check('china-map initCanvas does nothing after detach', cmQueried === 0 && fakeTimers.length === 1);
let cmCleared = 0;
const cmDraw = makeInstance(chinaDef);
cmDraw.ctx = { clearRect() { cmCleared++; } };
cmDraw.width = 100;
cmDraw.height = 100;
chinaDef.lifetimes.detached.call(cmDraw);
cmDraw.draw();
check('china-map draw is a no-op after detach', cmCleared === 0);

// province-map：初始化延迟重绘、纹理加载定时器与销毁后的回调
useFakeTimers();
const pmCanvas = fakeCanvas();
const pmInit = makeInstance(provinceDef);
pmInit.setData = (patch) => Object.assign(pmInit.data, patch);
let pmDraws = 0;
pmInit.draw = () => { pmDraws++; };
pmInit.createSelectorQuery = selectorQuery(pmCanvas);
pmInit.initCanvas();
check('province-map initCanvas arms delayed redraw and loads low texture',
  fakeTimers.length === 1 && fakeTimers[0].ms === 120 && pmInit.redrawTimer === fakeTimers[0] && pmCanvas.images.length === 1);
provinceDef.lifetimes.detached.call(pmInit);
check('province-map detached clears delayed redraw timer', fakeTimers[0].cleared === true && pmInit.redrawTimer === null);
pmCanvas.images[0].onload();
check('province-map texture callback after detach does nothing',
  fakeTimers.length === 1 && pmDraws === 1 && pmInit.lowTexture === undefined);

// ready 与 pageLifetimes.show 可能同时触发 initCanvas：异步查询返回前只允许一条初始化链
const pmPendingQueries = [];
const deferredSelectorQuery = () => {
  const q = {
    select() { return q; },
    fields() { return q; },
    boundingClientRect(cb) { cb({ left: 0, top: 0 }); return q; },
    exec(cb) { pmPendingQueries.push(cb); }
  };
  return q;
};
const pmDoubleCanvas = fakeCanvas();
const pmDouble = makeInstance(provinceDef);
pmDouble.createSelectorQuery = deferredSelectorQuery;
pmDouble.initCanvas();
pmDouble.initCanvas();
check('province-map concurrent initCanvas only queries once',
  pmPendingQueries.length === 1 && pmDouble.initing === true,
  JSON.stringify({ queries: pmPendingQueries.length, initing: pmDouble.initing }));
pmDouble.setData = (patch) => Object.assign(pmDouble.data, patch);
pmDouble.draw = () => {};
pmPendingQueries[0]([{ node: pmDoubleCanvas, width: 200, height: 160 }]);
check('province-map initCanvas clears initing after query resolves',
  pmDouble.initing === false && pmDouble.ctx !== undefined, JSON.stringify({ initing: pmDouble.initing }));
provinceDef.lifetimes.detached.call(pmDouble);
const cityPendingQueries = [];
const cityDouble = makeInstance(cityDef);
cityDouble.createSelectorQuery = () => {
  const q = {
    select() { return q; },
    fields() { return q; },
    boundingClientRect(cb) { cb({ left: 0, top: 0 }); return q; },
    exec(cb) { cityPendingQueries.push(cb); }
  };
  return q;
};
cityDouble.initCanvas();
cityDouble.initCanvas();
check('city-map concurrent initCanvas only queries once',
  cityPendingQueries.length === 1 && cityDouble.initing === true,
  JSON.stringify({ queries: cityPendingQueries.length, initing: cityDouble.initing }));
cityDef.lifetimes.detached.call(cityDouble);

useFakeTimers();
const pmCanvas2 = fakeCanvas();
const pmTex = makeInstance(provinceDef);
pmTex.draw = () => {};
pmTex.loadTexture(pmCanvas2, '/images/cn-texture-low.jpg', true);
pmCanvas2.images[0].onload();
check('province-map low texture onload schedules high texture',
  fakeTimers.length === 1 && fakeTimers[0].ms === 220 && pmTex.textureTimer === fakeTimers[0]);
provinceDef.lifetimes.detached.call(pmTex);
check('province-map detached clears texture timer', fakeTimers[0].cleared === true && pmTex.textureTimer === null);
pmTex.loadTexture(pmCanvas2, '/images/cn-texture-low.jpg', true);
check('province-map loadTexture ignores calls after detach', pmCanvas2.images.length === 1);
pmCanvas2.images[0].onerror();
check('province-map onerror after detach schedules nothing', fakeTimers.length === 1);

// city-map：初始化重试与纹理加载定时器随销毁清理
useFakeTimers();
const cityCanvas = fakeCanvas();
const cityInst = makeInstance(cityDef);
cityInst.setData = (patch) => Object.assign(cityInst.data, patch);
cityInst.draw = () => {};
cityInst.createSelectorQuery = selectorQuery(cityCanvas);
cityInst.initCanvas();
check('city-map initCanvas loads low texture', cityCanvas.images.length === 1 && cityCanvas.images[0].src === '/images/cn-texture-low.jpg');
cityCanvas.images[0].onload();
check('city-map low texture onload schedules high texture',
  fakeTimers.length === 1 && fakeTimers[0].ms === 180 && cityInst.textureTimer === fakeTimers[0]);
cityDef.lifetimes.detached.call(cityInst);
check('city-map detached clears texture timer', fakeTimers[0].cleared === true && cityInst.textureTimer === null);
cityCanvas.images[0].onload();
check('city-map texture callback after detach schedules nothing', fakeTimers.length === 1);

useFakeTimers();
const cityRetry = makeInstance(cityDef);
cityRetry.createSelectorQuery = selectorQuery(null);
cityRetry.initCanvas();
check('city-map schedules init retry when canvas unavailable', fakeTimers.length === 1 && cityRetry.retryTimer === fakeTimers[0]);
cityDef.lifetimes.detached.call(cityRetry);
check('city-map detached clears init retry timer', fakeTimers[0].cleared === true);
let cityQueried = 0;
const cityDetached = makeInstance(cityDef);
cityDetached.createSelectorQuery = () => { cityQueried++; return selectorQuery(null)(); };
cityDef.lifetimes.detached.call(cityDetached);
cityDetached.initCanvas();
check('city-map initCanvas does nothing after detach', cityQueried === 0 && fakeTimers.length === 1);
let cityCleared = 0;
const cityDraw = makeInstance(cityDef);
cityDraw.ctx = { clearRect() { cityCleared++; } };
cityDraw.width = 100;
cityDraw.height = 100;
cityDef.lifetimes.detached.call(cityDraw);
cityDraw.draw();
check('city-map draw is a no-op after detach', cityCleared === 0);

// province-map：按方位筛选时只命中当前方向的城市光点，与列表口径一致
const provinceGradient = { addColorStop() {} };
const provinceDrawCtx = new Proxy({}, {
  get(target, key) {
    if (key in target) return target[key];
    if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => provinceGradient;
    if (key === 'measureText') return () => ({ width: 10 });
    return () => {};
  },
  set() { return true; }
});
const makeProvinceDraw = (focusDirection) => {
  const inst = makeInstance(provinceDef);
  inst.data = Object.assign({}, provinceDef.data, {
    code: '32', color: '#FF7A18', focusDirection: focusDirection, reviewNumber: '', source: '',
    cities: [
      { name: '成都', lon: 104.06, lat: 30.67, direction: 'north', visited: true },
      { name: '攀枝花', lon: 101.72, lat: 26.58, direction: 'south', visited: true }
    ]
  });
  inst.ctx = provinceDrawCtx;
  inst.width = 200;
  inst.height = 160;
  return inst;
};
const pmAllFocus = makeProvinceDraw('all');
pmAllFocus.draw();
const pmNorthFocus = makeProvinceDraw('north');
pmNorthFocus.draw();
check('province-map hit areas follow active direction filter',
  pmAllFocus.hitAreas.length === 2 && pmNorthFocus.hitAreas.length === 1 &&
    pmNorthFocus.hitAreas[0].city.name === '成都',
  JSON.stringify({ all: pmAllFocus.hitAreas.length, north: pmNorthFocus.hitAreas.map((a) => a.city.name) }));

// 按方位筛选时读屏标签与底部提示的可点城市数：observer 按当前方位统计
const pmFocusObserver = provinceDef.observers['code, cities, focusDirection'];
const pmFocusInst = makeInstance(provinceDef);
pmFocusInst.draw = () => {};
pmFocusInst.setData = (patch) => Object.assign(pmFocusInst.data, patch);
pmFocusInst.data.cities = [
  { name: '成都', direction: 'north' },
  { name: '绵阳', direction: 'north' },
  { name: '攀枝花', direction: 'south' }
];
pmFocusInst.data.focusDirection = 'north';
pmFocusObserver.call(pmFocusInst);
const pmNorthCount = pmFocusInst.data.focusCount;
pmFocusInst.data.focusDirection = 'all';
pmFocusObserver.call(pmFocusInst);
check('province-map observer exposes focused city count for aria label and hint',
  pmNorthCount === 2 && pmFocusInst.data.focusCount === 3,
  JSON.stringify({ north: pmNorthCount, all: pmFocusInst.data.focusCount }));

// 城市地图区县多边形高亮与光点/标签同口径：链接里的区县简称也能高亮对应区县
check('city-map polygon highlight accepts short district names',
  /region\.name === activeName \|\| shortName\(region\.name\) === activeName/.test(citySrc));

// 中心坐标相同的两个城市（新疆博尔塔拉 / 双河）光点不能完全重叠，否则全国地图与省份地图都只能点中排在前面那个
const cmDup = makeInstance(chinaDef);
cmDup.width = 343;
cmDup.height = 260;
cmDup.data = Object.assign({}, chinaDef.data, {
  cities: [
    { name: '博尔塔拉', lon: 82.221, lat: 44.708, code: '13' },
    { name: '双河', lon: 82.221, lat: 44.708, code: '13' }
  ]
});
cmDup.ctx = provinceDrawCtx;
cmDup.hitAreas = [{ code: '13', paths: [[[0, 0], [343, 0], [343, 260], [0, 260]]] }];
cmDup.drawCities(provinceDrawCtx, map.makeView(map.BOUNDS, 343, 260, 8));
const dupPts = cmDup.cityPoints || [];
check('china-map spreads overlapping city dots',
  dupPts.length === 2 && Math.hypot(dupPts[0].x - dupPts[1].x, dupPts[0].y - dupPts[1].y) >= 5,
  JSON.stringify(dupPts));
cmDup.events.length = 0;
cmDup.onTouchStart(start([dupPts[1].x, dupPts[1].y]));
cmDup.onTouch(end([dupPts[1].x, dupPts[1].y]));
check('china-map shifted second city dot is tappable',
  cmDup.events.length === 1 && cmDup.events[0].name === 'selectcity' && cmDup.events[0].detail.name === '双河',
  JSON.stringify(cmDup.events));
cmDup.events.length = 0;
cmDup.onTouchStart(start([dupPts[0].x, dupPts[0].y]));
cmDup.onTouch(end([dupPts[0].x, dupPts[0].y]));
check('china-map first city dot stays tappable',
  cmDup.events.length === 1 && cmDup.events[0].name === 'selectcity' && cmDup.events[0].detail.name === '博尔塔拉',
  JSON.stringify(cmDup.events));

const pmDup = makeInstance(provinceDef);
pmDup.data = Object.assign({}, provinceDef.data, {
  code: '13', color: '#FF7A18', focusDirection: 'all', reviewNumber: '', source: '',
  cities: [
    { name: '博尔塔拉', lon: 82.221, lat: 44.708, direction: 'north', visited: true },
    { name: '双河', lon: 82.221, lat: 44.708, direction: 'north', visited: true }
  ]
});
pmDup.ctx = provinceDrawCtx;
pmDup.width = 200;
pmDup.height = 160;
pmDup.draw();
check('province-map spreads overlapping city dots so both are tappable',
  pmDup.hitAreas.length === 2 &&
    Math.hypot(pmDup.hitAreas[0].x - pmDup.hitAreas[1].x, pmDup.hitAreas[0].y - pmDup.hitAreas[1].y) >= 5,
  JSON.stringify(pmDup.hitAreas.map((a) => ({ name: a.city.name, x: a.x, y: a.y }))));
restoreTimers();

// —— 城市地图取景：三沙市管辖到南沙群岛（约 4°N），不能被全国主图 17.5°N 的南界裁掉 ——
const sanshaBounds = map.cityBoundsOf([[112.335, 16.833], [112.887, 9.546], [114.5, 3.9], [117.8, 11.5]]);
check('city bounds keep south china sea districts below national main-map latMin',
  !!sanshaBounds && sanshaBounds.latMin < 4 && sanshaBounds.latMin >= map.INSET_BOUNDS.latMin &&
    sanshaBounds.latMax >= 16.9 && sanshaBounds.lonMin <= 112.3 && sanshaBounds.lonMax >= 117.8,
  JSON.stringify(sanshaBounds));
const hangzhouBounds = map.cityBoundsOf([[119.5, 29.5], [120.7, 30.6]]);
check('city bounds for ordinary city stay within national main-map bounds',
  !!hangzhouBounds && hangzhouBounds.latMin > 17.5 && hangzhouBounds.latMax < 54 &&
    hangzhouBounds.lonMin > 73 && hangzhouBounds.lonMax < 135.5 &&
    hangzhouBounds.latMin < 29.5 && hangzhouBounds.latMax > 30.6,
  JSON.stringify(hangzhouBounds));

// —— 同一点重合超过 13 个（偏移槽用尽）：保留原位，不因 null 占位抛异常 ——
const crowdedPoints = [];
for (let i = 1; i <= 15; i++) crowdedPoints.push({ x: 10, y: 10, name: '点' + i });
let crowdedOut = null;
let crowdedErr = null;
try {
  crowdedOut = map.spreadOverlap(crowdedPoints);
} catch (e) {
  crowdedErr = e;
}
check('spreadOverlap keeps numeric coordinates when more than 13 points coincide',
  !crowdedErr && crowdedOut.length === 15 &&
    crowdedOut.every((p) => typeof p.x === 'number' && typeof p.y === 'number' && p.name),
  crowdedErr ? crowdedErr.message : JSON.stringify(crowdedOut.map((p) => [p.x, p.y])));

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
