// 用最小 wx mock 验证本地数据层
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const storage = {};
globalThis.wx = {
  getStorageSync(key) {
    return storage[key] === undefined ? '' : JSON.parse(JSON.stringify(storage[key]));
  },
  setStorageSync(key, value) {
    storage[key] = JSON.parse(JSON.stringify(value));
  }
};

const store = require('../miniprogram/utils/store.js');

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else {
    console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
    failed++;
  }
}

store.ensureSeed();
let list = store.all();
check('seed size', list.length === 10, list.length);

let stats = store.stats(list);
check('seed stats', stats.countries === 10 && stats.cities === 10 && stats.photos === 5, JSON.stringify(stats));

const latest = store.recent(list);
check('recent is kyoto', latest && latest.id === 'seed-jp-kyoto', latest && latest.id);

const jp = store.byCountry(list, '392');
check('byCountry japan', jp.length === 1, jp.length);

store.add({
  id: 'test-nz',
  countryId: '554',
  countryZh: '新西兰',
  countryEn: 'New Zealand',
  place: '皇后镇',
  date: '2026-01-02',
  note: '测试',
  lon: 168.7,
  lat: -45.0,
  photos: ['/tmp/a.jpg'],
  createdAt: Date.now()
});
list = store.all();
stats = store.stats(list);
check('add visit', list.length === 11 && stats.countries === 11 && stats.photos === 6, JSON.stringify(stats));
check('recent updated', store.recent(list).id === 'test-nz', store.recent(list).id);

store.reset();
check('reset', store.all().length === 10);

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
