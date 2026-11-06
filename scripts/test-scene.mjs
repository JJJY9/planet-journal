// 国家 3D 场景的映射、投影与拾取测试
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const sceneUtil = require('../miniprogram/packageScene/utils/scene.js');
const geo = require('../miniprogram/utils/geo.js');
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

const china = WORLD.find((c) => c.id === '156');
const visits = [
  {
    place: '北京',
    lon: 116.4,
    lat: 39.9,
    date: '2023-12-01',
    photos: [],
    videos: [{ src: 'local://videos/cn/0.mp4', thumb: 'local://videos/cn/0.jpg', duration: 12, size: 1024 }]
  },
  { place: '上海', lon: 121.47, lat: 31.23, date: '2024-05-01', photos: [] },
  { place: '北京', lon: 116.5, lat: 39.95, date: '2025-01-01', photos: ['/a.jpg'] }
];

const s = sceneUtil.buildScene(china, visits);
check('rings exist', s.rings.length > 0, s.rings.length);
check('dataset cities', s.cities.length === CITIES['156'].length, s.cities.length);
const beijing = s.cities.find((c) => c.place === '北京');
check('beijing merged', beijing && beijing.visits === 2, beijing && beijing.visits);
check('beijing lit', beijing && beijing.lit === true);
check('beijing video merged', beijing && beijing.videos.length === 1, beijing && beijing.videos && beijing.videos.length);
check('photo captured', beijing && beijing.photo === '/a.jpg', beijing && beijing.photo);
const thumbScene = sceneUtil.buildScene(china, [{
  place: '北京',
  lon: 116.4,
  lat: 39.9,
  date: '2024-01-01',
  photos: ['/orig.jpg'],
  photoThumbs: { '/orig.jpg': 'local://photos/thumbs/orig.jpg' }
}]);
const thumbCity = thumbScene.cities.find((c) => c.place === '北京');
check(
  '3D city uses thumbnail preview',
  thumbCity && thumbCity.photo === 'local://photos/thumbs/orig.jpg' && thumbCity.previews[0] === 'local://photos/thumbs/orig.jpg',
  thumbCity && thumbCity.photo
);
const shanghai = s.cities.find((c) => c.place === '上海');
check('shanghai lit', shanghai && shanghai.lit === true);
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

const videoOnly = sceneUtil.buildScene(china, [{
  place: '北京',
  lon: 116.4,
  lat: 39.9,
  date: '2024-01-01',
  photos: [],
  videos: [{ src: 'local://videos/cn/0.mp4', thumb: 'local://videos/cn/0.jpg', duration: 9 }]
}]);
const videoCity = videoOnly.cities.find((c) => c.place === '北京');
check('video poster used when no photo', videoCity && videoCity.photo === 'local://videos/cn/0.jpg');

const kosovo = WORLD.find((c) => c.id === 'XKX');
const kosovoScene = kosovo ? sceneUtil.buildScene(kosovo, []) : null;
check(
  'disputed region keeps a fallback capital',
  kosovoScene && kosovoScene.cities.length === 1 && kosovoScene.cities[0].place === '普里什蒂纳',
  kosovoScene && kosovoScene.cities.map((c) => c.place).join(',')
);

const nameOnly = sceneUtil.buildScene(china, [{
  place: '北京',
  lon: null,
  lat: null,
  date: '2025-02-02',
  photos: ['/name-only.jpg'],
  videos: []
}]);
const nameOnlyCity = nameOnly.cities.find((c) => c.place === '北京');
check(
  'name match without coordinates',
  nameOnlyCity && nameOnlyCity.lit && nameOnlyCity.visits === 1 && nameOnlyCity.photo === '/name-only.jpg',
  nameOnlyCity && JSON.stringify({ lit: nameOnlyCity.lit, visits: nameOnlyCity.visits, photo: nameOnlyCity.photo })
);

// —— 全量数据与“能放多少放多少”布局 ——
let dataTotal = 0;
let dataBad = 0;
for (const id of Object.keys(CITIES)) {
  for (const rec of CITIES[id]) {
    dataTotal++;
    if (!Array.isArray(rec) || (rec.length !== 3 && rec.length !== 5)) dataBad++;
    else if (typeof rec[0] !== 'number' || typeof rec[1] !== 'number' || !rec[2]) dataBad++;
  }
}
check('all-city compact dataset', dataTotal > 33000 && dataBad === 0, dataTotal + ' records / ' + dataBad + ' bad');
check('curated landmark record', CITIES['156'][0][2] === '北京' && CITIES['156'][0][3] === '故宫');

const layoutOpts = { yawDeg: -20, pitchDeg: 52, zoom: 1, cyRatio: 0.53 };
const layoutView = sceneUtil.makeView(402, 656, s, layoutOpts);
const visible = sceneUtil.layoutCities(s, layoutView, { width: 402, height: 656, minDist: 22 });
check('layout fills available screen', visible.length > 10 && visible.length < s.cities.length, visible.length + ' / ' + s.cities.length);
check('all lit cities visible', visible.filter((c) => c.lit).length === s.cities.filter((c) => c.lit).length);
const isMajor = (c) => c.lit || c.cap || (c.landmark && c.landmark.z);
check(
  'all curated cities visible',
  visible.filter(isMajor).length === s.cities.filter(isMajor).length,
  visible.filter(isMajor).length + ' / ' + s.cities.filter(isMajor).length
);
check('beijing visible', visible.some((c) => c.place === '北京'));
check('shanghai visible', visible.some((c) => c.place === '上海'));

const visPoints = visible.map((c) => {
  const q = sceneUtil.projectPoint(c.x, c.y, 0, layoutView);
  return { c: c, x: q[0], y: q[1] };
});
let minGap = Infinity;
for (let i = 0; i < visPoints.length; i++) {
  for (let j = i + 1; j < visPoints.length; j++) {
    if (isMajor(visPoints[i].c) || isMajor(visPoints[j].c)) continue;
    const dx = visPoints[i].x - visPoints[j].x;
    const dy = visPoints[i].y - visPoints[j].y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < minGap) minGap = d;
  }
}
check('minimum landmark spacing', minGap >= 21.99, minGap.toFixed(2));
check(
  'visible points inside viewport',
  visPoints.every((p) => p.x >= -22 && p.x <= 424 && p.y >= -22 && p.y <= 678)
);

const visible2 = sceneUtil.layoutCities(s, layoutView, { width: 402, height: 656, minDist: 22 });
check(
  'layout deterministic',
  visible.map((c) => c.place).join('|') === visible2.map((c) => c.place).join('|')
);

const tallView = sceneUtil.makeView(402, 900, s, layoutOpts);
const taller = sceneUtil.layoutCities(s, tallView, { width: 402, height: 900, minDist: 22 });
check('more screen fits more cities', taller.length >= visible.length, visible.length + ' → ' + taller.length);

const iceland = WORLD.find((c) => c.id === '352');
const icelandScene = sceneUtil.buildScene(iceland, []);
const icelandView = sceneUtil.makeView(402, 656, icelandScene, layoutOpts);
const icelandVisible = sceneUtil.layoutCities(icelandScene, icelandView, { width: 402, height: 656, minDist: 22 });
check(
  'visible count varies by country shape',
  visible.length > icelandVisible.length && icelandVisible.length > 0,
  'CN ' + visible.length + ' / IS ' + icelandVisible.length
);
check('generic landmark deterministic', sceneUtil.genericLandmarkType('Test') === sceneUtil.genericLandmarkType('Test'));

const vanuatu = WORLD.find((c) => c.id === '548');
const vanuatuScene = sceneUtil.buildScene(vanuatu, []);
check(
  'simplified island nation keeps its capital',
  vanuatuScene.cities.length === 1 && vanuatuScene.cities[0].place === '维拉港',
  vanuatuScene.cities.map((c) => c.place).join(',')
);

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
