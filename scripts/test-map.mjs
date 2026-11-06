// 中国省级地图数据与投影/命中测试
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const map = require('../miniprogram/utils/map.js');
const provinces = require('../miniprogram/data/cn-provinces.js');
const terrain = require('../miniprogram/data/terrain.js');
const districts = require('../miniprogram/data/cn-districts.js');

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else {
    console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
    failed++;
  }
}

const features = map.MAP.features;
const byCode = {};
for (const feature of features) {
  if (byCode[feature.code]) byCode[feature.code].push(feature);
  else byCode[feature.code] = [feature];
}
const expected = provinces.order.concat(['HK', 'MO', 'TW', 'JD']);
check('35 map features', features.length === 35, features.length);
check('no duplicate feature codes', Object.keys(byCode).every((code) => byCode[code].length === 1), Object.keys(byCode).filter((code) => byCode[code].length > 1).join(','));
check('all 34 provinces plus sea feature', expected.every((code) => !!byCode[code]));
check('sea feature present', !!byCode.JD);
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
const seaPaths = map.pathsFor(byCode.JD[0], insetView);
check('South China Sea inset has paths', seaPaths.length === 10, seaPaths.length);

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

check('district data covers 34 province keys', Object.keys(districts).length === 34, Object.keys(districts).length);
check('Beijing districts', (districts['22'] || {}).北京 && districts['22'].北京.length >= 10, districts['22'] && districts['22'].北京 && districts['22'].北京.length);
check('Shanghai districts', (districts['23'] || {}).上海 && districts['23'].上海.length >= 10);
check('Chongqing districts', (districts['33'] || {}).重庆 && districts['33'].重庆.length >= 20);
check('Hangzhou districts', (districts['02'] || {}).杭州 && districts['02'].杭州.length >= 10);
check('Chengdu districts', (districts['32'] || {}).成都 && districts['32'].成都.length >= 10);
check('Hong Kong districts', (districts.HK || {}).香港 && districts.HK.香港.length === 17);
check('Macau districts', (districts.MO || {}).澳门 && districts.MO.澳门.length === 8);
check('Taipei districts', (districts.TW || {}).台北 && districts.TW.台北.length === 12);
check('district arrays are non-empty strings', Object.keys(districts).every((code) => Object.keys(districts[code]).every((city) => Array.isArray(districts[code][city]) && districts[code][city].length > 0 && districts[code][city].every((name) => typeof name === 'string' && name.length > 0))));

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
