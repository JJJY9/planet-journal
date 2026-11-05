// 国家 3D 场景的映射、投影与拾取测试
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const sceneUtil = require('../miniprogram/utils/scene.js');
const geo = require('../miniprogram/utils/geo.js');
const WORLD = require('../miniprogram/data/world.js');
const CITIES = require('../miniprogram/data/cities.js');

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else {
    console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
    failed++;
  }
}

const china = WORLD.find((c) => c.id === '156');
const visits = [
  { place: '北京', lon: 116.4, lat: 39.9, date: '2023-12-01', photos: [] },
  { place: '上海', lon: 121.47, lat: 31.23, date: '2024-05-01', photos: [] },
  { place: '北京', lon: 116.5, lat: 39.95, date: '2025-01-01', photos: ['/a.jpg'] }
];

const s = sceneUtil.buildScene(china, visits);
check('rings exist', s.rings.length > 0, s.rings.length);
check('dataset cities', s.cities.length === CITIES['156'].length, s.cities.length);
check(
  'city count scales with country area',
  CITIES['643'].length >= CITIES['156'].length && CITIES['156'].length > CITIES['392'].length && CITIES['392'].length > CITIES['352'].length,
  `RU ${CITIES['643'].length} / CN ${CITIES['156'].length} / JP ${CITIES['392'].length} / IS ${CITIES['352'].length}`
);
const beijing = s.cities.find((c) => c.place === '北京');
check('beijing merged', beijing && beijing.visits === 2, beijing && beijing.visits);
check('beijing lit', beijing && beijing.lit === true);
check('photo captured', beijing && beijing.photo === '/a.jpg', beijing && beijing.photo);
const shanghai = s.cities.find((c) => c.place === '上海');
check('shanghai lit', shanghai && shanghai.lit === true);
const guangzhou = s.cities.find((c) => c.z === '广州') || s.cities.find((c) => c.place === '广州');
check('unlit city exists', s.cities.some((c) => !c.lit));

const inCountry = s.rings.some((ring) => geo.pointInRing(beijing.x, beijing.y, ring));
check('beijing inside country rings', inCountry);

const local = sceneUtil.lonLatToLocal(s.geo, shanghai.lon, shanghai.lat);
check('lonLatToLocal matches city', Math.abs(local[0] - shanghai.x) < 1e-9 && Math.abs(local[1] - shanghai.y) < 1e-9);
check('geo meta', s.geo.maxLon > s.geo.minLon && s.geo.span > 0);

const view = sceneUtil.makeView(375, 700, s, { yawDeg: -20, pitchDeg: 52, zoom: 1 });
check('scale positive', view.scale > 50, view.scale);
const p = sceneUtil.projectPoint(0, 0, 0, view);
check('center projects finite', isFinite(p[0]) && isFinite(p[1]), p.join(','));

const points = [
  { place: '北京', sx: p[0], sy: p[1] },
  { place: '上海', sx: p[0] + 80, sy: p[1] + 20 }
];
check('hit nearest', sceneUtil.hitCity(points, p[0] + 5, p[1] - 3, 30) === points[0]);
check('miss far', sceneUtil.hitCity(points, p[0] + 300, p[1] + 300, 30) === null);

const empty = sceneUtil.buildScene(china, []);
check('empty scene has cities', empty.cities.length === CITIES['156'].length);
check('no lit cities', empty.cities.every((c) => !c.lit));

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
