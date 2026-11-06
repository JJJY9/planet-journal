// 精选地标覆盖表测试
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const landmarks = require('../miniprogram/packageScene/utils/landmarks.js');
const CITIES = require('../miniprogram/packageScene/data/cities.js');
const scene = require('../miniprogram/packageScene/utils/scene.js');

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else {
    console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
    failed++;
  }
}

let missing = 0;
const types = new Set();
for (const key of Object.keys(landmarks.LANDMARKS)) {
  const parts = key.split('|');
  const countryId = parts[0];
  const cityName = parts[1];
  const list = CITIES[countryId] || [];
  if (!list.some((rec) => rec[2] === cityName)) {
    missing++;
    console.log('missing city', key);
  }
  types.add(landmarks.LANDMARKS[key][1]);
}
check('all curated cities exist in data', missing === 0, missing);
check('curated landmark map is substantial', Object.keys(landmarks.LANDMARKS).length >= 80, Object.keys(landmarks.LANDMARKS).length);

const luoyangData = (CITIES['156'] || []).find((r) => r[2] === '洛阳');
const huangshanData = (CITIES['156'] || []).find((r) => r[2] === '黄山');
check(
  'Luoyang resolves to Henan coordinates',
  luoyangData && Math.abs(luoyangData[0] - 112.4) < 1 && Math.abs(luoyangData[1] - 34.6) < 1,
  luoyangData && luoyangData.join(',')
);
check(
  'Huangshan resolves to Anhui coordinates',
  huangshanData && Math.abs(huangshanData[0] - 118.3) < 1.5 && Math.abs(huangshanData[1] - 29.7) < 1.5,
  huangshanData && huangshanData.join(',')
);

const beijing = landmarks.landmarkFor('156', '北京');
check('beijing gets forbidden city', beijing && beijing.z === '故宫' && beijing.t === 'forbidden');
const luoyang = landmarks.landmarkFor('156', '洛阳');
check('new city gets curated landmark', luoyang && luoyang.z === '龙门石窟' && luoyang.t === 'cave');
const fallback = landmarks.landmarkFor('999', '某城', '某地标', 'tower');
check('fallback landmark preserved', fallback && fallback.z === '某地标' && fallback.t === 'tower');
check('no landmark without data', landmarks.landmarkFor('999', '某城') === null);

const cnType = scene.genericLandmarkType('某城', '156');
check('china generic type is chinese', ['pagoda', 'palace', 'arch', 'pavilion', 'tower', 'temple', 'academy', 'bridge'].indexOf(cnType) >= 0, cnType);
check('generic type deterministic', scene.genericLandmarkType('某城', '156') === cnType);

const world = require('../miniprogram/data/world.js');
const china = world.find((c) => c.id === '156');
const built = scene.buildScene(china, []);
const builtBeijing = built.cities.find((c) => c.place === '北京');
check('scene applies curated override', builtBeijing && builtBeijing.landmark.z === '故宫' && builtBeijing.landmark.t === 'forbidden');
const genericCity = built.cities.find((c) => !landmarks.LANDMARKS['156|' + c.place]);
check('generic chinese city gets a chinese type', genericCity && ['pagoda', 'palace', 'arch', 'pavilion', 'tower', 'temple', 'academy', 'bridge'].indexOf(genericCity.landmark.t) >= 0, genericCity && genericCity.landmark.t);

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
