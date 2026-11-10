// 中国省级地图数据与投影/命中测试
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

const cityAreas = [
  { city: { name: '成都' }, x: 10, y: 10, radius: 14 },
  { city: { name: '北京' }, x: 50, y: 50, radius: 14 }
];
check('city hit by radius', map.hitCity(cityAreas, 12, 12).name === '成都', JSON.stringify(map.hitCity(cityAreas, 12, 12)));
check('city miss outside radius', map.hitCity(cityAreas, 30, 30) === null);
check('city empty safe', map.hitCity([], 1, 1) === null);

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

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
