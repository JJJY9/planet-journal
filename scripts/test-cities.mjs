// 城市数据完整性检查：国家键、坐标、名称与地标字段
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const CITIES = require('../miniprogram/packageScene/data/cities.js');
const WORLD = require('../miniprogram/data/world.js');

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else {
    console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
    failed++;
  }
}

const worldIds = new Set(WORLD.map((c) => c.id));
check('world country ids unique and non-empty', worldIds.size === WORLD.length && WORLD.every((c) => c.id));
const countryKeys = Object.keys(CITIES);
let total = 0;
let landmarks = 0;
let badCountry = 0;
let badRecord = 0;
let duplicateNames = 0;

for (const countryId of countryKeys) {
  if (!worldIds.has(countryId)) badCountry++;
  const list = CITIES[countryId];
  if (!Array.isArray(list) || !list.length) {
    badRecord++;
    continue;
  }
  const names = new Set();
  for (const rec of list) {
    total++;
    if (!Array.isArray(rec) || rec.length < 3) {
      badRecord++;
      continue;
    }
    const lon = rec[0];
    const lat = rec[1];
    const name = rec[2];
    if (!isFinite(lon) || lon < -180 || lon > 180 || !isFinite(lat) || lat < -90 || lat > 90 ||
      typeof name !== 'string' || !name.trim()) {
      badRecord++;
      continue;
    }
    if (rec[3]) {
      landmarks++;
      if (typeof rec[3] !== 'string') badRecord++;
      if (rec[4] != null && typeof rec[4] !== 'string') badRecord++;
    }
    if (names.has(name)) duplicateNames++;
    names.add(name);
  }
}

check('has 30k+ cities', total >= 30000, total);
check('all country keys exist in world data', badCountry === 0, badCountry);
check('all city records valid', badRecord === 0, badRecord);
check('has 300+ curated landmarks', landmarks >= 300, landmarks);
check('names unique within each country', duplicateNames === 0, duplicateNames);
check('more than 150 countries have cities', countryKeys.length > 150, countryKeys.length);

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
